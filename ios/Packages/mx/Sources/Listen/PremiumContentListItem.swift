import AppCore
import Configuration
import Helpers
import Kingfisher
import Models
import Purchasing
import SwiftUI

struct PremiumContentListItem: View {
  @Environment(\.safeAreaInsets) private var safeAreaInsets
  @StateObject var paymentHandler: PaymentHandler

  @EnvironmentObject private var appData: AppDataManager

  @State var isPurchasing: Bool = false

  var song: Song
  var item: PremiumContent
  var title: String = ""
  var updatedAt: Date
  var imageURL: URL?
  var isActive: Bool = false
  var requiresPurchase: Bool = false
  var isOwned: Bool = false
  var onSelect: (PremiumContent) -> Void

  init(
    song: Song,
    item: PremiumContent,
    title: String = "",
    updatedAt: Date,
    imageURL: URL? = nil,
    isActive: Bool,
    requiresPurchase: Bool,
    isOwned: Bool = false,
    onSelect: @escaping (PremiumContent) -> Void
  ) {
    self._paymentHandler = StateObject(wrappedValue: PaymentHandler(song: song, item: item))
    self.song = song
    self.item = item
    self.title = title
    self.updatedAt = updatedAt
    self.imageURL = imageURL
    self.isActive = isActive
    self.requiresPurchase = requiresPurchase
    self.isOwned = isOwned
    self.onSelect = onSelect
  }

  var image: some View {
    if let imageURL = imageURL {
      // Decode at the rendered 80pt tile, not the upload's full resolution.
      return AnyView(
        KFImage(imageURL)
          .setProcessor(DownsamplingImageProcessor(size: CGSize(width: 80, height: 80)))
          .scaleFactor(UIScreen.main.scale)
          .cacheOriginalImage()
          .resizable()
      )
    } else {
      return AnyView(
        Image("Waveform")
          .renderingMode(.template)
          .resizable()
          .foregroundColor(.black)
          .padding(8)
      )
    }
  }

  var body: some View {
    // No Apple Pay capability means the buy action can only fail —
    // STPApplePayContext refuses to present — so the locked row is inert.
    let canPay = PaymentHandler.applePayStatus().canMakePayments

    Button(
      action: {
        if requiresPurchase {
          // startPayment drops re-entrant taps without reporting, so guard
          // here too or the second tap would strand the spinner.
          guard !isPurchasing else { return }

          self.isPurchasing = true
          paymentHandler.startPayment(item, endMerchantName: appData.currentArtist?.name) { success in
            // Runs when the Apple Pay sheet resolves — that is when the
            // purchase actually ends, not when startPayment returns.
            self.isPurchasing = false
            if success {
              Task {
                await appData.purchaseSuccess(songID: song.id)
                onSelect(item)
              }
            }
          }
        } else {
          onSelect(item)
        }
      },
      label: {
        HStack {
          image
            .frame(width: 80, height: 80)
            .clipShape(Circle())
            .overlay {
              if requiresPurchase {
                Capsule()
                  .frame(width: 40, height: 28)
                  .foregroundColor(.mxAccent)
                  .overlay {
                    if isPurchasing {
                      ProgressView()
                        .tint(.black)
                        .frame(height: 15)
                    } else {
                      Image(systemName: "lock.fill")
                        .foregroundColor(.black)
                        .frame(height: 15)
                    }
                  }
              }
            }

          VStack(alignment: .leading) {
            Text(title)
              .font(.system(size: 18, weight: .bold))
              .foregroundColor(isActive ? .accentColor : .primary)
              .frame(maxWidth: .infinity, alignment: .leading)
            Text("Last Updated \(updatedAt.formatted(with: "MMM d, yyyy"))")
              .font(.system(size: 16))
              .opacity(0.60)
          }

          if isOwned {
            Text("OWNED")
              .font(.mono(10))
              .kerning(1)
              .foregroundColor(.accentColor)
          }
        }
      }
    ).buttonStyle(.plain)
      .disabled(requiresPurchase && !canPay)
  }
}

// struct PremiumContentListItem_Previews: PreviewProvider {
//  static var previews: some View {
//    PremiumContentListItem(
//      song: .fixture(title: "Whatshisface"),
//      title: "Whatshisface",
//      updatedAt: Date(dateString: "1999-12-31"),
//      imageURL: URL(string: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80"),
//      requiresPurchase: true
//    )
//
//    PremiumContentListItem(
//      song: .fixture(title: "Whatshisface"),
//      title: "Whatshisface",
//      updatedAt: Date(dateString: "1999-12-31"),
//      imageURL: URL(string: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=2&w=256&h=256&q=80"),
//      requiresPurchase: false
//    )
//
//    PremiumContentListItem(
//      song: .fixture(title: "Whatshisface"),
//      title: "Whatshisface",
//      updatedAt: Date(dateString: "1999-12-31"),
//      imageURL: nil,
//      requiresPurchase: false
//    )
//  }
// }
