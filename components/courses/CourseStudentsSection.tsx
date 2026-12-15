'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
import { useLocale, useTranslations } from 'next-intl'
import type { ColumnDef } from '@tanstack/react-table'
import { ArrowRightLeft, CalendarPlus, UserMinus, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Link, useRouter } from '@/i18n/navigation'
import { cn } from '@/lib/utils'
import { formatCurrency } from '@/lib/utils/format'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { DataTable } from '@/components/table/data-table'
import { ColumnHeader } from '@/components/table/column-header'
import { SortableColumnHeader } from '@/components/table/sortable-column-header'
import { StudentCourseDialog } from '@/components/students/StudentCourseDialog'
import { ExtendPackageDialog, type ExtendablePackage } from './ExtendPackageDialog'
import { creditBalance } from '@/lib/utils/credits'
import { LOW_CREDITS } from '@/lib/students/listOptions'
import {
  addStudentToCourse,
  getCourseStudents,
  getFormerCourseStudents,
  removeStudentFromCourse,
} from '@/lib/actions/course-students.actions'
import type { ActionData } from '@/lib/types/actions'

type CourseStudent = ActionData<typeof getCourseStudents>[number]
type FormerStudent = ActionData<typeof getFormerCourseStudents>[number]

interface CourseStudentsSectionProps {
  courseId: string
  courseName: string
  danceTypeId: string
  branchId?: string
  /** Called with the number of active students */
  onStudentsLoaded?: (count: number) => void
  /** Called after an enrollment changed (moved, removed, re-added) */
  onChanged?: () => void
}

const FILTERS = ['active', 'low', 'empty', 'passive', 'former', 'all'] as const
type Filter = (typeof FILTERS)[number]

/**
 * Students of a course with credit filters. Each row shows credits left and what one lesson
 * costs the student, and lets you move them to another class, extend their package or remove
 * them (removed students stay under "Former").
 */
export function CourseStudentsSection({
  courseId,
  courseName,
  danceTypeId,
  branchId,
  onStudentsLoaded,
  onChanged,
}: CourseStudentsSectionProps) {
  const tx = useTranslations('courseStudents')
  const tg = useTranslations('whatsapp.gender')
  const locale = useLocale()
  const router = useRouter()
  const confirm = useConfirm()
  const { currency } = useOrganizationPrefs()
  const queryClient = useQueryClient()
  // Cached per course: shown at once when the page is opened again, refreshed in the background
  const studentsQuery = useQuery({
    queryKey: ['course-students', courseId],
    queryFn: () => unwrap(getCourseStudents(courseId)),
  })
  const formerQuery = useQuery({
    queryKey: ['course-former', courseId],
    queryFn: () => unwrap(getFormerCourseStudents(courseId)),
  })
  const students = useMemo<CourseStudent[]>(() => studentsQuery.data ?? [], [studentsQuery.data])
  const former: FormerStudent[] = formerQuery.data ?? []
  const isLoading = studentsQuery.isPending
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<Filter>('active')
  const [moving, setMoving] = useState<{ studentId: string } | null>(null)
  const [extending, setExtending] = useState<{ name: string; studentId: string; packages: ExtendablePackage[] } | null>(null)

  // The parent passes a new callback each render; keep the latest without reloading
  const onLoadedRef = useRef(onStudentsLoaded)
  useEffect(() => {
    onLoadedRef.current = onStudentsLoaded
  })

  useEffect(() => {
    if (studentsQuery.data) onLoadedRef.current?.(studentsQuery.data.filter((s) => s.students?.is_active !== false).length)
  }, [studentsQuery.data])

  const changed = () => {
    void queryClient.invalidateQueries({ queryKey: ['course-students', courseId] })
    void queryClient.invalidateQueries({ queryKey: ['course-former', courseId] })
    void queryClient.invalidateQueries({ queryKey: ['course-candidates', courseId] })
    onChanged?.()
    router.refresh()
  }

  const today = new Date().toISOString().slice(0, 10)
  const typePackages = (s: CourseStudent) =>
    (s.students?.student_packages ?? []).filter((p) => p.packages?.dance_type_id === danceTypeId)
  const usable = (s: CourseStudent) =>
    typePackages(s).filter((p) => !p.expire_date || p.expire_date.slice(0, 10) >= today)
  // Net credits for this class's dance type: unexpired packages plus any debt
  const creditsOf = (s: CourseStudent) =>
    creditBalance(
      (s.students?.student_packages ?? []).map((p) => ({
        remaining_credits: p.remaining_credits,
        expire_date: p.expire_date,
        dance_type_id: p.packages?.dance_type_id,
      })),
      danceTypeId,
      today
    ).balance

  /** What one lesson costs: price ÷ lessons of the package credits come from next (else the latest one) */
  const lessonPrice = (s: CourseStudent): number | null => {
    const next = usable(s)
      .filter((p) => p.remaining_credits > 0)
      .sort((a, b) => (a.expire_date ?? '9999').localeCompare(b.expire_date ?? '9999'))[0]
    const latest = [...typePackages(s)].sort((a, b) => (b.purchase_date ?? '').localeCompare(a.purchase_date ?? ''))[0]
    const pkg = (next ?? latest)?.packages
    if (!pkg || !pkg.total_credits || pkg.price == null) return null
    return Number(pkg.price) / pkg.total_credits
  }

  const groups = useMemo(() => {
    const active = students.filter((s) => s.students?.is_active !== false)
    // Card students pay per visit, so they are never low on or out of credits
    const byPackage = active.filter((s) => !s.students?.payment_cards)
    return {
      active,
      low: byPackage.filter((s) => creditsOf(s) > 0 && creditsOf(s) <= LOW_CREDITS),
      empty: byPackage.filter((s) => creditsOf(s) <= 0),
      passive: students.filter((s) => s.students?.is_active === false),
      all: students,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, danceTypeId])

  const counts: Record<Filter, number> = {
    active: groups.active.length,
    low: groups.low.length,
    empty: groups.empty.length,
    passive: groups.passive.length,
    former: former.length,
    all: groups.all.length,
  }

  const remove = async (s: CourseStudent) => {
    const name = `${s.students.first_name} ${s.students.last_name}`
    const ok = await confirm({
      title: tx('removeConfirmTitle', { name }),
      description: tx('removeConfirmDescription'),
      confirmLabel: tx('remove'),
      destructive: true,
    })
    if (!ok) return
    setBusy(true)
    const res = await removeStudentFromCourse(courseId, s.student_id)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(tx('removed', { name }))
    changed()
  }

  const readd = async (f: FormerStudent) => {
    setBusy(true)
    const res = await addStudentToCourse(courseId, f.studentId)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(tx('readded', { name: `${f.firstName} ${f.lastName}` }))
    setFilter('active')
    changed()
  }

  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })

  const nameCell = (id: string, first: string, last: string, passive: boolean) => (
    <div className="flex items-center gap-2">
      <Link href={`/dashboard/students/${id}`} className="font-medium text-primary underline-offset-4 hover:underline">
        {first} {last}
      </Link>
      {passive && <Badge variant="outline">{tx('passiveBadge')}</Badge>}
    </div>
  )

  const columns: ColumnDef<CourseStudent>[] = [
    {
      id: 'name',
      accessorFn: (s) => `${s.students.first_name} ${s.students.last_name}`,
      header: ({ column }) => <SortableColumnHeader column={column} k="studentName" />,
      sortingFn: (a, b, id) => String(a.getValue(id)).localeCompare(String(b.getValue(id)), locale),
      cell: ({ row }) =>
        nameCell(
          row.original.students.id,
          row.original.students.first_name,
          row.original.students.last_name,
          row.original.students.is_active === false
        ),
    },
    {
      id: 'gender',
      // Women, then men, then unknown
      accessorFn: (s) => (s.students.gender === 'female' ? 0 : s.students.gender === 'male' ? 1 : 2),
      header: ({ column }) => <SortableColumnHeader column={column} k="gender" />,
      sortingFn: 'basic',
      sortDescFirst: false,
      cell: ({ row }) => {
        const g = row.original.students.gender
        return (
          <span className={cn('whitespace-nowrap', !g && 'text-muted-foreground')}>
            {g === 'female' ? tg('female') : g === 'male' ? tg('male') : '—'}
          </span>
        )
      },
    },
    {
      id: 'credits',
      // Card students need no credits: they sort after everyone with a credit count
      accessorFn: (s) => (s.students.payment_cards && creditsOf(s) <= 0 ? Number.MAX_SAFE_INTEGER : creditsOf(s)),
      header: ({ column }) => <SortableColumnHeader column={column} k="credits" />,
      sortingFn: 'basic',
      sortDescFirst: false,
      cell: ({ row }) => {
        const credits = creditsOf(row.original)
        const price = lessonPrice(row.original)
        const card = row.original.students.payment_cards
        // A card student shows the card; leftover or owed package credits stay visible next to it
        if (card) {
          return (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <Badge variant="secondary">{card.name}</Badge>
              {credits !== 0 && (
                <span className="text-xs tabular-nums text-muted-foreground">{tx('creditsLeft', { count: credits })}</span>
              )}
            </div>
          )
        }
        return (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <Badge
              variant="secondary"
              className={cn(
                'tabular-nums',
                credits <= 0 && 'bg-danger/15 text-danger',
                credits > 0 && credits <= LOW_CREDITS && 'bg-warning/15 text-warning'
              )}
            >
              {tx('creditsLeft', { count: credits })}
            </Badge>
            {price !== null && (
              <span className="text-xs tabular-nums text-muted-foreground">
                {tx('perLesson', { price: formatCurrency(price, currency) })}
              </span>
            )}
          </div>
        )
      },
    },
    {
      id: 'joined',
      header: () => <ColumnHeader k="joined" />,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">{dateFmt.format(new Date(row.original.joined_at))}</span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">{tx('action')}</span>,
      cell: ({ row }) => {
        const s = row.original
        const name = `${s.students.first_name} ${s.students.last_name}`
        return (
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setMoving({ studentId: s.student_id })}>
              <ArrowRightLeft /> <span className="hidden lg:inline">{tx('actions.move')}</span>
              <span className="sr-only lg:hidden">{tx('actions.move')}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() =>
                setExtending({
                  name,
                  studentId: s.student_id,
                  packages: typePackages(s).map((p) => ({
                    id: p.id,
                    name: p.packages?.name ?? '',
                    remaining: p.remaining_credits,
                    expireDate: p.expire_date?.slice(0, 10) ?? null,
                    purchaseDate: p.purchase_date ?? null,
                  })),
                })
              }
            >
              <CalendarPlus /> <span className="hidden lg:inline">{tx('actions.extend')}</span>
              <span className="sr-only lg:hidden">{tx('actions.extend')}</span>
            </Button>
            <Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => remove(s)}>
              <UserMinus /> <span className="hidden lg:inline">{tx('actions.remove')}</span>
              <span className="sr-only lg:hidden">{tx('actions.remove')}</span>
            </Button>
          </div>
        )
      },
    },
  ]

  const formerColumns: ColumnDef<FormerStudent>[] = [
    {
      id: 'name',
      header: () => <ColumnHeader k="studentName" />,
      cell: ({ row }) => nameCell(row.original.studentId, row.original.firstName, row.original.lastName, !row.original.isActive),
    },
    {
      id: 'left',
      header: () => <span>{tx('former.left')}</span>,
      cell: ({ row }) => (
        <div className="space-y-0.5">
          <span className="whitespace-nowrap">{dateFmt.format(new Date(row.original.leftAt))}</span>
          <p className="text-xs text-muted-foreground">
            {row.original.reason === 'moved' && row.original.movedTo ? (
              <>
                {tx('former.movedTo')}{' '}
                <Link href={`/dashboard/courses/${row.original.movedTo.id}`} className="text-primary hover:underline">
                  {row.original.movedTo.name}
                </Link>
              </>
            ) : (
              tx('former.removed')
            )}
          </p>
        </div>
      ),
    },
    {
      id: 'joined',
      header: () => <ColumnHeader k="joined" />,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {row.original.joinedAt ? dateFmt.format(new Date(row.original.joinedAt)) : '–'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">{tx('action')}</span>,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => readd(row.original)}>
            <UserPlus /> {tx('former.readd')}
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={filter}
        onValueChange={(v) => v && setFilter(v as Filter)}
        aria-label={tx('filterLabel')}
        className="flex-wrap"
      >
        {FILTERS.map((f) => (
          <ToggleGroupItem key={f} value={f} className="px-3">
            {tx(`filters.${f}`)}
            <span
              className={cn(
                'tabular-nums text-muted-foreground',
                f === 'low' && counts.low > 0 && 'text-warning',
                f === 'empty' && counts.empty > 0 && 'text-danger'
              )}
            >
              {counts[f]}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {filter === 'former' ? (
        <DataTable<FormerStudent, unknown>
          columns={formerColumns}
          data={former}
          loading={isLoading}
          enableSearch={false}
          enableFilters={false}
          enablePagination={false}
          emptyMessage={tx('emptyFilter.former')}
        />
      ) : (
        <DataTable<CourseStudent, unknown>
          columns={columns}
          data={groups[filter]}
          loading={isLoading}
          enableSearch={false}
          enableFilters={false}
          enablePagination={false}
          emptyMessage={students.length === 0 ? tx('empty') : tx(`emptyFilter.${filter}`)}
        />
      )}

      {moving && (
        <StudentCourseDialog
          studentId={moving.studentId}
          fromCourse={{ id: courseId, name: courseName }}
          open
          onOpenChange={(o) => !o && setMoving(null)}
          onDone={changed}
        />
      )}
      {extending && (
        <ExtendPackageDialog
          studentName={extending.name}
          studentId={extending.studentId}
          danceTypeId={danceTypeId}
          branchId={branchId}
          packages={extending.packages}
          open
          onOpenChange={(o) => !o && setExtending(null)}
          onDone={changed}
        />
      )}
    </div>
  )
}
