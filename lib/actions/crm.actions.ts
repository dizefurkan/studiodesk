'use server'

import { unstable_rethrow } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { crmAccess } from '@/lib/crm/access'
import { actionError } from '@/lib/i18n/actionError'
import { sanitizeSearch } from '@/lib/utils/search'
import { MESSAGE_CHANNELS, normalizePhone } from '@/lib/messages/template'
import { createStudent, purchasePackage } from '@/lib/actions/students.actions'
import { sellPackage, settlePackageDebt } from '@/lib/students/balance'
import { addStudentToCourse } from '@/lib/actions/course-students.actions'
import type { Json, TablesUpdate } from '@/lib/types/database.types'
import {
  CONTACT_ACTIVITY_TYPES,
  MANUAL_ACTIVITY_TYPES,
  isLeadSource,
  isLeadStatus,
  isLostReason,
  phoneKey,
  type LeadStatus,
} from '@/lib/crm/constants'

/**
 * CRM: leads (people who may become students), their timeline, follow-up reminders and
 * payment promises. Owners, managers and staff use it; instructors don't.
 * Every query runs with the service role, so each one is scoped to the organization here.
 */

const clean = (v: string | null | undefined, max = 255) => {
  const s = (v ?? '').replace(/\s+/g, ' ').trim()
  return s ? s.slice(0, max) : null
}
const cleanText = (v: string | null | undefined, max = 4000) => {
  const s = (v ?? '').trim()
  return s ? s.slice(0, max) : null
}
const validDate = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const validEmail = (v: string | null | undefined) => {
  const s = clean(v)
  return s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s.toLowerCase() : null
}

/** Ids that belong to the organization, or null (a foreign id is dropped, never trusted). */
async function ownIds(
  organizationId: string,
  ids: {
    branchId?: string | null
    courseIds?: (string | null | undefined)[]
    danceTypeId?: string | null
    studentId?: string | null
    packageId?: string | null
  }
) {
  const admin = createAdminClient()
  const out = {
    branchId: null as string | null,
    courseIds: new Set<string>(),
    danceTypeId: null as string | null,
    studentId: null as string | null,
    packageId: null as string | null,
  }
  if (ids.branchId) {
    const { data } = await admin
      .from('branches')
      .select('id')
      .eq('id', ids.branchId)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .maybeSingle()
    out.branchId = data?.id ?? null
  }
  const courseIds = (ids.courseIds ?? []).filter((c): c is string => !!c)
  if (courseIds.length > 0) {
    const { data } = await admin
      .from('courses')
      .select('id, branches!inner(organization_id)')
      .in('id', courseIds)
      .eq('branches.organization_id', organizationId)
    for (const c of data ?? []) out.courseIds.add(c.id)
  }
  if (ids.danceTypeId) {
    const { data } = await admin
      .from('dance_types')
      .select('id')
      .eq('id', ids.danceTypeId)
      .eq('organization_id', organizationId)
      .maybeSingle()
    out.danceTypeId = data?.id ?? null
  }
  if (ids.studentId) {
    const { data } = await admin
      .from('students')
      .select('id')
      .eq('id', ids.studentId)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .maybeSingle()
    out.studentId = data?.id ?? null
  }
  if (ids.packageId) {
    const { data } = await admin
      .from('packages')
      .select('id')
      .eq('id', ids.packageId)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .maybeSingle()
    out.packageId = data?.id ?? null
  }
  return out
}

async function addActivity(
  organizationId: string,
  userId: string,
  leadId: string,
  type: string,
  body?: string | null,
  data?: Record<string, unknown>
) {
  const admin = createAdminClient()
  const { error } = await admin.from('lead_activities').insert({
    organization_id: organizationId,
    lead_id: leadId,
    type,
    body: cleanText(body),
    data: (data ?? null) as Json,
    created_by: userId,
  })
  if (error) console.error('Error adding lead activity:', error)
}

async function loadLead(organizationId: string, id: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('leads')
    .select('id, status, first_name, last_name, phone, email, branch_id, student_id, interested_course_id')
    .eq('id', id)
    .eq('organization_id', organizationId)
    .is('deleted_at', null)
    .maybeSingle()
  return data
}

/** Changes the status and records it on the timeline (no timeline entry when unchanged). */
async function changeStatus(
  organizationId: string,
  userId: string,
  lead: { id: string; status: string },
  to: LeadStatus,
  extra: TablesUpdate<'leads'> = {},
  note?: string | null
) {
  const admin = createAdminClient()
  const update: TablesUpdate<'leads'> = { ...extra }
  if (lead.status !== to) {
    update.status = to
    update.status_changed_at = new Date().toISOString()
    if (to !== 'lost') update.lost_reason = null
  }
  if (Object.keys(update).length === 0) return { ok: true }
  const { error } = await admin.from('leads').update(update).eq('id', lead.id).eq('organization_id', organizationId)
  if (error) {
    console.error('Error changing lead status:', error)
    return { ok: false }
  }
  if (lead.status !== to) {
    await addActivity(organizationId, userId, lead.id, 'status_change', note, {
      from: lead.status,
      to,
      lostReason: extra.lost_reason ?? null,
    })
  }
  return { ok: true }
}

// ---------------------------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------------------------

async function loadCrmOptions(organizationId: string) {
  const admin = createAdminClient()
  const [branches, danceTypes, courses, packages, groups] = await Promise.all([
    admin.from('branches').select('id, name').eq('organization_id', organizationId).is('deleted_at', null).order('name'),
    admin
      .from('dance_types')
      .select('id, name')
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .order('name'),
    admin
      .from('courses')
      .select('id, name, branch_id, dance_type_id, day_of_week, start_time, branches!inner(organization_id)')
      .eq('branches.organization_id', organizationId)
      .is('deleted_at', null)
      .order('name'),
    admin
      .from('packages')
      .select('id, name, price, dance_type_id')
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .order('name'),
    admin.from('lead_groups').select('id, name').eq('organization_id', organizationId).order('name'),
  ])
  return {
    groups: groups.data ?? [],
    branches: branches.data ?? [],
    danceTypes: danceTypes.data ?? [],
    courses: (courses.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      branchId: c.branch_id,
      danceTypeId: c.dance_type_id,
      dayOfWeek: c.day_of_week,
      startTime: c.start_time,
    })),
    packages: (packages.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      danceTypeId: p.dance_type_id,
    })),
  }
}

/** Everything the CRM page needs: leads, open reminders, pending payment promises, form options. */
export async function getCrmOverview() {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId

  try {
    const admin = createAdminClient()
    const [leads, reminders, promises, options] = await Promise.all([
      admin
        .from('leads')
        .select(
          `id, first_name, last_name, phone, email, instagram, source, source_detail, status, status_changed_at,
           lost_reason, trial_date, last_contact_at, created_at, student_id, branch_id, interested_dance_type_id,
           interested_course_id, branches(name), dance_types(name),
           interested_course:courses!leads_interested_course_id_fkey(name), lead_group_members(group_id)`
        )
        .eq('organization_id', org)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(2000),
      admin
        .from('lead_reminders')
        .select('id, lead_id, due_at, note, leads!inner(first_name, last_name, phone, status, deleted_at)')
        .eq('organization_id', org)
        .is('done_at', null)
        .is('leads.deleted_at', null)
        .order('due_at'),
      admin
        .from('payment_promises')
        .select(
          `id, lead_id, student_id, due_date, amount, note, package_id, branch_id, student_package_id, packages(name, price),
           leads(first_name, last_name, phone, student_id, deleted_at), students(first_name, last_name, phone)`
        )
        .eq('organization_id', org)
        .eq('status', 'pending')
        .order('due_date'),
      loadCrmOptions(org),
    ])
    if (leads.error) throw leads.error
    if (reminders.error) throw reminders.error
    if (promises.error) throw promises.error

    // Earliest open reminder per lead = its next follow-up
    const nextFollowUp = new Map<string, string>()
    for (const r of reminders.data ?? []) {
      if (!nextFollowUp.has(r.lead_id)) nextFollowUp.set(r.lead_id, r.due_at)
    }

    return {
      data: {
        leads: (leads.data ?? []).map((l) => ({
          id: l.id,
          firstName: l.first_name,
          lastName: l.last_name,
          phone: l.phone,
          email: l.email,
          instagram: l.instagram,
          source: l.source,
          sourceDetail: l.source_detail,
          status: l.status as LeadStatus,
          statusChangedAt: l.status_changed_at,
          lostReason: l.lost_reason,
          trialDate: l.trial_date,
          lastContactAt: l.last_contact_at,
          createdAt: l.created_at,
          studentId: l.student_id,
          branchId: l.branch_id,
          branchName: l.branches?.name ?? null,
          danceTypeId: l.interested_dance_type_id,
          danceTypeName: l.dance_types?.name ?? null,
          courseId: l.interested_course_id,
          courseName: l.interested_course?.name ?? null,
          nextFollowUpAt: nextFollowUp.get(l.id) ?? null,
          groupIds: (l.lead_group_members ?? []).map((m) => m.group_id),
        })),
        reminders: (reminders.data ?? []).map((r) => ({
          id: r.id,
          leadId: r.lead_id,
          dueAt: r.due_at,
          note: r.note,
          leadName: [r.leads.first_name, r.leads.last_name].filter(Boolean).join(' '),
          phone: r.leads.phone,
          leadStatus: r.leads.status as LeadStatus,
        })),
        promises: (promises.data ?? [])
          .filter((p) => !p.leads?.deleted_at)
          .map((p) => {
            const person = p.students ?? p.leads
            return {
              id: p.id,
              leadId: p.lead_id,
              studentId: p.student_id ?? p.leads?.student_id ?? null,
              name: person ? [person.first_name, person.last_name].filter(Boolean).join(' ') : '',
              phone: person?.phone ?? null,
              dueDate: p.due_date,
              amount: p.amount ?? p.packages?.price ?? null,
              packageId: p.package_id,
              packageName: p.packages?.name ?? null,
              branchId: p.branch_id,
              onCredit: !!p.student_package_id,
              note: p.note,
            }
          }),
        options,
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getCrmOverview:', error)
    return { error: await actionError('fetchLeadsFailed') }
  }
}

/** Options for the lead forms (branches, class types, courses, packages). */
export async function getCrmOptions() {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  try {
    return { data: await loadCrmOptions(res.access.organizationId) }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getCrmOptions:', error)
    return { error: await actionError('fetchLeadsFailed') }
  }
}

/** One lead with its timeline, reminders and payment promises. */
export async function getLead(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId

  try {
    const admin = createAdminClient()
    const { data: lead, error } = await admin
      .from('leads')
      .select(
        `*, branches(name), dance_types(name),
         interested_course:courses!leads_interested_course_id_fkey(name),
         trial_course:courses!leads_trial_course_id_fkey(name),
         referred_by:students!leads_referred_by_student_id_fkey(id, first_name, last_name),
         student:students!leads_student_id_fkey(id, first_name, last_name), lead_group_members(group_id)`
      )
      .eq('id', id)
      .eq('organization_id', org)
      .is('deleted_at', null)
      .maybeSingle()
    if (error) throw error
    if (!lead) return { error: await actionError('leadNotFound') }

    const [activities, reminders, promises] = await Promise.all([
      admin
        .from('lead_activities')
        .select('id, type, body, data, created_at, created_by')
        .eq('lead_id', id)
        .eq('organization_id', org)
        .order('created_at', { ascending: false })
        .limit(200),
      admin
        .from('lead_reminders')
        .select('id, due_at, note, done_at')
        .eq('lead_id', id)
        .eq('organization_id', org)
        .order('due_at'),
      admin
        .from('payment_promises')
        .select('id, due_date, amount, note, status, paid_at, package_id, branch_id, student_package_id, packages(name, price)')
        .eq('lead_id', id)
        .eq('organization_id', org)
        .order('created_at', { ascending: false }),
    ])

    // Who wrote each timeline entry
    const userIds = [...new Set((activities.data ?? []).map((a) => a.created_by).filter((u): u is string => !!u))]
    const { data: profiles } = userIds.length
      ? await admin.from('profiles').select('id, full_name, email').in('id', userIds)
      : { data: [] as { id: string; full_name: string | null; email: string | null }[] }
    const authorName = new Map((profiles ?? []).map((p) => [p.id, p.full_name || p.email || '']))

    return {
      data: {
        lead: {
          id: lead.id,
          firstName: lead.first_name,
          lastName: lead.last_name,
          phone: lead.phone,
          email: lead.email,
          instagram: lead.instagram,
          source: lead.source,
          sourceDetail: lead.source_detail,
          status: lead.status as LeadStatus,
          statusChangedAt: lead.status_changed_at,
          lostReason: lead.lost_reason,
          branchId: lead.branch_id,
          branchName: lead.branches?.name ?? null,
          danceTypeId: lead.interested_dance_type_id,
          danceTypeName: lead.dance_types?.name ?? null,
          courseId: lead.interested_course_id,
          courseName: lead.interested_course?.name ?? null,
          trialDate: lead.trial_date,
          trialCourseId: lead.trial_course_id,
          trialCourseName: lead.trial_course?.name ?? null,
          trialAttended: lead.trial_attended,
          referredByStudentId: lead.referred_by_student_id,
          referredBy: lead.referred_by,
          student: lead.student,
          notes: lead.notes,
          groupIds: (lead.lead_group_members ?? []).map((m) => m.group_id),
          lastContactAt: lead.last_contact_at,
          createdAt: lead.created_at,
        },
        activities: (activities.data ?? []).map((a) => ({
          id: a.id,
          type: a.type,
          body: a.body,
          data: a.data as Record<string, unknown> | null,
          createdAt: a.created_at,
          author: a.created_by ? (authorName.get(a.created_by) ?? null) : null,
        })),
        reminders: (reminders.data ?? []).map((r) => ({ id: r.id, dueAt: r.due_at, note: r.note, doneAt: r.done_at })),
        promises: (promises.data ?? []).map((p) => ({
          id: p.id,
          dueDate: p.due_date,
          amount: p.amount ?? p.packages?.price ?? null,
          note: p.note,
          status: p.status,
          paidAt: p.paid_at,
          packageId: p.package_id,
          packageName: p.packages?.name ?? null,
          branchId: p.branch_id,
          onCredit: !!p.student_package_id,
        })),
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getLead:', error)
    return { error: await actionError('fetchLeadsFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Create / update / delete
// ---------------------------------------------------------------------------------------------

export interface LeadInput {
  firstName: string
  lastName?: string | null
  phone?: string | null
  email?: string | null
  instagram?: string | null
  source: string
  sourceDetail?: string | null
  branchId?: string | null
  danceTypeId?: string | null
  courseId?: string | null
  trialDate?: string | null
  trialCourseId?: string | null
  trialAttended?: boolean | null
  notes?: string | null
}

async function leadFields(organizationId: string, input: LeadInput) {
  const owned = await ownIds(organizationId, {
    branchId: input.branchId,
    courseIds: [input.courseId, input.trialCourseId],
    danceTypeId: input.danceTypeId,
  })
  return {
    first_name: clean(input.firstName) ?? '',
    last_name: clean(input.lastName),
    phone: clean(input.phone, 30),
    email: validEmail(input.email),
    instagram: clean(input.instagram, 100)?.replace(/^@+/, '') || null,
    source: isLeadSource(input.source) ? input.source : 'other',
    source_detail: clean(input.sourceDetail, 120),
    branch_id: owned.branchId,
    interested_dance_type_id: owned.danceTypeId,
    interested_course_id: input.courseId && owned.courseIds.has(input.courseId) ? input.courseId : null,
    trial_date: validDate(input.trialDate),
    trial_course_id: input.trialCourseId && owned.courseIds.has(input.trialCourseId) ? input.trialCourseId : null,
    trial_attended: input.trialAttended ?? null,
    notes: cleanText(input.notes),
  }
}

/** Leads and students with the same phone (last 10 digits) or e-mail. */
async function findDuplicates(organizationId: string, phone: string | null, email: string | null) {
  const key = phoneKey(phone)
  const or = [key && key.length >= 7 ? `phone_key.eq.${key}` : null, email ? `email.ilike.${sanitizeSearch(email)}` : null]
    .filter(Boolean)
    .join(',')
  if (!or) return { leads: [], students: [] }
  const admin = createAdminClient()
  const [leads, students] = await Promise.all([
    admin
      .from('leads')
      .select('id, first_name, last_name, status')
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .or(or)
      .limit(5),
    admin
      .from('students')
      .select('id, first_name, last_name')
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .or(or)
      .limit(5),
  ])
  return { leads: leads.data ?? [], students: students.data ?? [] }
}

/**
 * Adds a lead. When the phone or e-mail is already on a lead or student, nothing is saved and
 * `duplicates` lists them; send `force` to save anyway.
 */
export async function createLead(input: LeadInput, options: { force?: boolean } = {}) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res

  try {
    const fields = await leadFields(access.organizationId, input)
    if (!fields.first_name) return { error: await actionError('invalidLeadName') }

    if (!options.force) {
      const duplicates = await findDuplicates(access.organizationId, fields.phone, fields.email)
      if (duplicates.leads.length > 0 || duplicates.students.length > 0) return { duplicates }
    }

    const admin = createAdminClient()
    const { data, error } = await admin
      .from('leads')
      .insert({
        ...fields,
        status: fields.trial_date ? 'trial' : 'new',
        organization_id: access.organizationId,
        created_by: access.userId,
      })
      .select('id')
      .single()
    if (error) {
      console.error('Error creating lead:', error)
      return { error: await actionError('saveLeadFailed') }
    }
    return { data }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in createLead:', error)
    return { error: await actionError('saveLeadFailed') }
  }
}

export async function updateLead(id: string, input: LeadInput) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res

  try {
    const lead = await loadLead(access.organizationId, id)
    if (!lead) return { error: await actionError('leadNotFound') }
    const fields = await leadFields(access.organizationId, input)
    if (!fields.first_name) return { error: await actionError('invalidLeadName') }

    const admin = createAdminClient()
    const { error } = await admin.from('leads').update(fields).eq('id', id).eq('organization_id', access.organizationId)
    if (error) {
      console.error('Error updating lead:', error)
      return { error: await actionError('saveLeadFailed') }
    }
    // A planned trial lesson moves an early-stage lead forward
    if (fields.trial_date && ['new', 'contacted', 'interested'].includes(lead.status)) {
      await changeStatus(access.organizationId, access.userId, lead, 'trial')
    }
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in updateLead:', error)
    return { error: await actionError('saveLeadFailed') }
  }
}

export async function setLeadStatus(
  id: string,
  status: string,
  options: { lostReason?: string | null; note?: string | null } = {}
) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  if (!isLeadStatus(status)) return { error: await actionError('invalidInput') }
  if (status === 'lost' && !isLostReason(options.lostReason)) return { error: await actionError('lostReasonRequired') }

  try {
    const lead = await loadLead(access.organizationId, id)
    if (!lead) return { error: await actionError('leadNotFound') }
    // "Enrolled" is reached by converting or merging, so there is always a student record
    if (status === 'won' && !lead.student_id) return { error: await actionError('convertToEnroll') }

    const extra: TablesUpdate<'leads'> = status === 'lost' ? { lost_reason: options.lostReason ?? null } : {}
    const result = await changeStatus(access.organizationId, access.userId, lead, status, extra, options.note)
    if (!result.ok) return { error: await actionError('saveLeadFailed') }

    // A lost lead's open reminders and promises are no longer due
    if (status === 'lost') {
      const admin = createAdminClient()
      await admin
        .from('lead_reminders')
        .update({ done_at: new Date().toISOString(), done_by: access.userId })
        .eq('lead_id', id)
        .eq('organization_id', access.organizationId)
        .is('done_at', null)
      await admin
        .from('payment_promises')
        .update({ status: 'cancelled' })
        .eq('lead_id', id)
        .eq('organization_id', access.organizationId)
        .eq('status', 'pending')
    }
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in setLeadStatus:', error)
    return { error: await actionError('saveLeadFailed') }
  }
}

export async function deleteLead(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('leads')
      .update({ deleted_at: new Date().toISOString(), deleted_by: access.userId })
      .eq('id', id)
      .eq('organization_id', access.organizationId)
      .is('deleted_at', null)
      .select('id')
    if (error) throw error
    if (!data?.length) return { error: await actionError('leadNotFound') }
    await admin
      .from('payment_promises')
      .update({ status: 'cancelled' })
      .eq('lead_id', id)
      .eq('organization_id', access.organizationId)
      .eq('status', 'pending')
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in deleteLead:', error)
    return { error: await actionError('deleteLeadFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Timeline and reminders
// ---------------------------------------------------------------------------------------------

async function insertReminder(organizationId: string, userId: string, leadId: string, dueAt: string, note?: string | null) {
  const due = new Date(dueAt)
  if (Number.isNaN(due.getTime())) return null
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('lead_reminders')
    .insert({
      organization_id: organizationId,
      lead_id: leadId,
      due_at: due.toISOString(),
      note: clean(note, 500),
      created_by: userId,
    })
    .select('id')
    .single()
  if (error) console.error('Error creating reminder:', error)
  return data
}

/** Records a call / message / meeting / note; optionally sets a "call back" reminder. */
export async function addLeadActivity(
  leadId: string,
  input: { type: string; body?: string | null; followUpAt?: string | null }
) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  if (!(MANUAL_ACTIVITY_TYPES as readonly string[]).includes(input.type)) return { error: await actionError('invalidInput') }
  if (input.type === 'note' && !cleanText(input.body)) return { error: await actionError('invalidInput') }

  try {
    const lead = await loadLead(access.organizationId, leadId)
    if (!lead) return { error: await actionError('leadNotFound') }
    await addActivity(access.organizationId, access.userId, leadId, input.type, input.body)

    if (CONTACT_ACTIVITY_TYPES.includes(input.type)) {
      const admin = createAdminClient()
      await admin
        .from('leads')
        .update({ last_contact_at: new Date().toISOString() })
        .eq('id', leadId)
        .eq('organization_id', access.organizationId)
      if (lead.status === 'new') await changeStatus(access.organizationId, access.userId, lead, 'contacted')
    }
    if (input.followUpAt) {
      const reminder = await insertReminder(access.organizationId, access.userId, leadId, input.followUpAt, input.body)
      if (!reminder) return { error: await actionError('saveReminderFailed') }
    }
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in addLeadActivity:', error)
    return { error: await actionError('saveActivityFailed') }
  }
}

export async function addLeadReminder(leadId: string, input: { dueAt: string; note?: string | null }) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  try {
    const lead = await loadLead(access.organizationId, leadId)
    if (!lead) return { error: await actionError('leadNotFound') }
    const data = await insertReminder(access.organizationId, access.userId, leadId, input.dueAt, input.note)
    if (!data) return { error: await actionError('saveReminderFailed') }
    return { data }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in addLeadReminder:', error)
    return { error: await actionError('saveReminderFailed') }
  }
}

/** Marks a reminder done (or open again). */
export async function setReminderDone(id: string, done: boolean) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('lead_reminders')
      .update(done ? { done_at: new Date().toISOString(), done_by: access.userId } : { done_at: null, done_by: null })
      .eq('id', id)
      .eq('organization_id', access.organizationId)
      .select('id')
    if (error) throw error
    if (!data?.length) return { error: await actionError('reminderNotFound') }
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in setReminderDone:', error)
    return { error: await actionError('saveReminderFailed') }
  }
}

export async function deleteReminder(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const admin = createAdminClient()
  const { error } = await admin.from('lead_reminders').delete().eq('id', id).eq('organization_id', access.organizationId)
  if (error) {
    console.error('Error deleting reminder:', error)
    return { error: await actionError('saveReminderFailed') }
  }
  return { success: true }
}

/** Records a WhatsApp / SMS message opened on the user's phone for a lead. */
export async function logLeadMessage(leadId: string, input: { templateId?: string | null; channel: string; body: string }) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  if (!(MESSAGE_CHANNELS as readonly string[]).includes(input.channel)) return { error: await actionError('invalidInput') }
  const body = input.body.trim().slice(0, 4000)
  if (!body) return { error: await actionError('invalidInput') }

  try {
    const lead = await loadLead(access.organizationId, leadId)
    const recipient = normalizePhone(lead?.phone)
    if (!lead || !recipient) return { error: await actionError('leadNotFound') }
    const admin = createAdminClient()

    let templateId: string | null = null
    if (input.templateId) {
      const { data: template } = await admin
        .from('message_templates')
        .select('id')
        .eq('id', input.templateId)
        .eq('organization_id', access.organizationId)
        .maybeSingle()
      templateId = template?.id ?? null
    }
    const { error } = await admin.from('message_logs').insert({
      organization_id: access.organizationId,
      lead_id: leadId,
      student_id: lead.student_id,
      template_id: templateId,
      channel: input.channel,
      recipient,
      body,
      status: 'manual',
      sent_by: access.userId,
    })
    if (error) console.error('Error logging lead message:', error)
    await addActivity(access.organizationId, access.userId, leadId, 'message', body, { channel: input.channel })
    await admin
      .from('leads')
      .update({ last_contact_at: new Date().toISOString() })
      .eq('id', leadId)
      .eq('organization_id', access.organizationId)
    if (lead.status === 'new') await changeStatus(access.organizationId, access.userId, lead, 'contacted')
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in logLeadMessage:', error)
    return { error: await actionError('logMessageFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Payment promises (a lead or an enrolled student said they will pay on a date)
// ---------------------------------------------------------------------------------------------

/**
 * "Come now, pay later" (borçlu başlat): the student gets the package's lessons now and the
 * price goes on their balance as debt. The pending promise linked to it says when the money is
 * due; collecting it records the income and settles the debt.
 * The caller has checked that the student and the package belong to the organization.
 */
async function grantPackageOnCredit(
  organizationId: string,
  userId: string,
  studentId: string,
  packageId: string,
  price?: number | null
) {
  const result = await sellPackage(createAdminClient(), { organizationId, userId }, {
    studentId,
    packageId,
    mode: 'balance',
    allowDebt: true,
    price: typeof price === 'number' && price >= 0 ? price : null,
  })
  if ('studentPackageId' in result) return result.studentPackageId
  console.error('Error granting package on credit:', result)
  return null
}

export interface PaymentPromiseInput {
  leadId?: string | null
  studentId?: string | null
  dueDate: string
  amount?: number | null
  packageId?: string | null
  branchId?: string | null
  note?: string | null
  /** Student only, new promises: give the package's lessons now, the money comes later */
  giveCredits?: boolean
}

export async function savePaymentPromise(input: PaymentPromiseInput, id?: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  const dueDate = validDate(input.dueDate)
  if (!dueDate) return { error: await actionError('invalidDate') }
  if (input.amount != null && (!Number.isFinite(input.amount) || input.amount < 0)) {
    return { error: await actionError('invalidAmount') }
  }

  try {
    const admin = createAdminClient()
    const owned = await ownIds(org, { branchId: input.branchId, packageId: input.packageId, studentId: input.studentId })
    const fields = {
      due_date: dueDate,
      amount: input.amount ?? null,
      package_id: owned.packageId,
      branch_id: owned.branchId,
      note: clean(input.note, 500),
    }

    if (id) {
      // The lessons already given on this promise stay on the package they were given from
      const { data: current } = await admin
        .from('payment_promises')
        .select('student_package_id, package_id')
        .eq('id', id)
        .eq('organization_id', org)
        .maybeSingle()
      if (current?.student_package_id) fields.package_id = current.package_id
      const { data, error } = await admin
        .from('payment_promises')
        .update(fields)
        .eq('id', id)
        .eq('organization_id', org)
        .eq('status', 'pending')
        .select('id')
      if (error) throw error
      if (!data?.length) return { error: await actionError('promiseNotFound') }
      return { success: true }
    }

    let lead: Awaited<ReturnType<typeof loadLead>> = null
    if (input.leadId) {
      lead = await loadLead(org, input.leadId)
      if (!lead) return { error: await actionError('leadNotFound') }
    } else if (!owned.studentId) {
      return { error: await actionError('studentNotInOrg') }
    }

    const studentId = lead ? lead.student_id : owned.studentId
    let studentPackageId: string | null = null
    if (input.giveCredits) {
      if (!studentId) return { error: await actionError('convertToEnroll') }
      if (!owned.packageId) return { error: await actionError('packageNotFound') }
      studentPackageId = await grantPackageOnCredit(org, access.userId, studentId, owned.packageId, input.amount)
      if (!studentPackageId) return { error: await actionError('createPackageRecordFailed') }
    }

    const { error } = await admin.from('payment_promises').insert({
      ...fields,
      organization_id: org,
      lead_id: lead?.id ?? null,
      student_id: studentId,
      branch_id: fields.branch_id ?? lead?.branch_id ?? null,
      student_package_id: studentPackageId,
      created_by: access.userId,
    })
    if (error) {
      if (studentPackageId) await admin.from('student_packages').delete().eq('id', studentPackageId)
      throw error
    }

    if (lead) {
      await addActivity(org, access.userId, lead.id, 'payment_promise', fields.note, { dueDate, amount: fields.amount })
      if (lead.status !== 'won' && lead.status !== 'payment_pending') {
        await changeStatus(org, access.userId, lead, 'payment_pending')
      }
    }
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in savePaymentPromise:', error)
    return { error: await actionError('savePromiseFailed') }
  }
}

export async function cancelPaymentPromise(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('payment_promises')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('organization_id', access.organizationId)
    .eq('status', 'pending')
    .select('id, student_package_id')
  if (error) {
    console.error('Error cancelling promise:', error)
    return { error: await actionError('savePromiseFailed') }
  }
  if (!data?.length) return { error: await actionError('promiseNotFound') }

  // Lessons given on credit are taken back only if none of them was used
  const studentPackageId = data[0].student_package_id
  if (studentPackageId) {
    const [{ count: used }, { count: paid }] = await Promise.all([
      admin.from('attendances').select('id', { count: 'exact', head: true }).eq('student_package_id', studentPackageId),
      admin.from('cash_transactions').select('id', { count: 'exact', head: true }).eq('student_package_id', studentPackageId),
    ])
    if (used === 0 && paid === 0) await admin.from('student_packages').delete().eq('id', studentPackageId)
  }
  return { success: true }
}

/**
 * Collects the promise of an enrolled student: sells the package (student package + cash income)
 * and marks the promise paid. A lead that isn't a student yet is collected by converting it.
 */
export async function collectPaymentPromise(id: string, input: { packageId: string; price: number; branchId: string }) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  if (!Number.isFinite(input.price) || input.price < 0) return { error: await actionError('invalidAmount') }

  try {
    const admin = createAdminClient()
    const { data: promise } = await admin
      .from('payment_promises')
      .select(
        'id, status, student_id, lead_id, student_package_id, leads(student_id), students(first_name, last_name), packages(name)'
      )
      .eq('id', id)
      .eq('organization_id', access.organizationId)
      .maybeSingle()
    if (!promise) return { error: await actionError('promiseNotFound') }
    if (promise.status !== 'pending') return { error: await actionError('promiseNotPending') }
    const studentId = promise.student_id ?? promise.leads?.student_id ?? null
    if (!studentId) return { error: await actionError('convertToEnroll') }

    // The lessons were already given: only the money is recorded now
    if (promise.student_package_id) {
      const owned = await ownIds(access.organizationId, { branchId: input.branchId })
      if (!owned.branchId) return { error: await actionError('invalidBranch') }
      // Claim the promise first so it can't be collected twice
      const { data: claimed } = await admin
        .from('payment_promises')
        .update({ status: 'paid', paid_at: new Date().toISOString() })
        .eq('id', id)
        .eq('organization_id', access.organizationId)
        .eq('status', 'pending')
        .select('id')
      if (!claimed?.length) return { error: await actionError('promiseNotPending') }
      const who = promise.students ? `${promise.students.first_name} ${promise.students.last_name}` : ''
      // Income + deposit settle the debt on the balance; lessons are worth what was paid
      const settled = await settlePackageDebt(admin, access.organizationId, access.userId, {
        studentPackageId: promise.student_package_id,
        amount: input.price,
        branchId: owned.branchId,
        description: [promise.packages?.name, who].filter(Boolean).join(' – '),
      })
      if ('error' in settled) {
        await admin.from('payment_promises').update({ status: 'pending', paid_at: null }).eq('id', id)
        return { error: await actionError(settled.error) }
      }
      return { success: true }
    }

    const sale = await purchasePackage({ studentId, packageId: input.packageId, price: input.price, branchId: input.branchId })
    if (sale.error || !sale.data) return { error: sale.error ?? (await actionError('createPackageRecordFailed')) }

    await admin
      .from('payment_promises')
      .update({ status: 'paid', paid_at: new Date().toISOString(), student_package_id: sale.data.id, student_id: studentId })
      .eq('id', id)
      .eq('organization_id', access.organizationId)
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in collectPaymentPromise:', error)
    return { error: await actionError('savePromiseFailed') }
  }
}

/** Payment promises of a student (student detail page), newest first. */
export async function getStudentPaymentPromises(studentId: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('payment_promises')
    .select('id, due_date, amount, note, status, paid_at, package_id, branch_id, student_package_id, packages(name, price)')
    .eq('student_id', studentId)
    .eq('organization_id', access.organizationId)
    .neq('status', 'cancelled')
    .order('due_date', { ascending: false })
    .limit(20)
  if (error) {
    console.error('Error fetching student promises:', error)
    return { error: await actionError('fetchLeadsFailed') }
  }
  return {
    data: (data ?? []).map((p) => ({
      id: p.id,
      dueDate: p.due_date,
      amount: p.amount ?? p.packages?.price ?? null,
      note: p.note,
      status: p.status,
      paidAt: p.paid_at,
      packageId: p.package_id,
      packageName: p.packages?.name ?? null,
      branchId: p.branch_id,
      onCredit: !!p.student_package_id,
    })),
  }
}

// ---------------------------------------------------------------------------------------------
// Convert / merge
// ---------------------------------------------------------------------------------------------

/** Students to merge a lead into (search by name, phone or e-mail). */
export async function searchStudentsForLead(query: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const q = sanitizeSearch(query)
  if (q.length < 2) return { data: [] }
  const digits = q.replace(/\D/g, '')
  const filters = [`first_name.ilike.%${q}%`, `last_name.ilike.%${q}%`, `email.ilike.%${q}%`]
  if (digits.length >= 4) filters.push(`phone_key.like.%${digits.slice(-10)}%`)
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('students')
    .select('id, first_name, last_name, phone, email')
    .eq('organization_id', access.organizationId)
    .is('deleted_at', null)
    .or(filters.join(','))
    .order('first_name')
    .limit(10)
  if (error) {
    console.error('Error searching students:', error)
    return { error: await actionError('fetchStudentsFailed') }
  }
  return { data: data ?? [] }
}

async function markWon(
  organizationId: string,
  userId: string,
  lead: { id: string; status: string },
  studentId: string,
  merged: boolean
) {
  const admin = createAdminClient()
  const now = new Date().toISOString()
  await changeStatus(organizationId, userId, lead, 'won', { student_id: studentId, converted_at: now })
  await addActivity(organizationId, userId, lead.id, 'converted', null, { studentId, merged })
  // The lead's open promises now belong to the student too
  await admin
    .from('payment_promises')
    .update({ student_id: studentId })
    .eq('lead_id', lead.id)
    .eq('organization_id', organizationId)
    .is('student_id', null)
  // Pre-registration fees the lead paid become the student's balance
  const { data: fees } = await admin
    .from('planned_class_entries')
    .select('cash_transaction_id, deposit_amount')
    .eq('organization_id', organizationId)
    .eq('lead_id', lead.id)
    .not('cash_transaction_id', 'is', null)
  for (const fee of fees ?? []) {
    if (!fee.cash_transaction_id || !(Number(fee.deposit_amount) > 0)) continue
    const { data: existing } = await admin
      .from('student_balance_entries')
      .select('id')
      .eq('cash_transaction_id', fee.cash_transaction_id)
      .limit(1)
    if (existing?.length) continue
    await admin.from('student_balance_entries').insert({
      organization_id: organizationId,
      student_id: studentId,
      kind: 'deposit',
      amount: Number(fee.deposit_amount),
      cash_transaction_id: fee.cash_transaction_id,
      note: 'Ön kayıt ücreti',
      created_by: userId,
    })
  }
  // Follow-ups are over: the person is a student now
  await admin
    .from('lead_reminders')
    .update({ done_at: now, done_by: userId })
    .eq('lead_id', lead.id)
    .eq('organization_id', organizationId)
    .is('done_at', null)
}

/** Links a lead to a student who already exists (same person) and closes it as enrolled. */
export async function mergeLeadWithStudent(leadId: string, studentId: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  try {
    const lead = await loadLead(access.organizationId, leadId)
    if (!lead) return { error: await actionError('leadNotFound') }
    if (lead.student_id) return { error: await actionError('leadAlreadyConverted') }
    const owned = await ownIds(access.organizationId, { studentId })
    if (!owned.studentId) return { error: await actionError('studentNotInOrg') }
    await markWon(access.organizationId, access.userId, lead, owned.studentId, true)
    return { success: true, data: { studentId: owned.studentId } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in mergeLeadWithStudent:', error)
    return { error: await actionError('convertLeadFailed') }
  }
}

export interface ConvertLeadInput {
  firstName: string
  lastName: string
  email?: string | null
  phone?: string | null
  /** Sell this package now (cash income) */
  packageId?: string | null
  price?: number | null
  branchId?: string | null
  /** Enrol in this course */
  courseId?: string | null
  /** The pending promise this sale settles */
  promiseId?: string | null
  /** Pay later: give the lessons now and expect `price` on this date (no cash income yet) */
  payLaterDate?: string | null
}

/**
 * Turns a lead into a student in one step: creates the student (or links the one with the same
 * e-mail / phone), optionally sells a package and enrols them in a course.
 */
export async function convertLead(leadId: string, input: ConvertLeadInput) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  const firstName = clean(input.firstName)
  const lastName = clean(input.lastName)
  if (!firstName || !lastName) return { error: await actionError('lastNameRequired') }
  if (clean(input.email) && !validEmail(input.email)) return { error: await actionError('invalidEmail') }
  if (input.packageId && (input.price == null || !Number.isFinite(input.price) || input.price < 0)) {
    return { error: await actionError('invalidAmount') }
  }

  const payLaterDate = input.packageId && input.payLaterDate ? validDate(input.payLaterDate) : null
  if (input.payLaterDate && !payLaterDate) return { error: await actionError('invalidDate') }

  try {
    const lead = await loadLead(org, leadId)
    if (!lead) return { error: await actionError('leadNotFound') }
    if (lead.student_id) return { error: await actionError('leadAlreadyConverted') }

    const email = validEmail(input.email)
    const phone = clean(input.phone, 30)

    // Same person already a student? Link instead of creating a second record.
    const duplicates = await findDuplicates(org, phone, email)
    let studentId = duplicates.students[0]?.id ?? null
    const merged = !!studentId
    if (!studentId) {
      const created = await createStudent({ firstName, lastName, email, phone: phone ?? undefined })
      if (created.error || !created.data) return { error: created.error ?? (await actionError('createStudentFailed')) }
      studentId = created.data.id
    }

    await markWon(org, access.userId, lead, studentId, merged)
    const admin = createAdminClient()
    await admin
      .from('leads')
      .update({ first_name: firstName, last_name: lastName, email, phone })
      .eq('id', leadId)
      .eq('organization_id', org)

    // The student exists now, so a failed sale or enrolment is reported but the conversion
    // stands (both can be done again from the student page).
    const warnings: string[] = []
    if (input.packageId && payLaterDate) {
      const owned = await ownIds(org, { packageId: input.packageId, branchId: input.branchId ?? lead.branch_id })
      const studentPackageId = owned.packageId
        ? await grantPackageOnCredit(org, access.userId, studentId, owned.packageId, input.price)
        : null
      if (!studentPackageId) {
        warnings.push(await actionError('createPackageRecordFailed'))
      } else {
        const debt = {
          due_date: payLaterDate,
          amount: input.price ?? null,
          package_id: owned.packageId,
          branch_id: owned.branchId,
          student_id: studentId,
          student_package_id: studentPackageId,
        }
        const { error } = input.promiseId
          ? await admin
              .from('payment_promises')
              .update(debt)
              .eq('id', input.promiseId)
              .eq('lead_id', leadId)
              .eq('organization_id', org)
              .eq('status', 'pending')
          : await admin
              .from('payment_promises')
              .insert({ ...debt, organization_id: org, lead_id: leadId, created_by: access.userId })
        if (error) {
          console.error('Error saving promise on conversion:', error)
          warnings.push(await actionError('savePromiseFailed'))
        }
      }
    } else if (input.packageId) {
      const sale = await purchasePackage({
        studentId,
        packageId: input.packageId,
        price: input.price ?? undefined,
        branchId: input.branchId ?? lead.branch_id ?? undefined,
      })
      if (sale.error || !sale.data) {
        warnings.push(sale.error ?? (await actionError('createPackageRecordFailed')))
      } else if (input.promiseId) {
        await admin
          .from('payment_promises')
          .update({ status: 'paid', paid_at: new Date().toISOString(), student_package_id: sale.data.id, student_id: studentId })
          .eq('id', input.promiseId)
          .eq('lead_id', leadId)
          .eq('organization_id', org)
          .eq('status', 'pending')
      }
    }
    if (input.courseId) {
      const owned = await ownIds(org, { courseIds: [input.courseId] })
      if (owned.courseIds.has(input.courseId)) {
        const enrol = await addStudentToCourse(input.courseId, studentId)
        if (enrol.error) warnings.push(enrol.error)
      }
    }

    return { success: true, data: { studentId, merged, warnings } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in convertLead:', error)
    return { error: await actionError('convertLeadFailed') }
  }
}

/** Open reminders due today or earlier, for the home page. Empty for instructors. */
export async function getDueLeadReminders(endOfTodayIso: string) {
  const res = await crmAccess()
  if ('error' in res) return { data: [] }
  const { access } = res
  const admin = createAdminClient()
  const { data } = await admin
    .from('lead_reminders')
    .select('id, lead_id, due_at, note, leads!inner(first_name, last_name, deleted_at)')
    .eq('organization_id', access.organizationId)
    .is('done_at', null)
    .is('leads.deleted_at', null)
    .lte('due_at', endOfTodayIso)
    .order('due_at')
    .limit(10)
  return {
    data: (data ?? []).map((r) => ({
      id: r.id,
      leadId: r.lead_id,
      dueAt: r.due_at,
      note: r.note,
      leadName: [r.leads.first_name, r.leads.last_name].filter(Boolean).join(' '),
    })),
  }
}

/** Open promises due up to `untilDate` (all when omitted), oldest first. Empty for instructors. */
export async function getOpenPaymentPromises(untilDate?: string) {
  const res = await crmAccess()
  if ('error' in res) return { data: [] }
  const { access } = res
  const admin = createAdminClient()
  let query = admin
    .from('payment_promises')
    .select(
      `id, lead_id, student_id, due_date, amount, note, package_id, branch_id, student_package_id, packages(name, price),
       leads(first_name, last_name, phone, student_id, deleted_at), students(first_name, last_name, phone, deleted_at)`
    )
    .eq('organization_id', access.organizationId)
    .eq('status', 'pending')
    .order('due_date')
    .limit(500)
  if (untilDate && validDate(untilDate)) query = query.lte('due_date', untilDate)
  const { data, error } = await query
  if (error) {
    console.error('Error fetching open promises:', error)
    return { error: await actionError('fetchLeadsFailed'), data: [] }
  }
  return {
    data: (data ?? [])
      .filter((p) => !p.students?.deleted_at && (p.students || !p.leads?.deleted_at))
      .map((p) => {
        const person = p.students ?? p.leads
        return {
          id: p.id,
          leadId: p.lead_id,
          studentId: p.student_id ?? p.leads?.student_id ?? null,
          name: person ? [person.first_name, person.last_name].filter(Boolean).join(' ') : '',
          phone: person?.phone ?? null,
          dueDate: p.due_date,
          amount: p.amount ?? p.packages?.price ?? null,
          packageId: p.package_id,
          packageName: p.packages?.name ?? null,
          branchId: p.branch_id,
          onCredit: !!p.student_package_id,
          note: p.note,
        }
      }),
  }
}

/** What the "add promise" form on the payment promises page needs; null without access. */
export async function getPromiseFormData() {
  const res = await crmAccess()
  if ('error' in res) return { data: null }
  const org = res.access.organizationId
  const admin = createAdminClient()
  const [options, { data: students }, { data: courses }] = await Promise.all([
    loadCrmOptions(org),
    admin
      .from('students')
      .select('id, first_name, last_name, phone, created_at, payment_cards(name), student_packages(remaining_credits, expire_date)')
      .eq('organization_id', org)
      .is('deleted_at', null)
      .eq('is_active', true)
      .order('first_name'),
    admin
      .from('courses')
      .select('id, name, branches!inner(organization_id), course_students(student_id)')
      .eq('branches.organization_id', org)
      .is('deleted_at', null)
      .order('name'),
  ])
  const today = new Date().toISOString().slice(0, 10)
  // Classes each student is in, for the class filter of the student picker
  const studentCourses = new Map<string, string[]>()
  for (const c of courses ?? [])
    for (const e of c.course_students ?? []) studentCourses.set(e.student_id, [...(studentCourses.get(e.student_id) ?? []), c.id])
  return {
    data: {
      options,
      courses: (courses ?? []).map((c) => ({ id: c.id, name: c.name })),
      students: (students ?? []).map((s) => ({
        courseIds: studentCourses.get(s.id) ?? [],
        id: s.id,
        name: `${s.first_name} ${s.last_name}`,
        phone: s.phone,
        createdAt: s.created_at,
        cardName: s.payment_cards?.name ?? null,
        // Lessons left over all packages: unexpired credits plus any debt
        credits: (s.student_packages ?? []).reduce(
          (sum, sp) =>
            sp.remaining_credits < 0 || !sp.expire_date || sp.expire_date.slice(0, 10) >= today
              ? sum + sp.remaining_credits
              : sum,
          0
        ),
      })),
    },
  }
}
