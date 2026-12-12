import dayjs from 'dayjs'

// Mock data for Storybook / Jest. Spreads sales across the current month so the
// default (current-month) chart view renders bars, plus realistic lifetime
// aggregates for the glance.
export const standard = () => {
  const start = dayjs().startOf('month')
  const daysSoFar = dayjs().date()

  const transactions = Array.from({ length: daysSoFar }).flatMap((_, i) => {
    const date = start.add(i, 'day')
    const salesToday = (i * 7) % 4
    return Array.from({ length: salesToday }).map((__, j) => ({
      id: `${i}-${j}`,
      amount: 3 + ((i * 5 + j * 3) % 12),
      createdAt: date.toISOString(),
    }))
  })

  return {
    revenueReport: {
      id: 42,
      createdAt: dayjs().toISOString(),
      artist: { id: 'artist-1', name: 'Aura Grove' },
      transactions,
      releases: [],
      lifetimeUnitSales: 4128,
      premiumPurchases: 312,
      grossRevenue: 61540,
      lifetimeEarnings: 48210,
    },
  }
}
