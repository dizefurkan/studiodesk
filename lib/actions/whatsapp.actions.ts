'use server'

import { createHash, randomBytes } from 'node:crypto'
import { unstable_rethrow } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMemberAccess } from '@/lib/auth/memberAccess'
import { actionError } from '@/lib/i18n/actionError'
import { normalizePhone } from '@/lib/messages/template'
import { todayInTimeZone } from '@/lib/i18n/dates'
import { sanitizeSearch } from '@/lib/utils/search'
import {
  GENDERS,
  OPTION_ROLES,
  guessOptionRole,
  parseOptionRoles,
  parseStringArray,
  voteGender,
  voteRole,
  type Gender,
  type OptionRole,
  INVITATION_STATUSES,
  type InvitationStatus,
  lessonsOverlap,
  pollLessonDate,
  type SameDayKind,
} from '@/lib/whatsapp/polls'

// Reading groups, polls and partner suggestions: anyone who may message students.
// Linking or removing the reader: owners and managers.
async function whatsappAccess(manage = false) {
  const access = await getMemberAccess()
  if (!access) return { error: await actionError('notAuthenticated') } as const
  if (!access.canMessage) return { error: await actionError('noMessagePermission') } as const
  if (manage && access.role !== 'owner' && access.role !== 'manager') {
    return { error: await actionError('notAuthorized') } as const
  }
  return { access } as const
}

const fullName = (s: { first_name: string | null; last_name: string | null }) =>
  [s.first_name, s.last_name].filter(Boolean).join(' ')

const asGender = (value: string | null | undefined): Gender | null =>
  (GENDERS as readonly string[]).includes(value ?? '') ? (value as Gender) : null

// ---------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------

export async function getWhatsAppOverview() {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error, data: null }
  const { access } = res
  const orgId = access.organizationId

  try {
    const admin = createAdminClient()
    const [connector, groups, courses, polls] = await Promise.all([
      admin
        .from('whatsapp_connectors')
        .select('status, qr, account_phone, account_name, last_seen_at, created_at')
        .eq('organization_id', orgId)
        .maybeSingle(),
      admin
        .from('whatsapp_groups')
        .select('id, jid, subject, participant_count, course_id, updated_at, whatsapp_group_members(whatsapp_contacts(student_id))')
        .eq('organization_id', orgId)
        .order('subject'),
      admin
        .from('courses')
        .select('id, name, day_of_week, start_time, branches!inner(organization_id), course_labels(labels(id, name))')
        .eq('branches.organization_id', orgId)
        .is('deleted_at', null)
        .order('name'),
      admin
        .from('whatsapp_polls')
        .select('id, question, sent_at, option_roles, group_id, whatsapp_poll_votes(selected, whatsapp_contacts(students(gender)))')
        .eq('organization_id', orgId)
        .order('sent_at', { ascending: false })
        .limit(100),
    ])
    if (groups.error) throw groups.error
    if (courses.error) throw courses.error
    if (polls.error) throw polls.error

    const courseName = new Map((courses.data ?? []).map((c) => [c.id, c.name]))
    const courseLabels = new Map(
      (courses.data ?? []).map((c) => [
        c.id,
        (c.course_labels ?? [])
          .map((cl) => cl.labels)
          .filter((l): l is NonNullable<typeof l> => !!l)
          .map((l) => ({ id: l.id, name: l.name })),
      ])
    )
    const groupRows = (groups.data ?? []).map((g) => {
      const members = g.whatsapp_group_members ?? []
      return {
        id: g.id,
        subject: g.subject,
        participantCount: g.participant_count,
        courseId: g.course_id,
        courseName: g.course_id ? (courseName.get(g.course_id) ?? null) : null,
        matched: members.filter((m) => m.whatsapp_contacts?.student_id).length,
        members: members.length,
        updatedAt: g.updated_at,
      }
    })
    const groupById = new Map(groupRows.map((g) => [g.id, g]))

    // Only the latest poll of each group (polls come newest first)
    const seenGroups = new Set<string>()
    const latestPolls = (polls.data ?? []).filter((p) => {
      if (seenGroups.has(p.group_id)) return false
      seenGroups.add(p.group_id)
      return true
    })

    // Students asked to fill the gap of each poll
    const { data: invited } = latestPolls.length
      ? await admin
          .from('whatsapp_poll_invitations')
          .select('poll_id, status, students(first_name, last_name, gender)')
          .in('poll_id', latestPolls.map((p) => p.id))
          .eq('organization_id', orgId)
          .order('created_at')
      : { data: [] }

    const pollRows = latestPolls.map((p) => {
      const roles = parseOptionRoles(p.option_roles)
      let yes = 0
      let no = 0
      const yesByGender = { female: 0, male: 0, unknown: 0 }
      for (const v of p.whatsapp_poll_votes ?? []) {
        const selected = parseStringArray(v.selected)
        const role = voteRole(selected, roles)
        if (role === 'yes') {
          yes++
          // "Kadın" / "Erkek" options say how the person dances in this lesson; else the student's gender
          const gender = voteGender(selected, roles) ?? asGender(v.whatsapp_contacts?.students?.gender ?? null)
          yesByGender[gender ?? 'unknown']++
        } else if (role === 'no') no++
      }
      const group = groupById.get(p.group_id)
      const diff = yesByGender.female - yesByGender.male
      const need: { gender: Gender; count: number } | null =
        diff > 0 ? { gender: 'male', count: diff } : diff < 0 ? { gender: 'female', count: -diff } : null
      const invitations = (invited ?? [])
        .filter((i) => i.poll_id === p.id && i.students)
        .map((i) => ({
          name: fullName(i.students!),
          gender: asGender(i.students!.gender),
          status: i.status as InvitationStatus,
        }))
      return {
        id: p.id,
        question: p.question,
        sentAt: p.sent_at,
        groupSubject: group?.subject ?? null,
        courseId: group?.courseName ? group.courseId : null,
        courseName: group?.courseName ?? null,
        memberCount: group ? group.members || group.participantCount || null : null,
        yes,
        yesByGender,
        no,
        need,
        invitations,
        labels: group?.courseId ? (courseLabels.get(group.courseId) ?? []) : [],
      }
    })

    return {
      data: {
        canManage: access.role === 'owner' || access.role === 'manager',
        connector: connector.data
          ? {
              status: connector.data.status,
              qr: connector.data.qr,
              accountPhone: connector.data.account_phone,
              accountName: connector.data.account_name,
              lastSeenAt: connector.data.last_seen_at,
            }
          : null,
        groups: groupRows,
        courses: (courses.data ?? []).map((c) => ({ id: c.id, name: c.name })),
        polls: pollRows,
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('getWhatsAppOverview failed:', error)
    return { error: await actionError('fetchDataFailed'), data: null }
  }
}

// ---------------------------------------------------------------------------------------------
// Reader connection
// ---------------------------------------------------------------------------------------------

/** A new token for the reader (shown once). Replaces any previous one, which stops working. */
export async function createReaderToken() {
  const res = await whatsappAccess(true)
  if ('error' in res) return { error: res.error }
  const { access } = res

  try {
    const token = `sdwa_${randomBytes(32).toString('base64url')}`
    const tokenHash = createHash('sha256').update(token).digest('hex')
    const admin = createAdminClient()
    const { error } = await admin.from('whatsapp_connectors').upsert(
      {
        organization_id: access.organizationId,
        token_hash: tokenHash,
        status: 'waiting',
        qr: null,
        created_by: access.userId,
      },
      { onConflict: 'organization_id' }
    )
    if (error) throw error
    return { data: { token } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('createReaderToken failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

/** Forget the reader. Groups, polls and votes already received stay. */
export async function removeReader() {
  const res = await whatsappAccess(true)
  if ('error' in res) return { error: res.error }
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('whatsapp_connectors').delete().eq('organization_id', res.access.organizationId)
    if (error) throw error
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('removeReader failed:', error)
    return { error: await actionError('whatsappDeleteFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Groups and members
// ---------------------------------------------------------------------------------------------

export async function linkGroupToCourse(groupId: string, courseId: string | null) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  const orgId = res.access.organizationId
  try {
    const admin = createAdminClient()
    if (courseId) {
      const { data: course } = await admin
        .from('courses')
        .select('id, branches!inner(organization_id)')
        .eq('id', courseId)
        .eq('branches.organization_id', orgId)
        .maybeSingle()
      if (!course) return { error: await actionError('courseNotFound') }
    }
    const { data, error } = await admin
      .from('whatsapp_groups')
      .update({ course_id: courseId })
      .eq('id', groupId)
      .eq('organization_id', orgId)
      .select('id')
    if (error) throw error
    if (!data?.length) return { error: await actionError('whatsappNotFound') }
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('linkGroupToCourse failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

/** Active students of the organization, for matching WhatsApp contacts by hand */
async function studentOptions(orgId: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('students')
    .select('id, first_name, last_name, gender')
    .eq('organization_id', orgId)
    .is('deleted_at', null)
    .order('first_name')
  return (data ?? []).map((s) => ({ id: s.id, name: fullName(s), gender: asGender(s.gender) }))
}

export async function getGroupMembers(groupId: string) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error, data: null }
  const orgId = res.access.organizationId
  try {
    const admin = createAdminClient()
    const { data: group, error } = await admin
      .from('whatsapp_groups')
      .select(
        'id, subject, whatsapp_group_members(is_admin, whatsapp_contacts(id, name, phone, lid, students(id, first_name, last_name, gender)))'
      )
      .eq('id', groupId)
      .eq('organization_id', orgId)
      .maybeSingle()
    if (error) throw error
    if (!group) return { error: await actionError('whatsappNotFound'), data: null }

    const members = (group.whatsapp_group_members ?? [])
      .filter((m) => m.whatsapp_contacts)
      .map((m) => {
        const c = m.whatsapp_contacts!
        return {
          contactId: c.id,
          name: c.name,
          phone: c.phone,
          isAdmin: m.is_admin,
          student: c.students ? { id: c.students.id, name: fullName(c.students), gender: asGender(c.students.gender) } : null,
        }
      })
      // Unmatched first: those are the ones to work on
      .sort((a, b) => Number(!!a.student) - Number(!!b.student) || (a.name ?? '').localeCompare(b.name ?? '', 'tr'))

    return { data: { subject: group.subject, members, students: await studentOptions(orgId) } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('getGroupMembers failed:', error)
    return { error: await actionError('fetchDataFailed'), data: null }
  }
}

export async function linkContactToStudent(contactId: string, studentId: string | null) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  const orgId = res.access.organizationId
  try {
    const admin = createAdminClient()
    if (studentId) {
      const { data: student } = await admin
        .from('students')
        .select('id')
        .eq('id', studentId)
        .eq('organization_id', orgId)
        .is('deleted_at', null)
        .maybeSingle()
      if (!student) return { error: await actionError('studentNotFound') }
    }
    const { data, error } = await admin
      .from('whatsapp_contacts')
      .update({ student_id: studentId })
      .eq('id', contactId)
      .eq('organization_id', orgId)
      .select('id')
    if (error) throw error
    if (!data?.length) return { error: await actionError('whatsappNotFound') }
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('linkContactToStudent failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

export async function setStudentGender(studentId: string, gender: Gender | null) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  if (gender !== null && !(GENDERS as readonly string[]).includes(gender)) return { error: await actionError('invalidInput') }
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('students')
      .update({ gender })
      .eq('id', studentId)
      .eq('organization_id', res.access.organizationId)
      .select('id')
    if (error) throw error
    if (!data?.length) return { error: await actionError('studentNotFound') }
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('setStudentGender failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Polls
// ---------------------------------------------------------------------------------------------

export async function setPollOptionRole(pollId: string, option: string, role: OptionRole) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  if (!(OPTION_ROLES as readonly string[]).includes(role)) return { error: await actionError('invalidInput') }
  const orgId = res.access.organizationId
  try {
    const admin = createAdminClient()
    const { data: poll } = await admin
      .from('whatsapp_polls')
      .select('options, option_roles')
      .eq('id', pollId)
      .eq('organization_id', orgId)
      .maybeSingle()
    if (!poll) return { error: await actionError('whatsappNotFound') }
    if (!parseStringArray(poll.options).includes(option)) return { error: await actionError('invalidInput') }
    const roles = { ...parseOptionRoles(poll.option_roles), [option]: role }
    const { error } = await admin
      .from('whatsapp_polls')
      .update({ option_roles: roles })
      .eq('id', pollId)
      .eq('organization_id', orgId)
    if (error) throw error
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('setPollOptionRole failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

type PersonGender = Gender | null

/**
 * A poll with who comes and who does not, the female/male balance of those coming and — when the
 * group is linked to a course with level labels — students of the same level from other classes
 * who could even out the couples.
 */
export async function getPollDetail(pollId: string) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error, data: null }
  const orgId = res.access.organizationId

  try {
    const admin = createAdminClient()
    const { data: poll, error } = await admin
      .from('whatsapp_polls')
      .select(
        'id, question, options, option_roles, sent_at, group_id, whatsapp_groups(id, subject, course_id), whatsapp_poll_votes(selected, voted_at, manual, unreadable_at, whatsapp_contacts(id, name, phone, students(id, first_name, last_name, gender)))'
      )
      .eq('id', pollId)
      .eq('organization_id', orgId)
      .maybeSingle()
    if (error) throw error
    if (!poll) return { error: await actionError('whatsappNotFound'), data: null }

    const options = parseStringArray(poll.options)
    const roles = parseOptionRoles(poll.option_roles)
    const group = poll.whatsapp_groups
    const courseId = group?.course_id ?? null

    const votes = (poll.whatsapp_poll_votes ?? [])
      .filter((v) => v.whatsapp_contacts)
      .map((v) => {
        const c = v.whatsapp_contacts!
        const selected = parseStringArray(v.selected)
        return {
          contactId: c.id,
          name: c.students ? fullName(c.students) : (c.name ?? c.phone ?? '—'),
          whatsappName: c.name,
          phone: c.phone,
          student: c.students ? { id: c.students.id, gender: asGender(c.students.gender) } : null,
          selected,
          role: voteRole(selected, roles),
          // "Kadın" / "Erkek" options say how the person dances in this lesson; else the student's gender
          declaredGender: voteGender(selected, roles),
          votedAt: v.voted_at,
          // Set by hand on the poll page, not read from WhatsApp
          manual: v.manual,
          // A newer vote from this person could not be read: the answer may be out of date
          unreadable: !!v.unreadable_at,
        }
      })
      .filter((v) => v.role !== null)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))

    // Members who have not answered
    const { data: members } = await admin
      .from('whatsapp_group_members')
      .select('whatsapp_contacts(id, name, phone, students(id, first_name, last_name, gender))')
      .eq('group_id', poll.group_id)
    const memberCount = (members ?? []).filter((m) => m.whatsapp_contacts).length
    const unreadableContacts = new Set(
      (poll.whatsapp_poll_votes ?? [])
        .filter((v) => v.unreadable_at)
        .map((v) => v.whatsapp_contacts?.id)
        .filter((id): id is string => !!id)
    )
    // Everyone who voted, including "ignore" answers, has answered; a vote taken back (nothing
    // selected any more) counts as no answer
    const voted = new Set(
      (poll.whatsapp_poll_votes ?? [])
        .filter((v) => parseStringArray(v.selected).length > 0)
        .map((v) => v.whatsapp_contacts?.id)
        .filter((id): id is string => !!id)
    )
    const silent = (members ?? [])
      .map((m) => m.whatsapp_contacts)
      .filter((c): c is NonNullable<typeof c> => !!c && !voted.has(c.id))
      .map((c) => ({
        unreadable: unreadableContacts.has(c.id),
        contactId: c.id,
        name: c.students ? fullName(c.students) : (c.name ?? c.phone ?? '—'),
        phone: normalizePhone(c.phone),
        student: c.students ? { id: c.students.id, gender: asGender(c.students.gender) } : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))

    const coming = votes.filter((v) => v.role === 'yes')
    const count = (g: PersonGender) => coming.filter((v) => (v.declaredGender ?? v.student?.gender ?? null) === g).length
    const balance = { female: count('female'), male: count('male'), unknown: count(null) }
    const diff = balance.female - balance.male
    const need: { gender: Gender; count: number } | null =
      diff > 0 ? { gender: 'male', count: diff } : diff < 0 ? { gender: 'female', count: -diff } : null

    // Course, its level labels and the candidates
    let course: { id: string; name: string; danceTypeId: string; labels: { id: string; name: string }[] } | null = null
    let candidates: {
      id: string
      name: string
      phone: string | null
      courses: string[]
    }[] = []

    if (courseId) {
      const { data: c } = await admin
        .from('courses')
        .select('id, name, dance_type_id, branches!inner(organization_id), course_labels(labels(id, name))')
        .eq('id', courseId)
        .eq('branches.organization_id', orgId)
        .maybeSingle()
      if (c) {
        course = {
          id: c.id,
          name: c.name,
          danceTypeId: c.dance_type_id,
          labels: (c.course_labels ?? []).map((cl) => cl.labels).filter((l): l is NonNullable<typeof l> => !!l),
        }
      }
    }

    // Credits left for the course's class type, per student (active packages only)
    const credits: Record<string, number> = {}
    // Card holders (e.g. Multisport) pay per visit, so they show the card instead of "0 credits"
    const cards: Record<string, string> = {}
    const studentIds = [
      ...new Set([...votes.map((v) => v.student?.id), ...silent.map((p) => p.student?.id)].filter((id): id is string => !!id)),
    ]
    if (course && studentIds.length > 0) {
      const today = todayInTimeZone(res.access.timezone)
      const { data: packs } = await admin
        .from('student_packages')
        .select('student_id, remaining_credits, expire_date, packages!inner(dance_type_id, organization_id)')
        .in('student_id', studentIds)
        .eq('packages.organization_id', orgId)
        .eq('packages.dance_type_id', course.danceTypeId)
      for (const id of studentIds) credits[id] = 0
      const { data: cardHolders } = await admin
        .from('students')
        .select('id, payment_cards!inner(name, deleted_at)')
        .in('id', studentIds)
        .eq('organization_id', orgId)
        .is('payment_cards.deleted_at', null)
      for (const c of cardHolders ?? []) cards[c.id] = c.payment_cards.name
      for (const p of packs ?? []) {
        if (p.expire_date && p.expire_date.slice(0, 10) < today) continue
        credits[p.student_id] = (credits[p.student_id] ?? 0) + p.remaining_credits
      }
    }

    if (course && course.labels.length && need) {
      const labelIds = course.labels.map((l) => l.id)
      const comingStudents = new Set(coming.map((v) => v.student?.id).filter(Boolean))
      const [{ data: labelled }, { data: enrolled }] = await Promise.all([
        admin
          .from('student_labels')
          .select(
            'students!inner(id, first_name, last_name, phone, gender, is_active, deleted_at, messages_opt_out, organization_id, course_students(courses(id, name, deleted_at)))'
          )
          .in('label_id', labelIds)
          .eq('students.organization_id', orgId)
          .eq('students.gender', need.gender)
          .eq('students.is_active', true)
          .is('students.deleted_at', null),
        admin.from('course_students').select('student_id').eq('course_id', course.id),
      ])
      const inCourse = new Set((enrolled ?? []).map((e) => e.student_id))
      const seen = new Set<string>()
      for (const row of labelled ?? []) {
        const s = row.students
        if (!s || seen.has(s.id) || inCourse.has(s.id) || comingStudents.has(s.id) || s.messages_opt_out) continue
        seen.add(s.id)
        candidates.push({
          id: s.id,
          name: fullName(s),
          phone: normalizePhone(s.phone),
          courses: (s.course_students ?? [])
            .map((cs) => cs.courses)
            .filter((x): x is NonNullable<typeof x> => !!x && !x.deleted_at)
            .map((x) => x.name),
        })
      }
      candidates = candidates.sort((a, b) => Number(!b.phone) - Number(!a.phone) || a.name.localeCompare(b.name, 'tr'))
    }

    // Students asked to come and fill the gap, with where each stands
    const { data: invited } = await admin
      .from('whatsapp_poll_invitations')
      .select('id, status, created_at, students(id, first_name, last_name, phone, gender)')
      .eq('poll_id', poll.id)
      .eq('organization_id', orgId)
      .order('created_at')
    const invitations = (invited ?? [])
      .filter((i) => i.students)
      .map((i) => ({
        id: i.id,
        status: i.status as InvitationStatus,
        studentId: i.students!.id,
        name: fullName(i.students!),
        phone: normalizePhone(i.students!.phone),
        gender: asGender(i.students!.gender),
      }))

    const sameDay = await sameDayContext(admin, orgId, res.access.timezone ?? null, poll.id)

    return {
      data: {
        id: poll.id,
        question: poll.question,
        sentAt: poll.sent_at,
        options: options.map((o) => ({ name: o, role: roles[o] ?? guessOptionRole(o) })),
        groupId: group?.id ?? null,
        groupSubject: group?.subject ?? null,
        memberCount,
        course,
        credits,
        cards,
        votes,
        silent,
        balance,
        need,
        candidates,
        invitations,
        // Other lessons that day and who is in them, for inviting across classes
        lesson: sameDay.lesson,
        sameDayLessons: sameDay.lessons,
        sameDay: sameDay.byStudent,
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('getPollDetail failed:', error)
    return { error: await actionError('fetchDataFailed'), data: null }
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PARTNER_PAGE_SIZE = 20

type Admin = ReturnType<typeof createAdminClient>

/** Where a student stands in another lesson on the same day */
export type SameDayEntry = {
  pollId: string
  courseName: string
  start: string
  end: string
  /** Shares time with this poll's lesson: can't be in both */
  overlaps: boolean
  kind: SameDayKind
}

/**
 * The other lessons on the day of a poll's lesson (from the latest poll of each class), and who
 * is in them: said yes in that poll, or was invited / confirmed as a fill-in there.
 */
async function sameDayContext(admin: Admin, orgId: string, timeZone: string | null, pollId: string) {
  const empty = { lesson: null, lessons: [], byStudent: {} as Record<string, SameDayEntry[]> }
  const { data: poll } = await admin
    .from('whatsapp_polls')
    .select('id, sent_at, whatsapp_groups(course_id, courses(id, day_of_week, start_time, end_time, deleted_at))')
    .eq('id', pollId)
    .eq('organization_id', orgId)
    .maybeSingle()
  const course = poll?.whatsapp_groups?.courses
  if (!poll || !course || course.deleted_at || course.day_of_week == null || !course.start_time || !course.end_time) return empty
  const date = pollLessonDate(poll.sent_at, course.day_of_week, course.end_time, timeZone)
  const lesson = { date, start: course.start_time, end: course.end_time }

  // Polls for that day are sent within the week before it
  const from = new Date(`${date}T00:00:00Z`)
  from.setUTCDate(from.getUTCDate() - 8)
  const to = new Date(`${date}T23:59:59Z`)
  to.setUTCDate(to.getUTCDate() + 1)
  const { data: polls } = await admin
    .from('whatsapp_polls')
    .select(
      'id, sent_at, option_roles, whatsapp_groups!inner(courses!inner(id, name, day_of_week, start_time, end_time, deleted_at)), whatsapp_poll_votes(selected, whatsapp_contacts(students(id)))'
    )
    .eq('organization_id', orgId)
    .gte('sent_at', from.toISOString())
    .lte('sent_at', to.toISOString())
    .neq('id', poll.id)
    .order('sent_at', { ascending: false })

  // The latest poll of each other class whose lesson falls on the same day
  const picked = new Map<string, NonNullable<typeof polls>[number]>()
  for (const p of polls ?? []) {
    const c = p.whatsapp_groups?.courses
    if (!c || c.deleted_at || c.id === course.id || c.day_of_week == null || !c.start_time || !c.end_time) continue
    if (picked.has(c.id)) continue
    if (pollLessonDate(p.sent_at, c.day_of_week, c.end_time, timeZone) !== date) continue
    picked.set(c.id, p)
  }
  if (picked.size === 0) return { ...empty, lesson }

  const others = [...picked.values()]
  const { data: invitations } = await admin
    .from('whatsapp_poll_invitations')
    .select('poll_id, student_id, status')
    .eq('organization_id', orgId)
    .in('poll_id', others.map((p) => p.id))
    .neq('status', 'declined')

  const byStudent: Record<string, SameDayEntry[]> = {}
  const lessons = others
    .map((p) => {
      const c = p.whatsapp_groups!.courses!
      const base = { pollId: p.id, courseName: c.name, start: c.start_time!, end: c.end_time! }
      const overlaps = lessonsOverlap(lesson, base)
      const add = (studentId: string, kind: SameDayKind) => {
        const list = (byStudent[studentId] ??= [])
        if (!list.some((e) => e.pollId === p.id)) list.push({ ...base, overlaps, kind })
      }
      const roles = parseOptionRoles(p.option_roles)
      for (const v of p.whatsapp_poll_votes ?? []) {
        const id = v.whatsapp_contacts?.students?.id
        if (id && voteRole(parseStringArray(v.selected), roles) === 'yes') add(id, 'voted')
      }
      for (const i of invitations ?? []) {
        if (i.poll_id === p.id) add(i.student_id, i.status === 'coming' ? 'confirmed' : 'invited')
      }
      return { ...base, overlaps }
    })
    .sort((a, b) => a.start.localeCompare(b.start))
  return { lesson, lessons, byStudent }
}

/** Classes and labels of the organization, for the filters of the partner dialog. */
export async function getPartnerFilterOptions() {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  const orgId = res.access.organizationId
  try {
    const admin = createAdminClient()
    const [courses, labels] = await Promise.all([
      admin
        .from('courses')
        .select('id, name, branches!inner(organization_id)')
        .eq('branches.organization_id', orgId)
        .is('deleted_at', null)
        .order('name'),
      admin.from('labels').select('id, name').eq('organization_id', orgId).order('name'),
    ])
    return {
      data: {
        courses: (courses.data ?? []).map((c) => ({ id: c.id, name: c.name })),
        labels: (labels.data ?? []).map((l) => ({ id: l.id, name: l.name })),
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('getPartnerFilterOptions failed:', error)
    return { error: await actionError('fetchDataFailed') }
  }
}

/**
 * One page of students for the partner dialog of a poll, filtered and sorted on the server.
 *  - source: suggested (the given same-level ids), classes (in a current class), active, all
 *    (passive ones too). Students who opted out of messages are never listed.
 *  - gender: female / male / unknown (not set yet) / all.
 *  - excludeIds: those who already said they are coming.
 *  - sameDayIds: coming to another lesson that day at a different time; source "sameDay" lists
 *    only them, and every other list puts them first.
 */
export async function getPartnerPage(input: {
  source: string
  gender: string
  courseId?: string | null
  labelId?: string | null
  query?: string
  sort: string
  page: number
  suggestedIds?: string[]
  excludeIds?: string[]
  sameDayIds?: string[]
}) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  const orgId = res.access.organizationId
  const validIds = (ids?: string[]) => (ids ?? []).filter((id) => UUID_RE.test(id)).slice(0, 1000)
  const empty = { data: { rows: [], total: 0, page: 1, pageSize: PARTNER_PAGE_SIZE } }
  try {
    const admin = createAdminClient()
    // Students the filters narrow the list down to (null = no restriction)
    let only: Set<string> | null = null
    const narrow = (ids: string[]) => {
      only = only ? new Set(ids.filter((id) => only!.has(id))) : new Set(ids)
    }
    const sameDay = new Set(validIds(input.sameDayIds))
    if (input.source === 'suggested') narrow(validIds(input.suggestedIds))
    if (input.source === 'sameDay') narrow([...sameDay])
    if (input.source === 'classes' || (input.courseId && UUID_RE.test(input.courseId))) {
      let q = admin
        .from('course_students')
        .select('student_id, courses!inner(deleted_at, branches!inner(organization_id))')
        .is('courses.deleted_at', null)
        .eq('courses.branches.organization_id', orgId)
      if (input.courseId && UUID_RE.test(input.courseId)) q = q.eq('course_id', input.courseId)
      const { data } = await q
      narrow((data ?? []).map((r) => r.student_id))
    }
    if (input.labelId && UUID_RE.test(input.labelId)) {
      const { data } = await admin
        .from('student_labels')
        .select('student_id, labels!inner(organization_id)')
        .eq('label_id', input.labelId)
        .eq('labels.organization_id', orgId)
      narrow((data ?? []).map((r) => r.student_id))
    }
    const restricted = only as Set<string> | null
    if (restricted && restricted.size === 0) return empty

    let q = admin
      .from('students')
      .select(
        'id, first_name, last_name, phone, gender, is_active, course_students(courses(id, name, deleted_at)), student_labels(labels(id, name))'
      )
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .eq('messages_opt_out', false)
    if (input.source !== 'all') q = q.eq('is_active', true)
    if (restricted) q = q.in('id', [...restricted])
    if (input.gender === 'female' || input.gender === 'male') q = q.eq('gender', input.gender)
    else if (input.gender === 'unknown') q = q.is('gender', null)
    for (const w of sanitizeSearch(input.query ?? '').split(' ').filter(Boolean)) {
      q = q.or(`first_name.ilike.%${w}%,last_name.ilike.%${w}%,phone.ilike.%${w}%`)
    }
    const { data, error } = await q
    if (error) throw error

    const exclude = new Set(validIds(input.excludeIds))
    const rows = (data ?? [])
      .filter((s) => !exclude.has(s.id))
      .map((s) => ({
        id: s.id,
        name: fullName(s),
        phone: normalizePhone(s.phone),
        gender: asGender(s.gender),
        isActive: s.is_active,
        courses: (s.course_students ?? [])
          .map((cs) => cs.courses)
          .filter((x): x is NonNullable<typeof x> => !!x && !x.deleted_at)
          .map((x) => ({ id: x.id, name: x.name })),
        labels: (s.student_labels ?? [])
          .map((sl) => sl.labels)
          .filter((l): l is NonNullable<typeof l> => !!l)
          .map((l) => ({ id: l.id, name: l.name })),
      }))
    const first = (xs: { name: string }[]) => xs.map((x) => x.name).sort((a, b) => a.localeCompare(b, 'tr'))[0] ?? '\uffff'
    const byName = (a: (typeof rows)[number], b: (typeof rows)[number]) => a.name.localeCompare(b.name, 'tr')
    rows.sort((a, b) =>
      Number(sameDay.has(b.id)) - Number(sameDay.has(a.id)) ||
      (input.sort === 'label'
        ? first(a.labels).localeCompare(first(b.labels), 'tr') || byName(a, b)
        : input.sort === 'course'
          ? first(a.courses).localeCompare(first(b.courses), 'tr') || byName(a, b)
          : byName(a, b))
    )
    const pages = Math.max(1, Math.ceil(rows.length / PARTNER_PAGE_SIZE))
    const page = Math.min(Math.max(1, Math.floor(input.page) || 1), pages)
    return {
      data: {
        rows: rows.slice((page - 1) * PARTNER_PAGE_SIZE, page * PARTNER_PAGE_SIZE),
        total: rows.length,
        page,
        pageSize: PARTNER_PAGE_SIZE,
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('getPartnerPage failed:', error)
    return { error: await actionError('fetchDataFailed') }
  }
}

/**
 * Corrects a person's answer by hand when WhatsApp's vote did not come through: coming (with the
 * option for their gender when the poll has one), not coming, or no answer. A newer vote from
 * WhatsApp replaces it as usual.
 */
export async function setManualVote(pollId: string, contactId: string, choice: string) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  if (!['yes', 'no', 'clear'].includes(choice)) return { error: await actionError('invalidInput') }
  const orgId = res.access.organizationId
  try {
    const admin = createAdminClient()
    const [{ data: poll }, { data: contact }] = await Promise.all([
      admin.from('whatsapp_polls').select('id, options, option_roles').eq('id', pollId).eq('organization_id', orgId).maybeSingle(),
      admin
        .from('whatsapp_contacts')
        .select('id, students(gender)')
        .eq('id', contactId)
        .eq('organization_id', orgId)
        .maybeSingle(),
    ])
    if (!poll || !contact) return { error: await actionError('whatsappNotFound') }

    const roles = parseOptionRoles(poll.option_roles)
    const options = parseStringArray(poll.options).map((o) => ({ name: o, role: roles[o] ?? guessOptionRole(o) }))
    const gender = asGender(contact.students?.gender)
    const pick = (...wanted: OptionRole[]) => {
      for (const role of wanted) {
        const found = options.find((o) => o.role === role)
        if (found) return [found.name]
      }
      return null
    }
    const selected =
      choice === 'yes'
        ? (gender === 'male'
            ? pick('yes_male', 'yes', 'yes_female')
            : gender === 'female'
              ? pick('yes_female', 'yes', 'yes_male')
              : pick('yes', 'yes_female', 'yes_male'))
        : choice === 'no'
          ? (pick('no') ?? [])
          : []
    if (!selected) return { error: await actionError('pollNoYesOption') }

    const { error } = await admin.from('whatsapp_poll_votes').upsert(
      {
        poll_id: poll.id,
        contact_id: contact.id,
        organization_id: orgId,
        selected,
        voted_at: new Date().toISOString(),
        manual: true,
        unreadable_at: null,
      },
      { onConflict: 'poll_id,contact_id' }
    )
    if (error) throw error
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('setManualVote failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

/** Puts a student on the poll's fill-in list (asked to come and even out the couples). */
export async function invitePartner(pollId: string, studentId: string) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  const orgId = res.access.organizationId
  try {
    const admin = createAdminClient()
    const [{ data: poll }, { data: student }] = await Promise.all([
      admin.from('whatsapp_polls').select('id').eq('id', pollId).eq('organization_id', orgId).maybeSingle(),
      admin.from('students').select('id').eq('id', studentId).eq('organization_id', orgId).is('deleted_at', null).maybeSingle(),
    ])
    if (!poll) return { error: await actionError('whatsappNotFound') }
    if (!student) return { error: await actionError('studentNotFound') }
    // Not at the same time as another lesson they're coming to or invited to
    const { byStudent } = await sameDayContext(admin, orgId, res.access.timezone ?? null, poll.id)
    if ((byStudent[student.id] ?? []).some((e) => e.overlaps)) return { error: await actionError('invitationConflict') }
    const { error } = await admin
      .from('whatsapp_poll_invitations')
      .upsert(
        { organization_id: orgId, poll_id: poll.id, student_id: student.id, created_by: res.access.userId },
        { onConflict: 'poll_id,student_id', ignoreDuplicates: true }
      )
    if (error) throw error
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('invitePartner failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

/** Where an invited student stands: asked, coming or can't come. */
export async function setInvitationStatus(invitationId: string, status: string) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  if (!(INVITATION_STATUSES as readonly string[]).includes(status)) return { error: await actionError('invalidInput') }
  try {
    const { data, error } = await createAdminClient()
      .from('whatsapp_poll_invitations')
      .update({ status })
      .eq('id', invitationId)
      .eq('organization_id', res.access.organizationId)
      .select('id')
    if (error) throw error
    if (!data?.length) return { error: await actionError('whatsappNotFound') }
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('setInvitationStatus failed:', error)
    return { error: await actionError('whatsappSaveFailed') }
  }
}

/** Takes a student off the poll's fill-in list. */
export async function removeInvitation(invitationId: string) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  try {
    const { error } = await createAdminClient()
      .from('whatsapp_poll_invitations')
      .delete()
      .eq('id', invitationId)
      .eq('organization_id', res.access.organizationId)
    if (error) throw error
    return {}
  } catch (error) {
    unstable_rethrow(error)
    console.error('removeInvitation failed:', error)
    return { error: await actionError('whatsappDeleteFailed') }
  }
}
