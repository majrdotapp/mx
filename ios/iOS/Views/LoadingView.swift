import AppCore
import Foundation
import Models
import SwiftUI

struct LoadingView<Content: View>: View {
  @Environment(\.scenePhase) var scenePhase
  @ObservedObject var appData: AppDataManager
  let content: ([Artist]) -> Content

  init(appData: AppDataManager, @ViewBuilder content: @escaping ([Artist]) -> Content) {
    self.appData = appData
    self.content = content
  }

  var body: some View {
    Group {
      ZStack {
        switch appData.status {
        case .loaded:
//          if appData.currentArtist != nil && appData.currentSong != nil {
          content(appData.artists)
            .onChange(of: scenePhase) { newPhase in
              if newPhase == .active {
                Task {
                  await appData.refresh()
                }
              }
            }
            .environmentObject(appData)
//          } else {
//            Splash()
//          }
        case .failed:
          Offline(onRefresh: { await appData.refresh() })
        default:
          Splash()
        }
      }
    }
  }
}
