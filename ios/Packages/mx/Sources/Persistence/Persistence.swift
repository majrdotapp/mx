import CoreData

open class PersistentContainer: NSPersistentContainer, @unchecked Sendable {}

public class PersistenceController: ObservableObject {
  public static let shared = PersistenceController()

  let modelName = "majr"
  let modelExtension = "momd"
//  static var preview: PersistenceController = {
//    let result = PersistenceController(inMemory: true)
//    let viewContext = result.container.viewContext
//    for _ in 0 ..< 10 {
//      let newItem = Item(context: viewContext)
//      newItem.timestamp = Date()
//    }
//    do {
//      try viewContext.save()
//    } catch {
//      // Replace this implementation with code to handle the error appropriately.
//      // fatalError() causes the application to generate a crash log and terminate. You should not use this function in a shipping application, although it may be useful during development.
//      let nsError = error as NSError
//      fatalError("Unresolved error \(nsError), \(nsError.userInfo)")
//    }
//    return result
//  }()

  public let container: PersistentContainer

  public init(inMemory: Bool = false) {
    if inMemory {
      container = PersistentContainer(name: modelName)
      container.persistentStoreDescriptions.first!.url = URL(fileURLWithPath: "/dev/null")
    } else {
      let modelURL = Bundle.module.url(forResource: modelName, withExtension: modelExtension)!
      let managedObjectModel = NSManagedObjectModel(contentsOf: modelURL)!
      container = PersistentContainer(name: modelName, managedObjectModel: managedObjectModel)
    }

    container.loadPersistentStores { _, error in
      if let error = error {
        print("Core Data failed to load: \(error.localizedDescription)")
      }
    }

    container.viewContext.automaticallyMergesChangesFromParent = true
    container.viewContext.mergePolicy = NSMergePolicy.mergeByPropertyObjectTrump
  }

  /// Deletes every FeedLastSeen row. Runs on sign-out so the next account on
  /// this device starts with its own What's New read state instead of
  /// inheriting the previous account's.
  public func deleteAllFeedLastSeen() {
    let context = container.viewContext
    context.perform {
      let fetch = NSFetchRequest<NSFetchRequestResult>(entityName: "FeedLastSeen")
      let request = NSBatchDeleteRequest(fetchRequest: fetch)
      request.resultType = .resultTypeObjectIDs
      do {
        let result = try context.execute(request) as? NSBatchDeleteResult
        let ids = (result?.result as? [NSManagedObjectID]) ?? []
        // Batch deletes bypass the context; merge the deletions in so any
        // live @FetchRequest drops the rows without a relaunch.
        NSManagedObjectContext.mergeChanges(
          fromRemoteContextSave: [NSDeletedObjectsKey: ids],
          into: [context]
        )
      } catch {
        print("Failed to delete FeedLastSeen rows: \(error.localizedDescription)")
      }
    }
  }
}
