import SwiftUI

extension View {
  /// Uniform glass chip for a floating rail control: every chip is the same
  /// 48pt circle no matter the glyph inside, so a rail reads as one family.
  public func railChip() -> some View {
    let side: CGFloat = ScreenMetrics.isCompactHeight ? 40 : 48
    return self
      .foregroundColor(.white)
      .legibilityShadow()
      .frame(width: side, height: side)
      // Never let the tap target follow the visible circle below 44pt: on
      // compact screens the negative inset extends hit testing past the
      // drawn 40pt chip without adding a point to the layout the compact
      // rail's fit was tuned around.
      .contentShape(Circle().inset(by: min(0, (side - 44) / 2)))
      .glassIconBackground()
  }
}

extension Text {
  /// Caption under a floating rail icon. The shadow is unconditional — the
  /// label sits on the artwork, not on the glass chip above it. On
  /// compact-height screens (iPhone SE class) the labels drop entirely so a
  /// six-chip rail still fits above the player without clipping.
  @ViewBuilder
  public func railLabel() -> some View {
    if !ScreenMetrics.isCompactHeight {
      self
        .font(.system(size: 10, weight: .semibold))
        .foregroundColor(.white)
        .shadow(color: .black.opacity(0.6), radius: 1)
        // Lay out at the chip's width so a long label ("Camera Roll") cannot
        // widen the rail and push its chips out of line. The text still draws
        // at full length, centred, overflowing both sides evenly.
        .fixedSize()
        .frame(width: 48)
    }
  }
}
