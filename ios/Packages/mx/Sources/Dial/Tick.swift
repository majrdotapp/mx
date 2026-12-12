import SwiftUI

struct Tick: Shape {
  var length: CGFloat

  func path(in rect: CGRect) -> Path {
    var path = Path()

    path.move(to: CGPoint(x: rect.midX, y: rect.minY))
    path.addLine(to: CGPoint(x: rect.midX, y: rect.minY + length))

    return path
  }
}
