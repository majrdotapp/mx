import SwiftUI

struct EducationScreen2: View {
  var body: some View {
    ZStack {
      LinearGradient(
        gradient: Gradient(colors: [
          Color(hex: 0x000000, alpha: 0.02), Color(hex: 0x000000, alpha: 0.6),
        ]), startPoint: .top, endPoint: .bottom
      )

      VStack {
        // Mirrored: the artist is the other way.
        Image("SwipeHorizontal")
          .resizable()
          .frame(width: 75, height: 75)
          .aspectRatio(contentMode: .fit)
          .scaleEffect(x: -1, y: 1)
        HStack {
          Text("Swipe for\nthe artist")
            .font(.title2)
            .fontWeight(.medium)
            .multilineTextAlignment(.center)
            .textCase(.uppercase)
            .foregroundColor(.white)
        }
        .frame(maxWidth: .infinity, alignment: .center)
      }.frame(maxHeight: .infinity, alignment: .center)
    }
    // Dim the live feed behind the guide. The shipped app showed a
    // screenshot of a real artist's page here instead; that artwork is not
    // ours to open-source.
    .background(Color.black.opacity(0.5))
    .ignoresSafeArea()
    .transition(.asymmetric(insertion: .move(edge: .bottom), removal: .move(edge: .leading)))
  }
}

struct EducationScreen2_Previews: PreviewProvider {
  static var previews: some View {
    EducationScreen2()
  }
}
