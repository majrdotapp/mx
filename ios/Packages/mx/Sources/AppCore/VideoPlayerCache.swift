import AVFoundation
import Foundation
import LRUCache
import MediaPlayers
import Models
import SwiftUI

public class VideoPlayerCache: ObservableObject {
  public static let shared = VideoPlayerCache()
  let cache = LRUCache<String, VideoPlayer>(countLimit: 10)

  // Prefetch warms assets, not players: a player carries an AVQueuePlayer with
  // 6s of eager buffering, and creating one per offscreen post churns the
  // 10-entry player LRU shared with on-screen cells — eviction can deallocate
  // a player under a soon-visible cell. An asset only warms the connection and
  // container metadata, so it is cheap enough for a bigger, separate LRU.
  //
  // The load task rides inside the entry so the LRU's count limit bounds
  // in-flight work too: LRUCache has no eviction hook, but dropping the entry
  // runs deinit, which cancels the evicted asset's still-pending load.
  private final class PrefetchEntry {
    let asset: AVURLAsset
    private var loadTask: Task<Void, Never>?

    init(asset: AVURLAsset) {
      self.asset = asset
    }

    // Separate from init so the entry can be inserted into the cache BEFORE
    // the load starts — a load that fails instantly must find the entry it is
    // supposed to evict. The failure closure must not retain the entry (it
    // would keep deinit from ever cancelling an in-flight load).
    func beginLoad(onFailure: @escaping () -> Void) {
      loadTask = Task { [asset] in
        do {
          // isPlayable can load "successfully" as false (DRM, authorization,
          // unsupported container) — that asset is as unusable as a thrown
          // error, so both take the same eviction path and a later request
          // retries fresh.
          let (isPlayable, _) = try await asset.load(.isPlayable, .duration)
          guard isPlayable else {
            if !Task.isCancelled { onFailure() }
            return
          }
        } catch {
          // A cancelled load is not a failed asset — eviction or
          // cancelPrefetch already dropped the entry. A real failure leaves
          // the asset's property state permanently failed, and getPlayer
          // would reuse it — evict so the next request retries fresh.
          guard !Task.isCancelled else { return }
          onFailure()
        }
      }
    }

    deinit {
      loadTask?.cancel()
    }
  }

  private let assetCache = LRUCache<String, PrefetchEntry>(countLimit: 20)

  // LRUCache is thread-safe per operation, but warm/cancel/failure paths do
  // composite check-then-act sequences (guard-then-insert, check-identity-
  // then-remove) that race each other across threads — a failure callback on
  // a load executor could evict an entry the main thread just replaced.
  private let assetLock = NSLock()

  // Demand refcount per URL: Gallery's looped layout maps several index paths
  // to the same post, so a cancel for one index path must not drop an entry
  // another still-queued index path is waiting on. Controllers keep a record
  // per index path and consume it exactly once — on cancel, on display, or
  // when their model refreshes — so every increment here is balanced and the
  // dict never outlives the active prefetch window. Plain warm-ups
  // (prefetchAsset) never touch demand.
  private let demandLock = NSLock()
  private var prefetchDemand: [String: Int] = [:]

  public func setValue(value: VideoPlayer, forKey key: String) {
    print("VideoPlayerCache player added to cache. count: \(cache.count) | key:\(key)")
    return cache.setValue(value, forKey: key)
  }

  public func value(forKey key: String) -> VideoPlayer? {
    print("VideoPlayerCache player retrieved from cache. count: \(cache.count) | key:\(key)")
    return cache.value(forKey: key)
  }

  public func getPlayer(forItem item: MXVideo) -> VideoPlayer? {
    guard let url = item.url else { return nil }

    if let player = value(forKey: url.absoluteString) {
      return player
    }

    // Read-asset and cache-player happen under assetLock so the failure
    // callback can never evict the asset and scan for poisoned players in
    // between: any player built from a prefetched asset is either already
    // visible to that cleanup, or built on a fresh asset after it ran.
    assetLock.lock()
    defer { assetLock.unlock() }

    let asset = assetCache.value(forKey: url.absoluteString)?.asset ?? AVURLAsset(url: url)
    let player = VideoPlayer(asset: asset, contentMode: item.contentMode)
    setValue(value: player, forKey: url.absoluteString)

    return player
  }

  // Warm-only: no demand tracking. For fire-and-forget warm-ups
  // (AppDataManager, the App Clip, GalleryView's page-change warm) whose
  // entries are reclaimed by LRU eviction alone.
  public func prefetchAsset(forItem item: MXVideo) {
    guard let url = item.url else { return }
    warmAsset(forKey: url.absoluteString, url: url)
  }

  // Tracked prefetch for UICollectionViewDataSourcePrefetching: increments
  // demand for the URL, to be balanced by exactly one cancelPrefetch or
  // retireDemand from the controller's per-index-path record.
  public func demandPrefetch(forItem item: MXVideo) {
    guard let url = item.url else { return }
    let key = url.absoluteString

    demandLock.lock()
    prefetchDemand[key, default: 0] += 1
    demandLock.unlock()

    warmAsset(forKey: key, url: url)
  }

  private func warmAsset(forKey key: String, url: URL) {
    assetLock.lock()
    guard assetCache.value(forKey: key) == nil else {
      assetLock.unlock()
      return
    }

    let asset = AVURLAsset(url: url)
    let entry = PrefetchEntry(asset: asset)

    // Insert before the load starts: a load that fails instantly (unsupported
    // asset, cached HTTP error) must find the entry so its cleanup can evict
    // it rather than racing the insertion and leaving a poisoned asset cached.
    // The local strong reference keeps deinit from firing mid-setup; eviction
    // during this window still cancels the load once the reference drops.
    assetCache.setValue(entry, forKey: key)
    assetLock.unlock()

    entry.beginLoad { [weak self, weak entry] in
      guard let self, let entry else { return }
      // Evict only the entry this load belongs to — a fresh prefetch may
      // already have replaced it. Check and removal happen under the lock so
      // a concurrent cancel-and-reprefetch can't slip a fresh entry in
      // between them.
      self.assetLock.lock()
      if self.assetCache.value(forKey: key) === entry {
        self.assetCache.removeValue(forKey: key)
      }
      // A cell may have displayed mid-load: getPlayer built a player on this
      // same asset and cached it, and that player can never become playable
      // now. Drop it too (identity-checked, so a fresh player built on a
      // replacement asset is untouched). A displaying cell holds its own
      // reference, so removal only clears the cache slot.
      if let player = self.cache.value(forKey: key),
         player.playerItem?.asset === entry.asset {
        self.cache.removeValue(forKey: key)
      }
      self.assetLock.unlock()
    }
  }

  // The cell scrolled out of the prefetch window before it was displayed.
  // Only when the last outstanding request for the URL cancels does the entry
  // drop — deinit then cancels any still-pending load.
  public func cancelPrefetch(forItem item: MXVideo) {
    guard let url = item.url, decrementDemand(forKey: url.absoluteString) == 0 else { return }
    assetLock.lock()
    assetCache.removeValue(forKey: url.absoluteString)
    assetLock.unlock()
  }

  // The prefetch was fulfilled — the cell reached display and its player is
  // consuming the asset. Balance the books without dropping the warm entry;
  // LRU eviction reclaims it naturally.
  public func retireDemand(forItem item: MXVideo) {
    guard let url = item.url else { return }
    _ = decrementDemand(forKey: url.absoluteString)
  }

  private func decrementDemand(forKey key: String) -> Int {
    demandLock.lock()
    defer { demandLock.unlock() }
    let remaining = max(0, (prefetchDemand[key] ?? 0) - 1)
    if remaining == 0 {
      prefetchDemand.removeValue(forKey: key)
    } else {
      prefetchDemand[key] = remaining
    }
    return remaining
  }
}
