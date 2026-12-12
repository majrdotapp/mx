import SwiftUI

/// The overlay's completion state, readable outside the view, including a
/// re-show after `lastUpdated` moves past a person's stamp.
enum EducationProgress {
  /// Bump this date to re-show the overlay after a content update.
  /// 2026-11-05: the feed became posts, with the song and the artist on
  /// either side. Everyone sees the new gestures once.
  static let lastUpdated = Date(dateString: "2026-11-05")

  static var isComplete: Bool {
    let defaults = UserDefaults(suiteName: "group.app.majr.mx") ?? .standard
    guard let interval = defaults.object(forKey: "lastSeenEducation") as? TimeInterval else {
      return false
    }
    return Date(timeIntervalSince1970: interval) >= lastUpdated
  }
}

struct Education<Content: View>: View {
  private let educationDefaults = UserDefaults(suiteName: "group.app.majr.mx") ?? .standard
  @State private var lastSeenEducation: Date?
  private let lastUpdated = EducationProgress.lastUpdated
  @State private var currentScreen = 1
  
  @ViewBuilder var content: () -> Content
  
  var showEducationOverlay: Bool {
    guard let lastSeenEducation = lastSeenEducation else {
      return true
    }
      
    if lastSeenEducation < lastUpdated {
      return true
    } else {
      return false
    }
  }
  
  var body: some View {
    ZStack {
      content()
        .zIndex(1)
      
      if showEducationOverlay {
        Group {
          if currentScreen == 1 {
            EducationScreen1()
          } else if currentScreen == 2 {
            EducationScreen2()
          }
        }
        .zIndex(2)
        // Tap and swipe each advance once. The drag needs a real minimum
        // distance: at zero it also ended on a plain tap, so one tap satisfied
        // both recognizers and skipped screen 2 entirely. The tap gesture
        // stays because it is the path VoiceOver's double-tap activates —
        // a raw DragGesture alone leaves no accessible way past the overlay.
        .contentShape(Rectangle())
        .onTapGesture {
          withAnimation {
            currentScreen += 1
          }
        }
        .gesture(DragGesture(minimumDistance: 20, coordinateSpace: .local)
          .onEnded { _ in
            withAnimation {
              currentScreen += 1
            }
          })
        .onChange(of: currentScreen) { newValue in
          if newValue > 2 {
            withAnimation {
              lastSeenEducation = Date()
              persistLastSeenEducation()
            }
          }
        }
      }
    }
    .onAppear {
      loadLastSeenEducation()
      print("lastSeenEducation: \(lastSeenEducation ?? Date())")
    }
  }
}

// MARK: - Persistence
private extension Education {
  func loadLastSeenEducation() {
    if let interval = educationDefaults.object(forKey: "lastSeenEducation") as? TimeInterval {
      lastSeenEducation = Date(timeIntervalSince1970: interval)
    }
  }

  func persistLastSeenEducation() {
    if let lastSeenEducation {
      educationDefaults.set(lastSeenEducation.timeIntervalSince1970, forKey: "lastSeenEducation")
    } else {
      educationDefaults.removeObject(forKey: "lastSeenEducation")
    }
  }
}

struct Education_Previews: PreviewProvider {
  static var previews: some View {
    Education {}
  }
}
