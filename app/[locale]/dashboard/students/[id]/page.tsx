import { notFound } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { ArrowLeft, Cake, CreditCard, Mail, Pencil, Phone } from 'lucide-react'
import { formatCurrency } from '@/lib/utils/format'
import { Link } from '@/i18n/navigation'
import { getStudent, getStudentPackages } from '@/lib/actions/students.actions'
import { getPackages } from '@/lib/actions/packages.actions'
import { getOrganization } from '@/lib/auth/getOrganization'
import { getEntityHistory, getStudentAttendanceHistory, getStudentPackageHistory } from '@/lib/actions/history.actions'
import { formatDay, parseDateOnly, todayInTimeZone } from '@/lib/i18n/dates'
import { getLabels, getStudentLabelIds } from '@/lib/actions/labels.actions'
import { ageOn, daysUntilBirthday } from '@/lib/students/birthday'
import { LabelPicker } from '@/components/labels/LabelPicker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { StudentCredits } from '@/components/students/StudentCredits'
import { StudentPurchaseDialog } from '@/components/students/StudentPurchaseDialog'
import { StudentBalance } from '@/components/students/StudentBalance'
import { getStudentBalance } from '@/lib/actions/balance.actions'
import { StudentStatusButton } from '@/components/students/StudentStatusButton'
import { StudentCoursesSection } from '@/components/students/StudentCoursesSection'
import { StudentHistory, type AttendanceHistoryItem, type PackageHistoryItem } from '@/components/students/StudentHistory'
import { ActivityTimelineWrapper } from '@/components/history/ActivityTimelineWrapper'
import { StudentPaymentPromises } from '@/components/crm/StudentPaymentPromises'
import { getCrmOptions, getStudentPaymentPromises } from '@/lib/actions/crm.actions'
import { StudentNotes } from '@/components/notes/StudentNotes'
import { getStudentNotes } from '@/lib/actions/notes.actions'

export default async function StudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const tx = await getTranslations('studentDetail')
  const td = await getTranslations('detailPages')
  const tt = await getTranslations('detailTabs')
  const ts = await getTranslations('studentStatus')
  const locale = await getLocale()
  const { id } = await params
  const { purchase } = await searchParams
  const result = await getStudent(id)
  if (result.error || !result.data) notFound()

  const student = result.data
  const organization = await getOrganization()
  const currency = organization?.currency || 'TRY'

  const [packagesResult, availablePackagesResult, attendanceResult, packageHistoryResult, entityHistory, labelsResult, studentLabels, promisesResult, crmOptions, studentNotes, balanceResult] =
    await Promise.all([
      getStudentPackages(id),
      getPackages(),
      getStudentAttendanceHistory(id),
      getStudentPackageHistory(id),
      getEntityHistory('student', id, 20),
      getLabels(),
      getStudentLabelIds(id),
      // Payment promises: empty for instructors (no CRM access)
      getStudentPaymentPromises(id),
      getCrmOptions(),
      getStudentNotes(id),
      getStudentBalance(id),
    ])
  const tb = await getTranslations('birthdays')
  const today = todayInTimeZone(organization?.timezone)
  const birthDate = student.birth_date
  const birthdayIn = birthDate ? daysUntilBirthday(birthDate, today) : null

  const attendance = (attendanceResult.data ?? []) as AttendanceHistoryItem[]
  const purchases = (packageHistoryResult.data ?? []) as PackageHistoryItem[]
  const present = attendance.filter((a) => a.is_present !== false)
  const lastLesson = present
    .map((a) => a.course_sessions?.session_date)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1)
  // Card holders (e.g. Multisport) pay per visit through the card: credits, balance and payment
  // promises only matter for them when something is actually there.
  const card = student.payment_card && !student.payment_card.deleted_at ? student.payment_card : null
  const monthPrefix = today.slice(0, 7)
  const cardVisits = card ? present.filter((a) => a.payment_card_id === card.id) : []
  const cardVisitsThisMonth = cardVisits.filter((a) => a.course_sessions?.session_date?.startsWith(monthPrefix)).length
  const activeCredits = (packagesResult.data ?? []).some(
    (p) => p.remaining_credits < 0 || (p.remaining_credits > 0 && (!p.expire_date || p.expire_date.slice(0, 10) >= today))
  )
  const showCredits = !card || activeCredits
  const showBalance = !!balanceResult.data && (!card || balanceResult.data.balance !== 0)
  const showPromises = !!promisesResult.data && !!crmOptions.data && (!card || promisesResult.data.length > 0)
  const initials = `${student.first_name[0] ?? ''}${student.last_name[0] ?? ''}`.toLocaleUpperCase(locale)

  const purchaseDialog = (
    <StudentPurchaseDialog
      studentId={id}
      packages={availablePackagesResult.data || []}
      currency={currency}
      balance={balanceResult.data?.balance ?? 0}
      defaultOpen={purchase === '1'}
    />
  )

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link href="/dashboard/students" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {tx('backToList')}
      </Link>

      {/* Identity + actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-highlight font-display text-xl font-medium text-highlight-foreground">
            {initials}
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight sm:text-3xl">
                {student.first_name} {student.last_name}
              </h1>
              {card && (
                <Badge variant="secondary">
                  <CreditCard /> {card.name}
                </Badge>
              )}
              {!student.is_active && <Badge variant="outline">{ts('passive')}</Badge>}
              {birthdayIn === 0 && (
                <Badge className="bg-highlight text-highlight-foreground">
                  <Cake /> {tb('today')}
                </Badge>
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {student.phone && (
                <a href={`tel:${student.phone}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                  <Phone className="size-3.5" /> {student.phone}
                </a>
              )}
              {student.email && (
                <a href={`mailto:${student.email}`} className="inline-flex min-w-0 items-center gap-1.5 hover:text-foreground">
                  <Mail className="size-3.5 shrink-0" /> <span className="truncate">{student.email}</span>
                </a>
              )}
            </div>
            <div className="mt-2">
              <LabelPicker
                target="student"
                id={student.id}
                labels={(labelsResult.data ?? []).map((l) => ({ id: l.id, name: l.name }))}
                selectedIds={studentLabels.data ?? []}
              />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {purchaseDialog}
          {birthdayIn === 0 && student.is_active && (
            <Button asChild variant="outline">
              <Link href="/dashboard/messages?audience=birthday&category=birthday">
                <Cake /> {tb('celebrate')}
              </Link>
            </Button>
          )}
          <StudentStatusButton
            studentId={student.id}
            name={`${student.first_name} ${student.last_name}`}
            isActive={student.is_active}
          />
          <Button asChild variant="outline">
            <Link href={`/dashboard/students/${student.id}/edit`}>
              <Pencil /> {td('edit')}
            </Link>
          </Button>
        </div>
      </div>

      {!student.is_active && (
        <p className="rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          {ts('passiveNotice')}
          {student.status_changed_at && (
            <>
              {' '}
              {ts('passiveSince', { date: formatDay(locale, new Date(student.status_changed_at)) })}
            </>
          )}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_320px] xl:items-start">
        {/* Main: what happened */}
        <Tabs defaultValue="courses" className="min-w-0 xl:order-1">
          <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b border-border [&>button]:flex-none [&>button]:px-3 [&>button]:after:bottom-[-4px]!">
            <TabsTrigger value="courses">{tt('courses')}</TabsTrigger>
            <TabsTrigger value="attendance">
              {tt('attendance')} <span className="text-muted-foreground">{attendance.length}</span>
            </TabsTrigger>
            <TabsTrigger value="purchases">
              {tt('purchases')} <span className="text-muted-foreground">{purchases.length}</span>
            </TabsTrigger>
            <TabsTrigger value="activity">{tt('activity')}</TabsTrigger>
          </TabsList>
          <TabsContent value="courses" className="pt-3">
            {/* Reloads its own data; the key makes it refetch when credits change (e.g. after a correction) */}
            <StudentCoursesSection
              key={(packagesResult.data ?? []).map((p) => `${p.id}:${p.remaining_credits}`).join(',')}
              studentId={id}
              cardName={card?.name ?? null}
            />
          </TabsContent>
          <TabsContent value="attendance" className="pt-3">
            <StudentHistory view="attendance" attendanceHistory={attendance} packageHistory={purchases} />
          </TabsContent>
          <TabsContent value="purchases" className="pt-3">
            <StudentHistory view="credits" attendanceHistory={attendance} packageHistory={purchases} />
          </TabsContent>
          <TabsContent value="activity" className="pt-3">
            <ActivityTimelineWrapper
              entity="student"
              entityId={id}
              initialLogs={entityHistory || []}
              title={td('activityTimeline')}
              description={tx('timelineDescription')}
              showFullPage={false}
            />
          </TabsContent>
        </Tabs>

        {/* Side: what matters at the desk */}
        <aside className="order-first grid items-start gap-4 sm:grid-cols-2 xl:sticky xl:top-6 xl:order-2 xl:grid-cols-1">
          {card && (
            <Card className="gap-3 p-4">
              <div className="flex items-center gap-2">
                <CreditCard className="size-4 text-muted-foreground" />
                <h2 className="font-medium">{card.name}</h2>
              </div>
              <p className="text-sm text-muted-foreground">{tx('cardPays', { card: card.name })}</p>
              <dl className="grid grid-cols-3 gap-2 border-t border-border pt-3">
                <div>
                  <dt className="text-xs text-muted-foreground">{tx('cardVisitFee')}</dt>
                  <dd className="mt-1 text-sm font-medium tabular-nums">{formatCurrency(Number(card.visit_fee), currency)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{tx('cardThisMonth')}</dt>
                  <dd className="mt-1 text-sm font-medium tabular-nums">{cardVisitsThisMonth}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{tx('cardTotal')}</dt>
                  <dd className="mt-1 text-sm font-medium tabular-nums">{cardVisits.length}</dd>
                </div>
              </dl>
            </Card>
          )}

          {showCredits && (
            <StudentCredits
              packages={packagesResult.data || []}
              sellAction={
                <StudentPurchaseDialog
                  studentId={id}
                  packages={availablePackagesResult.data || []}
                  currency={currency}
                  balance={balanceResult.data?.balance ?? 0}
                />
              }
            />
          )}

          {showBalance && balanceResult.data && <StudentBalance studentId={id} balance={balanceResult.data} />}

          <StudentNotes
            studentId={id}
            studentName={`${student.first_name} ${student.last_name}`}
            open={studentNotes.open}
            done={studentNotes.done}
          />

          {showPromises && promisesResult.data && crmOptions.data && (
            <StudentPaymentPromises
              studentId={id}
              studentName={`${student.first_name} ${student.last_name}`}
              promises={promisesResult.data}
              options={crmOptions.data}
            />
          )}

          <Card className="gap-0 p-0">
            <dl className="grid grid-cols-2 divide-x divide-border">
              <div className="p-4">
                <dt className="text-xs text-muted-foreground">{tx('lessonsAttended')}</dt>
                <dd className="mt-1 font-display text-2xl font-medium tabular-nums">{present.length}</dd>
              </div>
              <div className="p-4">
                <dt className="text-xs text-muted-foreground">{tx('lastLesson')}</dt>
                <dd className="mt-1 text-sm font-medium">
                  {lastLesson ? formatDay(locale, parseDateOnly(lastLesson), 'medium') : '—'}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="gap-3 p-4">
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{tx('joined')}</span>
              <span>{formatDay(locale, new Date(student.created_at), 'medium')}</span>
            </div>
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{tb('birthday')}</span>
              {birthDate ? (
                <span className="text-right">
                  {formatDay(locale, parseDateOnly(birthDate), 'medium')}
                  <span className="text-muted-foreground"> · {tb('age', { age: ageOn(birthDate, today) })}</span>
                </span>
              ) : (
                <Link href={`/dashboard/students/${student.id}/edit`} className="text-muted-foreground hover:text-foreground">
                  {tb('add')}
                </Link>
              )}
            </div>
            {birthdayIn !== null && birthdayIn > 0 && birthdayIn <= 7 && (
              <p className="text-xs text-muted-foreground">{tb('inDays', { count: birthdayIn })}</p>
            )}
            {student.notes ? (
              <div className="border-t border-border pt-3">
                <p className="text-xs text-muted-foreground">{tx('notes')}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm">{student.notes}</p>
              </div>
            ) : (
              <Link
                href={`/dashboard/students/${student.id}/edit`}
                className="border-t border-border pt-3 text-sm text-muted-foreground hover:text-foreground"
              >
                {tx('addNote')}
              </Link>
            )}
          </Card>
        </aside>
      </div>
    </div>
  )
}
