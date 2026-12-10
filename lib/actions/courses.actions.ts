'use server'

import { unstable_rethrow } from 'next/navigation'
import { toDateString } from '@/lib/i18n/dates'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUser } from '@/lib/auth/getCurrentUser'
import { getOrganization } from '@/lib/auth/getOrganization'
import { logOperation } from '@/lib/actions/history.actions'
import { getChanges } from '@/lib/utils/history-utils'
import type { Database } from '@/lib/types/database.types'
import type { PostgrestError } from '@supabase/supabase-js'
import type { TablesUpdate } from '@/lib/types/database.types'
import { actionError } from '@/lib/i18n/actionError'
import { setCourseLabels } from '@/lib/actions/labels.actions'

type Course = Database['public']['Tables']['courses']['Row']
type CourseSession = Database['public']['Tables']['course_sessions']['Row']
type Branch = Database['public']['Tables']['branches']['Row']
type DanceType = Database['public']['Tables']['dance_types']['Row']
type CourseInstructor = Database['public']['Tables']['course_instructors']['Row']
type Instructor = Database['public']['Tables']['instructors']['Row']
type Student = Database['public']['Tables']['students']['Row']
type StudentPackage = Database['public']['Tables']['student_packages']['Row']
type Package = Database['public']['Tables']['packages']['Row']
type InstructorRate = Database['public']['Tables']['instructor_rates']['Row']

interface CreateCourseInput {
  branchId: string
  danceTypeId: string
  name: string
  dayOfWeek: number
  startTime: string
  endTime: string
  instructorIds?: string[]
  studentIds?: string[]
  /** Room the course is usually held in (optional) */
  studioId?: string | null
  /** Level labels to put on the new course (optional) */
  labelIds?: string[]
}

interface UpdateCourseInput {
  studioId?: string | null
  name?: string
  dayOfWeek?: number
  startTime?: string
  endTime?: string
  instructorIds?: string[]
  studentIds?: string[]
}

type CourseWithStats = Course & {
  branches: { name: string }
  dance_types: { name: string }
  course_instructors: Array<{ instructor_id: string; instructors: { id: string; first_name: string; last_name: string } }>
  studentCount?: number
  instructorCount?: number
  attendanceCount?: number
}

type CourseWithCounts = CourseWithStats & {
  course_students: Array<{ count: number }>
  course_sessions: Array<{ count: number }>
  course_labels: Array<{ labels: { id: string; name: string } | null }>
}

export interface CourseListFilters {
  branchId?: string
  danceTypeId?: string
  /** 0 = Sunday … 6 = Saturday */
  dayOfWeek?: number
  instructorId?: string
  /** Level / label id */
  labelId?: string
}

export async function getCourses(
  searchQuery?: string,
  page: number = 1,
  pageSize: number = 10,
  filters: CourseListFilters = {}
): Promise<{ data?: CourseWithStats[]; totalCount?: number; page?: number; pageSize?: number; totalPages?: number; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated'), data: [], totalCount: 0 }

  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization'), data: [], totalCount: 0 }

  try {
    const admin = createAdminClient()

    // Instructor / label filters resolve to course ids first; the main queries below stay
    // scoped to the organization, so ids from another tenant can never match.
    let matchingIds: string[] | null = null
    const narrow = (ids: string[]) => {
      matchingIds = matchingIds === null ? ids : matchingIds.filter((id) => ids.includes(id))
    }
    if (filters.instructorId) {
      const { data: rows } = await admin
        .from('course_instructors')
        .select('course_id')
        .eq('instructor_id', filters.instructorId)
      narrow((rows ?? []).map((r) => r.course_id))
    }
    if (filters.labelId) {
      const { data: rows } = await admin
        .from('course_labels')
        .select('course_id, labels!inner(organization_id)')
        .eq('label_id', filters.labelId)
        .eq('labels.organization_id', organization.id)
      narrow((rows ?? []).map((r) => r.course_id))
    }
    if ((matchingIds as string[] | null)?.length === 0) {
      return { data: [], totalCount: 0, page, pageSize, totalPages: 0 }
    }

    // Service-role client: scope to the caller's organization through the branch.
    // The list follows the weekly timetable (Monday first, then start time). PostgREST can't
    // order Sunday last, so the matching rows are sorted here before the page is cut.
    let scheduleQuery = admin
      .from('courses')
      .select('id, day_of_week, start_time, name, branches!inner(organization_id)')
      .eq('branches.organization_id', organization.id)
      .is('deleted_at', null)

    if (searchQuery) {
      scheduleQuery = scheduleQuery.ilike('name', `%${searchQuery}%`)
    }
    if (filters.branchId) scheduleQuery = scheduleQuery.eq('branch_id', filters.branchId)
    if (filters.danceTypeId) scheduleQuery = scheduleQuery.eq('dance_type_id', filters.danceTypeId)
    if (filters.dayOfWeek !== undefined) scheduleQuery = scheduleQuery.eq('day_of_week', filters.dayOfWeek)
    if (matchingIds) scheduleQuery = scheduleQuery.in('id', matchingIds)

    const { data: schedule, error: scheduleError } = await scheduleQuery
    if (scheduleError) {
      console.error('Error fetching courses:', scheduleError)
      return { error: await actionError('fetchCoursesFailed'), data: [], totalCount: 0 }
    }

    const weekIndex = (day: number) => (day + 6) % 7
    const sortedIds = (schedule ?? [])
      .sort(
        (a, b) =>
          weekIndex(a.day_of_week) - weekIndex(b.day_of_week) ||
          a.start_time.localeCompare(b.start_time) ||
          a.name.localeCompare(b.name)
      )
      .map((c) => c.id)
    const count = sortedIds.length
    const offset = (page - 1) * pageSize
    const pageIds = sortedIds.slice(offset, offset + pageSize)

    // Data query
    const result = await admin
      .from('courses')
      .select('*, branches!inner(name, organization_id), dance_types(name), course_instructors(instructor_id, instructors(id, first_name, last_name)), course_students(count), course_sessions(count), course_labels(labels(id, name))')
      .eq('branches.organization_id', organization.id)
      .in('id', pageIds)
      .overrideTypes<CourseWithCounts[]>()
    const { data, error } = result as { data: CourseWithCounts[] | null; error: PostgrestError | null }

    if (error) {
      console.error('Error fetching courses:', error)
      return { error: await actionError('fetchCoursesFailed'), data: [], totalCount: 0 }
    }
    data?.sort((a, b) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id))

    const coursesWithStats = (data || []).map(({ course_students, course_sessions, course_labels, ...course }) => ({
      ...course,
      labels: (course_labels ?? [])
        .map((cl) => cl.labels)
        .filter((l): l is { id: string; name: string } => !!l)
        .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
      studentCount: course_students[0]?.count ?? 0,
      instructorCount: course.course_instructors?.length || 0,
      attendanceCount: course_sessions[0]?.count ?? 0,
    }))

    const totalPages = Math.ceil(count / pageSize)
    return { data: coursesWithStats, totalCount: count, page, pageSize, totalPages }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected'), data: [], totalCount: 0 }
  }
}

export async function getCourse(id: string): Promise<{ data?: CourseWithStats; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const admin = createAdminClient()
    const result = await admin
      .from('courses')
      .select('*, branches!inner(name, organization_id), dance_types(name), course_instructors(instructor_id, instructors(id, first_name, last_name))')
      .eq('id', id)
      .eq('branches.organization_id', organization.id)
      .is('deleted_at', null)
      .single()

    const { data, error } = result as { data: CourseWithStats | null; error: PostgrestError | null }

    if (error || !data) {
      console.error('Error fetching course:', error)
      return { error: await actionError('courseNotFound') }
    }

    return { data }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

export async function checkDuplicateCourseTime(
  branchId: string,
  danceTypeId: string,
  dayOfWeek: number,
  excludeCourseId?: string,
): Promise<{ data?: Course[]; isDuplicate?: boolean; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const admin = createAdminClient()
    let query = admin
      .from('courses')
      .select('id, name, start_time, end_time, dance_type_id, branches!inner(organization_id)')
      .eq('branch_id', branchId)
      .eq('branches.organization_id', organization.id)
      .eq('dance_type_id', danceTypeId)
      .eq('day_of_week', dayOfWeek)
      .is('deleted_at', null)

    if (excludeCourseId) {
      query = query.neq('id', excludeCourseId)
    }

    const result = await query.overrideTypes<Course[]>()
    const { data, error } = result as { data: Course[] | null; error: PostgrestError | null }

    if (error) {
      console.error('Error checking duplicate courses:', error)
      return { error: await actionError('checkCoursesFailed') }
    }

    return { data: data || [], isDuplicate: (data?.length || 0) > 0 }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

export async function createCourse(
  input: CreateCourseInput,
): Promise<{ data?: Course; success?: boolean; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const supabase = await createServerSupabaseClient()

    // Verify branch belongs to organization
    const result = await supabase
      .from('branches')
      .select('id')
      .eq('id', input.branchId)
      .eq('organization_id', organization.id)
      .single()
      .overrideTypes<Branch>()

    const { data: branch, error: branchError } = result as { data: Branch | null; error: PostgrestError | null }

    if (branchError || !branch) {
      return { error: await actionError('invalidBranch') }
    }

    if (input.studioId && !(await studioInBranch(input.studioId, input.branchId))) {
      return { error: await actionError('invalidStudio') }
    }

    const courseResult = await supabase
      .from('courses')
      .insert({
        studio_id: input.studioId || null,
        branch_id: input.branchId,
        dance_type_id: input.danceTypeId,
        name: input.name,
        day_of_week: input.dayOfWeek,
        start_time: input.startTime,
        end_time: input.endTime,
      })
      .select()
      .single()
      .overrideTypes<Course>()

    const { data: course, error: courseError } = courseResult as { data: Course | null; error: PostgrestError | null }

    if (courseError || !course) {
      console.error('Error creating course:', courseError)
      return { error: await actionError('createCourseFailed') }
    }

    // Add instructors if provided
    if (input.instructorIds && input.instructorIds.length > 0) {
      const instructorAssignments = input.instructorIds.map((instructorId) => ({
        course_id: course.id,
        instructor_id: instructorId,
      }))

      await supabase.from('course_instructors').insert(instructorAssignments)
    }

    if (input.labelIds && input.labelIds.length > 0) {
      const labelResult = await setCourseLabels(course.id, input.labelIds)
      if (labelResult.error) {
        // The course exists; the labels can be added from its page
        return { success: true, data: course, error: labelResult.error }
      }
    }

    // Note: students should NOT be added during course creation
    // They should be added through the AddStudentDialog after creation

    // Log the create operation
    void logOperation('CREATE', 'course', course.id, {
      after: {
        name: course.name,
        dayOfWeek: course.day_of_week,
        startTime: course.start_time,
        endTime: course.end_time,
        branchId: course.branch_id,
        danceTypeId: course.dance_type_id,
      }
    }, organization.id)

    return { success: true, data: course }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

export async function updateCourse(
  id: string,
  input: UpdateCourseInput,
): Promise<{ data?: Course; success?: boolean; error?: string }> {
  console.log('[updateCourse] STARTED - Course ID:', id)
  
  const user = await getCurrentUser()
  console.log('[updateCourse] User:', user?.id || 'NO USER')
  if (!user) return { error: await actionError('notAuthenticated') }

  const organization = await getOrganization()
  console.log('[updateCourse] Organization:', organization?.id || 'NO ORG')
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const supabase = await createServerSupabaseClient()
    console.log('[updateCourse] Supabase client created')

    // Fetch before state for logging
    const beforeResult = await supabase
      .from('courses')
      .select('id, name, day_of_week, start_time, end_time, branch_id, dance_type_id')
      .eq('id', id)
      .single()
      .overrideTypes<Course>()

    const { data: beforeCourse, error: beforeError } = beforeResult as { data: Course | null; error: PostgrestError | null }

    console.log('[updateCourse] Before course fetch - Error:', beforeError, 'Data:', beforeCourse?.id)
    if (!beforeCourse) {
      return { error: await actionError('courseNotFound') }
    }

    // Verify the branch belongs to the organization
    const branchResult = await supabase
      .from('branches')
      .select('id')
      .eq('id', beforeCourse.branch_id)
      .eq('organization_id', organization.id)
      .single()
      .overrideTypes<Branch>()

    const { data: branch, error: branchError } = branchResult as { data: Branch | null; error: PostgrestError | null }

    console.log('[updateCourse] Branch verification - Error:', branchError, 'Data:', branch?.id)
    if (branchError) {
      console.error('[updateCourse] Branch verification error:', branchError)
      return { error: await actionError('courseNotInOrg') }
    }

    if (!branch) {
      return { error: await actionError('courseNotInOrg') }
    }

    const updateData: TablesUpdate<'courses'> = {}
    if (input.name !== undefined) updateData.name = input.name
    if (input.dayOfWeek !== undefined) updateData.day_of_week = input.dayOfWeek
    if (input.startTime !== undefined) updateData.start_time = input.startTime
    if (input.endTime !== undefined) updateData.end_time = input.endTime
    if (input.studioId !== undefined) {
      if (input.studioId && !(await studioInBranch(input.studioId, beforeCourse.branch_id))) {
        return { error: await actionError('invalidStudio') }
      }
      updateData.studio_id = input.studioId || null
    }

    console.log('[updateCourse] Update data:', updateData)
    const updateResult = await supabase.from('courses')
      .update(updateData)
      .eq('id', id)
      .select()
      .maybeSingle()

    const { data, error } = updateResult as { data: Course | null; error: PostgrestError | null }

    console.log('[updateCourse] Update result - Error:', error, 'Data:', data?.id)

    if (error) {
      console.error('Error updating course:', error)
      return { error: await actionError('updateCourseFailed') }
    }

    // If no data was returned, it means the update didn't affect any rows (likely RLS policy issue)
    if (!data) {
      console.error('[updateCourse] No rows updated - RLS policy may be blocking the update')
      return { error: await actionError('updateCoursePermission') }
    }

    // Update instructors if provided
    if (input.instructorIds) {
      await supabase.from('course_instructors').delete().eq('course_id', id)

      const instructorAssignments = input.instructorIds.map((instructorId) => ({
        course_id: id,
        instructor_id: instructorId,
      }))

      if (instructorAssignments.length > 0) {
        await supabase.from('course_instructors').insert(instructorAssignments)
      }
    }

    // Update students if provided
    if (input.studentIds) {
      await supabase.from('course_students').delete().eq('course_id', id)

      const studentAssignments = input.studentIds.map((studentId) => ({
        course_id: id,
        student_id: studentId,
      }))

      if (studentAssignments.length > 0) {
        await supabase.from('course_students').insert(studentAssignments)
      }
    }

    // Log the update operation
    const beforeObj = {
      name: beforeCourse.name,
      dayOfWeek: beforeCourse.day_of_week,
      startTime: beforeCourse.start_time,
      endTime: beforeCourse.end_time,
      branchId: beforeCourse.branch_id,
      danceTypeId: beforeCourse.dance_type_id,
    }
    const afterObj = {
      name: data.name,
      dayOfWeek: data.day_of_week,
      startTime: data.start_time,
      endTime: data.end_time,
      branchId: data.branch_id,
      danceTypeId: data.dance_type_id,
    }
    const changes = getChanges(beforeObj, afterObj)
    void logOperation('UPDATE', 'course', id, {
      before: beforeObj,
      after: afterObj,
      changes,
    }, organization.id)

    return { success: true, data }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

export async function deleteCourse(id: string, reason?: string): Promise<{ success?: boolean; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const supabase = await createServerSupabaseClient()

    // Fetch before state for logging
    const deleteResult = await supabase
      .from('courses')
      .select('id, name, day_of_week, start_time, end_time, branch_id, dance_type_id')
      .eq('id', id)
      .is('deleted_at', null)
      .single()

    const { data: beforeCourse, error: fetchError } = deleteResult as { data: Course | null; error: PostgrestError | null }

    if (!beforeCourse) {
      return { error: await actionError('courseNotFound') }
    }

    const user_id = user.id
    const updateResult = await supabase.from('courses')
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: user_id,
        deleted_reason: reason || null,
      })
      .eq('id', id)
    const { error } = updateResult

    if (error) {
      console.error('Error deleting course:', error)
      return { error: await actionError('deleteCourseFailed') }
    }

    // The course is gone, so its students leave it: the enrolments move to the departures
    // list (the student's "Past courses"). Nothing is deleted unless the history was saved.
    try {
      const admin = createAdminClient()
      const { data: enrolments } = await admin
        .from('course_students')
        .select('student_id, joined_at')
        .eq('course_id', id)
      if (enrolments && enrolments.length > 0) {
        const { error: departureError } = await admin.from('course_student_departures').insert(
          enrolments.map((e) => ({
            course_id: id,
            student_id: e.student_id,
            joined_at: e.joined_at,
            reason: 'course_deleted',
            left_by: user.id,
          }))
        )
        if (departureError) {
          console.error('Error saving departures of a deleted course:', departureError)
        } else {
          await admin.from('course_students').delete().eq('course_id', id)
        }
      }
    } catch (departureError) {
      unstable_rethrow(departureError)
      console.error('Error ending enrolments of a deleted course:', departureError)
    }

    // Log the delete operation
    const beforeObj = {
      name: beforeCourse.name,
      dayOfWeek: beforeCourse.day_of_week,
      startTime: beforeCourse.start_time,
      endTime: beforeCourse.end_time,
      branchId: beforeCourse.branch_id,
      danceTypeId: beforeCourse.dance_type_id,
    }
    void logOperation('DELETE', 'course', id, {
      before: beforeObj,
    }, organization.id)

    return { success: true }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

export async function generateCourseSessions(
  courseId: string,
  startDate: Date,
  endDate: Date,
): Promise<{ success?: boolean; data?: CourseSession[]; error?: string; details?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  try {
    const supabase = await createServerSupabaseClient()

    // Get course with day of week
    const courseResult = await supabase
      .from('courses')
      .select('day_of_week')
      .eq('id', courseId)
      .is('deleted_at', null)
      .single()
      .overrideTypes<Course>()

    const { data: course, error: courseError } = courseResult as { data: Course | null; error: PostgrestError | null }

    if (courseError || !course) {
      console.error('Course error:', courseError)
      return { error: await actionError('courseNotFound') }
    }

    // Validate day_of_week
    if (course.day_of_week === null || course.day_of_week === undefined) {
      return { error: await actionError('courseDayMissing') }
    }

    // Get existing sessions for this period to avoid duplicates
    const startDateStr = toDateString(startDate)
    const endDateStr = toDateString(endDate)
    
    // Use admin client to fetch existing sessions (bypasses RLS)
    const adminSupabase = createAdminClient()
    const existingResult = await adminSupabase
      .from('course_sessions')
      .select('session_date')
      .eq('course_id', courseId)
      .gte('session_date', startDateStr)
      .lte('session_date', endDateStr)
      .overrideTypes<CourseSession[]>()

    const { data: existingSessions, error: existingError } = existingResult as { data: CourseSession[] | null; error: PostgrestError | null }

    if (existingError) {
      console.error('Error fetching existing sessions:', existingError)
      // Don't fail - just continue with generation
    }

    const existingDates = new Set((existingSessions || []).map((s: CourseSession) => s.session_date))

    // Generate sessions for all matching days between start and end date
    const sessions = []
    const current = new Date(startDate)

    while (current <= endDate) {
      if (current.getDay() === course.day_of_week) {
        const sessionDate = toDateString(current)
        // Only add if not already existing
        if (!existingDates.has(sessionDate)) {
          sessions.push({
            course_id: courseId,
            session_date: sessionDate,
          })
        }
      }
      current.setDate(current.getDate() + 1)
    }

    if (sessions.length === 0) {
      return { success: true, data: [] }
    }

    // Use admin client for insertion (bypasses RLS, which is fine for automatic generation)
    const insertResult = await adminSupabase.from('course_sessions')
      .insert(sessions)
      .select()

    const { data, error } = insertResult as { data: CourseSession[] | null; error: PostgrestError | null }

    if (error) {
      console.error('Error inserting sessions:', {
        error,
        errorCode: error?.code,
        message: error?.message || JSON.stringify(error),
        details: error?.details,
        hint: error?.hint,
        courseId,
        sessionCount: sessions.length,
        sessions: sessions.slice(0, 3), // Sample of sessions
      })
      // Return error so we know what happened
      return { error: await actionError('insertSessionsFailed'), details: error instanceof Error ? error.message : String(error) }
    }

    return { success: true, data: data || [] }
  } catch (error) {
    console.error('Unexpected error in generateCourseSessions:', {
      error,
      message: error instanceof Error ? error.message : String(error),
    })
    return { error: await actionError('generateSessionsFailed'), details: error instanceof Error ? error.message : String(error) }
  }
}

export async function getCourseSessions(
  courseId: string,
  fromDate?: string,
  toDate?: string,
): Promise<{ data?: CourseSession[]; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  try {
    const supabase = await createServerSupabaseClient()
    let query = supabase
      .from('course_sessions')
      .select('*, attendances(count)')
      .eq('course_id', courseId)
      .order('session_date', { ascending: true })

    if (fromDate) {
      query = query.gte('session_date', fromDate)
    }

    if (toDate) {
      query = query.lte('session_date', toDate)
    }

    const result = await query.overrideTypes<CourseSession[]>()
    const { data, error } = result as { data: CourseSession[] | null; error: PostgrestError | null }

    if (error) {
      console.error('Error fetching course sessions:', error)
      return { error: await actionError('fetchSessionsFailed') }
    }

    return { data: data || [] }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

// ===========================
// COURSE ENROLLMENT
// ===========================

type EnrolledStudent = StudentPackage & {
  students: Student
  packages: Package
}

export async function getCourseEnrolledStudents(
  courseId: string,
): Promise<{ data?: EnrolledStudent[]; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  try {
    const supabase = await createServerSupabaseClient()

    // Get course to find dance type
    const courseResult = await supabase
      .from('courses')
      .select('dance_type_id')
      .eq('id', courseId)
      .single()
      .overrideTypes<Course>()

    const { data: course, error: courseError } = courseResult as { data: Course | null; error: PostgrestError | null }

    if (courseError || !course) {
      return { error: await actionError('courseNotFound') }
    }

    // Get students with active packages for this dance type
    const enrolledResult = await supabase
      .from('student_packages')
      .select(
        'student_id, students(id, first_name, last_name), packages!inner(dance_type_id)',
      )
      .eq('packages.dance_type_id', course.dance_type_id)
      .overrideTypes<EnrolledStudent[]>()

    const { data, error } = enrolledResult as { data: EnrolledStudent[] | null; error: PostgrestError | null }

    if (error) {
      console.error('Error fetching enrolled students:', error)
      return { error: await actionError('fetchEnrolledStudentsFailed') }
    }

    return { data: data || [] }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

type AvailableStudent = StudentPackage & {
  students: Student
  packages: Package
}

export async function getAvailableStudentsForCourse(
  courseId: string,
): Promise<{ data?: AvailableStudent[]; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }

  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const supabase = await createServerSupabaseClient()

    // Get course to find dance type
    const courseResult = await supabase
      .from('courses')
      .select('dance_type_id')
      .eq('id', courseId)
      .single()
      .overrideTypes<Course>()

    const { data: course, error: courseError } = courseResult as { data: Course | null; error: PostgrestError | null }

    if (courseError || !course) {
      return { error: await actionError('courseNotFound') }
    }

    // Get all students with packages matching this dance type
    const availableResult = await supabase
      .from('student_packages')
      .select(
        'student_id, students(id, first_name, last_name, email), packages(dance_type_id, remaining_credits)',
      )
      .eq('student_packages.packages.dance_type_id', course.dance_type_id)
      .eq('student_packages.students.organization_id', organization.id)
      .overrideTypes<AvailableStudent[]>()

    const { data, error } = availableResult as { data: AvailableStudent[] | null; error: PostgrestError | null }

    if (error) {
      console.error('Error fetching available students:', error)
      return { error: await actionError('fetchStudentsFailed') }
    }

    return { data: data || [] }
  } catch (error) {
    console.error('Unexpected error:', error)
    return { error: await actionError('unexpected') }
  }
}

/** A room belongs to the given branch (the branch itself is checked against the organization by the caller). */
async function studioInBranch(studioId: string, branchId: string) {
  const supabase = await createServerSupabaseClient()
  const { data } = await supabase.from('studios').select('id').eq('id', studioId).eq('branch_id', branchId).maybeSingle()
  return !!data
}

/** Deleted courses of the organization, newest deletion first, for the "Deleted courses" view. */
export async function getDeletedCourses() {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('courses')
      .select(
        'id, name, day_of_week, start_time, end_time, deleted_at, deleted_reason, deleted_by, branches!inner(name, organization_id), dance_types(name)'
      )
      .eq('branches.organization_id', organization.id)
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false })
      .limit(500)
    if (error) throw error

    const ids = (data ?? []).map((c) => c.id)
    const deleterIds = [...new Set((data ?? []).map((c) => c.deleted_by).filter((v): v is string => !!v))]
    const [departures, deleters] = await Promise.all([
      ids.length
        ? admin.from('course_student_departures').select('course_id').in('course_id', ids).eq('reason', 'course_deleted')
        : null,
      deleterIds.length ? admin.from('profiles').select('id, full_name, email').in('id', deleterIds) : null,
    ])
    const studentCount = new Map<string, number>()
    for (const d of departures?.data ?? []) studentCount.set(d.course_id, (studentCount.get(d.course_id) ?? 0) + 1)
    const deleterName = new Map((deleters?.data ?? []).map((p) => [p.id, p.full_name || p.email || null]))

    return {
      data: (data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        dayOfWeek: c.day_of_week,
        startTime: c.start_time,
        endTime: c.end_time,
        branchName: c.branches?.name ?? null,
        danceTypeName: c.dance_types?.name ?? null,
        deletedAt: c.deleted_at as string,
        deletedReason: c.deleted_reason,
        deletedBy: c.deleted_by ? (deleterName.get(c.deleted_by) ?? null) : null,
        studentCount: studentCount.get(c.id) ?? 0,
      })),
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getDeletedCourses:', error)
    return { error: await actionError('fetchCoursesFailed') }
  }
}

/** How many deleted courses there are (for the tab on the courses page). */
export async function countDeletedCourses() {
  const organization = await getOrganization()
  if (!organization) return 0
  const admin = createAdminClient()
  const { count } = await admin
    .from('courses')
    .select('id, branches!inner(organization_id)', { count: 'exact', head: true })
    .eq('branches.organization_id', organization.id)
    .not('deleted_at', 'is', null)
  return count ?? 0
}

/**
 * Brings a deleted course back. The students who were in it when it was deleted
 * (departures with reason "course_deleted") rejoin it with their original join date,
 * unless the student has been deleted since.
 */
export async function restoreCourse(id: string): Promise<{ success?: boolean; restoredStudents?: number; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  try {
    const admin = createAdminClient()
    const { data: course } = await admin
      .from('courses')
      .select('id, name, deleted_at, branches!inner(organization_id)')
      .eq('id', id)
      .eq('branches.organization_id', organization.id)
      .not('deleted_at', 'is', null)
      .maybeSingle()
    if (!course) return { error: await actionError('courseNotFound') }

    const { error } = await admin
      .from('courses')
      .update({ deleted_at: null, deleted_by: null, deleted_reason: null })
      .eq('id', id)
    if (error) {
      console.error('Error restoring course:', error)
      return { error: await actionError('restoreCourseFailed') }
    }

    // Students who left because the course was deleted come back
    let restoredStudents = 0
    const { data: departures } = await admin
      .from('course_student_departures')
      .select('id, student_id, joined_at, students!inner(deleted_at)')
      .eq('course_id', id)
      .eq('reason', 'course_deleted')
      .is('students.deleted_at', null)
    if (departures && departures.length > 0) {
      const { data: current } = await admin.from('course_students').select('student_id').eq('course_id', id)
      const already = new Set((current ?? []).map((c) => c.student_id))
      const seen = new Set<string>()
      const back = departures.filter((d) => {
        if (already.has(d.student_id) || seen.has(d.student_id)) return false
        seen.add(d.student_id)
        return true
      })
      const { error: insertError } = back.length
        ? await admin.from('course_students').insert(
            back.map((d) => ({
              course_id: id,
              student_id: d.student_id,
              ...(d.joined_at ? { joined_at: d.joined_at } : {}),
            }))
          )
        : { error: null }
      if (insertError) {
        console.error('Error re-enrolling students of a restored course:', insertError)
      } else {
        restoredStudents = back.length
        // They are in the class again, so these are no longer departures
        await admin
          .from('course_student_departures')
          .delete()
          .in(
            'id',
            departures.map((d) => d.id)
          )
      }
    }

    void logOperation('UPDATE', 'course', id, { before: { deletedAt: course.deleted_at }, after: { deletedAt: null, restoredStudents } }, organization.id)
    return { success: true, restoredStudents }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in restoreCourse:', error)
    return { error: await actionError('restoreCourseFailed') }
  }
}
