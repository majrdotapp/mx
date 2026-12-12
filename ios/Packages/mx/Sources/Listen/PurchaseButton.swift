import AppCore
import Helpers
import Models
import Purchasing
import SwiftUI

public struct PurchaseButton: View {
  @ObservedObject var store = Store.shared
  @ObservedObject var appData = AppDataManager.shared
  var song: Song?
  @State private var isPurchasing: Bool = false
  @State private var isPresentingPurchaseFailure: Bool = false

  public init(song: Song? = nil) {
    self.song = song
  }

  /// "Buy Project · $6.99" once the store has the product, else "Buy Project".
  private var buyLabel: String {
    guard let song, let price = store.displayPrice(for: song) else { return "Buy Project" }
    return "Buy Project · \(price)"
  }

  var label: some View {
    isPurchasing ?
      AnyView(
        ProgressView()
          .progressViewStyle(CircularProgressViewStyle(tint: Color.black))) :
      AnyView(Text(buyLabel).foregroundStyle(.black))
  }

  public var body: some View {
    if let song = song, song.requiresPurchase == true {
      Button {
        guard isPurchasing == false else {
          return
        }

        Task {
          self.isPurchasing = true
          do {
            // Only .success unlocks. .pending is Ask to Buy — the purchase can
            // still be declined, and the server gates the content until the
            // transaction completes, so the UI stays unpurchased.
            if case .success = try await store.purchase(song) {
              await appData.purchaseSuccess(songID: song.id)
            }
          } catch {
            isPresentingPurchaseFailure = true
          }
          self.isPurchasing = false
        }
      } label: {
        label
      }.buttonStyle(.borderedProminent)
        // The fixed brand teal, not the appearance-dependent AccentColor, so the
        // black label keeps its contrast in light mode too.
        .tint(.mxAccent)
        .cornerRadius(16)
        .animation(.default, value: isPurchasing)
        .alert(
          "Purchase Failed", isPresented: $isPresentingPurchaseFailure,
          actions: {
            Button("Ok", role: .cancel) {}
          },
          message: {
            Text("Please try again.")
          }
        )
    } else {
      Color.clear
        .frame(height: 32)
    }
  }
}

struct PurchaseButton_Previews: PreviewProvider {
  static var previews: some View {
    PurchaseButton()
  }
}
