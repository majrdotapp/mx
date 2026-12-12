import AppTrackingTransparency
import Configuration
import Foundation
import SwiftUI

struct AuthorizationRequestView<Content: View>: View {
  let content: Content
  
  func askForPermissionToNotify() async {
    let settings = await UNUserNotificationCenter.current().notificationSettings()
  
    switch settings.authorizationStatus {
    case .authorized:
      print("Notifications: already authorized. Will not attempt to prompt.")
    case .denied:
      print("Notifications: previous request denied. Will not attempt to prompt.")
    default:
      let authOptions: UNAuthorizationOptions = [.alert, .badge, .sound]
      let status = try? await UNUserNotificationCenter.current().requestAuthorization(
        options: authOptions
      )
      print("Notifications: complete. new status: \(status ?? false)")
    }

    Task {
      await UIApplication.shared.registerForRemoteNotifications()
    }
  }
  
  func askForPermissionToTrack() async {
    var status = ATTrackingManager.trackingAuthorizationStatus
    
    switch status {
    case .authorized:
      print("ATT: tracking has already been authorized. Will not attempt to prompt.")
    case .denied:
      print("ATT: previous request to track denied. Will not attempt to prompt.")
    default:
      print("ATT: previous status: \(status). Requesting permission to track...")
      status = await ATTrackingManager.requestTrackingAuthorization()
      print("ATT: complete. new status: \(status)")
    }
    
    if let key = Configuration.singularSDKKey,
       let secret = Configuration.singularSDKSecret,
       let config = SingularConfig(
         apiKey: key,
         andSecret: secret
       )
    {
//      print("IDFV", UIDevice.current.identifierForVendor!.uuidString)
      print("Starting Singular")
      Singular.start(config)
    }
  }
  
  init(@ViewBuilder content: () -> Content) {
    self.content = content()
  }
  
  var body: some View {
    content
      .onAppear {
        print("AuthorizationRequestView: onAppear")
        Task {
          await askForPermissionToNotify()
          
          // wait a little bit before prompting for the next authorization
          // in testing, prompting in quick succession resulted in subsequent prompts
          // not displaying and failing silently
          try? await Task.sleep(nanoseconds: 500_000_000) // 0.5 second
          
          await askForPermissionToTrack()
        }
      }
  }
}
