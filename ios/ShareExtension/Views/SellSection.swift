import Configuration
import Models
import SwiftUI
import UIKit

/// The Sell control for one post or track. `price` is the only sale state:
/// nil means free, and a value is the price the item sells at.
struct SellSection: View {
  @Binding var price: Decimal?
  var artist: Artist
  var terms: SellingTerms?
  var isUSStorefront: Bool
  var isDisabled: Bool = false

  @State private var didCopyLink = false

  @Environment(\.openURL) private var openURL

  private var isSelling: Binding<Bool> {
    Binding(
      get: { price != nil },
      set: { price = $0 ? SellPrice.defaultPrice : nil }
    )
  }

  // The Picker needs a non-optional selection. It only shows while selling.
  private var selectedPrice: Binding<Decimal> {
    Binding(
      get: { price ?? SellPrice.defaultPrice },
      set: { price = $0 }
    )
  }

  // The artist's plan page on the dashboard: the route the web "Start selling"
  // button opens. Apple documents URL opening for Today and iMessage extensions
  // only, so the copy icon is the path that always works from a share sheet.
  private var setupURL: URL? {
    URL(string: "https://artists.getmx.app/account/\(artist.slug)?tab=subscriptions")
  }

  var body: some View {
    sections
      // This view stays mounted when the artist picker changes, so the copied
      // state would outlive it and say "Link copied" for the previous artist's
      // link. Reset it with the artist.
      .onChange(of: artist.id) {
        didCopyLink = false
      }
  }

  @ViewBuilder
  private var sections: some View {
    if artist.commerceEnabled {
      Section {
        Toggle("Sell", isOn: isSelling)

        if price != nil {
          Picker("Price", selection: selectedPrice) {
            ForEach(SellPrice.presets, id: \.self) { preset in
              Text(preset, format: .currency(code: "USD")).tag(preset)
            }
          }
          .pickerStyle(.navigationLink)
        }
      } footer: {
        if price != nil, let terms {
          Text("You keep \(terms.artistShareFraction, format: .percent.precision(.fractionLength(0))) of each sale after fees.")
        }
      }
      .disabled(isDisabled)
    } else if isUSStorefront, let setupURL {
      Section {
        HStack {
          // A Button, not a Link: a Link claims the whole Form row as its tap
          // target, so a tap on the copy icon also opened Safari. Two
          // borderless buttons in a row tap separately.
          Button {
            openURL(setupURL) { accepted in
              // Apple documents URL opening for Today and iMessage extensions
              // only. If the system refuses this one, copy the link instead,
              // so the tap is never silent.
              if !accepted {
                UIPasteboard.general.url = setupURL
                didCopyLink = true
              }
            }
          } label: {
            Text("artists.getmx.app/account/\(artist.slug)")
              .lineLimit(1)
              .truncationMode(.middle)
          }

          Spacer()

          Button {
            UIPasteboard.general.url = setupURL
            didCopyLink = true
          } label: {
            Image(systemName: didCopyLink ? "checkmark" : "doc.on.doc")
          }
          .accessibilityLabel(didCopyLink ? "Link copied" : "Copy link")
        }
        // In a Form row, two buttons only tap separately with this style;
        // otherwise a tap anywhere in the row fires both.
        .buttonStyle(.borderless)
      } footer: {
        if didCopyLink {
          Text("Link copied. Paste it in Safari to start selling.")
        } else {
          Text("Set a price on your posts and tracks with the Sell on \(ProductInfo.displayName) plan.")
        }
      }
    } else {
      Section {
        Text("To sell this item, turn on Sell on \(ProductInfo.displayName) in your \(ProductInfo.displayName) dashboard.")
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
    }
  }
}
