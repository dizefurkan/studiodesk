'use client'

import { useTranslations } from 'next-intl'
import { format } from 'date-fns'
import { useRouter } from '@/i18n/navigation'
import { addDaysToDateString, parseDateOnly } from '@/lib/i18n/dates'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { DatePicker } from '@/components/common/DatePicker'
import { BULK_MAX_DAYS } from '@/lib/attendance/bulkLimits'

/** Picks the period of the bulk attendance sheet; the choice lives in the URL. */
export function BulkPeriodPicker({ from, to, today }: { from: string; to: string; today: string }) {
  const t = useTranslations('bulkAttendance')
  const router = useRouter()

  const go = (nextFrom: string, nextTo: string) => router.push(`/dashboard/attendance/bulk?from=${nextFrom}&to=${nextTo}`)
  const toStr = (d: Date) => format(d, 'yyyy-MM-dd')

  const presets = [
    { label: t('last7'), from: addDaysToDateString(today, -6) },
    { label: t('last14'), from: addDaysToDateString(today, -13) },
    { label: t('last30'), from: addDaysToDateString(today, -(BULK_MAX_DAYS - 1)) },
  ]

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
      <Field className="sm:w-48">
        <FieldLabel htmlFor="bulk-from">{t('from')}</FieldLabel>
        <DatePicker
          id="bulk-from"
          value={parseDateOnly(from)}
          onDateChange={(d) => go(toStr(d), to < toStr(d) ? toStr(d) : to)}
          disabled={(d) => toStr(d) > today}
        />
      </Field>
      <Field className="sm:w-48">
        <FieldLabel htmlFor="bulk-to">{t('to')}</FieldLabel>
        <DatePicker
          id="bulk-to"
          value={parseDateOnly(to)}
          onDateChange={(d) => go(from > toStr(d) ? toStr(d) : from, toStr(d))}
          disabled={(d) => toStr(d) > today}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <Button key={p.label} variant="outline" size="sm" onClick={() => go(p.from, today)}>
            {p.label}
          </Button>
        ))}
      </div>
    </div>
  )
}
