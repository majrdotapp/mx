import SwiftUI

/// The post title/caption text block shared by the Gallery overlay and the
/// Discover feed card — one copy, so typography tweaks land everywhere.
public struct PostTitleCaption: View {
  let post: Post

  public init(post: Post) {
    self.post = post
  }

  public var body: some View {
    VStack(alignment: .leading) {
      Text(post.title)
        .font(.system(size: 17, weight: .bold))
        .foregroundColor(.white)
        .multilineTextAlignment(.leading)
        .lineSpacing(2)
        .padding(.bottom, 4)
        .shadow(color: .black, radius: 0)
        .fixedSize(horizontal: false, vertical: true)
      Text(post.caption)
        .font(.system(size: 13))
        .foregroundColor(.white)
        .multilineTextAlignment(.leading)
        .lineSpacing(2)
        .shadow(color: .black, radius: 0.25)
        .fixedSize(horizontal: false, vertical: true)
    }
  }
}
