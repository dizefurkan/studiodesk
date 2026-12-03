'use client'

import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { LeadStatus } from '@/lib/crm/constants'

/** Status colours: lime highlight for the trial, status tokens for waiting / won / lost. */
const STATUS_CLASS: Record<LeadStatus, string> = {
  new: 'bg-secondary text-secondary-foreground',
  contacted: 'border-border text-foreground',
  interested: 'border-primary/40 text-primary',
  trial: 'bg-highlight text-highlight-foreground',
  payment_pending: 'bg-warning/15 text-warning',
  won: 'bg-success/15 text-success',
  lost: 'bg-danger/10 text-danger',
}

export function LeadStatusBadge({ status, className }: { status: LeadStatus; className?: string }) {
  const t = useTranslations('crm.status')
  return (
    <Badge variant="outline" className={cn('border-transparent', STATUS_CLASS[status], className)}>
      {t(status)}
    </Badge>
  )
}
