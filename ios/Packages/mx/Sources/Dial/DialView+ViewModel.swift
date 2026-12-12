import Analytics
import Combine
import Foundation
import Haptics
import Models
import SwiftUI

extension DialView {
  @MainActor
  class ViewModel: ObservableObject {
    private(set) var posts: [Post] = []
    private var prevIndex = 0
    
    @Published var currentPostIndex: Int = 0
        
    @Published private(set) var dialAngle: Angle = .init(degrees: 270)
    @Published private(set) var isDialRotating = false
    @Published private(set) var prevDragTranslation: CGSize = .zero
    @Published private(set) var ticks: [Int] = Array(stride(from: 0, to: 360, by: 360 / 180))
    @Published private(set) var currentDate: Date = .init()
        
    init(posts: [Post]) {
      setPosts(posts)
    }
      
    func setPosts(_ posts: [Post]) {
      // A post with no capture date (an image with no EXIF date, or a
      // screenshot) takes its upload date, so it still shows on the dial.
      self.posts = posts.sorted(by: { $0.dialDate > $1.dialDate })
      currentDate = self.posts.first?.dialDate ?? Date()
      currentPostIndex = 0
    }
        
    func rotateDial(toIndex index: Int) {
      guard let post = posts[safe: index] else {
        return
      }
      
      currentDate = post.dialDate
      
      let offset = currentPostIndex - prevIndex
      prevIndex = currentPostIndex

      let deltaAngle = Angle(degrees: Double(offset) * 360 / 180)
      let tickCount = ticksBetween(start: dialAngle, end: dialAngle + deltaAngle)
      
      for _ in 0 ..< tickCount {
        Haptics.shared.tick()
      }
      
      withAnimation {
        dialAngle = (dialAngle + deltaAngle).normalized()
      }
    }
        
    func ticksBetween(start: Angle, end: Angle) -> Int {
      if end > start {
        let count = ticks.filter { tick in
          Double(tick) > start.normalized().degrees && Double(tick) <= end.normalized().degrees
        }.count
                
        return count
      } else {
        let count = ticks.filter { tick in
          Double(tick) < start.normalized().degrees && Double(tick) >= end.normalized().degrees
        }.count
                
        return count
      }
    }
        
    func nearestTickAngle(to: Angle) -> Angle {
      var minDist = abs(to.degrees - Double(ticks[0]))
      var nearest = ticks[0]
            
      for tick in ticks {
        let dist = abs(to.degrees - Double(tick))
        if dist < minDist {
          minDist = dist
          nearest = tick
        }
      }
            
      return Angle(degrees: Double(nearest))
    }
        
    var dragGesture: some Gesture {
      DragGesture()
        .onChanged { self.dragChanged($0) }
        .onEnded { self.dragEnded($0) }
    }
        
    private func dragChanged(_ value: DragGesture.Value) {
      if !isDialRotating {
        isDialRotating = true
        prevDragTranslation = value.translation
      }
            
      let deltaY = prevDragTranslation.height - value.translation.height
      let deltaAngle = Angle(degrees: deltaY / 10)
            
      let prevAngle = dialAngle
      let newAngle = dialAngle + deltaAngle
            
      let tickCount = ticksBetween(start: prevAngle, end: newAngle)
            
      let direction = deltaY > 0 ? -1 : 1
      let offset = tickCount * direction
            
      guard (direction < 0 && currentPostIndex - 1 >= 0) ||
        (direction > 0 && currentPostIndex + 1 <= posts.count - 1),
        let currentPost = posts[safe: currentPostIndex + offset]
      else {
        return
      }
            
      currentDate = currentPost.dialDate
      currentPostIndex = currentPostIndex + offset
            
      for _ in 0 ..< tickCount {
        Haptics.shared.tick()
      }
            
      dialAngle = newAngle.normalized()
      prevDragTranslation = value.translation
    }
        
    private func dragEnded(_ value: DragGesture.Value) {
      isDialRotating = false
      dialAngle = nearestTickAngle(to: dialAngle)
            
      print("Dial Turned: \(dialAngle.degrees)")
      Analytics.capture(.dialTurned, ["angle": dialAngle.degrees])
    }
  }
}

extension Post {
  /// The date that the dial shows for a post: the capture date, or the
  /// upload date when the media has no capture date.
  var dialDate: Date { takenAt ?? createdAt }
}
