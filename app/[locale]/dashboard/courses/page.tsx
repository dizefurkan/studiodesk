import { Link } from '@/i18n/navigation'
import { getCourses } from '@/lib/actions/courses.actions'
import { getBranches } from '@/lib/actions/branches.actions'
import { getDanceTypes } from '@/lib/actions/dance-types.actions'
import { getInstructors } from '@/lib/actions/instructors.actions'
import { getLabels } from '@/lib/actions/labels.actions'
import { getTranslations } from 'next-intl/server'
import { Button } from '@/components/ui/button'
import { CoursesPageClient } from './courses-client'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'
import { Plus } from 'lucide-react'
import { cookies } from 'next/headers'
import { pageSizeCookie, parsePageSize } from '@/lib/table/pageSize'

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const t = await getTranslations()
  const params = await searchParams
  const searchQuery = typeof params.q === 'string' ? params.q : undefined
  const pageParam = typeof params.page === 'string' ? parseInt(params.page, 10) : 1
  const page = Math.max(1, pageParam)
  const pageSize = parsePageSize((await cookies()).get(pageSizeCookie('courses'))?.value)

  const str = (key: string) => (typeof params[key] === 'string' && params[key] ? (params[key] as string) : undefined)
  const dayParam = str('day')
  const dayNumber = dayParam === undefined ? NaN : Number(dayParam)
  const filters = {
    branchId: str('branch'),
    danceTypeId: str('danceType'),
    dayOfWeek: Number.isInteger(dayNumber) && dayNumber >= 0 && dayNumber <= 6 ? dayNumber : undefined,
    instructorId: str('instructor'),
    labelId: str('level'),
  }
  const activeFilters = Object.fromEntries(
    Object.entries({
      branch: filters.branchId,
      danceType: filters.danceTypeId,
      day: filters.dayOfWeek?.toString(),
      instructor: filters.instructorId,
      level: filters.labelId,
    }).filter(([, v]) => v !== undefined)
  ) as Record<string, string>

  const [coursesResult, branchesResult, danceTypesResult, instructorsResult, labelsResult] = await Promise.all([
    getCourses(searchQuery, page, pageSize, filters),
    getBranches(),
    getDanceTypes(),
    getInstructors(undefined, 1, 500),
    getLabels(),
  ])

  const courses = coursesResult.data || []
  const branches = branchesResult.data || []
  const danceTypes = danceTypesResult.data || []
  const instructors = (instructorsResult.data || []).map((i) => ({
    id: i.id,
    name: `${i.first_name} ${i.last_name}`,
  }))
  const levels = (labelsResult.data || []).map((l) => ({ id: l.id, name: l.name }))
  const totalCount = coursesResult.totalCount || 0

  const hasRecords = totalCount > 0 || !!searchQuery || Object.keys(activeFilters).length > 0
  const createAction = (
    <Button asChild>
      <Link href="/dashboard/courses/new">
        <Plus /> {t('courses.addNew')}
      </Link>
    </Button>
  )

  return (
    <div className="space-y-4 md:space-y-6">
      <PageHeader
        title={t('courses.title')}
        description={t('courses.description')}
        action={hasRecords ? createAction : undefined}
      />

      {hasRecords ? (
        <div className="min-w-0">
          <CoursesPageClient
            courses={courses}
            branches={branches}
            danceTypes={danceTypes}
            instructors={instructors}
            levels={levels}
            activeFilters={activeFilters}
            searchQuery={searchQuery}
            currentPage={page}
            totalCount={totalCount}
            pageSize={pageSize}
          />
        </div>
      ) : (
        <EmptyState
          title={t('emptyStates.courses.title')}
          description={t('emptyStates.courses.description')}
          action={createAction}
        />
      )}
    </div>
  )
}
