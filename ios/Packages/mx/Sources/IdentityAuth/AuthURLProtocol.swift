import Foundation

/// Intercepts majr API requests to inject identity auth headers and run the
/// refresh-once-retry-once flow on auth failures. Scoped by `canInit` to
/// `authClient.apiBasePath`, so the engine's own GoTrue requests (different
/// host) are never intercepted and can't recurse.
public class AuthURLProtocol: URLProtocol {
  public static var authClient: AuthClient?
  private var isRetry = false

  // One session for every intercepted request. A custom-configuration session
  // ignores URLProtocol.registerClass, so this can't recurse into the
  // protocol; per-request sessions leaked (never invalidated). The timeout
  // must be set on the configuration BEFORE the session is created —
  // `urlSession.configuration` returns a copy, so mutating it afterwards
  // silently keeps the 60s default. Created lazily on first use, after
  // `authClient` is set (canInit refuses all requests until it is).
  private static let requestSession: URLSession = {
    let configuration = URLSessionConfiguration.default
    if let timeout = AuthURLProtocol.authClient?.timeoutIntervalForRequests {
      configuration.timeoutIntervalForRequest = timeout
    }
    return URLSession(configuration: configuration)
  }()

  // Guards `isStopped` between the URL loading system's thread (stopLoading)
  // and the request task's thread (resolveRequest).
  private let stateLock = NSLock()
  private var isStopped = false
  private var loadTask: Task<Void, Never>?

  override public init(request: URLRequest, cachedResponse: CachedURLResponse?, client: URLProtocolClient?) {
    super.init(request: request, cachedResponse: cachedResponse, client: client)
  }

  override public class func canonicalRequest(for request: URLRequest) -> URLRequest {
    return request
  }

  override public class func canInit(with request: URLRequest) -> Bool {
    guard let authClient = AuthURLProtocol.authClient else {
      assertionFailure("static member authClient not set!")
      return false
    }

    if let isAPIRequest = request.url?.absoluteString.starts(with: authClient.apiBasePath) {
      return isAPIRequest
    }
    return false
  }

  override public func startLoading() {
    let task = Task {
      await self.makeRequest()
    }
    // Publish under the lock, and handle a stopLoading that raced ahead of the
    // assignment — it read a nil loadTask and cancelled nothing, so cancel here.
    stateLock.lock()
    loadTask = task
    let stopped = isStopped
    stateLock.unlock()
    if stopped {
      task.cancel()
    }
  }

  private func resolveRequest(data: Data? = nil, response: URLResponse? = nil, error: Error? = nil) {
    // After stopLoading, the client contract forbids further callbacks —
    // the load's owner may already be deallocated. Hold the lock across
    // delivery so a concurrent stopLoading either lands before this check
    // (nothing is delivered) or blocks until delivery completes — it can
    // never interleave between the check and the callbacks.
    stateLock.lock()
    defer { stateLock.unlock() }
    guard !isStopped else { return }

    if let error {
      self.client?.urlProtocol(self, didFailWithError: error)
      return
    }

    // Contract order: response first, then data, then finish.
    if let response {
      self.client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    }

    if let data {
      self.client?.urlProtocol(self, didLoad: data)
    }

    self.client?.urlProtocolDidFinishLoading(self)
  }

  override public func stopLoading() {
    stateLock.lock()
    isStopped = true
    let task = loadTask
    stateLock.unlock()
    task?.cancel()
  }

  private func addHeaders(request: NSMutableURLRequest) {
    guard let authClient = AuthURLProtocol.authClient else {
      assertionFailure("static member authClient not set!")
      return
    }

    // Attach BOTH auth headers or NEITHER. Redwood throws on any request that
    // carries `auth-provider` without a parseable Authorization header — the
    // retired engine's `Bearer undefined` placeholder existed to dodge exactly
    // that, breaking even @skipAuth queries otherwise. Headerless requests get
    // no auth context: @skipAuth works, everything else soft-fails to
    // UNAUTHENTICATED.
    if let authorization = authClient.authorizationHeaderValue {
      request.setValue("identity", forHTTPHeaderField: "auth-provider")
      request.setValue(authorization, forHTTPHeaderField: "Authorization")
    }

    if let currentVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String {
      request.setValue(currentVersion, forHTTPHeaderField: "X-Client-Version")
    }

    if let bundleID = Bundle.main.bundleIdentifier {
      request.setValue(bundleID, forHTTPHeaderField: "X-Client-Name")
    }
  }

  private func isAuthError(data: Data) -> Bool {
    if let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
       let errors = payload["errors"] as? [[String: Any]]
    {
      let errorCodes = errors.compactMap { ($0["extensions"] as? [String: Any])?["code"] as? String }
      // Only UNAUTHENTICATED means the session is bad. FORBIDDEN is a
      // per-resource permission error on a valid session — refreshing can't
      // cure it, and escalating it to signout logs out a valid user.
      return errorCodes.contains("UNAUTHENTICATED")
    }

    return false
  }

  private func makeRequest() async {
    guard let authClient = AuthURLProtocol.authClient else {
      assertionFailure("static member authClient not set!")
      return self.resolveRequest(error: URLError(.unknown))
    }

    guard let request = (self.request as NSURLRequest).mutableCopy() as? NSMutableURLRequest else {
      return self.resolveRequest(error: URLError(.unknown))
    }

    self.addHeaders(request: request)

    do {
      let (data, response) = try await AuthURLProtocol.requestSession.data(for: request as URLRequest)

      guard !self.isAuthError(data: data) else {
        if self.isRetry {
          // Refresh didn't cure the auth error: clear the session, then
          // deliver the error response so the awaiting caller fails cleanly
          // instead of hanging until the session timeout.
          print("request failed again after refreshing... clearing session")
          await authClient.signout()
          return self.resolveRequest(data: data, response: response)
        }

        print("refreshing session")
        self.isRetry = true
        do {
          let refreshed = try await authClient.refresh()
          if refreshed == false {
            print("failed to refresh")
          }
        } catch {
          // A thrown refresh is TRANSIENT (identity host unreachable) — the
          // server never judged the refresh token. Retrying with the same
          // expired token would hit UNAUTHENTICATED again and, with isRetry
          // set, escalate to signout: a network blip must fail this request,
          // not end the session. Definitive rejections return false and fall
          // through to the retry, whose UNAUTHENTICATED response signs out.
          print("refresh failed transiently, not retrying")
          return self.resolveRequest(error: error)
        }

        return await self.makeRequest()
      }

      // request succeeded
      self.isRetry = false
      return self.resolveRequest(
        data: data,
        response: response
      )
    } catch {
      print("request failed for some reason")
      return self.resolveRequest(error: error)
    }
  }
}
