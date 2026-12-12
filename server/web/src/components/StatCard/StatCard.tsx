import { cn } from 'src/lib/utils'

interface StatCardProps {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  tone?: 'default' | 'invert'
  className?: string
}

const StatCard = ({
  label,
  value,
  hint,
  tone = 'default',
  className,
}: StatCardProps) => {
  const inverted = tone === 'invert'

  return (
    <div
      className={cn(
        'flex min-h-[92px] flex-col justify-between border p-3.5',
        inverted
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-card text-card-foreground',
        className
      )}
    >
      <span
        className={cn(
          'font-mono text-[11px] uppercase tracking-wider',
          inverted ? 'text-primary-foreground/65' : 'text-muted-foreground'
        )}
      >
        {label}
      </span>
      <span className="mt-2 font-mono text-2xl font-semibold tabular-nums">
        {value}
      </span>
      {hint ? (
        <span
          className={cn(
            'mt-1 text-xs',
            inverted ? 'text-primary-foreground/65' : 'text-muted-foreground'
          )}
        >
          {hint}
        </span>
      ) : null}
    </div>
  )
}

export default StatCard
