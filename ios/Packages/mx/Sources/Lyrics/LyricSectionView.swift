//import AppCore
import Foundation
import Helpers
import Models
import SwiftUI

struct LyricSectionView: View {
  private let playButtonSize: Double = 35.0
  
  var section: LyricSection
  var onPlay: (Commentary, String) -> Void
  
  @State private var height: Double = .zero
  
  struct LyricSectionViewSize: CGSizePreferenceKey {
    static var defaultValue: CGSize = .zero
  }
  
  func calculatePlayButtonOffset(section: LyricSection, commentary: Commentary) -> Double {
    let x = Double(commentary.start) / Double(section.text.count)
    return min(height - playButtonSize, x * height)
  }
  
  func getTitle(commentary: Commentary) -> String {
    let range = NSRange(
      location: commentary.start,
      length: commentary.length
    )
    let titleRange = Range(range, in: section.text)
    
    var title = String(titleRange != nil ? section.text[titleRange!] : "")
          .components(separatedBy: "\n").first ?? ""
    
    print("title: \(title)")
      
    return title
  }
  
  var body: some View {
    HStack(alignment: .top) {
      ZStack {
        ForEach(section.commentary) { commentary in
          Button(action: {
            onPlay(commentary, getTitle(commentary: commentary))
          }, label: {
            Image(systemName: "text.bubble")
                .foregroundColor(.primary)

          })
          .offset(y: calculatePlayButtonOffset(section: section, commentary: commentary))
        }
      }
      .frame(width: playButtonSize)
      .padding(.trailing, 5)
      
      Text(LocalizedStringKey(stringLiteral: section.text))
            .fontWeight(section.type == .chorus ? .bold : .regular)
        .lineSpacing(5)
        .onSizeChanged(LyricSectionViewSize.self) { size in
          height = size.height
        }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.vertical, 10)
    .padding(.horizontal, 10)
  }
}

// #Preview {
//  LyricSectionView(section: <#T##LyricSection#>, onPlay: <#T##(Commentary, String) -> Void#>)
// }
