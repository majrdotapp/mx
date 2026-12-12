import Foundation
import Kingfisher

/// One-time Kingfisher cache limits, called from each process entry point
/// (app and App Clip) before the first image loads. Kingfisher's defaults
/// are unbounded where it hurts: the memory cache sizes itself to 25% of
/// physical RAM and the disk cache has no size limit at all, so a season of
/// feed scrolling accumulates every full-resolution cover ever downloaded.
public enum ImageCacheConfiguration {
  public static func configure() {
    // Enough for a couple dozen screen-sized covers. Beyond that, LRU
    // eviction is cheaper than riding memory warnings.
    ImageCache.default.memoryStorage.config.totalCostLimit = 128 * 1024 * 1024
    // The disk cache stays useful across launches but can no longer grow
    // without bound. The default 7-day expiry is kept.
    ImageCache.default.diskStorage.config.sizeLimit = 500 * 1024 * 1024
  }
}
