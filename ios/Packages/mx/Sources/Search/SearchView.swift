import AppCore
import Configuration
import GraphQLClient
import Models
import Helpers
import SwiftUI

public struct SearchView: View {
  @ObservedObject private var appData = AppDataManager.shared
  @Binding public var searchText: String
  @Binding public var isFetching: Bool
  @State public var results: [SearchResult] = []
  @State private var searchTask: Task<Void, Never>?
  public var recentSearches: [String] = Defaults[\.searchQueries]
  public var onClose: () -> Void
  public var onSelect: (UUID, UUID?) -> Void
  public var pinnedArtists: [Artist] = []

  public func saveSearch(query: String) {
    Defaults[\.searchQueries] = [query] + Defaults[\.searchQueries].filter { $0 != query }.prefix(4)
  }

  public func fetchSearchResults(text: String) async throws -> [SearchResult] {
    let endpoint = URL(string: "\(Configuration.apiBaseURL)/graphql")!
    // Use a shorter timeout for search so UI doesn’t hang on long retries
    let request = URLRequest(url: endpoint, timeoutInterval: 8.0)
    let query = SearchResult.search(query: text)

    let response = try await GraphQLClient.shared.query(query, as: "search", request: request)
    return response.data
  }

  @MainActor
  public func loadSearchResults(text: String) {
    searchTask?.cancel()

    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    searchTask = Task {
      if trimmed.isEmpty {
        print("Search load: empty query, clearing results")
        await MainActor.run {
          isFetching = false
          results = []
        }
        return
      }

      // Debounce keystrokes to avoid excessive requests and races
      try? await Task.sleep(nanoseconds: 250_000_000)
      if Task.isCancelled { return }

      await MainActor.run {
        isFetching = true
      }

      do {
        print("Search load: starting query for \"\(trimmed)\"")
        let start = Date()
        let newResults = try await fetchSearchResults(text: trimmed)
        if Task.isCancelled { return }

        await MainActor.run {
          withAnimation {
            results = newResults
          }
          isFetching = false
        }
        let elapsed = Date().timeIntervalSince(start)
        print("Search query succeeded: \"\(trimmed)\" (\(newResults.count) results) in \(String(format: "%.2f", elapsed))s")
      } catch {
        if Task.isCancelled { return }
        await MainActor.run {
          results = []
          isFetching = false
        }
        print("Search query failed: \"\(trimmed)\" error: \(error)")
      }
    }
  }

  public init(searchText: Binding<String>, isFetching: Binding<Bool>, onClose: @escaping () -> Void = {}, onSelect: @escaping (UUID, UUID?) -> Void = { _, _ in }) {
    self._searchText = searchText
    self._isFetching = isFetching
    self.onClose = onClose
    self.onSelect = onSelect

    self.pinnedArtists = appData.artists.filter { appData.isFollowing(artist: $0) }
  }

  public var body: some View {
    VStack {
      List {
        if !pinnedArtists.isEmpty {
          Section(header: Text("Pinned")) {
            ForEach(pinnedArtists) { artist in
              Button(action: {
                onClose()
                saveSearch(query: searchText)
                onSelect(artist.id, nil)
              }) {
                SearchRow(title: artist.name, subtitle: nil, kind: "ARTIST")
              }
              .animation(.easeOut, value: results)
            }
          }
          .headerProminence(.increased)
        }

        Section(
          header: Text("Top Results"),
          footer: Text(results.isEmpty && !isFetching ? "No results" : "").font(.caption).foregroundColor(.secondary)
        ) {
          ForEach(results, id: \.self) { result in
            Button(action: {
              onClose()
              saveSearch(query: searchText)
              onSelect(result.artistID, result.songID)
            }) {
              SearchRow(title: result.songTitle, subtitle: result.artistName, kind: "PROJECT")
            }
            .animation(.easeOut, value: results)
          }
        }
        .headerProminence(.increased)

        if !recentSearches.isEmpty {
          Section(header: Text("Recent searches")) {
            ForEach(recentSearches, id: \.self) { recentSearch in
              Button(action: {
                searchText = recentSearch
              }) {
                HStack {
                  Text(recentSearch)
                  Spacer()
                }
              }
            }
          }
        }
      }
      .scrollDismissesKeyboard(.immediately)
      .padding(0)
      .listStyle(.plain)

      Spacer()
    }
    .animation(.easeIn, value: searchText)
    .transition(.move(edge: .bottom))
    .onChange(of: searchText) { newValue in
      print("Search onChange: \"\(newValue)\"")
      loadSearchResults(text: newValue)
    }
    .onAppear {
      print("SearchView onAppear with initial text: \"\(searchText)\"")
      if !searchText.isEmpty {
        loadSearchResults(text: searchText)
      }
    }
  }
}

/// One result: what it is called, whose it is, and a mono kind label so an
/// artist and a project read apart at a glance.
private struct SearchRow: View {
  let title: String
  let subtitle: String?
  let kind: String

  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 2) {
        Text(title)
          .lineLimit(1)
        if let subtitle {
          Text(subtitle)
            .font(.subheadline)
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
      }
      Spacer()
      Text(kind)
        .font(.mono(10, relativeTo: .caption2))
        .tracking(1)
        .foregroundStyle(.secondary)
      Image(systemName: "arrow.up.right")
        .font(.footnote)
        .foregroundStyle(.secondary)
    }
    .accessibilityElement(children: .combine)
  }
}
