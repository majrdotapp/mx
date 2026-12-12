// A sheet that opens at three-quarter height and can pull up to full height.

import SwiftUI

extension PresentationDetent {
  static let threeQuarters = Self.fraction(0.75)
}

struct AdaptiveSheet<U: View>: ViewModifier {
  @Binding var isPresented: Bool
  let onDismiss: (() -> Void)?
  let sheetContent: () -> U

  init(
    isPresented: Binding<Bool>, onDismiss: (() -> Void)? = nil,
    @ViewBuilder content: @escaping () -> U
  ) {
    self._isPresented = isPresented
    self.onDismiss = onDismiss
    self.sheetContent = content
  }

  func body(content: Content) -> some View {
    content
      .sheet(isPresented: $isPresented, onDismiss: onDismiss) {
        sheetContent()
          .presentationDetents([.threeQuarters, .large])
          .presentationDragIndicator(.visible)
      }
  }
}

struct AdaptiveSheetWithBinding<I: Identifiable, U: View>: ViewModifier {
  @Binding var item: I?
  let onDismiss: (() -> Void)?
  let sheetContent: (I) -> U

  init(item: Binding<I?>, onDismiss: (() -> Void)? = nil, @ViewBuilder content: @escaping (I) -> U)
  {
    self._item = item
    self.onDismiss = onDismiss
    self.sheetContent = content
  }

  func body(content: Content) -> some View {
    content
      .sheet(item: $item, onDismiss: onDismiss) { item in
        sheetContent(item)
          .presentationDetents([.threeQuarters, .large])
          .presentationDragIndicator(.visible)
      }
  }
}

public extension View {
  func adaptiveSheet<Content>(
    isPresented: Binding<Bool>, onDismiss: (() -> Void)? = nil,
    @ViewBuilder content: @escaping () -> Content
  ) -> some View where Content: View {
    modifier(AdaptiveSheet(isPresented: isPresented, onDismiss: onDismiss, content: content))
  }

  func adaptiveSheet<Item, Content>(
    item: Binding<Item?>, onDismiss: (() -> Void)? = nil,
    @ViewBuilder content: @escaping (Item) -> Content
  ) -> some View where Item: Identifiable, Content: View {
    modifier(AdaptiveSheetWithBinding(item: item, onDismiss: onDismiss, content: content))
  }
}
