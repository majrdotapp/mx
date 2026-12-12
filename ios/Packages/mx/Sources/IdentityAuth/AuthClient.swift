import Foundation

/// Phone-OTP auth engine for the shared MAJR identity platform (GoTrue).
/// Drop-in successor to the retired SuperTokens engine: same public surface
/// (`state`, `sendCode`, `verify`, `refresh`, `signout`), same keychain
/// access group, same locked/coalesced session handling.
public class AuthClient: ObservableObject {
  public enum AuthError: Error, Equatable {
    /// The identity API rejected the request. `code` is GoTrue's
    /// machine-readable `error_code` (e.g. "over_sms_send_rate_limit") when
    /// one was parseable — never token- or phone-shaped, safe to log.
    case requestFailed(code: String?)

    /// The build has no usable `IDENTITY_URL`, so there is nowhere to send an
    /// auth request. Distinct from `requestFailed` because no request was
    /// made and retrying cannot help — this is a configuration defect.
    case identityURLMissing
  }

  let debug = false

  /// majr API base — used by `AuthURLProtocol` to scope interception. The
  /// identity host is different by construction, so the engine's own requests
  /// are never intercepted.
  let apiBasePath: String

  /// nil when `identityURL` was empty, unparseable, or not an HTTP(S) URL — a
  /// build configured without a usable `IDENTITY_URL`. Optional rather than
  /// force-unwrapped so that mistake costs failed auth requests instead of a
  /// launch crash: every request path below refuses cleanly when this is nil.
  let authBaseURL: URL?

  /// False when this build cannot reach the identity API at all, so no user
  /// of it can sign in. Public because the failure is invisible otherwise:
  /// the login flow calls `sendCode` with `try?` and swallows the error, so
  /// something above has to notice and report it. The app checks this once
  /// Sentry is running — see `AppDelegate`.
  public var isConfigured: Bool { authBaseURL != nil }

  let publishableKey: String
  let timeoutIntervalForRequests: Double
  let urlSession: URLSession

  @Published public var state: AuthState

  // Guards `_session`, `refreshTask`, and `sessionGeneration` so the token
  // store can be read from request middleware on any thread while
  // refresh/verify mutate it.
  private let lock = NSLock()

  // Bumped by signout() under `lock`. A refresh commits its result only if
  // the generation it started under is still current — task cancellation
  // alone is a flag that a refresh can check before signout runs and act on
  // after, which would persist a revoked session on a signed-out client.
  private var sessionGeneration = 0

  private var _session: Session? {
    didSet {
      if _session == nil {
        storage.remove()
      } else {
        storage.set(value: _session!)
      }
    }
  }

  // Thread-safe accessor for the current session.
  private var session: Session? {
    get {
      lock.lock(); defer { lock.unlock() }
      return _session
    }
    set {
      lock.lock(); defer { lock.unlock() }
      _session = newValue
    }
  }

  // Single in-flight refresh, so concurrent 401s coalesce into one
  // token-refresh call instead of stampeding — GoTrue rotates the refresh
  // token on use, so parallel refreshes invalidate each other and would
  // otherwise force a spurious signout. Guarded by `lock`.
  private var refreshTask: Task<Bool, Error>?

  let storage: Storage

  public init(
    apiBasePath: String,
    identityURL: String,
    publishableKey: String,
    storage: Storage = KeychainStorage(),
    timeoutIntervalForRequests: Double
  ) {
    self.apiBasePath = apiBasePath
    self.publishableKey = publishableKey
    self.storage = storage
    self.timeoutIntervalForRequests = timeoutIntervalForRequests

    // URL(string:) accepts almost anything: "not a url at all" parses happily
    // into a relative URL, and "mailto://host" or "file://localhost" satisfy
    // both scheme and host. Either would fail much later at the network layer
    // as an opaque transport error. GoTrue speaks HTTP, so require that here,
    // where the failure can still name the real problem.
    if let parsed = URL(string: identityURL),
       let scheme = parsed.scheme?.lowercased(),
       scheme == "http" || scheme == "https",
       parsed.host != nil
    {
      self.authBaseURL = parsed
        .appendingPathComponent("auth")
        .appendingPathComponent("v1")
    } else {
      self.authBaseURL = nil
    }

    let configuration = URLSessionConfiguration.ephemeral
    self.urlSession = URLSession(configuration: configuration)

    let session = storage.get()
    self._session = session

    self.state = session != nil ? .authenticated(session!) : .nosession
  }

  /// Authorization header value for the current session, or nil when there is
  /// none — callers must omit the header entirely rather than send a
  /// placeholder. Reads the session store under the lock so request middleware
  /// can build headers from any thread without racing token mutations.
  public var authorizationHeaderValue: String? {
    if let accessToken = session?.accessToken {
      return "Bearer \(accessToken)"
    }
    return nil
  }

  private func createAuthRequest(url: URL) -> URLRequest {
    var request = URLRequest(url: url, timeoutInterval: timeoutIntervalForRequests)
    request.httpMethod = "POST"
    request.addValue(publishableKey, forHTTPHeaderField: "apikey")
    request.addValue("application/json", forHTTPHeaderField: "Content-Type")
    request.addValue("application/json", forHTTPHeaderField: "Accept")

    return request
  }

  /// Sends a login code over SMS. `create_user: true` mirrors the old
  /// SuperTokens signinup semantics: unknown phones become identity users on
  /// verify, and the majr FAN account is provisioned server-side on the first
  /// authenticated request.
  public func sendCode(phoneNumber: String) async throws -> OTPRequest {
    guard let authBaseURL else { throw AuthError.identityURLMissing }
    let url = authBaseURL.appendingPathComponent("otp")
    var request = createAuthRequest(url: url)

    let body = SendOTPBody(phone: phoneNumber, createUser: true)
    request.httpBody = try JSONEncoder().encode(body)

    let (data, response) = try await urlSession.data(for: request)

    logResponse(response, data: data)

    guard let httpResponse = response as? HTTPURLResponse,
          (200 ..< 300).contains(httpResponse.statusCode)
    else {
      let code = (try? JSONDecoder().decode(ErrorResponse.self, from: data))?.errorCode
      throw AuthError.requestFailed(code: code)
    }

    return OTPRequest(phoneNumber: phoneNumber)
  }

  public func verify(code: String, for otpRequest: OTPRequest) async throws -> Bool {
    guard let authBaseURL else { throw AuthError.identityURLMissing }
    let url = authBaseURL.appendingPathComponent("verify")
    var request = createAuthRequest(url: url)

    let body = VerifyBody(
      phone: otpRequest.phoneNumber,
      token: code,
      type: "sms"
    )
    request.httpBody = try JSONEncoder().encode(body)

    // Throw on transport failure, return false on rejection — like `sendCode`,
    // a thrown error means the server never judged the code. Collapsing both
    // into `false` made a network blip count as a wrong-code attempt upstream.
    let (data, response) = try await urlSession.data(for: request)

    logResponse(response, data: data)

    guard let httpResponse = response as? HTTPURLResponse,
          (200 ..< 300).contains(httpResponse.statusCode),
          let payload = try? JSONDecoder().decode(SessionResponse.self, from: data)
    else {
      return false
    }

    let session = Session(
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      userID: payload.user.id
    )
    self.session = session

    await self.updateState(to: .authenticated(session))
    return true
  }

  // Refreshes coalesce into one in-flight request, so per-call overrides can't
  // be honored for concurrent callers; refresh always uses the current stored
  // session.
  public func refresh() async throws -> Bool {
    let task = existingOrNewRefreshTask()
    return try await task.value
  }

  private func existingOrNewRefreshTask() -> Task<Bool, Error> {
    lock.lock(); defer { lock.unlock() }
    if let refreshTask {
      return refreshTask
    }
    let newTask = Task { [weak self] () throws -> Bool in
      guard let self else { return false }
      defer { self.clearRefreshTask() }
      return try await self.performRefresh()
    }
    refreshTask = newTask
    return newTask
  }

  private func clearRefreshTask() {
    lock.lock(); defer { lock.unlock() }
    refreshTask = nil
  }

  private func performRefresh(adoptStoredSessionOnReject: Bool = true) async throws -> Bool {
    // The session epoch this refresh belongs to; the commit below refuses to
    // run if signout() bumped it while the request was in flight.
    lock.lock()
    let generation = sessionGeneration
    lock.unlock()

    guard let refreshToken = session?.refreshToken else {
      print("failed to get refreshToken")
      return false
    }

    guard let authBaseURL,
          var components = URLComponents(
            url: authBaseURL.appendingPathComponent("token"),
            resolvingAgainstBaseURL: false
          )
    else {
      return false
    }
    components.queryItems = [URLQueryItem(name: "grant_type", value: "refresh_token")]

    guard let url = components.url else {
      return false
    }

    var request = createAuthRequest(url: url)
    request.httpBody = try JSONEncoder().encode(RefreshBody(refreshToken: refreshToken))

    // Retry only transient transport failures (thrown errors / timeouts) a few
    // times with a short backoff, so a one-off network blip during refresh
    // doesn't cascade into a spurious signout (the caller would otherwise retry
    // the original request with the expired token and hit a hard auth error).
    // A valid HTTP response — including a non-2xx from an expired/rotated
    // refresh token — is NOT retried and surfaces immediately.
    let maxAttempts = 3
    var lastError: Error?
    for attempt in 0 ..< maxAttempts {
      do {
        let (data, response) = try await urlSession.data(for: request)

        logResponse(response, data: data)

        // Validate the response status before trusting any returned tokens, so
        // an error body can't overwrite a good session.
        guard let httpResponse = response as? HTTPURLResponse,
              (200 ..< 300).contains(httpResponse.statusCode),
              let payload = try? JSONDecoder().decode(SessionResponse.self, from: data)
        else {
          // The share extension shares this keychain access group and can
          // refresh too — GoTrue rotates the refresh token on use, so the
          // extension's refresh revokes the copy this process read at init.
          // Before treating the rejection as final, re-read the keychain: a
          // different stored token means another process rotated it, so adopt
          // that session and retry once with the live token.
          if adoptStoredSessionOnReject,
             let stored = storage.get(),
             stored.refreshToken != refreshToken
          {
            // Same atomic commit rule as the success path below: a signout
            // landing between storage.get() and this write must win, or the
            // adoption would restore the session (memory and keychain, via
            // didSet) on a signed-out client.
            lock.lock()
            let isCurrent = generation == sessionGeneration
            if isCurrent {
              _session = stored
            }
            lock.unlock()
            guard isCurrent else { throw CancellationError() }

            return try await performRefresh(adoptStoredSessionOnReject: false)
          }
          return false
        }

        let session = Session(
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
          userID: payload.user.id
        )

        // Commit atomically against signout(): the generation check and the
        // session write (whose didSet also writes the keychain) happen under
        // the same lock signout() bumps the generation under, so a signout
        // landing between a cancellation check and the write can no longer
        // be overwritten by this refresh.
        lock.lock()
        let isCurrent = generation == sessionGeneration
        if isCurrent {
          _session = session
        }
        lock.unlock()
        guard isCurrent else { throw CancellationError() }

        await self.updateState(to: .authenticated(session), ifGeneration: generation)

        return true
      } catch {
        // Cancellation means signout, not a network blip — retrying would
        // race the teardown. Propagate it past the transient-retry loop.
        if error is CancellationError { throw error }
        lastError = error
        if attempt < maxAttempts - 1 {
          try? await Task.sleep(nanoseconds: 500_000_000)
        }
      }
    }

    // Transient failures exhausted — propagate without clearing the session.
    throw lastError ?? URLError(.cannotConnectToHost)
  }

  /// Best-effort server-side revocation of the given access token's session.
  private func revokeSession(accessToken: String) async {
    guard let authBaseURL,
          var components = URLComponents(
            url: authBaseURL.appendingPathComponent("logout"),
            resolvingAgainstBaseURL: false
          )
    else {
      return
    }
    // Revoke only THIS session (the SuperTokens-era behavior). GoTrue's
    // default scope is global, which would also kill the same user's web
    // session and any future product session on the shared identity tenant.
    components.queryItems = [URLQueryItem(name: "scope", value: "local")]

    guard let url = components.url else {
      return
    }

    var request = createAuthRequest(url: url)
    request.addValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")

    let _ = try? await urlSession.data(for: request)
  }

  @MainActor
  public func signout() {
    // Capture before clearing: the revoke call runs after local state is gone.
    let accessToken = session?.accessToken
    if let accessToken {
      Task {
        await self.revokeSession(accessToken: accessToken)
      }
    }
    lock.lock()
    sessionGeneration &+= 1
    refreshTask?.cancel()
    refreshTask = nil
    lock.unlock()
    storage.remove()
    state = .nosession
    session = nil
  }

  /// - Parameter ifGeneration: when set, the state is published only if the
  ///   generation is still current — a refresh whose commit raced signout()
  ///   must not publish .authenticated after the MainActor hop. signout()
  ///   itself runs on the MainActor, so whichever of the two runs last here
  ///   decides, and a stale refresh always loses.
  @MainActor
  private func updateState(to state: AuthState, ifGeneration generation: Int? = nil) {
    if let generation {
      lock.lock()
      let current = sessionGeneration
      lock.unlock()
      guard generation == current else { return }
    }
    self.state = state
  }

  private func logResponse(_ response: URLResponse, data: Data) {
    if debug {
      print("\(response) \(response.url?.absoluteString ?? "")")
      print(String(data: data, encoding: .utf8) ?? "")
    }
  }
}
