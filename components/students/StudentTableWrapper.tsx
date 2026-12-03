'use client'

import { useRouter } from '@/i18n/navigation'
import { useState } from 'react'
import { DataTable } from '@/components/table/data-table'
import { FilterConfig, type FilterValue } from '@/components/table/data-table-filters'
import { getStudentColumns, Student } from '@/app/[locale]/dashboard/students/columns'
import { useTranslations } from 'next-intl'
import { deleteStudent } from '@/lib/actions/students.actions'
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { StudentStatusFilter } from '@/lib/actions/students.actions'
import { savePageSize } from '@/lib/table/pageSize'
import { CREDIT_FILTERS, LOW_CREDITS, PAYMENT_ANY_CARD, PAYMENT_PACKAGES, type CreditFilter, type CreditSort } from '@/lib/students/listOptions'

interface StudentTableWrapperProps {
  students: Student[]
  danceTypes: Array<{ id: string; name: string; studentCount?: number }>
  branches: Array<{ id: string; name: string; studentCount?: number }>
  courses: Array<{ id: string; name: string; branch_id?: string; dance_type_id?: string; studentCount?: number }>
  labels?: Array<{ id: string; name: string; studentCount?: number }>
  labelId?: string
  packages?: Array<{ id: string; name: string }>
  packageId?: string
  cards?: Array<{ id: string; name: string }>
  payment?: string
  credit?: CreditFilter
  sort?: CreditSort
  searchQuery?: string
  danceTypeId?: string
  branchId?: string
  courseId?: string
  filteredDanceTypeId?: string
  currentPage?: number
  totalCount?: number
  pageSize?: number
  status?: StudentStatusFilter
  statusCounts?: { active: number; passive: number }
}

export function StudentTableWrapper({
  students,
  danceTypes,
  branches,
  courses,
  labels = [],
  labelId,
  packages = [],
  packageId,
  cards = [],
  payment,
  credit,
  sort,
  searchQuery,
  danceTypeId,
  branchId,
  courseId,
  filteredDanceTypeId,
  currentPage = 1,
  totalCount = 0,
  pageSize = 10,
  status = 'active',
  statusCounts,
}: StudentTableWrapperProps) {
  const t = useTranslations()
  const router = useRouter()
  const [searchValue, setSearchValue] = useState<string>(searchQuery || '')
  const [filterValues, setFilterValues] = useState<Record<string, string>>({
    danceType: danceTypeId || '',
    branch: branchId || '',
    course: courseId || '',
    label: labelId || '',
    package: packageId || '',
    payment: payment || '',
    credit: credit || '',
  })
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleDeleteClick = (student: Student) => {
    setSelectedStudent(student)
    setDeleteModalOpen(true)
  }

  const handleDeleteConfirm = async (reason?: string) => {
    if (!selectedStudent) return

    setIsDeleting(true)
    try {
      const result = await deleteStudent(selectedStudent.id, reason)

      if (result.error) {
        throw new Error(result.error)
      }

      setDeleteModalOpen(false)
      router.refresh()
    } catch (err) {
      throw err
    } finally {
      setIsDeleting(false)
    }
  }

  /** The list's URL: what is on screen, with the given changes. Any change returns to page 1. */
  const pushList = (changes: {
    q?: string
    status?: StudentStatusFilter
    filters?: Record<string, string>
    sort?: CreditSort | null
    page?: number
  }) => {
    const params = new URLSearchParams()
    const q = changes.q ?? searchQuery
    if (q) params.set('q', q)
    // Active is the default; other statuses travel in the URL
    const nextStatus = changes.status ?? status
    if (nextStatus !== 'active') params.set('status', nextStatus)
    for (const [key, value] of Object.entries(changes.filters ?? filterValues)) if (value) params.set(key, value)
    const nextSort = changes.sort === undefined ? sort : changes.sort
    if (nextSort) params.set('sort', nextSort)
    params.set('page', String(changes.page ?? 1))
    router.push(`?${params.toString()}`)
  }

  const handleStatusChange = (value: string) => {
    if (value) pushList({ status: value as StudentStatusFilter })
  }

  const handleSearchChange = (value: string) => {
    setSearchValue(value)
    pushList({ q: value })
  }

  const handlePageChange = (newPage: number) => pushList({ page: newPage })

  const handlePageSizeChange = (size: number) => {
    savePageSize('students', size)
    // Back to page 1; refresh because the URL may not change while the page size did
    pushList({})
    router.refresh()
  }

  const handleFilterChange = (filterId: string, value: FilterValue) => {
    const next = { ...filterValues, [filterId]: typeof value === 'string' ? value : '' }
    setFilterValues(next)
    pushList({ filters: next })
  }

  const handleClearFilters = () => {
    const cleared = Object.fromEntries(Object.keys(filterValues).map((key) => [key, '']))
    setFilterValues(cleared)
    pushList({ filters: cleared })
  }

  // Credits header: fewest first → most first → newest students (default)
  const handleCreditSort = () =>
    pushList({ sort: !sort ? 'creditsAsc' : sort === 'creditsAsc' ? 'creditsDesc' : null })

  // Define filters
  const filters: FilterConfig[] = [
    // Only for studios that accept cards
    ...(cards.length > 0
      ? [
          {
            id: 'payment',
            label: t('students.paymentFilter.label'),
            type: 'select' as const,
            options: [
              ...cards.map((c) => ({ label: c.name, value: c.id })),
              ...(cards.length > 1 ? [{ label: t('students.paymentFilter.anyCard'), value: PAYMENT_ANY_CARD }] : []),
              { label: t('students.paymentFilter.packages'), value: PAYMENT_PACKAGES },
            ],
          },
        ]
      : []),
    {
      id: 'credit',
      label: t('students.creditFilter.label'),
      type: 'select',
      options: CREDIT_FILTERS.map((value) => ({
        label: t(`students.creditFilter.${value}`, { count: LOW_CREDITS }),
        value,
      })),
    },
    {
      id: 'package',
      label: t('students.packageFilter'),
      type: 'select',
      options: packages.map((p) => ({ label: p.name, value: p.id })),
    },
    {
      id: 'label',
      label: t('labels.filter'),
      type: 'select',
      options: labels.map((l) => ({ label: l.name, value: l.id })),
    },
    {
      id: 'danceType',
      label: t('students.danceType'),
      type: 'select',
      options: danceTypes.map((dt) => ({ label: dt.name, value: dt.id })),
    },
    {
      id: 'branch',
      label: t('students.branch'),
      type: 'select',
      options: branches.map((b) => ({ label: b.name, value: b.id })),
    },
    {
      id: 'course',
      label: t('students.course'),
      type: 'select',
      options: courses.map((c) => ({ label: c.name, value: c.id })),
    },
  ]

  // Get columns with delete handler
  const columns = getStudentColumns({
    onDelete: handleDeleteClick,
    filteredDanceTypeId,
    creditSort: sort,
    onCreditSort: handleCreditSort,
  })

  const statusOptions: { value: StudentStatusFilter; count?: number }[] = [
    { value: 'active', count: statusCounts?.active },
    { value: 'passive', count: statusCounts?.passive },
    { value: 'all', count: statusCounts ? statusCounts.active + statusCounts.passive : undefined },
  ]

  return (
    <>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={status}
        onValueChange={handleStatusChange}
        aria-label={t('studentStatus.filterLabel')}
        className="mb-4"
      >
        {statusOptions.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value} className="px-3">
            {t(`studentStatus.${o.value}`)}
            {o.count !== undefined && <span className="tabular-nums text-muted-foreground">{o.count}</span>}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <DataTable<Student, unknown>
        columns={columns}
        data={students}
        filters={filters}
        filterValues={filterValues}
        onFilterChange={handleFilterChange}
        onClearFilters={handleClearFilters}
        searchValue={searchValue}
        onSearchChange={handleSearchChange}
        searchPlaceholder={t('common.searchStudent')}
        enablePagination={true}
        enableFilters={true}
        currentPage={currentPage}
        totalItems={totalCount}
        pageSize={pageSize}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        emptyMessage={status === 'passive' ? t('studentStatus.noPassive') : t('students.noStudents')}
      />

      {/* Delete Modal */}
      <DeleteConfirmModal
        isOpen={deleteModalOpen}
        title={t('students.deleteTitle')}
        description={t('students.deleteDescription')}
        itemName={selectedStudent ? `${selectedStudent.first_name} ${selectedStudent.last_name}` : ''}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        withReason={true}
        isLoading={isDeleting}
      />
    </>
  )
}
