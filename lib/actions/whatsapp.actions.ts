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
        .select('id, name, day_of_week, start_time, branches!inner(organization_id)')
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
        'id, question, options, option_roles, sent_at, group_id, whatsapp_groups(id, subject, course_id), whatsapp_poll_votes(selected, voted_at, whatsapp_contacts(id, name, phone, students(id, first_name, last_name, gender)))'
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
    // Everyone who voted, including "ignore" answers, has answered
    const voted = new Set(
      (poll.whatsapp_poll_votes ?? []).map((v) => v.whatsapp_contacts?.id).filter((id): id is string => !!id)
    )
    const silent = (members ?? [])
      .map((m) => m.whatsapp_contacts)
      .filter((c): c is NonNullable<typeof c> => !!c && !voted.has(c.id))
      .map((c) => ({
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
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('getPollDetail failed:', error)
    return { error: await actionError('fetchDataFailed'), data: null }
  }
}

/**
 * Any active student by name or phone, for the partner dialog of a poll (beyond the suggested
 * same-level ones). Students who opted out of messages are left out. At most 20.
 */
export async function searchPartnerStudents(query: string) {
  const res = await whatsappAccess()
  if ('error' in res) return { error: res.error }
  const orgId = res.access.organizationId
  const words = sanitizeSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return { data: [] }
  try {
    const admin = createAdminClient()
    let q = admin
      .from('students')
      .select('id, first_name, last_name, phone, gender, course_students(courses(id, name, deleted_at))')
      .eq('organization_id', orgId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .eq('messages_opt_out', false)
    // Every word must match the first name, last name or phone
    for (const w of words) q = q.or(`first_name.ilike.%${w}%,last_name.ilike.%${w}%,phone.ilike.%${w}%`)
    const { data, error } = await q.order('first_name').limit(20)
    if (error) throw error
    return {
      data: (data ?? []).map((s) => ({
        id: s.id,
        name: fullName(s),
        phone: normalizePhone(s.phone),
        gender: asGender(s.gender),
        courses: (s.course_students ?? [])
          .map((cs) => cs.courses)
          .filter((x): x is NonNullable<typeof x> => !!x && !x.deleted_at)
          .map((x) => x.name),
      })),
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('searchPartnerStudents failed:', error)
    return { error: await actionError('fetchDataFailed') }
  }
}
