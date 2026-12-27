import type { ReactNode } from 'react'
import { cn } from '../../utils/cn'

interface CardProps {
  children: ReactNode
  className?: string
}

export function Card({ children, className }: CardProps) {
  return (
    <div className={cn('panel min-w-0', className)}>{children}</div>
  )
}

interface CardHeaderProps {
  title: string
  subtitle?: string
  action?: ReactNode
  className?: string
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: CardHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6 sm:py-4',
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <h2 className="font-serif-display text-lg break-words text-heading">{title}</h2>
        {subtitle ? (
          <p className="mt-0.5 text-xs break-words text-muted">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}

export function CardBody({ children, className }: CardProps) {
  return <div className={cn('px-4 py-4 sm:px-6 sm:py-5', className)}>{children}</div>
}
