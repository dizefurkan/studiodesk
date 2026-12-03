'use client'

import { useRouter } from '@/i18n/navigation'
import { useState } from 'react'
import { DataTable } from '@/components/table/data-table'
import { FilterConfig, type FilterValues } from '@/components/table/data-table-filters'
import { getCourseColumns, Course } from './columns'
import { useTranslations } from 'next-intl'
import { useLocaleNames } from '@/hooks/useLocaleNames'
import { deleteCourse } from '@/lib/actions/courses.actions'
import { DeleteConfirmModal } from '@/components/common/DeleteConfirmModal'
import { savePageSize } from '@/lib/table/pageSize'

interface CoursesPageClientProps {
  courses: Course[]
  branches: Array<{ id: string; name: string }>
  danceTypes: Array<{ id: string; name: string }>
  instructors: Array<{ id: string; name: string }>
  levels: Array<{ id: string; name: string }>
  /** Active filters from the URL: branch, danceType, day, instructor, level */
  activeFilters: Record<string, string>
  searchQuery?: string
  currentPage: number
  totalCount: number
  pageSize: number
}

export function CoursesPageClient({
  courses,
  branches,
  danceTypes,
  instructors,
  levels,
  activeFilters,
  searchQuery,
  currentPage,
  totalCount,
  pageSize,
}: CoursesPageClientProps) {
  const t = useTranslations()
  const router = useRouter()
  const [searchValue, setSearchValue] = useState<string>(searchQuery || '')
  const filterValues: FilterValues = {
    branch: activeFilters.branch ?? '',
    danceType: activeFilters.danceType ?? '',
    day: activeFilters.day ?? '',
    instructor: activeFilters.instructor ?? '',
    level: activeFilters.level ?? '',
  }

  /** Rebuilds the URL from the search term and filters; any change returns to page 1. */
  const pushParams = (q: string | undefined, filters: Record<string, string>, page: number) => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
    params.set('page', page.toString())
    router.push(`?${params.toString()}`)
  }
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleSearchChange = (value: string) => {
    setSearchValue(value)
    pushParams(value, activeFilters, 1)
  }

  const handlePageChange = (newPage: number) => {
    pushParams(searchQuery, activeFilters, newPage)
  }

  const handlePageSizeChange = (size: number) => {
    savePageSize('courses', size)
    // Back to page 1; refresh because the URL may not change while the page size did
    pushParams(searchQuery, activeFilters, 1)
    router.refresh()
  }

  const handleFilterChange = (filterId: string, value: unknown) => {
    pushParams(searchQuery, { ...activeFilters, [filterId]: typeof value === 'string' ? value : '' }, 1)
  }

  const handleClearFilters = () => pushParams(searchQuery, {}, 1)

  const handleDeleteClick = (course: Course) => {
    setSelectedCourse(course)
    setDeleteModalOpen(true)
  }

  const handleDeleteConfirm = async (reason?: string) => {
    if (!selectedCourse) return

    setIsDeleting(true)
    try {
      const result = await deleteCourse(selectedCourse.id, reason)

      if (result.error) {
        throw new Error(result.error)
      }

      // Reload page to reflect deletion
      setDeleteModalOpen(false)
      router.refresh()
    } catch (err) {
      throw err
    } finally {
      setIsDeleting(false)
    }
  }

  const { DAYS } = useLocaleNames()

  // With a single branch there is nothing to tell apart: no branch column, no branch filter
  const multiBranch = branches.length > 1

  // Define filters
  const filters: FilterConfig[] = [
    ...(multiBranch
      ? [
          {
            id: 'branch',
            label: t('courses.branch'),
            type: 'select' as const,
            options: branches.map((b) => ({ label: b.name, value: b.id })),
          },
        ]
      : []),
    {
      id: 'danceType',
      label: t('courses.danceType'),
      type: 'select',
      options: danceTypes.map((dt) => ({ label: dt.name, value: dt.id })),
    },
    {
      id: 'day',
      label: t('courses.dayOfWeek'),
      type: 'select',
      // Monday first
      options: [1, 2, 3, 4, 5, 6, 0].map((d) => ({ label: DAYS[d], value: String(d) })),
    },
    {
      id: 'instructor',
      label: t('courses.instructor'),
      type: 'select',
      options: instructors.map((i) => ({ label: i.name, value: i.id })),
    },
    ...(levels.length > 0
      ? [
          {
            id: 'level',
            label: t('courses.level'),
            type: 'select' as const,
            options: levels.map((l) => ({ label: l.name, value: l.id })),
          },
        ]
      : []),
  ]

  // Get columns with delete handler
  const columns = getCourseColumns({
    onDelete: handleDeleteClick,
    days: DAYS,
    visibleColumns: { branch: multiBranch },
  })

  return (
    <>
      <DataTable<Course, unknown>
        columns={columns}
        data={courses}
        filters={filters}
        filterValues={filterValues}
        onFilterChange={handleFilterChange}
        onClearFilters={handleClearFilters}
        searchValue={searchValue}
        onSearchChange={handleSearchChange}
        searchPlaceholder={t('common.searchCourse')}
        enablePagination={true}
        enableFilters={true}
        currentPage={currentPage}
        totalItems={totalCount}
        pageSize={pageSize}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        emptyMessage={t('courses.noCourses')}
      />

      {/* Delete Modal */}
      <DeleteConfirmModal
        isOpen={deleteModalOpen}
        title={t('courses.deleteTitle')}
        description={t('courses.deleteDescription')}
        itemName={selectedCourse?.name || ''}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteConfirm}
        withReason={true}
        isLoading={isDeleting}
      />
    </>
  )
}
