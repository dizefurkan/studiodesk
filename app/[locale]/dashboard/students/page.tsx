import { Link } from '@/i18n/navigation'
import { getStudentsWithStats, getStudentFilterOptions, getStudentStatusCounts, type StudentStatusFilter } from '@/lib/actions/students.actions'
import { getTranslations } from 'next-intl/server'
import { getLabels } from '@/lib/actions/labels.actions'
import { Button } from '@/components/ui/button'
import { StudentTableWrapper } from '@/components/students/StudentTableWrapper'
import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'
import { parseCreditFilter, parseCreditSort } from '@/lib/students/listOptions'
import { cookies } from 'next/headers'
import { pageSizeCookie, parsePageSize } from '@/lib/table/pageSize'

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const t = await getTranslations()
  const params = await searchParams
  
  // Extract parameters
  const searchQuery = typeof params.q === 'string' ? params.q : undefined
  const pageParam = typeof params.page === 'string' ? parseInt(params.page, 10) : 1
  const page = Math.max(1, pageParam) // Ensure page is at least 1
  
  const str = (key: string) => (typeof params[key] === 'string' && params[key] ? (params[key] as string) : undefined)
  const danceTypeId = str('danceType')
  const courseId = str('course')
  const branchId = str('branch')
  const labelId = str('label')
  const packageId = str('package')
  const payment = str('payment')
  const credit = parseCreditFilter(params.credit)
  const sort = parseCreditSort(params.sort)
  const status: StudentStatusFilter =
    params.status === 'passive' || params.status === 'all' ? params.status : 'active'

  const pageSize = parsePageSize((await cookies()).get(pageSizeCookie('students'))?.value)

  // Fetch students with backend pagination and filters, side by side with what the page needs
  const [result, statusResult, filterOptions, labelsResult] = await Promise.all([
    getStudentsWithStats(searchQuery, page, pageSize, {
      danceTypeId,
      branchId,
      courseId,
      labelId,
      packageId,
      payment,
      credit,
      sort,
      status,
    }),
    getStudentStatusCounts(),
    getStudentFilterOptions(),
    getLabels(),
  ])
  const statusCounts = statusResult.data
  const students = result.data || []
  const totalCount = result.totalCount || 0

  const danceTypes = filterOptions.danceTypes || []
  const branches = filterOptions.branches || []
  const courses = filterOptions.courses || []
  const packages = filterOptions.packages || []
  const cards = filterOptions.cards || []
  const labels = labelsResult.data

  // Check if any filters are active
  const hasActiveFilters = searchQuery || credit || packageId || payment || danceTypeId || courseId || branchId || labelId

  // Any student at all (active or passive) shows the table; the empty state is for a new studio
  const hasRecords =
    totalCount > 0 || !!hasActiveFilters || (statusCounts ? statusCounts.active + statusCounts.passive > 0 : false)
  const createAction = (
    <Button asChild>
      <Link href="/dashboard/students/new">
        <Plus /> {t('students.addNew')}
      </Link>
    </Button>
  )

  return (
    <div className="space-y-4 md:space-y-6">
      <PageHeader
        title={t('students.title')}
        description={t('students.description')}
        action={hasRecords ? createAction : undefined}
      />

      {hasRecords ? (
        <div className="min-w-0">
          <StudentTableWrapper
            students={students}
            danceTypes={danceTypes}
            branches={branches}
            courses={courses}
            labels={labels}
            labelId={labelId}
            searchQuery={searchQuery}
            packages={packages}
            packageId={packageId}
            cards={cards}
            payment={payment}
            credit={credit}
            sort={sort}
            danceTypeId={danceTypeId}
            branchId={branchId}
            courseId={courseId}
            filteredDanceTypeId={danceTypeId}
            currentPage={page}
            totalCount={totalCount}
            pageSize={pageSize}
            status={status}
            statusCounts={statusCounts}
          />
        </div>
      ) : (
        <EmptyState
          title={t('emptyStates.students.title')}
          description={t('emptyStates.students.description')}
          action={createAction}
        />
      )}
    </div>
  )
}
