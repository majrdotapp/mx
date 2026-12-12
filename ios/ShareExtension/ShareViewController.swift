import Auth
import IdentityAuth
import SwiftUI
import UIKit
import UniformTypeIdentifiers

class ShareViewController: UIViewController {
  let supportedTypes = [
    UTType.audio,
    UTType.movie,
    UTType.image
  ]

  func getLocalFileURLs(attachments: [NSItemProvider]) async -> [URL] {
    var urls: [URL] = []

    for attachment in attachments {
      for contentType in supportedTypes {
        if attachment.hasItemConformingToTypeIdentifier(contentType.identifier),
           let data = try? await attachment.loadItem(forTypeIdentifier: contentType.identifier),
           let url = data as? URL
        {
          urls.append(url)
        }
      }
    }

    return urls
  }

  func presentShareView(attachments: [NSItemProvider]) async {
    let urls = await getLocalFileURLs(attachments: attachments)

    DispatchQueue.main.async {
      let u = UIHostingController(
        rootView: RootView(
          urls: urls,
          onComplete: { self.complete() },
          onCancel: { self.cancel() }
        )
      )

      u.view.frame = self.view.bounds
      self.view.addSubview(u.view)
      self.addChild(u)
    }
  }

  override func viewDidLoad() {
    super.viewDidLoad()

    AuthURLProtocol.authClient = AuthClient.shared
    URLProtocol.registerClass(AuthURLProtocol.self)

    guard
      let extensionItem = extensionContext?.inputItems.first as? NSExtensionItem,
      let attachments = extensionItem.attachments
    else {
      complete()
      return
    }

    Task {
      await presentShareView(attachments: attachments)
    }
  }

  func complete() {
    extensionContext?.completeRequest(returningItems: [], completionHandler: nil)
  }

  func cancel() {
    extensionContext?.cancelRequest(
      withError: NSError(
        domain: NSCocoaErrorDomain,
        code: NSUserCancelledError
      )
    )
  }
}
