import AppCore
import Models
import NavigationStack
import Persistence
import Purchasing
import Routing
import SwiftUI

struct RootView: View {
  @ObservedObject private var appData = AppDataManager.shared
  @ObservedObject var routing = Routing.shared

  @Environment(\.scenePhase) var scenePhase
  @ObservedObject private var store = Store.shared

  let persistenceController = PersistenceController.shared

  var body: some View {
    VersionCheck {
      AuthWrapperView {
        AuthorizationRequestView {
          Education {
            LoadingView(
              appData: appData
            ) { _ in
              DiscoverView()
                .ignoresSafeArea()
                .environmentObject(store)
                .environmentObject(appData)
            }
          }
        }
      }
    }.environment(\.managedObjectContext, persistenceController.container.viewContext)
  }
}
