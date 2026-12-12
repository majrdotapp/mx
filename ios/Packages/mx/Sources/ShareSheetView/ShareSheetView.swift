import SwiftUI

public struct ShareSheetView: UIViewControllerRepresentable {
  public init(activityItems: [Any], callback: ShareSheetView.Callback? = nil, applicationActivities: [UIActivity]? = nil, excludedActivityTypes: [UIActivity.ActivityType]? = nil) {
    self.activityItems = activityItems
    self.callback = callback
    self.applicationActivities = applicationActivities
    self.excludedActivityTypes = excludedActivityTypes
  }
  
  public typealias Callback = (_ activityType: UIActivity.ActivityType?, _ completed: Bool, _ returnedItems: [Any]?, _ error: Error?) -> Void
  
  var activityItems: [Any]
  var callback: Callback? = nil
  var applicationActivities: [UIActivity]? = nil
  var excludedActivityTypes: [UIActivity.ActivityType]? = nil
  
  public func makeUIViewController(context: Context) -> UIActivityViewController {
    let controller = UIActivityViewController(
      activityItems: activityItems,
      applicationActivities: applicationActivities
    )
    
    controller.excludedActivityTypes = excludedActivityTypes
    controller.completionWithItemsHandler = callback
    
    return controller
  }
  
  public func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {
    // nothing to do here
  }
}
