'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRightLeft,
  CalendarClock,
  Edit2,
  GitMerge,
  Instagram,
  MessageCircle,
  MoreHorizontal,
  NotebookPen,
  Phone,
  Plus,
  StickyNote,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { Link, useRouter } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { DetailHeader } from '@/components/common/DetailHeader'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { useServerAction } from '@/hooks/useServerAction'
import {
  addLeadActivity,
  cancelPaymentPromise,
  deleteLead,
  deleteReminder,
  setReminderDone,
} from '@/lib/actions/crm.actions'
import { LEAD_STATUSES, MANUAL_ACTIVITY_TYPES, type LeadStatus, type ManualActivityType } from '@/lib/crm/constants'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { LeadStatusBadge } from './LeadStatusBadge'
import { LeadFormDialog } from './LeadFormDialog'
import { useLeadStatusChanger } from './LeadStatusChanger'
import { LeadMessageDialog } from './LeadMessageDialog'
import { ConvertLeadDialog, type ConvertTarget } from './ConvertLeadDialog'
import { MergeLeadDialog } from './MergeLeadDialog'
import { ReminderDialog, daysFromToday, localDateTimeIso } from './ReminderDialog'
import { PaymentPromiseDialog, type PromiseFormValue } from './PaymentPromiseDialog'
import { CollectPromiseDialog, type CollectTarget } from './CollectPromiseDialog'
import { LeadGroupPicker } from './LeadGroupPicker'
import { dateOnlyToDate, fullName, type CrmOptions, type CrmTemplate, type LeadDetail } from './types'

const ACTIVITY_ICON: Record<string, LucideIcon> = {
  call: Phone,
  whatsapp: MessageCircle,
  instagram: Instagram,
  meeting: Users,
  note: StickyNote,
  message: MessageCircle,
  status_change: ArrowRightLeft,
  payment_promise: Wallet,
  converted: UserCheck,
}

export function LeadDetailClient({
  detail,
  options,
  templates,
  studioName,
}: {
  detail: LeadDetail
  options: CrmOptions
  templates: CrmTemplate[]
  studioName: string
}) {
  const t = useTranslations('crm')
  const ts = useTranslations('crm.source')
  const tl = useTranslations('crm.lostReason')
  const router = useRouter()
  const confirm = useConfirm()
  const { lead, activities, reminders, promises } = detail
  const name = fullName(lead.firstName, lead.lastName)
  const isStudent = !!lead.student

  const [editOpen, setEditOpen] = useState(false)
  const [messageOpen, setMessageOpen] = useState(false)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [promiseDialog, setPromiseDialog] = useState<{ open: boolean; promise?: PromiseFormValue }>({ open: false })
  const [convertTarget, setConvertTarget] = useState<ConvertTarget | null>(null)
  const [collectTarget, setCollectTarget] = useState<CollectTarget | null>(null)
  const statusChanger = useLeadStatusChanger()

  const convert = (promise?: ConvertTarget['promise']) =>
    setConvertTarget({
      id: lead.id,
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      branchId: lead.branchId,
      courseId: lead.courseId,
      promise,
    })

  const remove = async () => {
    if (!(await confirm({ title: t('detail.deleteTitle', { name }), description: t('detail.deleteDescription'), destructive: true }))) return
    const res = await deleteLead(lead.id)
    if (res.error) return void toast.error(res.error)
    toast.success(t('detail.deleted'))
    router.push('/dashboard/crm')
  }

  const meta = (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <LeadStatusBadge status={lead.status} />
      <span>{ts(lead.source)}</span>
      {lead.sourceDetail && <span>· {lead.sourceDetail}</span>}
      {lead.branchName && <span>· {lead.branchName}</span>}
      <span>
        · {t('detail.addedOn')} <FormattedDate value={lead.createdAt} />
      </span>
    </span>
  )

  const actions = (
    <div className="hidden md:contents">
      {lead.phone && (
        <>
          <Button variant="outline" asChild>
            <a href={`tel:${lead.phone}`}>
              <Phone /> {t('row.call')}
            </a>
          </Button>
          <Button variant="outline" onClick={() => setMessageOpen(true)}>
            <MessageCircle /> {t('row.whatsapp')}
          </Button>
        </>
      )}
      {!isStudent && (
        <Button onClick={() => convert(null)}>
          <UserCheck /> {t('detail.convert')}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label={t('detail.more')}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Edit2 /> {t('detail.edit')}
          </DropdownMenuItem>
          {!isStudent && (
            <DropdownMenuItem onSelect={() => setMergeOpen(true)}>
              <GitMerge /> {t('detail.merge')}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={remove}>
            <Trash2 /> {t('detail.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )

  const focusComposer = () => {
    const box = document.getElementById('lead-composer-body') as HTMLTextAreaElement | null
    box?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    box?.focus({ preventScroll: true })
  }

  // Phone: the actions sit in a bar above the home indicator, one thumb away
  const mobileBar = (
    <nav
      aria-label={t('detail.more')}
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t bg-background/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden"
    >
      <Button variant="ghost" className="h-auto flex-col gap-0.5 py-1.5 text-xs" asChild={!!lead.phone} disabled={!lead.phone}>
        {lead.phone ? (
          <a href={`tel:${lead.phone}`}>
            <Phone /> {t('row.call')}
          </a>
        ) : (
          <span>
            <Phone /> {t('row.call')}
          </span>
        )}
      </Button>
      <Button variant="ghost" className="h-auto flex-col gap-0.5 py-1.5 text-xs" disabled={!lead.phone} onClick={() => setMessageOpen(true)}>
        <MessageCircle /> {t('row.whatsapp')}
      </Button>
      <Button variant="ghost" className="h-auto flex-col gap-0.5 py-1.5 text-xs" onClick={focusComposer}>
        <NotebookPen /> {t('mobile.log')}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-auto flex-col gap-0.5 py-1.5 text-xs">
            <MoreHorizontal /> {t('mobile.more')}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-56">
          {!isStudent && (
            <DropdownMenuItem onSelect={() => convert(null)}>
              <UserCheck /> {t('detail.convert')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setReminderOpen(true)}>
            <CalendarClock /> {t('detail.addReminder')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPromiseDialog({ open: true })}>
            <Wallet /> {t('detail.promisesTitle')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Edit2 /> {t('detail.edit')}
          </DropdownMenuItem>
          {!isStudent && (
            <DropdownMenuItem onSelect={() => setMergeOpen(true)}>
              <GitMerge /> {t('detail.merge')}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={remove}>
            <Trash2 /> {t('detail.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  )

  return (
    <div className="space-y-6 pb-24 md:pb-0">
      {mobileBar}
      <DetailHeader backHref="/dashboard/crm" backLabel={t('detail.back')} title={name} meta={meta} actions={actions} />

      {lead.student && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm">
          <UserCheck className="size-4 text-success" />
          <span>{t('detail.studentLinked')}</span>
          <Link href={`/dashboard/students/${lead.student.id}`} className="font-medium text-primary hover:underline">
            {fullName(lead.student.first_name, lead.student.last_name)}
          </Link>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="min-w-0 space-y-6">
          {!isStudent && (
            <Card>
              <CardHeader>
                <CardTitle>{t('detail.statusTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="-mx-6 overflow-x-auto px-6 [scrollbar-width:none] md:mx-0 md:overflow-visible md:px-0">
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={lead.status}
                  onValueChange={(v) => v && v !== lead.status && statusChanger.change(lead.id, v as LeadStatus)}
                  className="w-max flex-nowrap justify-start md:w-auto md:flex-wrap"
                >
                  {LEAD_STATUSES.filter((s) => s !== 'won').map((s) => (
                    <ToggleGroupItem key={s} value={s} className="px-3 whitespace-nowrap">
                      {t(`status.${s}`)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                </div>
                {lead.status === 'lost' && lead.lostReason && (
                  <p className="text-sm text-muted-foreground">
                    {t('detail.lostBecause', { reason: tl(lead.lostReason as Parameters<typeof tl>[0]) })}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">{t('detail.statusHint')}</p>
              </CardContent>
            </Card>
          )}

          <ActivityComposer leadId={lead.id} />

          <Card>
            <CardHeader>
              <CardTitle>{t('detail.timeline')}</CardTitle>
            </CardHeader>
            <CardContent>
              {activities.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('detail.noActivities')}</p>
              ) : (
                <ol className="relative space-y-5 border-l pl-6">
                  {activities.map((a) => {
                    const Icon = ACTIVITY_ICON[a.type] ?? NotebookPen
                    return (
                      <li key={a.id} className="relative">
                        <span className="absolute top-0.5 -left-[2.0625rem] flex size-6 items-center justify-center rounded-full border bg-background">
                          <Icon className="size-3.5 text-muted-foreground" />
                        </span>
                        <ActivityTitle type={a.type} data={a.data} />
                        {a.body && <p className="mt-1 text-sm whitespace-pre-wrap text-foreground">{a.body}</p>}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {a.author && <>{a.author} · </>}
                          <FormattedDate value={a.createdAt} withTime />
                        </p>
                      </li>
                    )
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="order-first grid items-start gap-6 sm:grid-cols-2 xl:order-none xl:grid-cols-1">
          <InfoCard detail={detail} groups={options.groups} />
          <RemindersCard reminders={reminders} onAdd={() => setReminderOpen(true)} />
          <PromisesCard
            promises={promises}
            onAdd={() => setPromiseDialog({ open: true })}
            onEdit={(p) => setPromiseDialog({ open: true, promise: p })}
            onCollect={(p) => {
              if (lead.student) {
                setCollectTarget({ id: p.id, name, amount: p.amount, packageId: p.packageId, branchId: p.branchId, onCredit: p.onCredit })
              } else {
                convert({ id: p.id, packageId: p.packageId, amount: p.amount, branchId: p.branchId })
              }
            }}
          />
        </div>
      </div>

      <LeadFormDialog open={editOpen} onOpenChange={setEditOpen} options={options} lead={lead} />
      <LeadMessageDialog
        target={messageOpen ? { id: lead.id, firstName: lead.firstName, lastName: lead.lastName, phone: lead.phone, courseName: lead.courseName } : null}
        onOpenChange={setMessageOpen}
        templates={templates}
        studioName={studioName}
      />
      <MergeLeadDialog leadId={lead.id} initialQuery={lead.phone || name} open={mergeOpen} onOpenChange={setMergeOpen} />
      <ReminderDialog leadId={lead.id} open={reminderOpen} onOpenChange={setReminderOpen} />
      <PaymentPromiseDialog
        open={promiseDialog.open}
        onOpenChange={(open) => setPromiseDialog((s) => ({ ...s, open }))}
        options={options}
        leadId={lead.id}
        promise={promiseDialog.promise}
        defaultBranchId={lead.branchId}
      />
      <ConvertLeadDialog target={convertTarget} onOpenChange={(o) => !o && setConvertTarget(null)} options={options} />
      <CollectPromiseDialog promise={collectTarget} onOpenChange={(o) => !o && setCollectTarget(null)} options={options} />
      {statusChanger.dialog}
    </div>
  )
}

function ActivityTitle({ type, data }: { type: string; data: Record<string, unknown> | null }) {
  const t = useTranslations('crm')
  const tl = useTranslations('crm.lostReason')
  const tp = useTranslations('preRegistration.entryStatus')
  const { currency } = useOrganizationPrefs()
  const locale = useLocale()
  const known = (key: string) => (t.has(key) ? t(key) : key)

  if (type === 'status_change' && data) {
    const to = String(data.to ?? '')
    const reason = data.lostReason ? ` · ${tl(String(data.lostReason) as Parameters<typeof tl>[0])}` : ''
    return (
      <p className="text-sm font-medium">
        {t('activity.status_change')}: {known(`status.${String(data.from ?? '')}`)} → {known(`status.${to}`)}
        {reason}
      </p>
    )
  }
  if (type === 'payment_promise' && data) {
    const due = typeof data.dueDate === 'string' ? dateOnlyToDate(data.dueDate) : undefined
    const amount = typeof data.amount === 'number' ? formatCurrency(data.amount, currency) : null
    return (
      <p className="text-sm font-medium">
        {t('activity.payment_promise')}
        {due && <>: {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(due)}</>}
        {amount && <> · {amount}</>}
      </p>
    )
  }
  if (type === 'planned_class' && data) {
    const status = typeof data.status === 'string' ? data.status : null
    const deposit = typeof data.deposit === 'number' ? data.deposit : null
    const detail = data.removed
      ? t('activity.plannedClassRemoved')
      : [
          status && tp.has(status) ? tp(status as Parameters<typeof tp>[0]) : null,
          deposit ? t('activity.plannedClassDeposit', { amount: formatCurrency(deposit, currency) }) : null,
          typeof data.movedFrom === 'string' ? t('activity.plannedClassMoved', { from: data.movedFrom }) : null,
        ]
          .filter(Boolean)
          .join(' · ')
    return (
      <p className="text-sm font-medium">
        {t('activity.planned_class')}: {String(data.className ?? '')}
        {detail && <> · {detail}</>}
      </p>
    )
  }
  if (type === 'converted') {
    return <p className="text-sm font-medium">{data?.merged ? t('activity.merged') : t('activity.converted')}</p>
  }
  return <p className="text-sm font-medium">{known(`activity.${type}`)}</p>
}

function ActivityComposer({ leadId }: { leadId: string }) {
  const t = useTranslations('crm.composer')
  const ta = useTranslations('crm.activity')
  const { pending, run } = useServerAction()
  const [type, setType] = useState<ManualActivityType>('call')
  const [body, setBody] = useState('')
  const [followUp, setFollowUp] = useState<number>(0)

  const followUps: [number, string][] = [
    [0, t('followUpNone')],
    [1, t('followUpTomorrow')],
    [3, t('followUp3')],
    [7, t('followUpWeek')],
  ]

  const submit = () => {
    if (type === 'note' && !body.trim()) return void toast.error(t('noteRequired'))
    run(
      () =>
        addLeadActivity(leadId, {
          type,
          body,
          followUpAt: followUp > 0 ? localDateTimeIso(daysFromToday(followUp), '10:00') : null,
        }),
      {
        success: t('saved'),
        onSuccess: () => {
          setBody('')
          setFollowUp(0)
        },
      }
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={type}
          onValueChange={(v) => v && setType(v as ManualActivityType)}
          className="flex-wrap justify-start"
        >
          {MANUAL_ACTIVITY_TYPES.map((a) => {
            const Icon = ACTIVITY_ICON[a]
            return (
              <ToggleGroupItem key={a} value={a} className="gap-1.5 px-3">
                <Icon /> {ta(a)}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
        <Textarea
          id="lead-composer-body"
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t('bodyPlaceholder')}
          aria-label={t('body')}
        />
        <Field orientation="horizontal" className="flex-wrap">
          <FieldLabel className="shrink-0">
            <CalendarClock className="size-4" /> {t('followUp')}
          </FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={String(followUp)}
            onValueChange={(v) => v && setFollowUp(Number(v))}
            className="flex-wrap justify-start"
          >
            {followUps.map(([days, label]) => (
              <ToggleGroupItem key={days} value={String(days)} className="px-3">
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
        <div className="flex justify-end">
          <Button onClick={submit} disabled={pending}>
            {pending && <Spinner />} {t('save')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function InfoCard({ detail, groups }: { detail: LeadDetail; groups: { id: string; name: string }[] }) {
  const t = useTranslations('crm.detail')
  const { lead } = detail
  const rows: [string, React.ReactNode][] = [
    [t('phone'), lead.phone ? <a href={`tel:${lead.phone}`} className="hover:underline">{lead.phone}</a> : null],
    [t('email'), lead.email ? <a href={`mailto:${lead.email}`} className="break-all hover:underline">{lead.email}</a> : null],
    [
      t('instagram'),
      lead.instagram ? (
        <a href={`https://instagram.com/${lead.instagram}`} target="_blank" rel="noopener noreferrer" className="hover:underline">
          @{lead.instagram}
        </a>
      ) : null,
    ],
    [t('interest'), lead.courseName ?? lead.danceTypeName],
    [
      t('trial'),
      lead.trialDate ? (
        <>
          <FormattedDate value={dateOnlyToDate(lead.trialDate) ?? lead.trialDate} />
          {lead.trialCourseName && <> · {lead.trialCourseName}</>}
          {lead.trialAttended != null && (
            <Badge variant="outline" className="ml-2">
              {lead.trialAttended ? t('attended') : t('notAttended')}
            </Badge>
          )}
        </>
      ) : null,
    ],
    [t('lastContact'), lead.lastContactAt ? <FormattedDate value={lead.lastContactAt} withTime /> : null],
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('info')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="space-y-2">
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="grid grid-cols-[6.5rem_1fr] gap-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0">{value}</dd>
              </div>
            ))}
          <div className="grid grid-cols-[6.5rem_1fr] items-start gap-2">
            <dt className="pt-0.5 text-muted-foreground">{t('groups')}</dt>
            <dd className="min-w-0">
              <LeadGroupPicker leadId={lead.id} groups={groups} selectedIds={lead.groupIds} />
            </dd>
          </div>
        </dl>
        {lead.notes && <p className="rounded-md bg-muted px-3 py-2 whitespace-pre-wrap">{lead.notes}</p>}
      </CardContent>
    </Card>
  )
}

function RemindersCard({ reminders, onAdd }: { reminders: LeadDetail['reminders']; onAdd: () => void }) {
  const t = useTranslations('crm.detail')
  const { pending, run } = useServerAction()
  const now = new Date()
  const open = reminders.filter((r) => !r.doneAt)
  const done = reminders.filter((r) => r.doneAt).slice(-3)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('reminders')}</CardTitle>
        <CardAction>
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus /> {t('addReminder')}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        {open.length === 0 && done.length === 0 && <p className="text-sm text-muted-foreground">{t('noReminders')}</p>}
        {[...open, ...done].map((r) => {
          const late = !r.doneAt && new Date(r.dueAt) < now
          return (
            <div key={r.id} className="flex items-start gap-3">
              <Checkbox
                id={`reminder-${r.id}`}
                checked={!!r.doneAt}
                disabled={pending}
                onCheckedChange={(c) => run(() => setReminderDone(r.id, c === true))}
                className="mt-0.5"
                aria-label={t('markDone')}
              />
              <label htmlFor={`reminder-${r.id}`} className={cn('min-w-0 flex-1 text-sm', r.doneAt && 'text-muted-foreground line-through')}>
                <span className={cn('block tabular-nums', late && 'font-medium text-danger')}>
                  <FormattedDate value={r.dueAt} withTime />
                </span>
                {r.note && <span className="block text-muted-foreground">{r.note}</span>}
              </label>
              <Button
                size="icon"
                variant="ghost"
                className="size-7 text-muted-foreground"
                disabled={pending}
                onClick={() => run(() => deleteReminder(r.id))}
                aria-label={t('deleteReminder')}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

function PromisesCard({
  promises,
  onAdd,
  onEdit,
  onCollect,
}: {
  promises: LeadDetail['promises']
  onAdd: () => void
  onEdit: (p: PromiseFormValue) => void
  onCollect: (p: LeadDetail['promises'][number]) => void
}) {
  const t = useTranslations('crm.detail')
  const tp = useTranslations('crm.promises')
  const { currency } = useOrganizationPrefs()
  const confirm = useConfirm()
  const { run } = useServerAction()
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const cancel = async (id: string) => {
    if (!(await confirm({ title: tp('cancelTitleShort'), description: tp('cancelDescription'), destructive: true }))) return
    run(() => cancelPaymentPromise(id), { success: tp('cancelled') })
  }

  const visible = promises.filter((p) => p.status !== 'cancelled')

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('promisesTitle')}</CardTitle>
        <CardAction>
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus /> {t('addPromise')}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {visible.length === 0 && <p className="text-sm text-muted-foreground">{t('noPromise')}</p>}
        {visible.map((p) => {
          const due = dateOnlyToDate(p.dueDate)
          const late = p.status === 'pending' && !!due && due < today
          return (
            <div key={p.id} className="space-y-2 rounded-md border p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className={cn('font-medium tabular-nums', late && 'text-danger')}>
                  {due && <FormattedDate value={due} />}
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    'border-transparent',
                    p.status === 'paid' ? 'bg-success/15 text-success' : late ? 'bg-danger/10 text-danger' : 'bg-warning/15 text-warning'
                  )}
                >
                  {p.status === 'paid' ? t('promisePaid') : late ? tp('overdue') : t('promisePending')}
                </Badge>
              </div>
              <div className="text-muted-foreground">
                {[p.packageName, p.amount != null ? formatCurrency(Number(p.amount), currency) : null].filter(Boolean).join(' · ') ||
                  tp('noPackage')}
              </div>
              {p.note && <div className="text-muted-foreground">{p.note}</div>}
              {p.status === 'pending' && (
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" onClick={() => onCollect(p)}>
                    {tp('collect')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      onEdit({ id: p.id, dueDate: p.dueDate, amount: p.amount, packageId: p.packageId, branchId: p.branchId, note: p.note })
                    }
                  >
                    {t('edit')}
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => cancel(p.id)}>
                    {tp('cancel')}
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
