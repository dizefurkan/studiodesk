'use client'

import { useRouter } from '@/i18n/navigation'
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
import { useLocale, useTranslations } from 'next-intl'
import { Check, CircleAlert, Plus } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty'
import { SearchInput } from '@/components/table/search-input'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getStudentsWithPackages } from '@/lib/actions/students.actions'
import { addStudentToCourse, getCourseStudents } from '@/lib/actions/course-students.actions'
import { creditBalance } from '@/lib/utils/credits'
import { toDateString } from '@/lib/i18n/dates'

interface Student {
  id: string
  first_name: string
  last_name: string
  email: string | null
  phone?: string | null
  gender?: string | null
  payment_cards?: { id: string; name: string } | null
  student_packages?: Array<{
    id: string
    remaining_credits: number
    expire_date?: string | null
    package?: {
      dance_type_id: string
    }
  }>
}

/** Net credits for the course's dance type: unexpired packages plus any debt */
function balanceOf(s: Student, danceTypeId: string) {
  return creditBalance(
    (s.student_packages ?? []).map((sp) => ({
      remaining_credits: sp.remaining_credits,
      expire_date: sp.expire_date,
      dance_type_id: sp.package?.dance_type_id,
    })),
    danceTypeId,
    toDateString()
  )
}

/** Can attend: has credits for the class type, or pays per visit with a card */
const canAttend = (s: Student, danceTypeId: string) => !!s.payment_cards || balanceOf(s, danceTypeId).balance > 0

const PAY_FILTERS = ['canAttend', 'all', 'noCredits', 'card'] as const
type PayFilter = (typeof PAY_FILTERS)[number]
const GENDER_FILTERS = ['all', 'female', 'male', 'unknown'] as const
type GenderFilter = (typeof GENDER_FILTERS)[number]
const SORTS = ['name', 'creditsDesc', 'creditsAsc', 'newest'] as const
type Sort = (typeof SORTS)[number]

interface AddStudentDialogProps {
  courseId: string
  danceTypeId: string
  enrolledStudentIds?: string[]
  onStudentsAdded?: () => void
}

export function AddStudentDialog({ courseId, danceTypeId, enrolledStudentIds = [], onStudentsAdded }: AddStudentDialogProps) {
  const tx = useTranslations('addStudentDialog')
  const t = useTranslations()
  const tg = useTranslations('whatsapp.gender')
  const locale = useLocale()
  const router = useRouter()
  const [isOpen, setIsOpen] = useState(false)
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [payFilter, setPayFilter] = useState<PayFilter>('canAttend')
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all')
  const [sort, setSort] = useState<Sort>('name')
  const [addingStudents, setAddingStudents] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Loaded when the dialog opens; cached, so opening it again is instant
  const studentsQuery = useQuery({
    queryKey: ['students-with-packages'],
    queryFn: () => unwrap(getStudentsWithPackages()),
    enabled: isOpen,
  })
  // The class's current students are left out of the list
  const enrolledQuery = useQuery({
    queryKey: ['course-students', courseId],
    queryFn: () => unwrap(getCourseStudents(courseId)),
    enabled: isOpen,
  })
  const students = useMemo<Student[]>(() => studentsQuery.data ?? [], [studentsQuery.data])
  const enrolledIds = useMemo(
    () => new Set((enrolledQuery.data ?? []).map((e) => e.student_id)),
    [enrolledQuery.data]
  )
  const loading = studentsQuery.isPending && isOpen
  const loadError = studentsQuery.error?.message ?? null

  // Search (name, e-mail, phone), filters and sort; students already in the class are left out
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase(locale)
    const qDigits = q.replace(/\D/g, '')
    const credits = (s: Student) => balanceOf(s, danceTypeId).balance
    const rows = students.filter((s) => {
      if (enrolledIds.has(s.id) || enrolledStudentIds.includes(s.id)) return false
      if (q) {
        const text = `${s.first_name} ${s.last_name} ${s.email ?? ''}`.toLocaleLowerCase(locale)
        const phoneHit = qDigits.length >= 3 && (s.phone ?? '').replace(/\D/g, '').includes(qDigits)
        if (!text.includes(q) && !phoneHit) return false
      }
      if (payFilter === 'canAttend' && !canAttend(s, danceTypeId)) return false
      if (payFilter === 'noCredits' && (s.payment_cards || credits(s) > 0)) return false
      if (payFilter === 'card' && !s.payment_cards) return false
      if (genderFilter === 'unknown' ? !!s.gender : genderFilter !== 'all' && s.gender !== genderFilter) return false
      return true
    })
    const byName = (a: Student, b: Student) =>
      `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`, locale)
    if (sort === 'name') return rows.sort(byName)
    if (sort === 'newest') return rows // already newest first from the server
    const dir = sort === 'creditsDesc' ? -1 : 1
    return rows.sort((a, b) => dir * (credits(a) - credits(b)) || byName(a, b))
  }, [students, searchQuery, payFilter, genderFilter, sort, danceTypeId, enrolledIds, enrolledStudentIds, locale])

  const handleStudentSelect = (studentId: string) => {
    const newSelected = new Set(selectedStudents)
    if (newSelected.has(studentId)) {
      newSelected.delete(studentId)
    } else {
      newSelected.add(studentId)
    }
    setSelectedStudents(newSelected)
  }

  const handleAddStudents = async () => {
    if (selectedStudents.size === 0) {
      setError(tx('selectAtLeastOne'))
      return
    }

    setAddingStudents(true)
    setError(null)

    try {
      let successCount = 0
      let failureCount = 0

      for (const studentId of selectedStudents) {
        const result = await addStudentToCourse(courseId, studentId)
        if (result.success) {
          successCount++
        } else {
          failureCount++
        }
      }

      if (failureCount === 0) {
        setIsOpen(false)
        setSelectedStudents(new Set())
        onStudentsAdded?.()
        // Don't use router.refresh() - let the Container handle the refresh via callback
      } else {
        setError(tx('partialResult', { added: successCount, failed: failureCount }))
      }
    } catch (err) {
      setError(tx('addFailed'))
      console.error(err)
    } finally {
      setAddingStudents(false)
    }
  }

  const hasPackageCount = students.filter((s) => !enrolledIds.has(s.id) && canAttend(s, danceTypeId)).length

  const allVisibleSelected = filteredStudents.length > 0 && filteredStudents.every((s) => selectedStudents.has(s.id))
  const toggleAllVisible = () => {
    const next = new Set(selectedStudents)
    if (allVisibleSelected) filteredStudents.forEach((s) => next.delete(s.id))
    else filteredStudents.forEach((s) => next.add(s.id))
    setSelectedStudents(next)
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t('courses.addStudents')}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('courses.addStudentsTitle')}</DialogTitle>
          <DialogDescription>
            {tx('withActivePackages', { count: hasPackageCount })}
          </DialogDescription>
        </DialogHeader>

        {(error || loadError) && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error ?? loadError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={searchQuery} onChange={setSearchQuery} placeholder={tx('searchPlaceholder')} />
          <Select value={payFilter} onValueChange={(v) => setPayFilter(v as PayFilter)}>
            <SelectTrigger className="w-auto" aria-label={tx('payFilter')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAY_FILTERS.map((f) => (
                <SelectItem key={f} value={f}>
                  {tx(`payFilters.${f}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={genderFilter} onValueChange={(v) => setGenderFilter(v as GenderFilter)}>
            <SelectTrigger className="w-auto" aria-label={tx('genderFilter')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GENDER_FILTERS.map((f) => (
                <SelectItem key={f} value={f}>
                  {f === 'female' || f === 'male' ? tg(f) : tx(`genderFilters.${f}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
            <SelectTrigger className="w-auto" aria-label={tx('sort')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORTS.map((f) => (
                <SelectItem key={f} value={f}>
                  {tx(`sorts.${f}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
              <Spinner /> {tx('loading')}
            </div>
          ) : filteredStudents.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyDescription>
                  {payFilter === 'canAttend' && students.filter((s) => !enrolledIds.has(s.id) && !enrolledStudentIds.includes(s.id)).length === 0
                    ? tx('noneAvailable')
                    : tx('noneFound')}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader className="sticky top-0 bg-background">
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox checked={allVisibleSelected} onCheckedChange={toggleAllVisible} aria-label={tx('selectAll')} />
                  </TableHead>
                  <TableHead>{tx('name')}</TableHead>
                  <TableHead>{tx('phone')}</TableHead>
                  <TableHead>{tx('gender')}</TableHead>
                  <TableHead>{tx('credits')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStudents.map((student) => {
                  const { hasPackage, balance } = balanceOf(student, danceTypeId)
                  return (
                    <TableRow key={student.id} data-state={selectedStudents.has(student.id) ? 'selected' : undefined}>
                      <TableCell>
                        <Checkbox
                          checked={selectedStudents.has(student.id)}
                          onCheckedChange={() => handleStudentSelect(student.id)}
                          aria-label={`${student.first_name} ${student.last_name}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium">
                        {student.first_name} {student.last_name}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{student.phone || '—'}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {student.gender === 'female' || student.gender === 'male' ? tg(student.gender) : '—'}
                      </TableCell>
                      <TableCell>
                        {student.payment_cards ? (
                          <Badge variant="secondary">{student.payment_cards.name}</Badge>
                        ) : !hasPackage ? (
                          <Badge variant="outline">—</Badge>
                        ) : balance > 0 ? (
                          <Badge className="bg-success/15 text-success">{balance}</Badge>
                        ) : balance < 0 ? (
                          <Badge className="bg-danger/10 text-danger">{balance}</Badge>
                        ) : (
                          <Badge variant="outline">0</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </div>

        <DialogFooter className="items-center sm:justify-between">
          <span className="text-sm text-muted-foreground">
            {tx('selectedCount', { count: selectedStudents.size })}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setIsOpen(false)} disabled={addingStudents}>
              {tx('cancel')}
            </Button>
            <Button onClick={handleAddStudents} disabled={selectedStudents.size === 0 || addingStudents}>
              {addingStudents ? <Spinner /> : <Check />}
              {addingStudents
                ? tx('adding')
                : tx('addCount', { count: selectedStudents.size })}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
