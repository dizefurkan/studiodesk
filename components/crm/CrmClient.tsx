'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { ColumnDef } from '@tanstack/react-table'
import { formatDistanceToNowStrict } from 'date-fns'
import {
  AlarmClock,
  CalendarClock,
  Check,
  Eye,
  MessageCircle,
  MoreHorizontal,
  Columns3,
  List,
  Phone,
  Plus,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { addLeadsToGroup, bulkDeleteLeads } from '@/lib/actions/crm-groups.actions'
import { GroupsManagerDialog } from './GroupsManagerDialog'
import { ImportLeadsDialog } from './ImportLeadsDialog'
import { PerformancePanel } from './PerformancePanel'
import { LeadsBoard } from './LeadsBoard'
import { LeadActionSheet } from './LeadActionSheet'
import { LeadCard } from './LeadCard'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useIsMobile } from '@/hooks/useIsMobile'
import { SlidersHorizontal } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { DataTable } from '@/components/table/data-table'
import { ColumnHeader } from '@/components/table/column-header'
import { useServerAction } from '@/hooks/useServerAction'
import { useDateFnsLocale } from '@/hooks/useDateFnsLocale'
import { cancelPaymentPromise, setReminderDone } from '@/lib/actions/crm.actions'
import { LEAD_SOURCES, LEAD_STATUSES, OPEN_LEAD_STATUSES, type LeadStatus } from '@/lib/crm/constants'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { toDateString } from '@/lib/i18n/dates'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { LeadStatusBadge } from './LeadStatusBadge'
import { LeadFormDialog } from './LeadFormDialog'
import { useLeadStatusChanger } from './LeadStatusChanger'
import { LeadMessageDialog, type MessageTarget } from './LeadMessageDialog'
import { ConvertLeadDialog, type ConvertTarget } from './ConvertLeadDialog'
import { CollectPromiseDialog, type CollectTarget } from './CollectPromiseDialog'
import { fullName, type CrmLead, type CrmOverview, type CrmPromise, type CrmTemplate } from './types'

type Tab = 'leads' | 'followUps' | 'promises' | 'performance'
type View = 'list' | 'board'
type StatusFilter = 'open' | 'all' | LeadStatus

const ALL = 'all'

function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

export function CrmClient({
  overview,
  templates,
  studioName,
}: {
  overview: CrmOverview
  templates: CrmTemplate[]
  studioName: string
}) {
  const t = useTranslations('crm')
  const te = useTranslations('emptyStates.crm')
  const { leads, reminders, promises, options } = overview
  const { currency } = useOrganizationPrefs()

  const [tab, setTab] = useState<Tab>('leads')
  const [addOpen, setAddOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [messageTarget, setMessageTarget] = useState<MessageTarget | null>(null)
  const [convertTarget, setConvertTarget] = useState<ConvertTarget | null>(null)
  const [collectTarget, setCollectTarget] = useState<CollectTarget | null>(null)
  const [menuLead, setMenuLead] = useState<CrmLead | null>(null)
  const convertFor = (l: CrmLead) =>
    setConvertTarget({
      id: l.id,
      firstName: l.firstName,
      lastName: l.lastName,
      email: l.email,
      phone: l.phone,
      branchId: l.branchId,
      courseId: l.courseId,
    })
  const statusChanger = useLeadStatusChanger()

  // Summary numbers
  const today = startOfToday()
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const todayStr = toDateString(today)
  const weekEnd = new Date(today)
  weekEnd.setDate(weekEnd.getDate() + 7)
  const weekEndStr = toDateString(weekEnd)
  const overdueReminders = reminders.filter((r) => new Date(r.dueAt) < today)
  const todayReminders = reminders.filter((r) => {
    const d = new Date(r.dueAt)
    return d >= today && d < tomorrow
  })
  const promisesThisWeek = promises.filter((p) => p.dueDate <= weekEndStr)
  const promisesThisWeekTotal = promisesThisWeek.reduce((sum, p) => sum + Number(p.amount ?? 0), 0)
  const monthStart = todayStr.slice(0, 8) + '01'
  const wonThisMonth = leads.filter((l) => l.status === 'won' && toDateString(new Date(l.statusChangedAt)) >= monthStart).length

  const leadById = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads])
  const messageFor = (l: Pick<CrmLead, 'id' | 'firstName' | 'lastName' | 'phone' | 'courseName'>): MessageTarget => ({
    id: l.id,
    firstName: l.firstName,
    lastName: l.lastName,
    phone: l.phone,
    courseName: l.courseName,
  })

  const addButton = (
    <Button onClick={() => setAddOpen(true)}>
      <Plus /> {t('addLead')}
    </Button>
  )
  const importButton = (
    <Button variant="outline" onClick={() => setImportOpen(true)}>
      <Upload /> {t('import.open')}
    </Button>
  )
  const headerActions = (
    <>
      <div className="hidden flex-wrap gap-2 md:flex">
        <Button variant="outline" onClick={() => setGroupsOpen(true)}>
          <Users /> {t('groups.manage')}
        </Button>
        {importButton}
        {addButton}
      </div>
      {/* Phone: the extra actions in a menu, "add" as the floating button */}
      <div className="absolute top-0 right-0 md:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label={t('mobile.more')}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setGroupsOpen(true)}>
              <Users /> {t('groups.manage')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setImportOpen(true)}>
              <Upload /> {t('import.open')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  )

  const summary: { key: string; label: string; value: string; hint?: string; icon: typeof AlarmClock; tone?: string; tab: Tab }[] = [
    { key: 'today', label: t('summary.dueToday'), value: String(todayReminders.length), icon: CalendarClock, tab: 'followUps' },
    {
      key: 'overdue',
      label: t('summary.overdue'),
      value: String(overdueReminders.length),
      icon: AlarmClock,
      tone: overdueReminders.length > 0 ? 'text-danger' : undefined,
      tab: 'followUps',
    },
    {
      key: 'promises',
      label: t('summary.promisesThisWeek'),
      value: String(promisesThisWeek.length),
      hint: promisesThisWeekTotal > 0 ? formatCurrency(promisesThisWeekTotal, currency) : undefined,
      icon: Wallet,
      tone: promisesThisWeek.some((p) => p.dueDate < todayStr) ? 'text-warning' : undefined,
      tab: 'promises',
    },
    { key: 'won', label: t('summary.wonThisMonth'), value: String(wonThisMonth), icon: UserCheck, tab: 'leads' },
  ]

  return (
    <div className="relative space-y-4 pb-20 md:space-y-6 md:pb-0">
      <PageHeader title={t('title')} description={t('description')} action={leads.length > 0 ? headerActions : undefined} />
      {leads.length > 0 && (
        <Button
          onClick={() => setAddOpen(true)}
          size="icon"
          className="fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg md:hidden"
          aria-label={t('addLead')}
        >
          <Plus className="size-6" />
        </Button>
      )}

      {leads.length === 0 ? (
        <EmptyState
          title={te('title')}
          description={te('description')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {addButton}
              {importButton}
            </div>
          }
        />
      ) : (
        <>
          <div className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:px-0 lg:grid-cols-4">
            {summary.map((s) => (
              <button key={s.key} type="button" onClick={() => setTab(s.tab)} className="min-w-[9.5rem] shrink-0 text-left sm:min-w-0">
                <Card className="h-full gap-1 py-3 transition-colors hover:bg-muted/50 sm:py-4">
                  <CardHeader className="px-3 sm:px-4">
                    <CardDescription className="flex items-center gap-1.5">
                      <s.icon className="size-4" /> {s.label}
                    </CardDescription>
                    <CardTitle className={cn('text-2xl tabular-nums', s.tone)}>{s.value}</CardTitle>
                    {s.hint && <p className="text-xs text-muted-foreground tabular-nums">{s.hint}</p>}
                  </CardHeader>
                </Card>
              </button>
            ))}
          </div>

          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
            <TabsList className="w-full justify-start overflow-x-auto [scrollbar-width:none] sm:w-fit">
              <TabsTrigger value="leads">{t('tabs.leads')}</TabsTrigger>
              <TabsTrigger value="followUps">
                {t('tabs.followUps')}
                {overdueReminders.length + todayReminders.length > 0 && (
                  <Badge className="ml-1 bg-highlight text-highlight-foreground">
                    {overdueReminders.length + todayReminders.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="promises">
                {t('tabs.promises')}
                {promises.length > 0 && <Badge variant="secondary" className="ml-1">{promises.length}</Badge>}
              </TabsTrigger>
              <TabsTrigger value="performance">{t('tabs.performance')}</TabsTrigger>
            </TabsList>

            <TabsContent value="leads" className="mt-4">
              <LeadsTable
                leads={leads}
                options={overview.options}
                onMessage={(l) => setMessageTarget(messageFor(l))}
                onConvert={convertFor}
                onStatus={statusChanger.change}
                onMenu={setMenuLead}
              />
            </TabsContent>

            <TabsContent value="followUps" className="mt-4">
              <FollowUps
                reminders={reminders}
                onMessage={(leadId) => {
                  const l = leadById.get(leadId)
                  if (l) setMessageTarget(messageFor(l))
                }}
              />
            </TabsContent>

            <TabsContent value="promises" className="mt-4">
              <PromisesTable
                promises={promises}
                todayStr={todayStr}
                onCollect={(p) => {
                  if (p.studentId) {
                    setCollectTarget({ id: p.id, name: p.name, amount: p.amount, packageId: p.packageId, branchId: p.branchId, onCredit: p.onCredit })
                    return
                  }
                  const l = p.leadId ? leadById.get(p.leadId) : undefined
                  if (!l) return
                  setConvertTarget({
                    id: l.id,
                    firstName: l.firstName,
                    lastName: l.lastName,
                    email: l.email,
                    phone: l.phone,
                    branchId: l.branchId,
                    courseId: l.courseId,
                    promise: { id: p.id, packageId: p.packageId, amount: p.amount, branchId: p.branchId },
                  })
                }}
              />
            </TabsContent>

            <TabsContent value="performance" className="mt-4">
              {tab === 'performance' && <PerformancePanel branches={options.branches} />}
            </TabsContent>
          </Tabs>
        </>
      )}

      <LeadFormDialog open={addOpen} onOpenChange={setAddOpen} options={options} />
      <ImportLeadsDialog open={importOpen} onOpenChange={setImportOpen} options={options} />
      <GroupsManagerDialog open={groupsOpen} onOpenChange={setGroupsOpen} />
      <LeadMessageDialog
        target={messageTarget}
        onOpenChange={(o) => !o && setMessageTarget(null)}
        templates={templates}
        studioName={studioName}
      />
      <ConvertLeadDialog target={convertTarget} onOpenChange={(o) => !o && setConvertTarget(null)} options={options} />
      <CollectPromiseDialog promise={collectTarget} onOpenChange={(o) => !o && setCollectTarget(null)} options={options} />
      <LeadActionSheet
        lead={menuLead}
        onOpenChange={(o) => !o && setMenuLead(null)}
        onMessage={(l) => setMessageTarget(messageFor(l))}
        onConvert={convertFor}
        onStatus={statusChanger.change}
      />
      {statusChanger.dialog}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------------------------

function LeadsTable({
  leads,
  options,
  onMessage,
  onConvert,
  onStatus,
  onMenu,
}: {
  leads: CrmLead[]
  options: CrmOverview['options']
  onMessage: (lead: CrmLead) => void
  onConvert: (lead: CrmLead) => void
  onStatus: (leadIds: string | string[], status: LeadStatus) => void
  onMenu: (lead: CrmLead) => void
}) {
  const mobile = useIsMobile()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const t = useTranslations('crm')
  const ts = useTranslations('crm.source')
  const dateLocale = useDateFnsLocale()
  const locale = useLocale()
  const { pending: bulkPending, run } = useServerAction()
  const [view, setView] = useState<View>('list')
  const [status, setStatus] = useState<StatusFilter>('open')
  const [search, setSearch] = useState('')
  const [source, setSource] = useState(ALL)
  const [branch, setBranch] = useState(ALL)
  const [course, setCourse] = useState(ALL)
  const [group, setGroup] = useState(ALL)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const counts = useMemo(() => {
    const c: Record<string, number> = { open: 0, all: leads.length }
    for (const l of leads) {
      c[l.status] = (c[l.status] ?? 0) + 1
      if (OPEN_LEAD_STATUSES.includes(l.status)) c.open += 1
    }
    return c
  }, [leads])

  // Everything but the status; the board shows every status as its own column
  const matching = useMemo(() => {
    const q = search.trim().toLocaleLowerCase(locale)
    const digits = q.replace(/\D/g, '')
    return leads.filter((l) => {
      if (source !== ALL && l.source !== source) return false
      if (branch !== ALL && l.branchId !== branch) return false
      if (course !== ALL && l.courseId !== course) return false
      if (group !== ALL && !l.groupIds.includes(group)) return false
      if (q) {
        const text = [l.firstName, l.lastName, l.email, l.instagram, l.sourceDetail].filter(Boolean).join(' ').toLocaleLowerCase(locale)
        const phoneDigits = (l.phone ?? '').replace(/\D/g, '')
        if (!text.includes(q) && !(digits.length >= 3 && phoneDigits.includes(digits))) return false
      }
      return true
    })
  }, [leads, search, source, branch, course, group, locale])
  const filtered = useMemo(
    () =>
      matching.filter((l) =>
        status === 'open' ? OPEN_LEAD_STATUSES.includes(l.status) : status === 'all' || l.status === status
      ),
    [matching, status]
  )

  const confirm = useConfirm()
  const visibleIds = filtered.map((l) => l.id)
  const selectedVisible = visibleIds.filter((id) => selected.has(id))
  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const clearSelection = () => setSelected(new Set())
  const selection: SelectionState = {
    selected,
    visibleIds,
    toggle,
    setAll: (on) => setSelected(on ? new Set(visibleIds) : new Set()),
  }

  const removeSelected = async () => {
    const ids = selectedVisible
    if (!(await confirm({ title: t('bulk.deleteTitle', { count: ids.length }), description: t('bulk.deleteDescription'), destructive: true }))) return
    run(
      async () => {
        const res = await bulkDeleteLeads(ids)
        if (!res.error) toast.success(t('bulk.deleted', { count: res.data?.count ?? 0 }))
        return res
      },
      { onSuccess: clearSelection }
    )
  }

  const now = new Date()
  const relative = (iso: string) => formatDistanceToNowStrict(new Date(iso), { addSuffix: true, locale: dateLocale })

  const columns = useMemo<ColumnDef<CrmLead>[]>(
    () => [
      {
        id: 'select',
        meta: { className: 'w-10' },
        header: () => <SelectAllCheckbox />,
        cell: ({ row }) => <RowCheckbox lead={row.original} />,
      },
      {
        id: 'lead',
        header: () => <ColumnHeader k="crmLead" />,
        cell: ({ row }) => {
          const l = row.original
          return (
            <div className="min-w-0">
              <Link href={`/dashboard/crm/${l.id}`} className="font-medium text-foreground hover:underline">
                {fullName(l.firstName, l.lastName)}
              </Link>
              <div className="truncate text-xs text-muted-foreground">
                {[l.phone, l.instagram ? `@${l.instagram}` : null].filter(Boolean).join(' · ')}
              </div>
            </div>
          )
        },
      },
      {
        id: 'source',
        header: () => <ColumnHeader k="crmSource" />,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div>{ts(row.original.source)}</div>
            {row.original.sourceDetail && (
              <div className="max-w-40 truncate text-xs text-muted-foreground">{row.original.sourceDetail}</div>
            )}
          </div>
        ),
      },
      {
        id: 'interest',
        header: () => <ColumnHeader k="crmInterest" />,
        cell: ({ row }) => (
          <span className="text-muted-foreground">{row.original.courseName ?? row.original.danceTypeName ?? '—'}</span>
        ),
      },
      {
        id: 'status',
        header: () => <ColumnHeader k="status" />,
        cell: ({ row }) => <LeadStatusBadge status={row.original.status} />,
      },
      {
        id: 'lastContact',
        header: () => <ColumnHeader k="crmLastContact" />,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {row.original.lastContactAt ? relative(row.original.lastContactAt) : t('never')}
          </span>
        ),
      },
      {
        id: 'nextFollowUp',
        header: () => <ColumnHeader k="crmNextFollowUp" />,
        cell: ({ row }) => {
          const at = row.original.nextFollowUpAt
          if (!at) return <span className="text-muted-foreground">—</span>
          const late = new Date(at) < now
          return <span className={cn('whitespace-nowrap', late ? 'font-medium text-danger' : 'text-foreground')}>{relative(at)}</span>
        },
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{t('row.actions')}</span>,
        meta: { className: 'w-10' },
        cell: ({ row }) => {
          const l = row.original
          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t('row.actions')}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem asChild>
                  <Link href={`/dashboard/crm/${l.id}`}>
                    <Eye /> {t('row.open')}
                  </Link>
                </DropdownMenuItem>
                {l.phone && (
                  <>
                    <DropdownMenuItem onSelect={() => onMessage(l)}>
                      <MessageCircle /> {t('row.whatsapp')}
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a href={`tel:${l.phone}`}>
                        <Phone /> {t('row.call')}
                      </a>
                    </DropdownMenuItem>
                  </>
                )}
                {l.status !== 'won' && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>{t('row.changeStatus')}</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        <DropdownMenuLabel>{t('row.changeStatus')}</DropdownMenuLabel>
                        <DropdownMenuRadioGroup value={l.status} onValueChange={(v) => onStatus(l.id, v as LeadStatus)}>
                          {LEAD_STATUSES.filter((s) => s !== 'won').map((s) => (
                            <DropdownMenuRadioItem key={s} value={s}>
                              {t(`status.${s}`)}
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem onSelect={() => onConvert(l)}>
                      <UserCheck /> {t('row.convert')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, ts, dateLocale]
  )

  const statusChips: StatusFilter[] = ['open', ...LEAD_STATUSES, 'all']
  const coursesForBranch = options.courses.filter((c) => branch === ALL || c.branchId === branch)

  const activeFilters = [source, branch, course, group].filter((v) => v !== ALL).length
  const clearFilters = () => {
    setSource(ALL)
    setBranch(ALL)
    setCourse(ALL)
    setGroup(ALL)
  }
  const filterSelects = (
    <>
        <Select value={source} onValueChange={setSource}>
          <SelectTrigger className="w-full md:w-44" aria-label={t('filters.source')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('filters.allSources')}</SelectItem>
            {LEAD_SOURCES.map((s) => (
              <SelectItem key={s} value={s}>
                {ts(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {options.branches.length > 1 && (
          <Select
            value={branch}
            onValueChange={(v) => {
              setBranch(v)
              setCourse(ALL)
            }}
          >
            <SelectTrigger className="w-full md:w-44" aria-label={t('filters.branch')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('filters.allBranches')}</SelectItem>
              {options.branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {coursesForBranch.length > 0 && (
          <Select value={course} onValueChange={setCourse}>
            <SelectTrigger className="w-full md:w-52" aria-label={t('filters.course')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('filters.allCourses')}</SelectItem>
              {coursesForBranch.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {options.groups.length > 0 && (
          <Select value={group} onValueChange={setGroup}>
            <SelectTrigger className="w-full md:w-48" aria-label={t('filters.group')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('filters.allGroups')}</SelectItem>
              {options.groups.map((g) => (
                <SelectItem key={g.id} value={g.id}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
    </>
  )

  return (
    <div className="space-y-3">
      {/* Search, filters (a sheet on phones) and the list / board switch */}
      <div className="flex flex-wrap items-start gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('filters.searchPlaceholder')}
          aria-label={t('filters.searchPlaceholder')}
          className="min-w-0 flex-1 md:max-w-xs md:flex-none"
        />
        {mobile ? (
          <Button variant="outline" size="icon" className="relative shrink-0" onClick={() => setFiltersOpen(true)} aria-label={t('filters.open')}>
            <SlidersHorizontal />
            {activeFilters > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-highlight text-[10px] font-semibold text-highlight-foreground">
                {activeFilters}
              </span>
            )}
          </Button>
        ) : (
          filterSelects
        )}
        <ToggleGroup
          type="single"
          variant="outline"
          value={view}
          onValueChange={(v) => v && setView(v as View)}
          aria-label={t('view.label')}
          className="shrink-0 md:ml-auto"
        >
          <ToggleGroupItem value="list" className="gap-1.5 px-3" aria-label={t('view.list')}>
            <List /> <span className="hidden sm:inline">{t('view.list')}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="board" className="gap-1.5 px-3" aria-label={t('view.board')}>
            <Columns3 /> <span className="hidden sm:inline">{t('view.board')}</span>
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {view === 'list' ? (
        <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] md:mx-0 md:overflow-visible md:px-0">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={status}
            onValueChange={(v) => v && setStatus(v as StatusFilter)}
            className="w-max flex-nowrap justify-start md:w-auto md:flex-wrap"
          >
            {statusChips.map((s) => (
              <ToggleGroupItem key={s} value={s} className="gap-1.5 px-3 whitespace-nowrap">
                {s === 'open' || s === 'all' ? t(`statusFilter.${s}`) : t(`status.${s}`)}
                <span className="text-xs text-muted-foreground tabular-nums">{counts[s] ?? 0}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : (
        !mobile && <p className="text-sm text-muted-foreground">{t('view.boardHint')}</p>
      )}

      {mobile && (
        <Sheet open={filtersOpen} onOpenChange={setFiltersOpen} guardUnsaved={false}>
          <SheetContent side="bottom" className="gap-4 rounded-t-2xl px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div aria-hidden className="mx-auto mt-1 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30" />
            <SheetHeader className="p-0 pr-8 text-left">
              <SheetTitle>{t('filters.title')}</SheetTitle>
            </SheetHeader>
            <div className="grid gap-3">{filterSelects}</div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={clearFilters} disabled={activeFilters === 0}>
                {t('filters.clear')}
              </Button>
              <Button className="flex-1" onClick={() => setFiltersOpen(false)}>
                {t('filters.show', { count: view === 'list' ? filtered.length : matching.length })}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      )}

      {view === 'list' && !mobile && selectedVisible.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <span className="font-medium">{t('bulk.selected', { count: selectedVisible.length })}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" disabled={bulkPending}>
                {t('row.changeStatus')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {LEAD_STATUSES.filter((s) => s !== 'won').map((s) => (
                <DropdownMenuItem
                  key={s}
                  onSelect={() => {
                    onStatus(selectedVisible, s)
                    clearSelection()
                  }}
                >
                  {t(`status.${s}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {options.groups.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={bulkPending}>
                  <Users /> {t('bulk.addToGroup')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {options.groups.map((g) => (
                  <DropdownMenuItem
                    key={g.id}
                    onSelect={() =>
                      run(
                        async () => {
                          const res = await addLeadsToGroup(selectedVisible, g.id)
                          if (!res.error) toast.success(t('bulk.addedToGroup', { count: res.data?.count ?? 0, group: g.name }))
                          return res
                        },
                        { onSuccess: clearSelection }
                      )
                    }
                  >
                    {g.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={removeSelected} disabled={bulkPending}>
            {t('bulk.delete')}
          </Button>
          <Button size="sm" variant="ghost" onClick={clearSelection}>
            <X /> {t('bulk.clear')}
          </Button>
        </div>
      )}

      {view === 'board' ? (
        <LeadsBoard
          leads={matching}
          onStatus={(id, s) => onStatus(id, s)}
          onConvert={onConvert}
          onMessage={onMessage}
          onMenu={onMenu}
        />
      ) : mobile ? (
        <div className="space-y-2">
          {filtered.length === 0 ? (
            <p className="rounded-xl border py-10 text-center text-sm text-muted-foreground">{t('filters.noMatch')}</p>
          ) : (
            filtered.map((l) => <LeadCard key={l.id} lead={l} onMessage={onMessage} onMenu={onMenu} />)
          )}
        </div>
      ) : (
        <SelectionContext.Provider value={selection}>
          <DataTable<CrmLead, unknown>
            columns={columns}
            data={filtered}
            enablePagination={false}
            enableSearch={false}
            enableFilters={false}
            emptyMessage={t('filters.noMatch')}
          />
        </SelectionContext.Provider>
      )}
    </div>
  )
}

// Row selection lives in context so the column definitions stay stable: ticking a box
// re-renders the checkboxes, not the whole table (focus stays where it is).
type SelectionState = {
  selected: Set<string>
  visibleIds: string[]
  toggle: (id: string, on: boolean) => void
  setAll: (on: boolean) => void
}
const SelectionContext = createContext<SelectionState | null>(null)

function SelectAllCheckbox() {
  const t = useTranslations('crm.bulk')
  const s = useContext(SelectionContext)
  if (!s) return null
  const count = s.visibleIds.filter((id) => s.selected.has(id)).length
  const all = s.visibleIds.length > 0 && count === s.visibleIds.length
  return (
    <Checkbox
      checked={all ? true : count > 0 ? 'indeterminate' : false}
      onCheckedChange={(c) => s.setAll(c === true)}
      aria-label={t('selectAll')}
    />
  )
}

function RowCheckbox({ lead }: { lead: CrmLead }) {
  const t = useTranslations('crm.bulk')
  const s = useContext(SelectionContext)
  if (!s) return null
  return (
    <Checkbox
      checked={s.selected.has(lead.id)}
      onCheckedChange={(c) => s.toggle(lead.id, c === true)}
      aria-label={t('select', { name: fullName(lead.firstName, lead.lastName) })}
    />
  )
}

// ---------------------------------------------------------------------------------------------
// Follow-ups
// ---------------------------------------------------------------------------------------------

function FollowUps({ reminders, onMessage }: { reminders: CrmOverview['reminders']; onMessage: (leadId: string) => void }) {
  const t = useTranslations('crm.followUps')
  const locale = useLocale()
  const { pending, run } = useServerAction()
  const today = startOfToday()
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const groups: { key: string; title: string; items: typeof reminders; tone?: string }[] = [
    { key: 'overdue', title: t('overdue'), items: reminders.filter((r) => new Date(r.dueAt) < today), tone: 'text-danger' },
    {
      key: 'today',
      title: t('today'),
      items: reminders.filter((r) => {
        const d = new Date(r.dueAt)
        return d >= today && d < tomorrow
      }),
    },
    { key: 'upcoming', title: t('upcoming'), items: reminders.filter((r) => new Date(r.dueAt) >= tomorrow) },
  ]

  if (reminders.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>{t('emptyTitle')}</EmptyTitle>
          <EmptyDescription>{t('emptyDescription')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
      new Date(iso)
    )

  return (
    <div className="space-y-6">
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <section key={g.key} className="space-y-2">
            <h3 className={cn('text-sm font-semibold', g.tone)}>
              {g.title} <span className="text-muted-foreground tabular-nums">({g.items.length})</span>
            </h3>
            <ItemGroup className="gap-2">
              {g.items.map((r) => (
                <Item key={r.id} variant="outline" size="sm" className="flex-wrap">
                  <ItemContent>
                    <ItemTitle>
                      <Link href={`/dashboard/crm/${r.leadId}`} className="hover:underline">
                        {r.leadName}
                      </Link>
                      <LeadStatusBadge status={r.leadStatus} />
                    </ItemTitle>
                    <ItemDescription>
                      <span className={cn('tabular-nums', g.tone)}>{when(r.dueAt)}</span>
                      {r.note && <> · {r.note}</>}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="w-full justify-end sm:w-auto">
                    {r.phone && (
                      <>
                        <Button size="icon" variant="ghost" asChild aria-label={t('call')}>
                          <a href={`tel:${r.phone}`}>
                            <Phone />
                          </a>
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => onMessage(r.leadId)} aria-label={t('whatsapp')}>
                          <MessageCircle />
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => run(() => setReminderDone(r.id, true), { success: t('doneToast') })}
                    >
                      <Check /> {t('done')}
                    </Button>
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          </section>
        ))}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------
// Payment promises
// ---------------------------------------------------------------------------------------------

function PromisesTable({
  promises,
  todayStr,
  onCollect,
}: {
  promises: CrmPromise[]
  todayStr: string
  onCollect: (promise: CrmPromise) => void
}) {
  const t = useTranslations('crm.promises')
  const { currency } = useOrganizationPrefs()
  const confirm = useConfirm()
  const { run } = useServerAction()
  const locale = useLocale()
  const total = promises.reduce((sum, p) => sum + Number(p.amount ?? 0), 0)
  const mobile = useIsMobile()

  const cancel = async (p: CrmPromise) => {
    if (!(await confirm({ title: t('cancelTitle', { name: p.name }), description: t('cancelDescription'), destructive: true }))) return
    run(() => cancelPaymentPromise(p.id), { success: t('cancelled') })
  }

  const columns = useMemo<ColumnDef<CrmPromise>[]>(
    () => [
      {
        id: 'person',
        header: () => <ColumnHeader k="name" />,
        cell: ({ row }) => {
          const p = row.original
          const href = p.leadId ? `/dashboard/crm/${p.leadId}` : `/dashboard/students/${p.studentId}`
          return (
            <div className="flex items-center gap-2">
              <Link href={href} className="font-medium hover:underline">
                {p.name}
              </Link>
              <Badge variant="outline">{p.studentId ? t('studentBadge') : t('leadBadge')}</Badge>
            </div>
          )
        },
      },
      {
        id: 'due',
        header: () => <ColumnHeader k="crmDueDate" />,
        cell: ({ row }) => {
          const p = row.original
          const late = p.dueDate < todayStr
          const [y, m, d] = p.dueDate.split('-').map(Number)
          return (
            <span className={cn('whitespace-nowrap tabular-nums', late && 'font-medium text-danger')}>
              {new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d))}
              {late && <> · {t('overdue')}</>}
            </span>
          )
        },
      },
      {
        id: 'package',
        header: () => <ColumnHeader k="crmPackage" />,
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.packageName ?? t('noPackage')}</span>,
      },
      {
        id: 'amount',
        header: () => <ColumnHeader k="amount" />,
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.amount != null ? formatCurrency(Number(row.original.amount), currency) : '—'}</span>
        ),
      },
      {
        id: 'actions',
        header: () => <ColumnHeader k="actions" />,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" onClick={() => onCollect(row.original)}>
              {t('collect')}
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => cancel(row.original)}>
              {t('cancel')}
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, currency, todayStr, locale]
  )

  if (promises.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>{t('emptyTitle')}</EmptyTitle>
          <EmptyDescription>{t('emptyDescription')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {t('total')}: <span className="font-semibold text-foreground tabular-nums">{formatCurrency(total, currency)}</span>
      </p>
      {mobile ? (
        <div className="space-y-2">
          {promises.map((p) => {
            const late = p.dueDate < todayStr
            const [y, m, d] = p.dueDate.split('-').map(Number)
            return (
              <article key={p.id} className="rounded-xl border bg-card p-3 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <Link href={p.leadId ? `/dashboard/crm/${p.leadId}` : `/dashboard/students/${p.studentId}`} className="min-w-0 font-medium">
                    <span className="block truncate">{p.name}</span>
                  </Link>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {p.amount != null ? formatCurrency(Number(p.amount), currency) : '—'}
                  </span>
                </div>
                <p className={cn('mt-0.5 text-xs tabular-nums', late ? 'font-medium text-danger' : 'text-muted-foreground')}>
                  {new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d))}
                  {late && <> · {t('overdue')}</>} · {p.packageName ?? t('noPackage')} · {p.studentId ? t('studentBadge') : t('leadBadge')}
                </p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" className="flex-1" onClick={() => onCollect(p)}>
                    {t('collect')}
                  </Button>
                  <Button size="sm" variant="outline" className="text-destructive" onClick={() => cancel(p)}>
                    {t('cancel')}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
      <DataTable<CrmPromise, unknown>
        columns={columns}
        data={promises}
        enablePagination={false}
        enableSearch={false}
        enableFilters={false}
        emptyMessage={t('emptyTitle')}
      />
      )}
    </div>
  )
}
