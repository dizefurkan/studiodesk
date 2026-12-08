'use client'

import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { EntryStatus, PlannedClassStatus } from '@/lib/crm/plannedClasses'

/** Paid = success, sure = primary, maybe = highlight, waiting = neutral, dropped = danger. */
const ENTRY_CLASS: Record<EntryStatus, string> = {
  confirmed: 'border-primary/40 text-primary',
  deposit: 'border-transparent bg-success/15 text-success',
  maybe: 'border-transparent bg-highlight text-highlight-foreground',
  other_date: 'border-transparent bg-secondary text-secondary-foreground',
  cancelled: 'border-transparent bg-danger/10 text-danger',
}

export function EntryStatusBadge({ status, className }: { status: EntryStatus; className?: string }) {
  const t = useTranslations('preRegistration.entryStatus')
  return (
    <Badge variant="outline" className={cn(ENTRY_CLASS[status], className)}>
      {t(status)}
    </Badge>
  )
}

const CLASS_CLASS: Record<PlannedClassStatus, string> = {
  planned: 'border-transparent bg-highlight text-highlight-foreground',
  opened: 'border-transparent bg-success/15 text-success',
  cancelled: 'border-transparent bg-danger/10 text-danger',
}

export function PlannedClassStatusBadge({ status, className }: { status: PlannedClassStatus; className?: string }) {
  const t = useTranslations('preRegistration.classStatus')
  return (
    <Badge variant="outline" className={cn(CLASS_CLASS[status], className)}>
      {t(status)}
    </Badge>
  )
}
