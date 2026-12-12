import SwiftUI

public struct SearchBar: View {
  @Environment(\.colorScheme) var colorScheme
  @Binding public var searchText: String
  @Binding public var isFetching: Bool
  @FocusState private var isFocused: Bool

  // The text field consumes the touch that makes it first responder, so a tap
  // gesture on the bar never fires for taps on the text area. Report focus
  // instead, so the caller can open its results view.
  public var onBeginEditing: () -> Void

  public init(
    searchText: Binding<String>,
    isFetching: Binding<Bool>,
    onBeginEditing: @escaping () -> Void = {}
  ) {
    self._searchText = searchText
    self._isFetching = isFetching
    self.onBeginEditing = onBeginEditing
  }

  public var body: some View {
    HStack {
      Image(systemName: "magnifyingglass")
        .foregroundColor(.white.opacity(0.75))
        .padding(.leading, 6)
      Spacer()
      TextField(text: $searchText, label: {})
        .frame(maxWidth: .infinity)
        .textFieldStyle(.plain)
        .focused($isFocused)
        .placeholder(when: searchText.isEmpty) {
          Text("Find Artists and Songs")
            .foregroundColor(.white)
        }

      if isFetching {
        Spacer()
        ProgressView()
          .padding(.trailing, 6)
      }
    }
    .foregroundColor(.white)
    .frame(maxWidth: .infinity, maxHeight: 36.0)
    .background {
      // Real glass carries the pill on iOS 26; this hand-drawn imitation is
      // only for earlier systems.
      if #unavailable(iOS 26.0) {
        RoundedRectangle(cornerRadius: 10.0)
          .strokeBorder(
            .white.opacity(colorScheme == .dark ? 0.25 : 0.75),
            lineWidth: 1
          )
          .background(
            RoundedRectangle(cornerRadius: 10.0)
              .fill(Color.gray.opacity(0.6))
          )
      }
    }
    .modifier(SearchBarGlass())
    .onChange(of: isFocused) { focused in
      if focused {
        onBeginEditing()
      }
    }
  }
}

private struct SearchBarGlass: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 26.0, *) {
      content.glassEffect(.regular.tint(.black.opacity(0.35)).interactive())
    } else {
      content
    }
  }
}

#Preview {
  SearchBar(searchText: .constant(""), isFetching: .constant(true))
    .padding()
}
