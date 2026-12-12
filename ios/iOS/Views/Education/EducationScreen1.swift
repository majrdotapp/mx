import SwiftUI

struct EducationScreen1: View {
  var body: some View {
    ZStack {
      LinearGradient(
        gradient: Gradient(colors: [
          Color(hex: 0x000000, alpha: 0.02), Color(hex: 0x000000, alpha: 0.6),
        ]), startPoint: .top, endPoint: .bottom
      )
      
      VStack {
        Image("SwipeHorizontal")
          .resizable()
          .frame(width: 75, height: 75)
          .aspectRatio(contentMode: .fit)
        HStack {
          Text("Swipe for\nthe song")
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
    .transition(.asymmetric(insertion: .opacity, removal: .move(edge: .top)))
  }
}

struct EducationScreen1_Previews: PreviewProvider {
  static var previews: some View {
    EducationScreen1()
  }
}
