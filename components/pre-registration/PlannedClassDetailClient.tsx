'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  CalendarCheck,
  CalendarDays,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  UserMinus,
  Wallet,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Link, useRouter } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { useServerAction } from '@/hooks/useServerAction'
import {
  bulkSetPlannedClassEntryStatus,
  deletePlannedClass,
  removePlannedClassEntry,
  setPlannedClassStatus,
  undoPlannedClassDeposit,
  updatePlannedClassEntry,
} from '@/lib/actions/planned-classes.actions'
import { COMMITTED_ENTRY_STATUSES, ENTRY_STATUSES, type EntryStatus } from '@/lib/crm/plannedClasses'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { normalizePhone } from '@/lib/messages/template'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { EntryStatusBadge, PlannedClassStatusBadge } from './EntryStatusBadge'
import { PlannedClassFormDialog } from './PlannedClassFormDialog'
import { AddPersonDialog, DepositDialog, EntryDialog, MoveDialog, OpenClassDialog } from './PlannedClassDialogs'
import { dateOnlyToDate, type PlannedClassDetail, type PlannedClassEntry } from './types'

type Filter = 'all' | EntryStatus

export function PlannedClassDetailClient({ detail }: { detail: PlannedClassDetail }) {
  const t = useTranslations('preRegistration.detail')
  const ts = useTranslations('preRegistration.entryStatus')
  const router = useRouter()
  const confirm = useConfirm()
  const { currency } = useOrganizationPrefs()
  const { pending, run } = useServerAction()
  const { plannedClass: pc, entries, otherClasses, options } = detail

  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editOpen, setEditOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [openClassOpen, setOpenClassOpen] = useState(false)
  const [entryTarget, setEntryTarget] = useState<PlannedClassEntry | null>(null)
  const [depositTarget, setDepositTarget] = useState<PlannedClassEntry | null>(null)
  const [moveIds, setMoveIds] = useState<string[] | null>(null)

  const counts = useMemo(() => {
    const c = Object.fromEntries(ENTRY_STATUSES.map((s) => [s, 0])) as Record<EntryStatus, number>
    for (const e of entries) c[e.status] += 1
    return c
  }, [entries])
  const committed = COMMITTED_ENTRY_STATUSES.reduce((sum, s) => sum + counts[s], 0)
  const depositTotal = entries.reduce((sum, e) => sum + (e.depositAmount ?? 0), 0)
  const shown = filter === 'all' ? entries : entries.filter((e) => e.status === filter)
  const start = dateOnlyToDate(pc.startDate)

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const clearSelection = () => setSelected(new Set())
  const allShownSelected = shown.length > 0 && shown.every((e) => selected.has(e.id))

  const setStatus = (entry: PlannedClassEntry, status: EntryStatus) =>
    run(() => updatePlannedClassEntry(entry.id, { status, preferredNote: entry.preferredNote, note: entry.note }), {
      success: t('statusUpdated'),
    })

  const bulkStatus = (status: EntryStatus) =>
    run(
      async () => {
        const res = await bulkSetPlannedClassEntryStatus([...selected], status)
        if (res.data) toast.success(t('bulkUpdated', { count: res.data.updated }))
        return res
      },
      { onSuccess: clearSelection }
    )

  const undoDeposit = async (entry: PlannedClassEntry) => {
    const ok = await confirm({
      title: t('undoDepositTitle'),
      description: t('undoDepositDescription', { amount: formatCurrency(entry.depositAmount ?? 0, currency) }),
      confirmLabel: t('undoDepositConfirm'),
      destructive: true,
    })
    if (ok) run(() => undoPlannedClassDeposit(entry.id), { success: t('depositUndone') })
  }

  const remove = async (entry: PlannedClassEntry) => {
    const ok = await confirm({
      title: t('removeTitle', { name: entry.name }),
      description: entry.depositAmount ? t('removeDescriptionDeposit') : t('removeDescription'),
      confirmLabel: t('removeConfirm'),
      destructive: true,
    })
    if (ok) run(() => removePlannedClassEntry(entry.id), { success: t('removed') })
  }

  const classStatus = (status: 'planned' | 'cancelled') =>
    run(() => setPlannedClassStatus(pc.id, status), { success: t('classStatusSaved') })

  const removeClass = async () => {
    const ok = await confirm({ title: t('deleteTitle'), description: t('deleteDescription'), destructive: true })
    if (!ok) return
    const res = await deletePlannedClass(pc.id)
    if (res.error) return void toast.error(res.error)
    toast.success(t('deleted'))
    router.push('/dashboard/pre-registration')
  }

  return (
    <div className="space-y-6 pb-20 md:pb-0">
      <div className="space-y-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/dashboard/pre-registration">
            <ArrowLeft /> {t('back')}
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{pc.name}</h1>
              <PlannedClassStatusBadge status={pc.status} />
            </div>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-4" />
                {start ? <FormattedDate value={start} /> : t('noDate')}
              </span>
              {pc.scheduleNote && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-4" /> {pc.scheduleNote}
                </span>
              )}
              {(pc.danceTypeName || pc.branchName) && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-4" /> {[pc.danceTypeName, pc.branchName].filter(Boolean).join(' · ')}
                </span>
              )}
              {pc.courseId && pc.courseName && (
                <Link href={`/dashboard/courses/${pc.courseId}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                  <ExternalLink className="size-4" /> {t('linkedCourse', { name: pc.courseName })}
                </Link>
              )}
            </p>
            {pc.notes && <p className="max-w-2xl text-sm whitespace-pre-line">{pc.notes}</p>}
          </div>
          <div className="flex gap-2">
            <Button className="hidden md:inline-flex" onClick={() => setAddOpen(true)}>
              <Plus /> {t('addPerson')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label={t('classActions')} disabled={pending}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditOpen(true)}>
                  <Pencil /> {t('edit')}
                </DropdownMenuItem>
                {pc.status !== 'opened' && (
                  <DropdownMenuItem onSelect={() => setOpenClassOpen(true)}>
                    <CalendarCheck /> {t('openClass')}
                  </DropdownMenuItem>
                )}
                {pc.status !== 'planned' && (
                  <DropdownMenuItem onSelect={() => classStatus('planned')}>
                    <RotateCcw /> {t('reopen')}
                  </DropdownMenuItem>
                )}
                {pc.status !== 'cancelled' && (
                  <DropdownMenuItem onSelect={() => classStatus('cancelled')}>
                    <Ban /> {t('cancelClass')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={removeClass}>
                  <Trash2 /> {t('delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="gap-1 py-3 sm:py-4">
          <CardHeader className="px-3 sm:px-4">
            <CardDescription>{t('committed')}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {committed}
              {pc.capacity ? <span className="text-base font-normal text-muted-foreground"> / {pc.capacity}</span> : null}
            </CardTitle>
            {pc.capacity ? (
              <p className={cn('text-xs', committed > pc.capacity ? 'text-danger' : 'text-muted-foreground')}>
                {committed > pc.capacity
                  ? t('over', { count: committed - pc.capacity })
                  : committed === pc.capacity
                    ? t('full')
                    : t('capacityLeft', { count: pc.capacity - committed })}
              </p>
            ) : null}
          </CardHeader>
        </Card>
        <Card className="gap-1 py-3 sm:py-4">
          <CardHeader className="px-3 sm:px-4">
            <CardDescription className="flex items-center gap-1.5">
              <Wallet className="size-4" /> {t('depositCollected')}
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{formatCurrency(depositTotal, currency)}</CardTitle>
            <p className="text-xs text-muted-foreground">{t('depositPeople', { count: counts.deposit })}</p>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-3 sm:py-4">
          <CardHeader className="px-3 sm:px-4">
            <CardDescription>{ts('maybe')}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{counts.maybe}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-3 sm:py-4">
          <CardHeader className="px-3 sm:px-4">
            <CardDescription>{ts('other_date')}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{counts.other_date}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {entries.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{t('emptyList')}</EmptyTitle>
            <EmptyDescription>{t('emptyListDescription')}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setAddOpen(true)}>
              <Plus /> {t('addPerson')}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="space-y-3">
          <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={filter}
              onValueChange={(v) => v && setFilter(v as Filter)}
              className="w-max"
            >
              <ToggleGroupItem value="all">
                {t('all')} <span className="tabular-nums text-muted-foreground">{entries.length}</span>
              </ToggleGroupItem>
              {ENTRY_STATUSES.map((s) => (
                <ToggleGroupItem key={s} value={s}>
                  {ts(s)} <span className="tabular-nums text-muted-foreground">{counts[s]}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {/* Selection bar */}
          <div className="flex min-h-9 flex-wrap items-center gap-2">
            <Checkbox
              checked={allShownSelected}
              onCheckedChange={(on) =>
                setSelected((prev) => {
                  const next = new Set(prev)
                  for (const e of shown) {
                    if (on) next.add(e.id)
                    else next.delete(e.id)
                  }
                  return next
                })
              }
              aria-label={t('selectAll')}
            />
            {selected.size > 0 ? (
              <>
                <span className="text-sm font-medium">{t('selected', { count: selected.size })}</span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" disabled={pending}>
                      {t('bulkStatus')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {ENTRY_STATUSES.filter((s) => s !== 'deposit').map((s) => (
                      <DropdownMenuItem key={s} onSelect={() => bulkStatus(s)}>
                        {ts(s)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button variant="outline" size="sm" onClick={() => setMoveIds([...selected])} disabled={pending}>
                  <ArrowRightLeft /> {t('bulkMove')}
                </Button>
                <Button variant="ghost" size="sm" onClick={clearSelection}>
                  <X /> {t('clearSelection')}
                </Button>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">{t('selectHint')}</span>
            )}
          </div>

          {shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('noneInFilter')}</p>
          ) : (
            <ItemGroup className="gap-2">
              {shown.map((e) => (
                <EntryRow
                  key={e.id}
                  entry={e}
                  selected={selected.has(e.id)}
                  onSelect={(on) => toggle(e.id, on)}
                  onStatus={(s) => setStatus(e, s)}
                  onEdit={() => setEntryTarget(e)}
                  onDeposit={() => setDepositTarget(e)}
                  onUndoDeposit={() => undoDeposit(e)}
                  onMove={() => setMoveIds([e.id])}
                  onRemove={() => remove(e)}
                  pending={pending}
                />
              ))}
            </ItemGroup>
          )}
        </div>
      )}

      {/* Phone: add as the floating button */}
      <Button
        onClick={() => setAddOpen(true)}
        size="icon"
        className="fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg md:hidden"
        aria-label={t('addPerson')}
      >
        <Plus className="size-6" />
      </Button>

      <PlannedClassFormDialog open={editOpen} onOpenChange={setEditOpen} options={options} plannedClass={pc} />
      <AddPersonDialog classId={pc.id} cards={options.cards} open={addOpen} onOpenChange={setAddOpen} />
      <OpenClassDialog plannedClass={pc} options={options} open={openClassOpen} onOpenChange={setOpenClassOpen} />
      <EntryDialog entry={entryTarget} cards={options.cards} onOpenChange={(o) => !o && setEntryTarget(null)} />
      <DepositDialog
        entry={depositTarget}
        plannedClass={pc}
        options={options}
        onOpenChange={(o) => !o && setDepositTarget(null)}
      />
      <MoveDialog
        entryIds={moveIds}
        otherClasses={otherClasses}
        onOpenChange={(o) => !o && setMoveIds(null)}
        onMoved={clearSelection}
      />
    </div>
  )
}

function EntryRow({
  entry,
  selected,
  onSelect,
  onStatus,
  onEdit,
  onDeposit,
  onUndoDeposit,
  onMove,
  onRemove,
  pending,
}: {
  entry: PlannedClassEntry
  selected: boolean
  onSelect: (on: boolean) => void
  onStatus: (s: EntryStatus) => void
  onEdit: () => void
  onDeposit: () => void
  onUndoDeposit: () => void
  onMove: () => void
  onRemove: () => void
  pending: boolean
}) {
  const t = useTranslations('preRegistration.detail')
  const ts = useTranslations('preRegistration.entryStatus')
  const { currency } = useOrganizationPrefs()
  const phoneDigits = normalizePhone(entry.phone)
  const profileHref = entry.isStudent
    ? `/dashboard/students/${entry.studentId}`
    : entry.leadId
      ? `/dashboard/crm/${entry.leadId}`
      : null
  const manualStatuses = ENTRY_STATUSES.filter((s) => s !== 'deposit' || entry.depositAmount !== null)

  return (
    <Item variant="outline" size="sm" className={cn('flex-nowrap items-start', selected && 'border-primary/50 bg-primary/5')}>
      <Checkbox checked={selected} onCheckedChange={(on) => onSelect(!!on)} aria-label={t('selectRow', { name: entry.name })} className="mt-1" />
      <ItemContent className="min-w-0">
        <ItemTitle className="flex flex-wrap items-center gap-2">
          {profileHref ? (
            <Link href={profileHref} className="hover:underline">
              {entry.name}
            </Link>
          ) : (
            entry.name
          )}
          <EntryStatusBadge status={entry.status} />
          {entry.cardName && (
            <Badge variant="outline">
              <CreditCard /> {entry.cardName}
            </Badge>
          )}
          <span className="text-xs font-normal text-muted-foreground">{entry.isStudent ? t('student') : t('lead')}</span>
        </ItemTitle>
        <ItemDescription className="line-clamp-none space-y-0.5">
          {entry.phone && <span className="block">{entry.phone}</span>}
          {entry.depositAmount !== null && (
            <span className="block text-success">
              {t('depositPaid', { amount: formatCurrency(entry.depositAmount, currency) })}
              {entry.depositPaidAt && (
                <>
                  {' · '}
                  <FormattedDate value={entry.depositPaidAt} />
                </>
              )}
            </span>
          )}
          {entry.status === 'other_date' && entry.preferredNote && (
            <span className="block">{t('waitingFor', { note: entry.preferredNote })}</span>
          )}
          {entry.note && <span className="block italic">{entry.note}</span>}
        </ItemDescription>
      </ItemContent>
      <ItemActions className="shrink-0">
        {phoneDigits && (
          <>
            <Button variant="ghost" size="icon-sm" asChild>
              <a href={`tel:+${phoneDigits}`} aria-label={t('call')}>
                <Phone />
              </a>
            </Button>
            <Button variant="ghost" size="icon-sm" asChild>
              <a href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noreferrer" aria-label={t('whatsapp')}>
                <MessageCircle />
              </a>
            </Button>
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={t('actions')} disabled={pending}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>{entry.name}</DropdownMenuLabel>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>{t('changeStatus')}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={entry.status} onValueChange={(v) => onStatus(v as EntryStatus)}>
                  {manualStatuses.map((s) => (
                    <DropdownMenuRadioItem key={s} value={s}>
                      {ts(s)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> {t('editEntry')}
            </DropdownMenuItem>
            {entry.depositAmount === null ? (
              <DropdownMenuItem onSelect={onDeposit}>
                <Wallet /> {t('recordDeposit')}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={onUndoDeposit}>
                <Undo2 /> {t('undoDeposit')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={onMove}>
              <ArrowRightLeft /> {t('moveTo')}
            </DropdownMenuItem>
            {profileHref && (
              <DropdownMenuItem asChild>
                <Link href={profileHref}>
                  <ExternalLink /> {t('openProfile')}
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <UserMinus /> {t('remove')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ItemActions>
    </Item>
  )
}
