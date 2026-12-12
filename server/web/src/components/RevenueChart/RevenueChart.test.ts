import dayjs from 'dayjs'

import { getCalendarDays, groupByDate } from './RevenueChart'

// These two functions decide what an artist is told they earned. A day missing
// from getCalendarDays is not a display glitch — groupByDate can only credit a
// sale to a day that exists there, so a missing day is money missing from the
// total, with nothing on screen to say so.

const sale = (createdAt: string, amount: number) => ({ createdAt, amount })
const totalOf = (rows) => rows.reduce((sum, row) => sum + row.amount, 0)

describe('getCalendarDays', () => {
  it('includes the end day when the end is given at midnight', () => {
    // Regression: the loop used `isBefore(end)`, so the final day survived only
    // when `end` happened to carry a time-of-day. An end at midnight — the
    // obvious thing to pass — dropped it.
    const days = getCalendarDays(dayjs('06/01/2026'), dayjs('06/30/2026'))

    expect(days).toHaveLength(30)
    expect(days[days.length - 1]).toEqual('06/30/2026')
  })

  it('returns exactly one day for a single-day window', () => {
    // The same off-by-one, at its smallest: this used to return NO days.
    expect(getCalendarDays(dayjs('06/10/2026'), dayjs('06/10/2026'))).toEqual([
      '06/10/2026',
    ])
  })

  it('covers a whole month when no end is given', () => {
    const days = getCalendarDays(dayjs('06/01/2026'))

    expect(days).toHaveLength(30)
    expect(days[0]).toEqual('06/01/2026')
    expect(days[29]).toEqual('06/30/2026')
  })

  it('runs to the end of the CURRENT month, not to today', () => {
    // Regression: stopping at `today` made a display choice double as a filter,
    // so a sale timestamped ahead of the viewer's clock vanished. Past months
    // already ran to month-end; this makes the current month agree with them.
    const days = getCalendarDays()
    const endOfMonth = dayjs().endOf('month')

    expect(days).toHaveLength(endOfMonth.date())
    expect(days[days.length - 1]).toEqual(endOfMonth.format('MM/DD/YYYY'))
  })

  it('spans multiple months for a lifetime window', () => {
    const days = getCalendarDays(
      dayjs('06/01/2026').startOf('month'),
      dayjs('08/20/2026').endOf('month')
    )

    expect(days[0]).toEqual('06/01/2026')
    expect(days[days.length - 1]).toEqual('08/31/2026')
    expect(days).toHaveLength(30 + 31 + 31)
  })
})

describe('groupByDate', () => {
  it('credits a sale on the final day of the window', () => {
    const rows = groupByDate(dayjs('06/01/2026'), dayjs('06/30/2026'), [
      sale('2026-06-30T18:00:00', 500),
    ])

    expect(totalOf(rows)).toEqual(500)
  })

  it('sums several sales landing on the same day', () => {
    const rows = groupByDate(dayjs('06/01/2026'), dayjs('06/30/2026'), [
      sale('2026-06-10T09:00:00', 10.5),
      sale('2026-06-10T21:30:00', 4.5),
    ])

    expect(rows.find((r) => r.date === '06/10/2026').amount).toEqual(15)
  })

  it('adds money exactly, without binary-float drift', () => {
    // Decimal, not native addition: 0.1 + 0.2 must be 0.3 in a figure somebody
    // reconciles against a bank statement.
    const rows = groupByDate(dayjs('06/01/2026'), dayjs('06/30/2026'), [
      sale('2026-06-10T09:00:00', 0.1),
      sale('2026-06-10T10:00:00', 0.2),
    ])

    expect(rows.find((r) => r.date === '06/10/2026').amount).toEqual(0.3)
  })

  it('keeps every day of the window, including days with no sales', () => {
    const rows = groupByDate(dayjs('06/01/2026'), dayjs('06/30/2026'), [
      sale('2026-06-10T09:00:00', 5),
    ])

    expect(rows).toHaveLength(30)
    expect(rows.filter((r) => r.amount === 0)).toHaveLength(29)
  })

  it('excludes a sale from another period, deliberately', () => {
    // This one IS meant to be dropped: selecting June means June.
    const rows = groupByDate(dayjs('06/01/2026'), dayjs('06/30/2026'), [
      sale('2026-06-10T09:00:00', 5),
      sale('2026-08-10T09:00:00', 999),
    ])

    expect(totalOf(rows)).toEqual(5)
  })

  it('loses nothing across a lifetime window built from unsorted sales', () => {
    // The API concatenates per-song/track/post transactions, so they arrive
    // unsorted. The window is built from the true min and max; every sale has to
    // survive it.
    const unsorted = [
      sale('2026-08-20T00:00:00', 25), // exactly midnight, last day
      sale('2026-06-15T10:00:00', 10),
      sale('2026-07-04T23:59:59', 65),
    ]
    const rows = groupByDate(
      dayjs('2026-06-15').startOf('month'),
      dayjs('2026-08-20').endOf('month'),
      unsorted
    )

    expect(totalOf(rows)).toEqual(100)
  })

  it('returns empty days rather than throwing when there are no sales', () => {
    // A report for an artist with nothing sold yet can arrive with transactions
    // null. Reducing over that threw and took the whole earnings panel down.
    expect(() => groupByDate(undefined, undefined, null)).not.toThrow()
    expect(() => groupByDate(undefined, undefined, undefined)).not.toThrow()
    expect(totalOf(groupByDate(undefined, undefined, []))).toEqual(0)
  })

  it('counts a sale dated ahead of the viewer clock', () => {
    // Clock skew, or a device in a timezone behind the server. The sale is real
    // and inside the month; showing a smaller total than the artist actually
    // earned is the worst way to be wrong here.
    const ahead = dayjs().add(2, 'day')
    if (!ahead.isSame(dayjs(), 'month')) return // month boundary, not the case under test

    const rows = groupByDate(undefined, undefined, [
      sale(ahead.toISOString(), 42),
    ])

    expect(totalOf(rows)).toEqual(42)
  })
})
