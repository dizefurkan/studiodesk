'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUser } from '@/lib/auth/getCurrentUser'
import { getOrganization } from '@/lib/auth/getOrganization'
import { actionError } from '@/lib/i18n/actionError'
import { addDaysToDateString, parseDateOnly, todayInTimeZone } from '@/lib/i18n/dates'
import { recordBatchAttendance } from '@/lib/actions/attendance.actions'
import { buildSheetStudent } from '@/lib/attendance/sheetStudent'
import { BULK_MAX_DAYS } from '@/lib/attendance/bulkLimits'
import type { SheetStudent } from '@/components/attendance/AttendanceSheet'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_LESSONS = 150

export type BulkLesson = {
  /** `${courseId}:${date}` */
  key: string
  courseId: string
  courseName: string
  branchName: string
  danceTypeName: string
  date: string
  startTime: string
  students: SheetStudent[]
}

/**
 * Every lesson in a period whose attendance has not been taken yet, each with the students who
 * were enrolled on that day. The bulk sheet starts with everyone present; only exceptions are
 * marked before saving.
 */
export async function getBulkAttendanceLessons(
  from: string,
  to: string
): Promise<{ data?: { lessons: BulkLesson[]; from: string; to: string }; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return { error: await actionError('invalidDateFormat') }

  const today = todayInTimeZone(organization.timezone)
  // Only past or current days, in order, and no more than a month at a time
  const end = to > today ? today : to
  let start = from
  if (start > end) start = end
  const earliest = addDaysToDateString(end, -(BULK_MAX_DAYS - 1))
  if (start < earliest) start = earliest

  const admin = createAdminClient()
  const [{ data: courses, error }, { data: sessions }] = await Promise.all([
    admin
      .from('courses')
      .select(
        `id, name, day_of_week, start_time, created_at, dance_type_id, branches!inner(name, organization_id), dance_types(name),
         course_students(joined_at, students(id, first_name, last_name, is_active, deleted_at,
           payment_cards(id, name, visit_fee, count_scanned_absent, deleted_at),
           student_packages(id, remaining_credits, expire_date, purchase_date, packages(dance_type_id))))`
      )
      .eq('branches.organization_id', organization.id)
      .is('deleted_at', null)
      .order('start_time'),
    admin
      .from('course_sessions')
      .select('course_id, session_date, attendances(id), courses!inner(branches!inner(organization_id))')
      .eq('courses.branches.organization_id', organization.id)
      .gte('session_date', start)
      .lte('session_date', end),
  ])
  if (error) {
    console.error('[getBulkAttendanceLessons]', error)
    return { error: await actionError('fetchCoursesFailed') }
  }

  const taken = new Set(
    (sessions ?? []).filter((s) => (s.attendances ?? []).length > 0).map((s) => `${s.course_id}:${s.session_date}`)
  )

  const lessons: BulkLesson[] = []
  for (let date = start; date <= end; date = addDaysToDateString(date, 1)) {
    const dow = parseDateOnly(date).getDay()
    for (const c of courses ?? []) {
      if (c.day_of_week !== dow || date < c.created_at.slice(0, 10) || taken.has(`${c.id}:${date}`)) continue
      const students = (c.course_students ?? [])
        // Enrolled by that day; passive and deleted students are not on the sheet
        .filter((cs) => cs.students && cs.students.is_active && !cs.students.deleted_at && cs.joined_at.slice(0, 10) <= date)
        .map((cs) => buildSheetStudent(cs.students!, c.dance_type_id, date))
        .sort((a, b) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`))
      if (students.length === 0) continue
      lessons.push({
        key: `${c.id}:${date}`,
        courseId: c.id,
        courseName: c.name,
        branchName: c.branches?.name ?? '',
        danceTypeName: c.dance_types?.name ?? '',
        date,
        startTime: c.start_time,
        students,
      })
    }
  }
  lessons.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
  return { data: { lessons, from: start, to: end } }
}

export type BulkLessonInput = {
  courseId: string
  date: string
  records: Array<{
    studentId: string
    studentPackageId: string | null
    status: 'geldi' | 'gelmedi'
    /** Package students: whether the lesson takes a credit (default yes) */
    deductCredits?: boolean
    cardScanned?: boolean
  }>
}

/**
 * Saves many lessons one after the other through the normal attendance path, so credits,
 * card visits, cash entries and instructor pay behave exactly as on a single sheet.
 * One lesson failing does not stop the others.
 */
export async function recordBulkAttendance(input: {
  lessons: BulkLessonInput[]
}): Promise<{ data?: { saved: number; failed: Array<{ courseId: string; date: string; error: string }> }; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  const lessons = input.lessons ?? []
  if (lessons.length === 0 || lessons.length > MAX_LESSONS) return { error: await actionError('invalidInput') }
  const today = todayInTimeZone(organization.timezone)
  if (lessons.some((l) => !DATE_RE.test(l.date) || l.date > today)) return { error: await actionError('invalidDate') }

  let saved = 0
  const failed: Array<{ courseId: string; date: string; error: string }> = []
  for (const lesson of lessons) {
    if (lesson.records.length === 0) continue
    const res = await recordBatchAttendance(
      lesson.courseId,
      '',
      lesson.records.map((r) => ({
        studentId: r.studentId,
        studentPackageId: r.studentPackageId ?? '',
        status: r.status,
        deductCredits: r.deductCredits,
        cardScanned: r.cardScanned,
      })),
      null,
      undefined,
      lesson.date
    )
    if (res.error) failed.push({ courseId: lesson.courseId, date: lesson.date, error: res.error })
    else saved += 1
  }
  return { data: { saved, failed } }
}
