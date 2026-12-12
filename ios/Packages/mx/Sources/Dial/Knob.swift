import Helpers
import Models
import SwiftUI

struct Knob: View {
  @State var ticks: [Int] = stride(from: 0, to: 360, by: 1).map { $0 }
  @Environment(\.colorScheme) var colorScheme
  @ObservedObject var vm: DialView.ViewModel
  var length: CGFloat = 50

  func tick(at tick: Int) -> some View {
    Tick(length: length)
      .stroke(tick % 10 == 0 ? Color.gray400 : Color.gray300, lineWidth: 1)
      .rotationEffect(Angle.degrees(Double(tick)))
  }

  var body: some View {
    GeometryReader { proxy in
      ZStack(alignment: .leading) {
        ForEach(ticks, id: \.self) { tick in
          self.tick(at: tick)
        }

        ZStack {
          Image("DialKnob", bundle: .module)
            .resizable()
            .aspectRatio(contentMode: .fill)
            .frame(width: proxy.size.width * 2)
            .padding(length + 12)
            .rotationEffect(vm.dialAngle)
            .animation(.easeOut, value: vm.dialAngle)
            .opacity(colorScheme == .dark ? 0.5 : 1.0)
            .overlay {
              Circle()
                .inset(by: length + 12)
                .fill(Color(hex: 0xffffff, alpha: 0.01))
                .simultaneousGesture(vm.dragGesture)
            }
        }

        // The date the dial points at, as a tape counter: year and month in
        // a small mono line, the day large below it. Mono digits hold their
        // width, so the numbers don't jitter as the dial turns.
        VStack(alignment: .trailing, spacing: 0) {
          Text(vm.currentDate.formatted(with: "yyyy · MMMM").uppercased())
            .font(.mono(13, weight: .medium, relativeTo: .caption))
            .tracking(1.3)
            .foregroundColor(.white)
            .legibilityShadow()

          Text(vm.currentDate.formatted(with: "d"))
            .font(.mono(180, weight: .light, relativeTo: .largeTitle))
            .tracking(-6)
            .foregroundColor(.white)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .shadow(color: .black.opacity(0.35), radius: 2, x: 0, y: 2)
        }
        .padding(.trailing, 20)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(vm.currentDate.formatted(date: .long, time: .omitted))
        .padding(.top, 200)
        .frame(width: proxy.size.width, alignment: .trailing)
        .allowsHitTesting(false)
      }
      .contentShape(Circle())
      .clipped()
    }
  }
}

#Preview {
  Knob(vm: DialView.ViewModel(posts: [
    Post.fixture(takenAt: Date(dateString: "2020-01-01")),
    Post.fixture(takenAt: Date(dateString: "2020-01-05")),
    Post.fixture(takenAt: Date(dateString: "2020-02-01")),
    Post.fixture(takenAt: Date(dateString: "2020-02-04")),
  ]))
  .offset(x: -40, y: -200)
}
