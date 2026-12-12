import * as React from 'react'

import { cn } from 'src/lib/utils'
import { Label } from 'src/ui/label'

interface FieldProps {
  label?: React.ReactNode
  htmlFor?: string
  hint?: React.ReactNode
  error?: React.ReactNode
  className?: string
  children: React.ReactNode
}

// Consistent label + hint + control + error layout for forms. Wrap any control
// (Input, Select, native input) so fields stop re-implementing this per-field.
const Field = ({
  label,
  htmlFor,
  hint,
  error,
  className,
  children,
}: FieldProps) => {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <Label htmlFor={htmlFor} className="text-foreground">
          {label}
        </Label>
      ) : null}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {children}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}

export { Field }
