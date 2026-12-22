import { getLocale, getTranslations } from 'next-intl/server'
import { ArrowRight, Cake, CalendarClock, Check, ClipboardCheck, Coins, HandCoins, MessageCircle, Phone, UserPlus } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { getOrganization } from '@/lib/auth/getOrganization'
import { getCurrentUserProfile } from '@/lib/auth/getCurrentUser'
import { createAdminClient } from '@/lib/supabase/admin'
import { getScheduleCourses, getSessionsInRange } from '@/lib/actions/schedule.actions'
import { getHistoryLogs } from '@/lib/actions/history.actions'
import { addDaysToDateString, formatDay, lastOccurrence, parseDateOnly, startOfDayInTimeZone, todayInTimeZone } from '@/lib/i18n/dates'
import { getDueLeadReminders, getOpenPaymentPromises } from '@/lib/actions/crm.actions'
import { formatCurrency } from '@/lib/utils/format'
import { daysUntilBirthday, nextBirthday, turningAge } from '@/lib/students/birthday'
import { creditBalance } from '@/lib/utils/credits'
import { normalizePhone, renderTemplate, whatsappLink } from '@/lib/messages/template'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LessonRow } from '@/components/attendance/LessonRow'
import { RevenueChart } from '@/components/dashboard/RevenueChart'
import { HistoryComponent } from '@/components/history/HistoryComponent'
import { NotesBoard } from '@/components/notes/NotesBoard'
import { getOpenNotes } from '@/lib/actions/notes.actions'

export default async function DashboardPage() {
  const t = await getTranslations()
  const tx = await getTranslations('home')
  const locale = await getLocale()
  const organization = await getOrganization()
  if (!organization) return null

  const currency = organization.currency || 'TRY'
  const today = todayInTimeZone(organization.timezone)
  const todayDate = parseDateOnly(today)
  const monthStart = today.slice(0, 8) + '01'
  const prevMonthStart = (() => {
    const d = new Date(todayDate.getFullYear(), todayDate.getMonth() - 1, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
  })()
  const chartStart = (() => {
    const d = new Date(todayDate.getFullYear(), todayDate.getMonth() - 11, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
  })()

  const admin = createAdminClient()
  const orgId = organization.id

  const [
    profile,
    { data: courses = [] },
    { data: sessions = [] },
    { count: studentCount },
    { data: income },
    { data: lowCredit },
    setup,
    recent,
    { data: withBirthdays },
    { data: dueFollowUps },
    { data: duePromises },
    notes,
  ] = await Promise.all([
    getCurrentUserProfile(),
    getScheduleCourses(),
    getSessionsInRange(addDaysToDateString(today, -6), today),
    admin
      .from('students')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .eq('is_active', true),
    admin
      .from('cash_transactions')
      .select('amount, created_at, branches!inner(organization_id)')
      .eq('branches.organization_id', orgId)
      .eq('type', 'income')
      .gte('created_at', chartStart),
    admin
      .from('student_packages')
      .select('id, remaining_credits, expire_date, students!inner(id, first_name, last_name, organization_id, deleted_at), packages(name)')
      .eq('students.organization_id', orgId)
      .is('students.deleted_at', null)
      .eq('students.is_active', true)
      // Card students pay per visit: nothing to renew
      .is('students.payment_card_id', null)
      .lte('remaining_credits', 1)
      .order('remaining_credits'),
    getSetupProgress(orgId),
    getHistoryLogs(5),
    admin
      .from('students')
      .select('id, first_name, last_name, birth_date')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .eq('is_active', true)
      .not('birth_date', 'is', null),
    // Lead follow-ups due today or earlier (empty for instructors)
    getDueLeadReminders(startOfDayInTimeZone(addDaysToDateString(today, 1), organization.timezone)),
    // Payment promises overdue or due within a week (empty for instructors)
    getOpenPaymentPromises(addDaysToDateString(today, 7)),
    getOpenNotes(),
  ])
  const startOfToday = startOfDayInTimeZone(today, organization.timezone)

  // Lessons today and attendance still to take this week
  const todayDow = todayDate.getDay()
  const takenFor = (courseId: string, date: string) =>
    sessions.find((s) => s.course_id === courseId && s.session_date === date && s.attendanceCount > 0)
  const todays = courses
    .filter((c) => c.day_of_week === todayDow)
    .map((course) => ({ course, date: today, session: takenFor(course.id, today) }))
  const pendingThisWeek = courses.filter((c) => !takenFor(c.id, lastOccurrence(c.day_of_week, today))).length

  // Students in today's lessons whose credits for that class type are running out (1 or less,
  // debt included): the moment to offer a package is when they walk in. Card holders pay per visit.
  const todayCourseIds = todays.map((r) => r.course.id)
  const { data: todayEnrolled } = todayCourseIds.length
    ? await admin
        .from('course_students')
        .select(
          'course_id, students!inner(id, first_name, last_name, phone, is_active, deleted_at, payment_card_id, organization_id, student_packages(remaining_credits, expire_date, purchase_date, packages(name, dance_type_id)))'
        )
        .in('course_id', todayCourseIds)
        .eq('students.organization_id', orgId)
        .eq('students.is_active', true)
        .is('students.deleted_at', null)
        .is('students.payment_card_id', null)
    : { data: [] }
  // The studio's payment reminder (as edited on the messages page), else the default text
  const { data: reminder } = todayCourseIds.length
    ? await admin
        .from('message_templates')
        .select('body')
        .eq('organization_id', orgId)
        .eq('default_key', 'paymentReminder')
        .maybeSingle()
    : { data: null }
  const reminderBody = reminder?.body ?? (t.raw('messages.defaults.paymentReminder.body') as string)
  const lowToday = (todayEnrolled ?? [])
    .flatMap((e) => {
      const r = todays.find((x) => x.course.id === e.course_id)
      const s = e.students
      if (!r || !s) return []
      const { balance } = creditBalance(
        (s.student_packages ?? []).map((sp) => ({
          remaining_credits: sp.remaining_credits,
          expire_date: sp.expire_date,
          dance_type_id: sp.packages?.dance_type_id,
        })),
        r.course.dance_type_id,
        today
      )
      if (balance > 1) return []
      // The package the reminder talks about: the latest one of this class type
      const latest = (s.student_packages ?? [])
        .filter((sp) => sp.packages?.dance_type_id === r.course.dance_type_id)
        .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))[0]
      const phone = normalizePhone(s.phone)
      const text = renderTemplate(reminderBody, {
        first_name: s.first_name ?? '',
        last_name: s.last_name ?? '',
        credits: String(balance),
        package: latest?.packages?.name ?? '',
        course: r.course.name,
        studio: organization.name ?? '',
      })
      return [{
        id: s.id,
        name: `${s.first_name} ${s.last_name}`,
        credits: balance,
        time: r.course.start_time.slice(0, 5),
        courseId: r.course.id,
        phone,
        whatsapp: phone ? whatsappLink(phone, text) : null,
      }]
    })
    .sort((a, b) => a.time.localeCompare(b.time) || a.credits - b.credits || a.name.localeCompare(b.name, locale))
  // One group per class, in lesson order
  const lowTodayByClass = todays
    .map((r) => ({
      key: r.course.id,
      time: r.course.start_time.slice(0, 5),
      course: r.course.name,
      students: lowToday.filter((s) => s.courseId === r.course.id),
    }))
    .filter((c) => c.students.length > 0)

  // Revenue: this month vs last month, and the last 12 months for the chart
  const months = Array.from({ length: 12 }, (_, i) => new Date(todayDate.getFullYear(), todayDate.getMonth() - 11 + i, 1))
  const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  const byMonth = new Map<string, number>()
  for (const row of income ?? []) {
    const key = row.created_at.slice(0, 7)
    byMonth.set(key, (byMonth.get(key) ?? 0) + (row.amount || 0))
  }
  const revenue = byMonth.get(monthStart.slice(0, 7)) ?? 0
  const lastMonthRevenue = byMonth.get(prevMonthStart.slice(0, 7)) ?? 0
  const change = lastMonthRevenue > 0 ? ((revenue - lastMonthRevenue) / lastMonthRevenue) * 100 : null
  const chartData = months.map((m) => ({
    name: new Intl.DateTimeFormat(locale, { month: 'short' }).format(m),
    revenue: byMonth.get(monthKey(m)) ?? 0,
  }))

  // Students whose last credit is about to run out (usable, not expired), one row per student
  const lowCreditStudents = new Map<string, { id: string; name: string; credits: number; pkg: string }>()
  for (const p of lowCredit ?? []) {
    if (p.expire_date && p.expire_date.slice(0, 10) < today) continue
    const s = p.students
    if (!s || lowCreditStudents.has(s.id)) continue
    lowCreditStudents.set(s.id, {
      id: s.id,
      name: `${s.first_name} ${s.last_name}`,
      credits: p.remaining_credits,
      pkg: p.packages?.name ?? '',
    })
  }
  const renewals = [...lowCreditStudents.values()].slice(0, 6)

  // Birthdays today and in the coming week
  const birthdays = (withBirthdays ?? [])
    .flatMap((s) => {
      if (!s.birth_date) return []
      const inDays = daysUntilBirthday(s.birth_date, today)
      if (inDays > 7) return []
      return [{
        id: s.id,
        name: `${s.first_name} ${s.last_name}`,
        inDays,
        date: nextBirthday(s.birth_date, today),
        age: turningAge(s.birth_date, today),
      }]
    })
    .sort((a, b) => a.inDays - b.inDays || a.name.localeCompare(b.name))
  const birthdaysToday = birthdays.filter((b) => b.inDays === 0).length

  const firstName = profile?.full_name?.split(' ')[0]

  return (
    <div className="space-y-6">
      {/* Greeting + the two things people come here to do */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {firstName ? tx('greeting', { name: firstName }) : tx('greetingNoName')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{formatDay(locale, todayDate, 'long')}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button asChild>
            <Link href="/dashboard/attendance">
              <ClipboardCheck /> {tx('takeAttendance')}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard/students/new">
              <UserPlus /> {tx('addStudent')}
            </Link>
          </Button>
        </div>
      </div>

      {setup.done < setup.steps.length && <SetupCard setup={setup} title={tx('setupTitle')} progressLabel={tx('setupProgress', { done: setup.done, total: setup.steps.length })} labels={{
        branches: tx('setup.branches'),
        danceTypes: tx('setup.danceTypes'),
        instructors: tx('setup.instructors'),
        rates: tx('setup.rates'),
        packages: tx('setup.packages'),
        courses: tx('setup.courses'),
      }} />}

      <NotesBoard notes={notes} />

      {/* Key numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tx('stats.students')} value={String(studentCount ?? 0)} href="/dashboard/students" />
        <Stat label={tx('stats.courses')} value={String(courses.length)} href="/dashboard/courses" />
        <Stat
          label={tx('stats.revenue')}
          value={formatCurrency(revenue, currency)}
          hint={
            change === null
              ? tx('stats.noLastMonth')
              : tx('stats.vsLastMonth', { change: `${change >= 0 ? '+' : ''}${change.toFixed(0)}%` })
          }
          hintTone={change === null ? undefined : change >= 0 ? 'up' : 'down'}
          href="/dashboard/cash-register"
        />
        <Stat
          label={tx('stats.pendingAttendance')}
          value={String(pendingThisWeek)}
          hint={tx('stats.thisWeek')}
          hintTone={pendingThisWeek > 0 ? 'warn' : undefined}
          href="/dashboard/attendance"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Today's lessons */}
        <Card className="gap-0 pb-0 lg:col-span-3">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle>{tx('todaysLessons')}</CardTitle>
            {todays.length > 0 && <CardDescription>{tx('lessonCount', { count: todays.length })}</CardDescription>}
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/calendar">
                  {tx('calendar')} <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          {todays.length === 0 ? (
            <CardContent className="py-8 text-center text-sm text-muted-foreground">{tx('noLessonsToday')}</CardContent>
          ) : (
            <div className="divide-y divide-border">
              {todays.map((r) => (
                <LessonRow
                  key={r.course.id}
                  {...r}
                  takeLabel={t('attendanceSheet.take')}
                  studentsLabel={t('attendanceSheet.studentCount', { count: r.course.studentCount })}
                />
              ))}
            </div>
          )}
        </Card>

        {/* Credits running out → sell a package */}
        <Card className="gap-0 pb-0 lg:col-span-2">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle>{tx('renewals')}</CardTitle>
            <CardDescription>{tx('renewalsDescription')}</CardDescription>
            {renewals.length > 0 && (
              <CardAction>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/dashboard/messages?audience=low_credits&category=payment_reminder">
                    <MessageCircle /> {tx('remind')}
                  </Link>
                </Button>
              </CardAction>
            )}
          </CardHeader>
          {renewals.length === 0 ? (
            <CardContent className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Check className="size-4 text-green-600" /> {tx('noRenewals')}
            </CardContent>
          ) : (
            <div className="divide-y divide-border">
              {renewals.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/dashboard/students/${s.id}`} className="block truncate text-sm font-medium hover:text-primary">
                      {s.name}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      {[s.pkg, tx('creditsLeft', { count: s.credits })].filter(Boolean).join(' • ')}
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/dashboard/students/${s.id}?purchase=1`}>{t('attendanceSheet.sellPackage')}</Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {lowToday.length > 0 && (
        <Card className="gap-0 pb-0">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2">
              <Coins className="size-4" /> {tx('lowToday.title')}
            </CardTitle>
            <CardDescription>{tx('lowToday.description', { count: lowToday.length })}</CardDescription>
          </CardHeader>
          <div className="divide-y divide-border">
            {lowTodayByClass.map((c) => (
              <section key={c.key} aria-label={c.course}>
                <h3 className="flex items-center gap-2 bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                  <span className="tabular-nums text-foreground">{c.time}</span>
                  <span className="truncate" title={c.course}>
                    {c.course}
                  </span>
                  <span className="ml-auto tabular-nums">{c.students.length}</span>
                </h3>
                <div className="divide-y divide-border">
                  {c.students.map((s) => (
                    <div key={s.id} className="flex min-w-0 items-center gap-3 px-4 py-2">
                      <span
                        className={cn(
                          'w-12 shrink-0 rounded-md py-0.5 text-center text-xs font-semibold tabular-nums',
                          s.credits <= 0 ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning'
                        )}
                      >
                        {tx('lowToday.credits', { count: s.credits })}
                      </span>
                      <Link
                        href={`/dashboard/students/${s.id}`}
                        className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary"
                      >
                        {s.name}
                      </Link>
                      {s.whatsapp && (
                        <Button asChild variant="ghost" size="icon-sm" className="shrink-0">
                          <a
                            href={s.whatsapp}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={tx('lowToday.whatsapp', { name: s.name })}
                            title={tx('lowToday.whatsapp', { name: s.name })}
                          >
                            <MessageCircle />
                          </a>
                        </Button>
                      )}
                      {s.phone && (
                        <Button asChild variant="ghost" size="icon-sm" className="shrink-0">
                          <a href={`tel:+${s.phone}`} aria-label={tx('lowToday.call', { name: s.name })} title={tx('lowToday.call', { name: s.name })}>
                            <Phone />
                          </a>
                        </Button>
                      )}
                      <Button asChild variant="outline" size="sm" className="shrink-0">
                        <Link href={`/dashboard/students/${s.id}?purchase=1`}>{t('attendanceSheet.sellPackage')}</Link>
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </Card>
      )}

      {duePromises.length > 0 && (
        <Card className="gap-0 pb-0">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2">
              <HandCoins className="size-4" /> {t('paymentPromises.homeTitle')}
            </CardTitle>
            <CardDescription>{t('paymentPromises.homeDescription')}</CardDescription>
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/payment-promises">
                  {t('paymentPromises.seeAll', { count: duePromises.length })} <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <div className="grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {duePromises.slice(0, 9).map((p) => (
              <div key={p.id} className="min-w-0 px-4 py-2.5">
                <Link
                  href={p.studentId ? `/dashboard/students/${p.studentId}` : `/dashboard/crm/${p.leadId}`}
                  className="block truncate text-sm font-medium hover:text-primary"
                >
                  {p.name}
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {p.dueDate < today && <span className="font-medium text-danger">{t('crm.home.overdue')} · </span>}
                  {p.dueDate === today && <span className="font-medium text-warning">{t('paymentPromises.today')} · </span>}
                  {formatDay(locale, parseDateOnly(p.dueDate), 'medium')}
                  {p.amount != null && <> · {formatCurrency(Number(p.amount), currency)}</>}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {dueFollowUps.length > 0 && (
        <Card className="gap-0 pb-0">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="size-4" /> {t('crm.home.title')}
            </CardTitle>
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/crm">
                  {t('crm.home.seeAll')} <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <div className="grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {dueFollowUps.slice(0, 9).map((r) => (
              <div key={r.id} className="min-w-0 px-4 py-2.5">
                <Link href={`/dashboard/crm/${r.leadId}`} className="block truncate text-sm font-medium hover:text-primary">
                  {r.leadName}
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {r.dueAt < startOfToday && <span className="font-medium text-danger">{t('crm.home.overdue')} · </span>}
                  {new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: organization.timezone || undefined }).format(new Date(r.dueAt))}
                  {r.note && <> · {r.note}</>}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {birthdays.length > 0 && (
        <Card className="gap-0 pb-0">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2">
              <Cake className="size-4" /> {tx('birthdays.title')}
            </CardTitle>
            <CardDescription>{tx('birthdays.description')}</CardDescription>
            {birthdaysToday > 0 && (
              <CardAction>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/dashboard/messages?audience=birthday&category=birthday">
                    <MessageCircle /> {tx('birthdays.celebrate')}
                  </Link>
                </Button>
              </CardAction>
            )}
          </CardHeader>
          <div className="grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {birthdays.slice(0, 9).map((b) => (
              <div key={b.id} className="flex items-center gap-3 px-4 py-2.5">
                <span
                  className={cn(
                    'flex size-9 shrink-0 flex-col items-center justify-center rounded-lg text-[10px] leading-tight',
                    b.inDays === 0 ? 'bg-highlight text-highlight-foreground' : 'bg-muted text-muted-foreground'
                  )}
                >
                  <span className="font-semibold">{parseDateOnly(b.date).getDate()}</span>
                  <span>{new Intl.DateTimeFormat(locale, { month: 'short' }).format(parseDateOnly(b.date))}</span>
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/dashboard/students/${b.id}`} className="block truncate text-sm font-medium hover:text-primary">
                    {b.name}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">
                    {b.inDays === 0
                      ? tx('birthdays.today', { age: b.age })
                      : tx('birthdays.inDays', { count: b.inDays, age: b.age })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <RevenueChart data={chartData} currency={currency} />
        </div>
        <div className="lg:col-span-2">
          <HistoryComponent logs={recent} title={t('dashboard.recentActivity')} maxItems={5} />
        </div>
      </div>
    </div>
  )
}

function Stat({
  label,
  value,
  hint,
  hintTone,
  href,
}: {
  label: string
  value: string
  hint?: string
  hintTone?: 'up' | 'down' | 'warn'
  href: string
}) {
  return (
    <Link href={href} className="group">
      <Card className="h-full gap-1 p-4 transition-colors group-hover:border-primary/40">
        <p className="truncate text-xs text-muted-foreground sm:text-sm">{label}</p>
        <p className="truncate text-xl font-bold tabular-nums text-foreground sm:text-2xl">{value}</p>
        {hint && (
          <p
            className={cn(
              'truncate text-xs',
              hintTone === 'up' && 'text-green-700 dark:text-green-400',
              hintTone === 'down' && 'text-red-700 dark:text-red-400',
              hintTone === 'warn' && 'text-amber-700 dark:text-amber-400',
              !hintTone && 'text-muted-foreground'
            )}
          >
            {hint}
          </p>
        )}
      </Card>
    </Link>
  )
}

type SetupStep = { key: 'branches' | 'danceTypes' | 'instructors' | 'rates' | 'packages' | 'courses'; done: boolean; href: string }

async function getSetupProgress(orgId: string): Promise<{ steps: SetupStep[]; done: number }> {
  const admin = createAdminClient()
  const [branches, danceTypes, instructors, rates, packages, courses] = await Promise.all([
    admin.from('branches').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).is('deleted_at', null),
    admin.from('dance_types').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).is('deleted_at', null),
    admin.from('instructors').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).is('deleted_at', null),
    admin
      .from('instructor_rates')
      .select('id, branches!inner(organization_id)', { count: 'exact', head: true })
      .eq('branches.organization_id', orgId),
    admin.from('packages').select('id', { count: 'exact', head: true }).eq('organization_id', orgId).is('deleted_at', null),
    admin
      .from('courses')
      .select('id, branches!inner(organization_id)', { count: 'exact', head: true })
      .eq('branches.organization_id', orgId)
      .is('deleted_at', null),
  ])
  const steps: SetupStep[] = [
    { key: 'branches', done: (branches.count ?? 0) > 0, href: '/dashboard/branches' },
    { key: 'danceTypes', done: (danceTypes.count ?? 0) > 0, href: '/dashboard/dance-types' },
    { key: 'instructors', done: (instructors.count ?? 0) > 0, href: '/dashboard/instructors' },
    { key: 'rates', done: (rates.count ?? 0) > 0, href: '/dashboard/instructor-rates' },
    { key: 'packages', done: (packages.count ?? 0) > 0, href: '/dashboard/packages' },
    { key: 'courses', done: (courses.count ?? 0) > 0, href: '/dashboard/courses' },
  ]
  return { steps, done: steps.filter((s) => s.done).length }
}

function SetupCard({
  setup,
  title,
  progressLabel,
  labels,
}: {
  setup: { steps: SetupStep[]; done: number }
  title: string
  progressLabel: string
  labels: Record<SetupStep['key'], string>
}) {
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-medium text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground">{progressLabel}</p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{ width: `${(setup.done / setup.steps.length) * 100}%` }} />
      </div>
      <div className="flex flex-wrap gap-2">
        {setup.steps.map((s) => (
          <Button key={s.key} asChild variant={s.done ? 'ghost' : 'outline'} size="sm" className={cn(s.done && 'text-muted-foreground line-through')}>
            <Link href={s.href}>
              {s.done && <Check />} {labels[s.key]}
            </Link>
          </Button>
        ))}
      </div>
    </Card>
  )
}
