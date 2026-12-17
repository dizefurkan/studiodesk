'use client'

import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/common/PageHeader'
import { SearchInput } from '@/components/table/search-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState } from '@/components/common/EmptyState'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { PaymentPromiseDialog, type PromiseFormValue } from '@/components/crm/PaymentPromiseDialog'
import type { PromiseCourse, PromiseStudent } from '@/components/crm/PromiseStudentPicker'
import { CollectPromiseDialog, type CollectTarget } from '@/components/crm/CollectPromiseDialog'
import { dateOnlyToDate, type CrmOptions } from '@/components/crm/types'
import { useServerAction } from '@/hooks/useServerAction'
import { cancelPaymentPromise, type getOpenPaymentPromises } from '@/lib/actions/crm.actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

type OpenPromise = Awaited<ReturnType<typeof getOpenPaymentPromises>>['data'][number]

const WHEN = ['all', 'overdue', 'today', 'week', 'later'] as const
type When = (typeof WHEN)[number]
const WHO = ['all', 'students', 'leads', 'onCredit'] as const
type Who = (typeof WHO)[number]
const SORTS = ['dueAsc', 'dueDesc', 'amountDesc', 'name'] as const
type Sort = (typeof SORTS)[number]
const ALL = 'all'

/** 'YYYY-MM-DD' + n days */
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Everyone who said they will pay later, whether they came from a lead or not. */
export function PaymentPromisesClient({
  promises,
  students,
  courses,
  options,
  today,
}: {
  promises: OpenPromise[]
  students: PromiseStudent[]
  courses: PromiseCourse[]
  options: CrmOptions
  today: string
}) {
  const t = useTranslations('paymentPromises')
  const tp = useTranslations('crm.promises')
  const td = useTranslations('crm.detail')
  const { currency } = useOrganizationPrefs()
  const confirm = useConfirm()
  const { run } = useServerAction()
  const [dialog, setDialog] = useState<{ open: boolean; promise?: PromiseFormValue }>({ open: false })
  const [collect, setCollect] = useState<CollectTarget | null>(null)
  const locale = useLocale()
  const [query, setQuery] = useState('')
  const [when, setWhen] = useState<When>('all')
  const [who, setWho] = useState<Who>('all')
  const [packageId, setPackageId] = useState(ALL)
  const [sort, setSort] = useState<Sort>('dueAsc')

  // Packages the open promises are for, for the package filter
  const packageOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of promises) if (p.packageId && p.packageName) map.set(p.packageId, p.packageName)
    return [...map].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, locale))
  }, [promises, locale])

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale)
    const weekEnd = addDays(today, 7)
    const rows = promises.filter((p) => {
      if (q && ![p.name, p.note, p.packageName].some((v) => (v ?? '').toLocaleLowerCase(locale).includes(q))) return false
      if (when === 'overdue' && !(p.dueDate < today)) return false
      if (when === 'today' && p.dueDate !== today) return false
      if (when === 'week' && !(p.dueDate >= today && p.dueDate <= weekEnd)) return false
      if (when === 'later' && !(p.dueDate > weekEnd)) return false
      if (who === 'students' && !p.studentId) return false
      if (who === 'leads' && p.studentId) return false
      if (who === 'onCredit' && !p.onCredit) return false
      if (packageId !== ALL && p.packageId !== packageId) return false
      return true
    })
    const byName = (a: OpenPromise, b: OpenPromise) => a.name.localeCompare(b.name, locale)
    return rows.sort((a, b) =>
      sort === 'dueDesc'
        ? b.dueDate.localeCompare(a.dueDate) || byName(a, b)
        : sort === 'amountDesc'
          ? Number(b.amount ?? 0) - Number(a.amount ?? 0) || byName(a, b)
          : sort === 'name'
            ? byName(a, b)
            : a.dueDate.localeCompare(b.dueDate) || byName(a, b)
    )
  }, [promises, query, when, who, packageId, sort, today, locale])

  const total = visible.reduce((sum, p) => sum + Number(p.amount ?? 0), 0)
  const overdueCount = promises.filter((p) => p.dueDate < today).length

  const filterSelect = <T extends string>(
    value: T,
    onChange: (v: T) => void,
    label: string,
    items: { value: T; label: string }[]
  ) => (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger className="w-auto max-w-60" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  const cancel = async (p: OpenPromise) => {
    if (
      !(await confirm({
        title: tp('cancelTitle', { name: p.name }),
        description: p.onCredit ? t('cancelOnCredit') : tp('cancelDescription'),
        confirmLabel: tp('cancel'),
        destructive: true,
      }))
    )
      return
    run(() => cancelPaymentPromise(p.id), { success: tp('cancelled') })
  }

  const addButton = (
    <Button onClick={() => setDialog({ open: true })}>
      <Plus /> {t('add')}
    </Button>
  )

  return (
    <div className="space-y-4 md:space-y-6">
      <PageHeader title={t('title')} description={t('description')} action={promises.length > 0 ? addButton : undefined} />

      {promises.length === 0 ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} action={addButton} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder={t('search')} />
            {filterSelect(
              when,
              setWhen,
              t('when'),
              WHEN.map((w) => ({
                value: w,
                label: w === 'overdue' ? t('whens.overdue', { count: overdueCount }) : t(`whens.${w}`),
              }))
            )}
            {filterSelect(who, setWho, t('who'), WHO.map((w) => ({ value: w, label: t(`whos.${w}`) })))}
            {packageOptions.length > 0 &&
              filterSelect(packageId, setPackageId, t('package'), [
                { value: ALL, label: t('allPackages') },
                ...packageOptions.map((o) => ({ value: o.id, label: o.name })),
              ])}
            {filterSelect(sort, setSort, t('sort'), SORTS.map((o) => ({ value: o, label: t(`sorts.${o}`) })))}
          </div>
          <p className="text-sm text-muted-foreground">
            {t('summary', { count: visible.length, total: formatCurrency(total, currency) })}
          </p>
          {visible.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">{t('noMatch')}</Card>
          ) : (
          <Card className="gap-0 divide-y divide-border p-0">
            {visible.map((p) => {
              const due = dateOnlyToDate(p.dueDate)
              const late = p.dueDate < today
              return (
                <div key={p.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={p.studentId ? `/dashboard/students/${p.studentId}` : `/dashboard/crm/${p.leadId}`}
                        className="truncate font-medium hover:underline"
                      >
                        {p.name}
                      </Link>
                      {!p.studentId && <Badge variant="outline">{tp('leadBadge')}</Badge>}
                      {late && (
                        <Badge variant="outline" className="border-transparent bg-danger/10 text-danger">
                          {tp('overdue')}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <span className={cn('tabular-nums', late && 'font-medium text-danger')}>
                        {due && <FormattedDate value={due} />}
                      </span>
                      {' · '}
                      {p.packageName ?? tp('noPackage')}
                      {p.note && <> · {p.note}</>}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {p.amount != null ? formatCurrency(Number(p.amount), currency) : '—'}
                  </span>
                  <div className="flex gap-1">
                    {p.studentId ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          setCollect({
                            id: p.id,
                            name: p.name,
                            amount: p.amount,
                            packageId: p.packageId,
                            branchId: p.branchId,
                            onCredit: p.onCredit,
                          })
                        }
                      >
                        {tp('collect')}
                      </Button>
                    ) : (
                      // Not a student yet: collected while enrolling, on the lead's page
                      <Button size="sm" asChild>
                        <Link href={`/dashboard/crm/${p.leadId}`}>{t('openLead')}</Link>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setDialog({
                          open: true,
                          promise: { id: p.id, dueDate: p.dueDate, amount: p.amount, packageId: p.packageId, branchId: p.branchId, note: p.note },
                        })
                      }
                    >
                      {td('edit')}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => cancel(p)}>
                      {tp('cancel')}
                    </Button>
                  </div>
                </div>
              )
            })}
          </Card>
          )}
        </>
      )}

      <PaymentPromiseDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((s) => ({ ...s, open }))}
        options={options}
        students={students}
        courses={courses}
        promise={dialog.promise}
      />
      <CollectPromiseDialog promise={collect} onOpenChange={(o) => !o && setCollect(null)} options={options} />
    </div>
  )
}
