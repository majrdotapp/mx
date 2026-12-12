import CoreData
import Foundation

public extension FeedLastSeen {
  @nonobjc class func fetchRequest() -> NSFetchRequest<FeedLastSeen> {
    return NSFetchRequest<FeedLastSeen>(entityName: "FeedLastSeen")
  }

  @NSManaged var artistID: UUID?
  @NSManaged var lastSeen: Date?
}
