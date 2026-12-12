import AppCore
import Haptics
import Kingfisher
import Models
import SwiftUI
import UIKit

public class GalleryViewController: UIViewController {
  // How many copies of the post list back the infinite-scroll illusion.
  // Sized to the content: a fixed 100 multiplied a 500-post gallery into
  // 50,000 index paths of layout and prefetch bookkeeping. ~300 total items
  // is far more than anyone flicks through in one sitting, and the floor of
  // 3 keeps a middle copy with a full copy on either side. Every consumer
  // (numberOfItems, scrollToMiddle, postIndex) derives from the same posts
  // array, so the count stays consistent within a reload.
  var loopCount: Int {
    max(3, 300 / max(posts.count, 1))
  }

  var collectionView: UICollectionView?
  var isAppearing = false

  var posts: [Post] = [] {
    didSet {
      // Outstanding prefetch bookkeeping refers to the old array's rows —
      // UIKit's cancel callbacks for the old snapshot would resolve against
      // the new one and hit the wrong post, and a same-id post whose media
      // URL changed would keep a record for the old media. Settle the old
      // generation's books on any value change; the equality guard only
      // filters SwiftUI's reassignment of an identical array every update
      // cycle.
      if oldValue != posts {
        clearPrefetchRecords()
      }
    }
  }

  deinit {
    // Records reference demand counts in the shared VideoPlayerCache; a
    // dismissal with prefetched-but-undisplayed rows must settle them or the
    // singleton carries stale counts forever.
    clearPrefetchRecords()
  }

  // What each index path actually requested, captured at prefetch time so a
  // later cancel settles exactly that request — never a lookup against a
  // posts array that may have changed, and never a shared URL another index
  // path still wants. The image side carries the generation it incremented,
  // so a record can only ever settle its own prefetcher — never a newer one
  // installed for the same URL after the original completed or was
  // cancelled. Every record is consumed exactly once: by cancel, by display,
  // or by a posts refresh. Main-thread only.
  private struct PrefetchRecord {
    let image: (url: URL, generation: Int)?
    let video: MXVideo?
  }

  private var prefetchRecords: [IndexPath: PrefetchRecord] = [:]

  // One prefetcher per URL, demand-counted: the looped layout maps several
  // index paths to one post, so a cancel for one must not stop a download
  // another still wants. Completed prefetches remove themselves, so this only
  // holds in-flight work. The generation stamp keeps a superseded
  // prefetcher's async completion from removing an entry a re-request
  // installed after it was cancelled.
  private var imagePrefetchers: [URL: (demand: Int, generation: Int, prefetcher: ImagePrefetcher)] = [:]
  private var imagePrefetchGeneration = 0

  func prefetchImage(at url: URL) -> Int {
    if var entry = imagePrefetchers[url] {
      entry.demand += 1
      imagePrefetchers[url] = entry
      return entry.generation
    }
    imagePrefetchGeneration += 1
    let generation = imagePrefetchGeneration
    let prefetcher = ImagePrefetcher(urls: [url]) { [weak self] _, _, _ in
      guard let self, self.imagePrefetchers[url]?.generation == generation else { return }
      self.imagePrefetchers[url] = nil
    }
    imagePrefetchers[url] = (demand: 1, generation: generation, prefetcher: prefetcher)
    prefetcher.start()
    return generation
  }

  func cancelImagePrefetch(at url: URL, generation: Int) {
    // Settle only the prefetcher this record incremented — after it completed
    // or was superseded, the record's obligation is already discharged and a
    // newer generation's books must not be touched.
    guard var entry = imagePrefetchers[url], entry.generation == generation else { return }
    entry.demand -= 1
    if entry.demand <= 0 {
      imagePrefetchers[url] = nil
      entry.prefetcher.stop()
    } else {
      imagePrefetchers[url] = entry
    }
  }

  // The prefetch was fulfilled — the cell reached display. Retire the demand
  // without dropping the warm entry the cell is consuming. UIKit never sends
  // a cancel for displayed items, so this is what keeps the books balanced.
  func consumePrefetchRecord(at indexPath: IndexPath) {
    guard let record = prefetchRecords.removeValue(forKey: indexPath) else { return }
    if let image = record.image { cancelImagePrefetch(at: image.url, generation: image.generation) }
    if let video = record.video { VideoPlayerCache.shared.retireDemand(forItem: video) }
  }

  func clearPrefetchRecords() {
    for record in prefetchRecords.values {
      if let image = record.image { cancelImagePrefetch(at: image.url, generation: image.generation) }
      if let video = record.video { VideoPlayerCache.shared.cancelPrefetch(forItem: video) }
    }
    prefetchRecords.removeAll()
  }

  func scrollToPost(withID id: UUID) -> Int? {
    let index = posts.firstIndex(where: { $0.id == id })
    if let index = index {
      scrollToMiddle(atIndex: index)
    }
    return index
  }

  func scrollToMiddle(atIndex index: Int) {
    guard posts.count > 0 else {
      return
    }

    // (loopCount / 2) * posts.count is a whole number of copies, so the
    // target lands on `index` within the middle copy. The old spelling,
    // loopCount * posts.count / 2, drifts mid-copy whenever loopCount is odd
    // (75 copies of 4 posts → offset 150 → shows post index+2, not index).
    let middleIndex = index + (loopCount / 2) * posts.count
    DispatchQueue.main.async {
      self.collectionView?.scrollToItem(
        at: IndexPath(item: middleIndex, section: 0),
        at: .centeredVertically, animated: false
      )
    }
  }

  override public func viewDidLoad() {
    super.viewDidLoad()

    let layout = UICollectionViewFlowLayout()
    layout.scrollDirection = .vertical
    layout.itemSize = CGSize(width: view.frame.width, height: view.frame.height)
    layout.sectionInset = UIEdgeInsets(top: 0, left: 0, bottom: 0, right: 0)
    layout.minimumInteritemSpacing = 0
    layout.minimumLineSpacing = 0
    layout.headerReferenceSize = .zero

    collectionView = UICollectionView(
      frame: .zero, collectionViewLayout: layout
    )

    collectionView?.register(VideoCell.self, forCellWithReuseIdentifier: "VideoCell")
    collectionView?.register(ImageCell.self, forCellWithReuseIdentifier: "ImageCell")

    collectionView?.dataSource = self
    collectionView?.delegate = self
    collectionView?.prefetchDataSource = self

    collectionView?.isPagingEnabled = true
    collectionView?.alwaysBounceVertical = true
    collectionView?.showsVerticalScrollIndicator = false
    collectionView?.showsHorizontalScrollIndicator = false
    collectionView?.backgroundColor = .black
    collectionView?.insetsLayoutMarginsFromSafeArea = false

    collectionView?.contentInsetAdjustmentBehavior = .never

    view = collectionView
  }

  override public func viewDidAppear(_ animated: Bool) {
    print("GalleryViewController viewDidAppear")
    isAppearing = true

    guard posts.count > 0 else {
      return
    }
    // play the active post if it is a video
    let idx =
      Int((collectionView?.contentOffset.y ?? 0) / UIScreen.main.bounds.height) % posts.count

    if let post = posts[safe: idx],
       let video = post.video
    {
      print("GalleryViewController playing \(idx)")
      if let player = VideoPlayerCache.shared.getPlayer(forItem: video) {
        player.play()
      }
    }
  }

  override public func viewDidDisappear(_ animated: Bool) {
    print("GalleryViewController viewDidDisappear")
    isAppearing = false

    guard posts.count > 0 else {
      return
    }

    // pause the active post if it is a video
    let idx =
      Int((collectionView?.contentOffset.y ?? 0) / UIScreen.main.bounds.height) % posts.count
    print("GalleryViewController pausing \(idx)")
    if let post = posts[safe: idx],
       let video = post.video
    {
      if let player = VideoPlayerCache.shared.getPlayer(forItem: video) {
        player.pause()
      }
    }
  }
}

extension GalleryViewController: UICollectionViewDataSource {
  func postIndex(from indexPath: IndexPath) -> Int {
    guard posts.count > 0 else {
      return -1
    }

    return indexPath.row % posts.count
  }

  public func collectionView(
    _ collectionView: UICollectionView,
    numberOfItemsInSection section: Int
  ) -> Int {
    return posts.count * loopCount
  }

  public func collectionView(
    _ collectionView: UICollectionView,
    cellForItemAt indexPath: IndexPath
  ) -> UICollectionViewCell {
    let idx = postIndex(from: indexPath)

    let post = posts[idx]

    if let video = post.video {
      guard
        let videoCell = collectionView.dequeueReusableCell(
          withReuseIdentifier: "VideoCell", for: indexPath
        ) as? VideoCell
      else {
        return UICollectionViewCell()
      }
      videoCell.player = VideoPlayerCache.shared.getPlayer(forItem: video)
      videoCell.post = post

      return videoCell
    } else if post.image != nil {
      guard
        let imageCell = collectionView.dequeueReusableCell(
          withReuseIdentifier: "ImageCell", for: indexPath
        ) as? ImageCell
      else {
        return UICollectionViewCell()
      }

      imageCell.post = post

      return imageCell
    }

    return UICollectionViewCell()
  }
}

extension GalleryViewController: UICollectionViewDelegate {
  public func scrollViewWillEndDragging(
    _ scrollView: UIScrollView, withVelocity velocity: CGPoint,
    targetContentOffset: UnsafeMutablePointer<CGPoint>
  ) {
    Haptics.shared.tick(intensity: 0.93, sharpness: 0.75)
  }

  public func collectionView(
    _ collectionView: UICollectionView,
    willDisplay cell: UICollectionViewCell,
    forItemAt indexPath: IndexPath
  ) {
    consumePrefetchRecord(at: indexPath)

    let idx = postIndex(from: indexPath)
    print("GalleryViewController willDisplay forItemAt \(idx)")
    guard let videoCell = cell as? VideoCell else {
      return
    }

    // only play the video if the gallery view is on the screen
    if isAppearing {
      videoCell.player?.play()
    }
  }

  public func collectionView(
    _ collectionView: UICollectionView, didEndDisplaying cell: UICollectionViewCell,
    forItemAt indexPath: IndexPath
  ) {
    let idx = postIndex(from: indexPath)
    print("GalleryViewController didEndDisplaying forItemAt \(idx)")

    guard let videoCell = cell as? VideoCell,
          let departingPlayer = videoCell.player
    else {
      return
    }

    // The looped queue shows each post at many index paths, and duplicates share
    // one cached player per URL. Only pause when no visible cell still uses it.
    let visiblePlayers = collectionView.visibleCells.compactMap { ($0 as? VideoCell)?.player }
    if !visiblePlayers.contains(where: { $0 === departingPlayer }) {
      departingPlayer.pause()
    }
  }
}

extension GalleryViewController: UICollectionViewDataSourcePrefetching {
  // Untracked warm-up for GalleryView's page-change calls: no cancel ever
  // follows these, so they carry no demand and no records — the caches
  // reclaim them by eviction alone.
  func prefetch(itemsAtIndices indices: [Int]) {
    guard posts.count > 0 else {
      return
    }

    let prefetchItems =
      indices
        .compactMap { posts[safe: $0] }

    print("GalleryViewController prefetchItemsAt \(indices))")

    ImagePrefetcher(urls: prefetchItems.compactMap { $0.image?.url }).start()

    // Warm the asset only — building a player here churns the shared player
    // LRU and eagerly buffers 6s of video per offscreen post.
    prefetchItems
      .compactMap { $0.video }
      .forEach { VideoPlayerCache.shared.prefetchAsset(forItem: $0) }
  }

  public func collectionView(_ collectionView: UICollectionView, prefetchItemsAt indexPaths: [IndexPath]) {
    for indexPath in indexPaths {
      guard prefetchRecords[indexPath] == nil,
            let post = posts[safe: postIndex(from: indexPath)]
      else { continue }

      var image: (url: URL, generation: Int)?
      if let url = post.image?.url {
        image = (url, prefetchImage(at: url))
      }
      if let video = post.video {
        // Warm the asset only — building a player here churns the shared
        // player LRU and eagerly buffers 6s of video per offscreen post.
        VideoPlayerCache.shared.demandPrefetch(forItem: video)
      }
      prefetchRecords[indexPath] = PrefetchRecord(image: image, video: post.video)
    }
  }

  public func collectionView(
    _ collectionView: UICollectionView, cancelPrefetchingForItemsAt indexPaths: [IndexPath]
  ) {
    for indexPath in indexPaths {
      guard let record = prefetchRecords.removeValue(forKey: indexPath) else { continue }
      if let image = record.image { cancelImagePrefetch(at: image.url, generation: image.generation) }
      if let video = record.video { VideoPlayerCache.shared.cancelPrefetch(forItem: video) }
    }
  }
}
