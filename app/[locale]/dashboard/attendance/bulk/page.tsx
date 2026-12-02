import { getTranslations } from 'next-intl/server'
import { ArrowLeft } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { getOrganization } from '@/lib/auth/getOrganization'
import { addDaysToDateString, todayInTimeZone } from '@/lib/i18n/dates'
import { getBulkAttendanceLessons } from '@/lib/actions/bulk-attendance.actions'
import { PageHeader } from '@/components/common/PageHeader'
import { BulkAttendanceSheet } from '@/components/attendance/BulkAttendanceSheet'
import { BulkPeriodPicker } from '@/components/attendance/BulkPeriodPicker'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export default async function BulkAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const t = await getTranslations('bulkAttendance')
  const params = await searchParams
  const organization = await getOrganization()
  const today = todayInTimeZone(organization?.timezone)
  const to = typeof params.to === 'string' && DATE_RE.test(params.to) ? params.to : today
  const from = typeof params.from === 'string' && DATE_RE.test(params.from) ? params.from : addDaysToDateString(to, -6)

  const result = await getBulkAttendanceLessons(from, to)
  const data = result.data

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/dashboard/attendance"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {t('back')}
      </Link>
      <PageHeader title={t('title')} description={t('description')} />
      <BulkPeriodPicker from={data?.from ?? from} to={data?.to ?? to} today={today} />
      {result.error ? (
        <p className="text-sm text-destructive">{result.error}</p>
      ) : (
        <BulkAttendanceSheet key={`${data?.from}-${data?.to}`} lessons={data?.lessons ?? []} />
      )}
    </div>
  )
}
