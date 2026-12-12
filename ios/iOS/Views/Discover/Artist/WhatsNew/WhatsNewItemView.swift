import AppCore
import Kingfisher
import Knock
import Models
import Routing
import SwiftUI
import UIKit

struct WhatsNewItemView: View {
  var item: Knock.FeedItem
  var payload: FeedItemPayload

  // The slugs come from the Knock payload; a malformed slug must not crash the feed.
  var artistURL: URL? {
    URL(string: "https://getmx.app/\(payload.artistSlug)")
  }

  var songURL: URL? {
    URL(string: "https://getmx.app/\(payload.artistSlug)/\(payload.songSlug)")
  }

  var contentURL: URL? {
    if let postID = payload.postID {
      return URL(string: "https://getmx.app/\(payload.artistSlug)/\(payload.songSlug)/posts/\(postID)")
    } else if let trackID = payload.trackID {
      return URL(string: "https://getmx.app/\(payload.artistSlug)/\(payload.songSlug)/tracks/\(trackID)")
    }
    return nil
  }

  /// Where a tap on the entry's media lands: the gallery for a post, the player
  /// for a track, the song itself when the payload names neither.
  var mediaDestinationURL: URL? {
    contentURL ?? songURL
  }

  /// The still to show inline for this entry.
  ///
  /// `previewImage` is the post's first image, or a video's poster frame. Audio
  /// tracks carry no preview of their own, so they fall back to the song cover
  /// — an entry with no thumbnail at all reads as a broken row.
  var previewImageURL: URL? {
    URL(mediaPath: payload.previewImage ?? payload.songCoverImage)
  }

  /// Loaded if `previewImage` no longer resolves.
  ///
  /// Feed entries outlive the media they name: older ones carry paths from a
  /// previous storage layout, and the objects behind them are gone. The nil
  /// check above cannot catch that — the path is present, it just fails — so
  /// the row rendered an empty box. Kingfisher retries against the song cover
  /// instead, which is stored per song and stays valid.
  var previewFallbackSource: Source? {
    guard let url = URL(mediaPath: payload.songCoverImage),
          url != previewImageURL
    else { return nil }

    return .network(url)
  }

  var summary: AttributedString {
    let artistName = {
      var str = AttributedString(payload.artistName)
      str.font = .systemFont(ofSize: 14, weight: .bold)
      str.foregroundColor = .label
      str.link = artistURL
      return str
    }()

    let action = {
      if let title = payload.title,
         !title.isEmpty {
        var str = AttributedString("\(title)")
        str.font = .systemFont(ofSize: 14, weight: .bold)
        str.foregroundColor = .label

        str.link = contentURL
        return AttributedString(" added ") + str + AttributedString(" to ")
      } else {
        return AttributedString( " updated ")
      }
    }()

    let songTitle = {
      var str = AttributedString(payload.songTitle)
      str.font = .systemFont(ofSize: 14, weight: .bold)
      str.foregroundColor = .label
      str.link = songURL
      return str
    }()

    let onDate = AttributedString(" on \(payload.updatedAt.formatted(with: "MMMM d, yyyy"))")

    let withCaption = AttributedString((caption != nil && payload.title?.isEmpty == false) ? " with a caption:" : ".")

    return artistName + action + songTitle + onDate + withCaption
  }

  var caption: AttributedString? {
    if let str = payload.caption,
       !str.isEmpty
    {
      var attr = AttributedString(str)
      attr.link = contentURL
      attr.foregroundColor = Color(hex: 0x000000, alpha: 0.9)
      return attr
    }

    return nil
  }

  init(item: Knock.FeedItem, payload: FeedItemPayload) {
    self.item = item
    self.payload = payload
  }

  var body: some View {
    HStack(alignment: .top, spacing: 12) {
      if let imageURL = URL(mediaPath: payload.artistCoverImage) {
        KFImage(imageURL)
          // Decode at the rendered 50pt avatar, not the cover's full
          // resolution; the original still goes to disk for reuse.
          .setProcessor(DownsamplingImageProcessor(size: CGSize(width: 50, height: 50)))
          .scaleFactor(UIScreen.main.scale)
          .cacheOriginalImage()
          .resizable()
          .aspectRatio(contentMode: .fill)
          .frame(width: 50, height: 50)
          .background {
            Color.red
          }
          .clipShape(Circle())
          .onTapGesture {
            if let artistURL {
              Routing.shared.handleDeepLink(url: artistURL)
            }
          }
      }

      VStack(alignment: .leading, spacing: 12) {
        Text(summary)
          .font(.system(size: 14, weight: .regular))
          .lineSpacing(1.25)
          .frame(maxWidth: .infinity, alignment: .leading)
          .environment(\.openURL, OpenURLAction { url in
            Routing.shared.handleDeepLink(url: url)
            return .handled
          })

        // Outside the caption check on purpose. The preview used to render only
        // for entries that carried one, so a post published without a caption
        // showed as a line of text with no sign of the media it announced.
        if previewImageURL != nil || caption != nil {
          HStack(spacing: 12) {
            if let url = previewImageURL {
              KFImage(url)
                .alternativeSources(previewFallbackSource.map { [$0] })
                // Decode at the rendered 45pt thumbnail; the original still
                // goes to disk for the full-screen view it links to.
                .setProcessor(DownsamplingImageProcessor(size: CGSize(width: 45, height: 45)))
                .scaleFactor(UIScreen.main.scale)
                .cacheOriginalImage()
                .resizable()
                .aspectRatio(contentMode: .fill)
                .frame(width: 45, height: 45)
                .clipShape(RoundedRectangle(cornerRadius: 8.0))
                .overlay {
                  if payload.mediaCount > 1 {
                    VStack {
                      Spacer()
                      HStack {
                        Spacer()
                        Image("Stack")
                          .resizable()
                          .aspectRatio(contentMode: .fit)
                          .frame(width: 12, height: 12)
                          .foregroundColor(.white)
                          .padding(2)
                      }
                    }
                  }
                }
                .contentShape(RoundedRectangle(cornerRadius: 8.0))
                .onTapGesture {
                  if let url = mediaDestinationURL {
                    Routing.shared.handleDeepLink(url: url)
                  }
                }
            }

            if let caption = caption {
              Text(caption)
                .font(.system(size: 14, weight: .regular))
                .lineSpacing(1.1)
                .lineLimit(3)
                .fixedSize(horizontal: false, vertical: true)
                .environment(\.openURL, OpenURLAction { url in
                  Routing.shared.handleDeepLink(url: url)
                  return .handled
                })
            }

            Spacer(minLength: 0)
          }
        }
      }
    }.padding(.horizontal, 20)
  }
}

//
// #Preview {
//  WhatsNewItemView(artist: .fixture(), event: ProjectFeedEvent.fixture())
// }
