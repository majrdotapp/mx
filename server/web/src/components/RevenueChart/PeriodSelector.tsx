import { useState } from 'react'

import dayjs from 'dayjs'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/ui/select'

interface PeriodSelectorProps {
  onChange: (value?: string) => void
}

const getRecentMonths = (n = 6) => {
  const months: dayjs.Dayjs[] = []
  for (let i = n; i >= 0; i--) {
    months.push(dayjs().subtract(i, 'month').startOf('month'))
  }
  return months
}

const PeriodSelector = ({ onChange }: PeriodSelectorProps) => {
  const [periods] = useState(getRecentMonths())
  const current = periods[periods.length - 1].format('MM/DD/YYYY')

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor="period"
        className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
      >
        Period
      </label>
      <Select defaultValue={current} onValueChange={(value) => onChange(value)}>
        <SelectTrigger
          id="period"
          aria-label="Earnings period"
          className="w-48"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {periods.map((period) => (
            <SelectItem
              key={period.format('MM/DD/YYYY')}
              value={period.format('MM/DD/YYYY')}
            >
              {period.format('MMMM YYYY')}
            </SelectItem>
          ))}
          <SelectItem value="lifetime">Lifetime</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}

export default PeriodSelector
