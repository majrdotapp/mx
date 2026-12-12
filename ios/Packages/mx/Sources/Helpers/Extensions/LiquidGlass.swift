import SwiftUI

public enum ScreenMetrics {
  /// iPhone SE class and the 736pt Plus phones — every vertical point must
  /// be earned. Gates the rail chip size, labels, player control sizes, and
  /// Listen's fixed reserves. 750 rather than 700: a 736pt iPhone 8 Plus is
  /// only 69pt taller than the SE the compact fit was tuned on, and the
  /// regular layout's fixed costs overflow it just the same.
  public static var isCompactHeight: Bool { UIScreen.main.bounds.height < 750 }
}

// Liquid Glass adoption helpers. Each applies real glass on iOS 26+ and keeps
// the pre-26 treatment (drop shadows for legibility over media) unchanged, so
// iOS 18 renders exactly as it did before this pass.
extension View {
  /// Circular interactive glass behind a floating icon control. Pass
  /// `isActive: false` to hide the glass without changing view identity —
  /// a structural branch would reset any animation state in the content.
  @ViewBuilder
  public func glassIconBackground(isActive: Bool = true) -> some View {
    if #available(iOS 26.0, *) {
      // Tinted toward dark so the app's white-on-media iconography stays
      // legible when the artwork behind the glass is light.
      self.glassEffect(
        isActive ? .regular.tint(.black.opacity(0.35)).interactive() : .identity,
        in: Circle()
      )
    } else {
      self
    }
  }

  /// Groups nearby glass icons so their shapes render, and merge, as one rail.
  @ViewBuilder
  public func glassRail(spacing: CGFloat = 12) -> some View {
    if #available(iOS 26.0, *) {
      GlassEffectContainer(spacing: spacing) { self }
    } else {
      self
    }
  }

  /// Glass panel behind grouped controls; ultra-thin material before iOS 26.
  @ViewBuilder
  public func glassPanel(cornerRadius: CGFloat) -> some View {
    if #available(iOS 26.0, *) {
      self.glassEffect(.regular.tint(.black.opacity(0.35)), in: RoundedRectangle(cornerRadius: cornerRadius))
    } else {
      self.background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: cornerRadius))
    }
  }

  /// Glass capsule behind a small floating pill; a dark capsule before iOS 26.
  @ViewBuilder
  public func glassCapsule() -> some View {
    if #available(iOS 26.0, *) {
      self.glassEffect(.regular.tint(.black.opacity(0.35)))
    } else {
      self.background(Capsule().fill(.black.opacity(0.4)))
    }
  }

  /// The legacy white-icon drop shadow, only where glass isn't available to
  /// provide legibility instead.
  @ViewBuilder
  public func legibilityShadow(color: Color = .black.opacity(0.5), radius: CGFloat = 0.5) -> some View {
    if #available(iOS 26.0, *) {
      self
    } else {
      self.shadow(color: color, radius: radius)
    }
  }
}
