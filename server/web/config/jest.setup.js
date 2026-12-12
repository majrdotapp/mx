/* eslint-env browser */
// jsdom does not implement ResizeObserver. recharts constructs one on mount
// (RevenueChart, reached through RevenueReportCell), so without this stub the
// suite dies on `window.ResizeObserver is not a constructor` before it can
// assert anything. Jest concatenates the preset's setupFilesAfterEnv with this
// one, so the Redwood setup still runs first.
if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
