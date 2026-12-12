import Foundation
import SwiftUI

/// A preference key that carries the size of one view up to its parent.
/// Declare one small struct per measured view, for example
/// `struct TitleSize: CGSizePreferenceKey { static var defaultValue = CGSize.zero }`.
public protocol CGSizePreferenceKey: PreferenceKey where Value == CGSize {}

public extension CGSizePreferenceKey {
    /// Each key measures one view, so the first value is the only value.
    static func reduce(value _: inout CGSize, nextValue _: () -> CGSize) {}
}

public extension View {
    /// Calls `action` with this view's size when the size changes.
    func onSizeChanged<Key: CGSizePreferenceKey>(
        _ key: Key.Type,
        perform action: @escaping (CGSize) -> Void) -> some View
    {
        background {
            GeometryReader { proxy in
                Color.clear.preference(key: key, value: proxy.size)
            }
        }
        .onPreferenceChange(key, perform: action)
    }
}
