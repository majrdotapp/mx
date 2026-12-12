import React, { useEffect } from 'react'

import dayjs, { Dayjs } from 'dayjs'
import Decimal from 'decimal.js'
import {
  ComposedChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'

import CSVExport from 'src/components/CSVExport/CSVExport'

import PeriodSelector from './PeriodSelector'

interface RevenueChartProps {
  startDate?: dayjs.Dayjs
  endDate?: dayjs.Dayjs
  data: any
}

const INK = 'hsl(0, 0%, 9%)'
const AXIS = 'hsl(0, 0%, 42%)'
const HAIR = 'hsl(0, 0%, 90%)'
const HOVER = 'hsl(0, 0%, 96%)'

/**
 * The days a period covers, as bucket keys. These keys are also the FILTER:
 * groupByDate can only credit a sale to a day that appears here, so a day missing
 * from this list is money missing from the chart.
 *
 * Two things this gets right that the previous version did not:
 *
 * The end day is INCLUSIVE, compared at day granularity. It used to be
 * `current.isBefore(end)`, which only included the final day when `end` happened
 * to carry a time-of-day. Pass an end at midnight — the obvious thing to do — and
 * the last day silently vanished along with every sale on it. A single-day window
 * produced no days at all.
 *
 * The default window runs to the END OF THE MONTH, not to today. Truncating at
 * `today` made a display choice double as a filter, so a sale timestamped later
 * than the viewer's clock — clock skew, or a device in a behind timezone —
 * disappeared instead of showing up. Past months already ran to month-end, so
 * this also makes the current month consistent with them.
 */
export const getCalendarDays = (
  start: dayjs.Dayjs = dayjs().startOf('month'),
  end?: dayjs.Dayjs
) => {
  const last = end ?? start.endOf('month')
  const days = []
  let current = start.startOf('day')
  while (!current.isAfter(last, 'day')) {
    days.push(current.format('MM/DD/YYYY'))
    current = current.add(1, 'day')
  }
  return days
}

/**
 * Sum sales into one bucket per day of the period.
 *
 * A sale outside the period is skipped on purpose — that is what selecting a
 * month MEANS. The hazard is that the skip is indistinguishable from a bucket
 * that should have existed and didn't, so a mistake in the window shows up as
 * quietly smaller earnings rather than as an error. getCalendarDays is where
 * that has to be got right; this only reads it.
 */
export const groupByDate = (
  startDate: dayjs.Dayjs,
  endDate: dayjs.Dayjs | undefined,
  transactions: any
) => {
  const buckets = Object.fromEntries(
    getCalendarDays(startDate, endDate).map((date) => [
      date,
      { date, amount: 0 },
    ])
  )

  // `?? []` because a report with no sales yet can arrive with transactions
  // null, and reducing over that threw — taking the whole earnings panel down
  // for exactly the artists least able to tell a bug from having earned nothing.
  for (const transaction of transactions ?? []) {
    const date = dayjs(transaction.createdAt)
      .startOf('day')
      .format('MM/DD/YYYY')
    const bucket = buckets[date]

    if (!bucket) continue // outside the selected period

    bucket.amount = new Decimal(bucket.amount)
      .add(transaction.amount)
      .toNumber()
  }

  return Object.values(buckets)
}

const RevenueChart = ({ data }: RevenueChartProps) => {
  const [startDate, setStartDate] = React.useState<dayjs.Dayjs>(undefined)
  const [endDate, setEndDate] = React.useState<dayjs.Dayjs>(undefined)
  const [transactions, setTransactions] = React.useState<any[]>([])

  useEffect(() => {
    setTransactions(groupByDate(startDate, endDate, data.transactions))
    // endDate and the transactions themselves were missing here, so switching to
    // a window that changed only its END, or receiving sales after first paint,
    // left the chart rendering the previous period's totals.
  }, [startDate, endDate, data.transactions])

  const handlePeriodChange = (value?: string) => {
    if (value === 'lifetime') {
      // Don't assume data.transactions is sorted by createdAt — the API
      // concatenates per-song/track/post transactions, so it isn't. Span the
      // window from the true earliest to the true latest sale; otherwise
      // getCalendarDays seeds the wrong range and groupByDate silently drops
      // every sale that falls outside it.
      const times = (data.transactions ?? []).map((t) => dayjs(t.createdAt))

      if (times.length) {
        const min = times.reduce((a: Dayjs, b: Dayjs) =>
          b.isBefore(a) ? b : a
        )
        const max = times.reduce((a: Dayjs, b: Dayjs) => (b.isAfter(a) ? b : a))
        setStartDate(min.startOf('month'))
        setEndDate(max.endOf('month'))
      } else {
        setStartDate(dayjs().startOf('month'))
        setEndDate(dayjs().endOf('month'))
      }
    } else {
      setStartDate(dayjs(value))
      setEndDate(undefined)
    }
  }

  const total = transactions.reduce(
    (sum, point) => sum + (point?.amount ?? 0),
    0
  )

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <PeriodSelector onChange={handlePeriodChange} />
        <CSVExport data={data.transactions} />
      </div>
      <div
        role="img"
        aria-label={`Daily earnings bar chart. Total $${Math.round(
          total
        ).toLocaleString()} across ${transactions.length} day${
          transactions.length === 1 ? '' : 's'
        }.`}
      >
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart
            data={transactions}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={{ stroke: HAIR }}
              minTickGap={28}
              tick={{ fontSize: 11, fill: AXIS }}
              tickFormatter={(value) => dayjs(value).format('MM/DD')}
            />
            <YAxis
              width={52}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: AXIS }}
              tickFormatter={(amount) => `$${amount}`}
            />
            <Tooltip
              cursor={{ fill: HOVER }}
              contentStyle={{
                border: `1px solid ${HAIR}`,
                borderRadius: 2,
                fontSize: 12,
                boxShadow: 'none',
              }}
              labelStyle={{ color: AXIS }}
              formatter={(value) => [`$${value}`, 'Amount']}
            />
            <Bar
              dataKey="amount"
              fill={INK}
              radius={[2, 2, 0, 0]}
              maxBarSize={28}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export default RevenueChart
