import Analytics
import AppCore
import Combine
import Discover
import Haptics
import MediaPlayers
import Models
import SwiftUI
import UIKit

/// The Discover feed: one full-screen post per page, paged vertically.
///
/// Data flow: `DiscoverFeedViewModel.posts` → a diffable snapshot of post ids
/// → `PostCell`s. The controller reports the settled page back to the model
/// (`didShow(index:)`, which fetches the next page and warms media) and up to
/// DiscoverView (`displayedPost`, which stages the song and artist pages).
final class DiscoverViewController: UIViewController {
  enum Section: Hashable {
    case posts
  }

  /// Ids, not posts: a diffable data source needs stable, unique
  /// identifiers, and a post is identified by its id. The trailing `.loading`
  /// slot shows while another page may come.
  enum Item: Hashable {
    case post(UUID)
    case loading
  }

  typealias DataSource = UICollectionViewDiffableDataSource<Section, Item>
  typealias Snapshot = NSDiffableDataSourceSnapshot<Section, Item>

  private let feed: DiscoverFeedViewModel
  private let onOpenSong: @MainActor (FeedPost) async -> Void
  private let onOpenArtist: @MainActor (FeedPost) -> Void
  @Binding private var displayedPost: FeedPost?

  private var dataSource: DataSource!
  private var collectionView: UICollectionView!
  private var cancellables = Set<AnyCancellable>()

  /// Posts by id, rebuilt with each snapshot. The cell provider reads this,
  /// so a cell always draws the post the snapshot named.
  private var postsByID: [UUID: FeedPost] = [:]
  private var isAppearing = false

  /// Set while something covers the feed, such as search.
  var isPaused = false {
    didSet {
      guard isPaused != oldValue else { return }
      if isPaused {
        for cell in collectionView?.visibleCells ?? [] { (cell as? PostCell)?.pause() }
      } else {
        playSettledCell()
      }
    }
  }
  private var settledPage = 0
  private var impressedPostID: UUID?

  private var pageHeight: CGFloat {
    max(collectionView?.bounds.height ?? 0, 1)
  }

  init(
    feed: DiscoverFeedViewModel,
    displayedPost: Binding<FeedPost?>,
    onOpenSong: @escaping @MainActor (FeedPost) async -> Void,
    onOpenArtist: @escaping @MainActor (FeedPost) -> Void
  ) {
    self.feed = feed
    self._displayedPost = displayedPost
    self.onOpenSong = onOpenSong
    self.onOpenArtist = onOpenArtist
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func loadView() {
    // One item per page, each the full height of the collection view.
    let size = NSCollectionLayoutSize(widthDimension: .fractionalWidth(1), heightDimension: .fractionalHeight(1))
    let item = NSCollectionLayoutItem(layoutSize: size)
    let group = NSCollectionLayoutGroup.vertical(layoutSize: size, subitems: [item])
    let layout = UICollectionViewCompositionalLayout(section: NSCollectionLayoutSection(group: group))

    collectionView = UICollectionView(frame: .zero, collectionViewLayout: layout)
    collectionView.contentInsetAdjustmentBehavior = .never
    collectionView.isPagingEnabled = true
    collectionView.alwaysBounceVertical = true
    collectionView.showsVerticalScrollIndicator = false
    collectionView.backgroundColor = .black
    collectionView.insetsLayoutMarginsFromSafeArea = false
    collectionView.delegate = self
    collectionView.register(PostCell.self, forCellWithReuseIdentifier: "PostCell")

    let refreshControl = UIRefreshControl()
    refreshControl.tintColor = .white
    refreshControl.addTarget(self, action: #selector(handleRefresh), for: .valueChanged)
    collectionView.refreshControl = refreshControl

    view = collectionView
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    configureDataSource()

    feed.$posts
      .receive(on: RunLoop.main)
      .sink { [weak self] posts in self?.apply(posts) }
      .store(in: &cancellables)

    // A failed page turns the loading slot into a retry button, and a retry
    // turns it back. Redraw just that slot.
    feed.$nextPageFailed
      .removeDuplicates()
      .receive(on: RunLoop.main)
      .sink { [weak self] _ in self?.reconfigureLoadingSlot() }
      .store(in: &cancellables)
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    isAppearing = true
    playSettledCell()
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    isAppearing = false
    for cell in collectionView.visibleCells {
      (cell as? PostCell)?.pause()
    }
  }

  @objc private func handleRefresh(_ refreshControl: UIRefreshControl) {
    Task {
      await feed.refresh()
      refreshControl.endRefreshing()
    }
  }

  // MARK: - Snapshot

  private func configureDataSource() {
    // weak: the controller owns the data source, which owns this closure.
    dataSource = DataSource(collectionView: collectionView) { [weak self] collectionView, indexPath, item in
      let cell = collectionView.dequeueReusableCell(withReuseIdentifier: "PostCell", for: indexPath)
      guard let self, let cell = cell as? PostCell else { return cell }

      switch item {
      case .loading:
        cell.showLoading(failed: self.feed.nextPageFailed) { [weak self] in
          guard let self else { return }
          Task { await self.feed.retryNextPage() }
        }
      case let .post(id):
        guard let post = self.postsByID[id] else {
          cell.showLoading()
          break
        }
        let player: VideoPlayer? = {
          if case let .video(video) = post.media {
            return VideoPlayerCache.shared.getPlayer(forItem: video)
          }
          return nil
        }()
        cell.update(
          post: post,
          player: player,
          onOpenSong: { [weak self] in await self?.onOpenSong(post) },
          onOpenArtist: { [weak self] in self?.onOpenArtist(post) }
        )
      }
      return cell
    }
  }

  private func apply(_ posts: [FeedPost]) {
    let current = dataSource.snapshot().itemIdentifiers.compactMap { item -> UUID? in
      if case let .post(id) = item { return id }
      return nil
    }
    let incoming = posts.map(\.id)
    // A refresh is a new shuffle: anything but an append starts from the top.
    let isAppend = incoming.starts(with: current)

    let previous = postsByID
    postsByID = Dictionary(posts.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })

    var snapshot = Snapshot()
    snapshot.appendSections([.posts])
    snapshot.appendItems(incoming.map(Item.post), toSection: .posts)
    if feed.hasMore, !posts.isEmpty {
      snapshot.appendItems([.loading], toSection: .posts)
    }

    if !isAppend {
      for cell in collectionView.visibleCells { (cell as? PostCell)?.pause() }
      // A post in both shuffles keeps its item id, so the diff would leave
      // its cell drawing the old copy with the old tap targets. Rebuild it
      // from the new one. An append never changes an existing post.
      let currentSet = Set(current)
      let retained = incoming.filter { currentSet.contains($0) }.map(Item.post)
      if !retained.isEmpty { snapshot.reconfigureItems(retained) }
    } else {
      // Same ids, new content: a purchase marks a song's cards owned. The
      // diff sees no change, so rebuild exactly the cards whose song
      // entitlement moved, and their tags redraw.
      let changed = incoming.filter { id in
        guard let old = previous[id], let new = postsByID[id] else { return false }
        return old.song.userHasEntitlement != new.song.userHasEntitlement
      }
      if !changed.isEmpty { snapshot.reconfigureItems(changed.map(Item.post)) }
    }

    dataSource.apply(snapshot, animatingDifferences: false) { [weak self] in
      guard let self else { return }
      if !isAppend, !posts.isEmpty {
        self.collectionView.setContentOffset(.zero, animated: false)
      }
      // An append can put a post where the loading slot was, under the
      // fan's finger. The diff inserts it as a new cell; settling again
      // stages it and starts its video.
      self.pageDidSettle()
    }
  }

  private func reconfigureLoadingSlot() {
    var snapshot = dataSource.snapshot()
    guard snapshot.itemIdentifiers.contains(.loading) else { return }
    snapshot.reconfigureItems([.loading])
    dataSource.apply(snapshot, animatingDifferences: false)
  }

  // MARK: - The settled page

  private func currentPage() -> Int {
    Int((collectionView.contentOffset.y / pageHeight).rounded())
  }

  /// Runs whenever the visible page may have changed: a scroll settled, or a
  /// snapshot changed what a page holds.
  private func pageDidSettle() {
    let page = currentPage()
    settledPage = page

    var post: FeedPost?
    if case let .post(id)? = dataSource.itemIdentifier(for: IndexPath(item: page, section: 0)) {
      post = postsByID[id]
    }

    if displayedPost != post {
      displayedPost = post
    }

    feed.didShow(index: page)
    playSettledCell()

    if let post, isAppearing, impressedPostID != post.id {
      impressedPostID = post.id
      Analytics.capture(.feedPostImpression, [
        "post_id": post.id.uuidString,
        "artist_id": post.artist.id.uuidString,
        "song_id": post.song.id.uuidString,
        "position": page,
        "tag": FeedLabels.tag(for: post).name,
      ])
    }
  }

  /// Only the settled page's video plays. Neighbours that peek in during a
  /// scroll stay paused, so two soundtracks never overlap.
  private func playSettledCell() {
    guard isAppearing, !isPaused else { return }
    for indexPath in collectionView.indexPathsForVisibleItems {
      guard let cell = collectionView.cellForItem(at: indexPath) as? PostCell else { continue }
      if indexPath.item == settledPage { cell.play() } else { cell.pause() }
    }
  }
}

extension DiscoverViewController: UICollectionViewDelegate {
  func scrollViewWillEndDragging(
    _ scrollView: UIScrollView,
    withVelocity velocity: CGPoint,
    targetContentOffset: UnsafeMutablePointer<CGPoint>
  ) {
    Haptics.shared.tick(intensity: 0.93, sharpness: 0.75)
  }

  func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) {
    pageDidSettle()
  }

  func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
    if !decelerate { pageDidSettle() }
  }

  func collectionView(
    _ collectionView: UICollectionView,
    didEndDisplaying cell: UICollectionViewCell,
    forItemAt indexPath: IndexPath
  ) {
    (cell as? PostCell)?.pause()
  }
}
