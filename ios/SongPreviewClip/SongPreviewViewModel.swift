import AppCore
import Combine
import GraphQLClient
import Kingfisher
import MediaPlayers
import Models
import SwiftUI

@MainActor
class SongPreviewViewModel: ObservableObject {
  @Published var artist: Artist?
  @Published var song: Song?
  @Published var isLoading: Bool = true
  // Set the moment a real invocation starts a fetch. The no-invocation
  // fallback in the App must not fire over a slow but genuine fetch.
  private(set) var didStartFetch = false
  @Published var player: AudioPlayer? = nil
  @Published var isShowingSKOverlay = false
  @Published var isPlaying: Bool = false

  var playerCache: VideoPlayerCache
  private var cancelBag = Set<AnyCancellable>()

  func setupAudioPlayer() {
    guard let audioURL = song?.tracks.first?.audio?.url else { return }
    player = .init(url: audioURL)
    player?.limitToPreview()

    player?
      .$isPlaying.assign(to: \.isPlaying, on: self)
      .store(in: &cancelBag)
  }

  var lastUpdated: String {
    if let song = song {
      return (song.updatedAt ?? song.releasedAt ?? song.createdAt).formatted(with: "MMM d yyyy 'at' h:mm a")
    } else {
      return ""
    }
  }

  let artistRepository: ArtistRepository
  let songRepository: SongRepository

  init(artistRepository: ArtistRepository, songRepository: SongRepository, playerCache: VideoPlayerCache) {
    self.artistRepository = artistRepository
    self.songRepository = songRepository
    self.playerCache = playerCache
  }

  func fetch(artistSlug: String? = nil, songSlug: String? = nil) async {
    print("fetch \(artistSlug) \(songSlug)")
    didStartFetch = true
    artist = await artistRepository.getArtist(slug: artistSlug, withSong: songSlug, limit: 1)

    if let artist = artist,
       let song = artist.songs.first
    {
      self.song = song
    }

    isLoading = false

    Task {
      setupAudioPlayer()
      await prefetchImages()
      await prefetchVideos()
    }
  }

  func prefetchImages() async {
    if let posts = song?.posts {
      let urls: [URL] = Array(
        posts
          .filter { $0.image?.url != nil }
          .map { $0.image!.url! }
          .prefix(4) // no need to fetch them all... we'll load gradually in PostView init
      )

      let prefetcher = ImagePrefetcher(urls: urls) { _, _, completedResources in
        print("These resources are prefetched: \(completedResources)")
      }

      prefetcher.start()
    }
  }

  func prefetchVideos() async {
    if let posts = song?.posts {
      // Warm the asset only — building a player here churns the shared player
      // LRU and eagerly buffers 6s of video per offscreen post.
      posts
        .compactMap { $0.video }
        .prefix(4)
        .forEach { playerCache.prefetchAsset(forItem: $0) }
    }
  }

  func play() {
    player?.play()
  }

  func pause() {
    player?.pause()
  }
}
