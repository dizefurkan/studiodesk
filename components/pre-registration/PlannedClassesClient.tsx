'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { CalendarDays, Clock, MapPin, Plus, Users, Wallet } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { COMMITTED_ENTRY_STATUSES, ENTRY_STATUSES } from '@/lib/crm/plannedClasses'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { EntryStatusBadge, PlannedClassStatusBadge } from './EntryStatusBadge'
import { PlannedClassFormDialog } from './PlannedClassFormDialog'
import { dateOnlyToDate, type PlannedClassListItem, type PlannedClassesOverview } from './types'

/** Planned classes as cards: who wants in, who paid, who might, who waits for another date. */
export function PlannedClassesClient({ overview }: { overview: PlannedClassesOverview }) {
  const t = useTranslations('preRegistration')
  const [formOpen, setFormOpen] = useState(false)
  const { classes, options } = overview
  const planned = classes.filter((c) => c.status === 'planned')
  const closed = classes.filter((c) => c.status !== 'planned')

  const addButton = (
    <Button onClick={() => setFormOpen(true)}>
      <Plus /> {t('newClass')}
    </Button>
  )

  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('description')} action={classes.length > 0 ? addButton : undefined} />

      {classes.length === 0 ? (
        <EmptyState title={t('empty.title')} description={t('empty.description')} action={addButton} />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">{t('sections.planned')}</h2>
            {planned.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('sections.noPlanned')}</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {planned.map((c) => (
                  <ClassCard key={c.id} item={c} />
                ))}
              </div>
            )}
          </section>
          {closed.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">{t('sections.closed')}</h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {closed.map((c) => (
                  <ClassCard key={c.id} item={c} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <PlannedClassFormDialog open={formOpen} onOpenChange={setFormOpen} options={options} />
    </div>
  )
}

function ClassCard({ item }: { item: PlannedClassListItem }) {
  const t = useTranslations('preRegistration')
  const { currency } = useOrganizationPrefs()
  const start = dateOnlyToDate(item.startDate)
  const committed = COMMITTED_ENTRY_STATUSES.reduce((sum, s) => sum + item.counts[s], 0)
  const total = ENTRY_STATUSES.reduce((sum, s) => sum + item.counts[s], 0)
  const fill = item.capacity ? Math.min(100, Math.round((committed / item.capacity) * 100)) : null

  return (
    <Link href={`/dashboard/pre-registration/${item.id}`} className="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <Card className={cn('h-full gap-3 transition-colors hover:bg-muted/40', item.status === 'cancelled' && 'opacity-70')}>
        <CardHeader className="gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="text-base leading-snug">{item.name}</CardTitle>
            <PlannedClassStatusBadge status={item.status} className="shrink-0" />
          </div>
          <CardDescription className="flex flex-wrap gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3.5" />
              {start ? <FormattedDate value={start} /> : t('card.noDate')}
            </span>
            {item.scheduleNote && (
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3.5" /> {item.scheduleNote}
              </span>
            )}
            {(item.branchName || item.danceTypeName) && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" /> {[item.danceTypeName, item.branchName].filter(Boolean).join(' · ')}
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Users className="size-4 text-muted-foreground" />
              {item.capacity ? t('card.capacity', { count: committed, capacity: item.capacity }) : t('card.committed', { count: committed })}
            </span>
            {item.counts.depositTotal > 0 && (
              <span className="inline-flex items-center gap-1 text-muted-foreground tabular-nums">
                <Wallet className="size-3.5" /> {formatCurrency(item.counts.depositTotal, currency)}
              </span>
            )}
          </div>
          {fill !== null && (
            <div
              className="h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={committed}
              aria-valuemin={0}
              aria-valuemax={item.capacity ?? undefined}
              aria-label={t('card.capacityLabel')}
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${fill}%` }} />
            </div>
          )}
          {total === 0 ? (
            <p className="text-sm text-muted-foreground">{t('card.nobody')}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {ENTRY_STATUSES.filter((s) => item.counts[s] > 0).map((s) => (
                <span key={s} className="inline-flex items-center gap-1">
                  <EntryStatusBadge status={s} />
                  <span className="text-sm tabular-nums text-muted-foreground">{item.counts[s]}</span>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </Link>
  )
}
