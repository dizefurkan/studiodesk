'use server'

import { unstable_rethrow } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { crmAccess } from '@/lib/crm/access'
import { actionError } from '@/lib/i18n/actionError'
import { sanitizeSearch } from '@/lib/utils/search'
import { logOperation } from '@/lib/actions/history.actions'
import type { Json, TablesUpdate } from '@/lib/types/database.types'
import {
  isEntryStatus,
  isPlannedClassStatus,
  type EntryStatus,
  type PlannedClassStatus,
} from '@/lib/crm/plannedClasses'

/**
 * Planned classes (Ön kayıt / deneme sınıfı): a class the studio plans to open on a date and the
 * people waiting for it (leads or students), each with where they stand (wants to enroll, paid
 * the pre-registration fee, maybe, waiting for another date, dropped out).
 * Same access as the CRM. Every query runs with the service role and is scoped to the organization.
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
const money = (v: number | null | undefined) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null
const personName = (p: { first_name: string | null; last_name: string | null } | null | undefined) =>
  p ? [p.first_name, p.last_name].filter(Boolean).join(' ') : ''
const emptyCounts = () => ({ confirmed: 0, deposit: 0, maybe: 0, other_date: 0, cancelled: 0, depositTotal: 0 })

async function loadOptions(organizationId: string) {
  const admin = createAdminClient()
  const [branches, danceTypes, courses, cards] = await Promise.all([
    admin.from('branches').select('id, name').eq('organization_id', organizationId).is('deleted_at', null).order('name'),
    admin.from('dance_types').select('id, name').eq('organization_id', organizationId).is('deleted_at', null).order('name'),
    admin
      .from('courses')
      .select('id, name, branch_id, dance_type_id, branches!inner(organization_id)')
      .eq('branches.organization_id', organizationId)
      .is('deleted_at', null)
      .order('name'),
    admin.from('payment_cards').select('id, name').eq('organization_id', organizationId).is('deleted_at', null).order('name'),
  ])
  return {
    cards: cards.data ?? [],
    branches: branches.data ?? [],
    danceTypes: danceTypes.data ?? [],
    courses: (courses.data ?? []).map((c) => ({ id: c.id, name: c.name, branchId: c.branch_id, danceTypeId: c.dance_type_id })),
  }
}

/** The card id if it is an active card of the organization, otherwise null. */
async function ownCardId(organizationId: string, cardId: string | null | undefined) {
  if (!cardId) return null
  const { data } = await createAdminClient()
    .from('payment_cards')
    .select('id')
    .eq('id', cardId)
    .eq('organization_id', organizationId)
    .is('deleted_at', null)
    .maybeSingle()
  return data?.id ?? null
}

/** Keeps only ids that belong to the organization (a foreign id is dropped, never trusted). */
async function ownRefs(
  organizationId: string,
  refs: { branchId?: string | null; danceTypeId?: string | null; courseId?: string | null }
) {
  const admin = createAdminClient()
  const [branch, danceType, course] = await Promise.all([
    refs.branchId
      ? admin
          .from('branches')
          .select('id')
          .eq('id', refs.branchId)
          .eq('organization_id', organizationId)
          .is('deleted_at', null)
          .maybeSingle()
      : null,
    refs.danceTypeId
      ? admin.from('dance_types').select('id').eq('id', refs.danceTypeId).eq('organization_id', organizationId).maybeSingle()
      : null,
    refs.courseId
      ? admin
          .from('courses')
          .select('id, branches!inner(organization_id)')
          .eq('id', refs.courseId)
          .eq('branches.organization_id', organizationId)
          .maybeSingle()
      : null,
  ])
  return {
    branchId: branch?.data?.id ?? null,
    danceTypeId: danceType?.data?.id ?? null,
    courseId: course?.data?.id ?? null,
  }
}

async function loadClass(organizationId: string, id: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('planned_classes')
    .select('id, name, status, branch_id, dance_type_id, deposit_amount, start_date')
    .eq('id', id)
    .eq('organization_id', organizationId)
    .is('deleted_at', null)
    .maybeSingle()
  return data
}

async function loadEntry(organizationId: string, id: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('planned_class_entries')
    .select(
      `id, planned_class_id, lead_id, student_id, status, deposit_amount, deposit_paid_at, cash_transaction_id,
       leads(first_name, last_name), students(first_name, last_name),
       planned_classes!inner(id, name, branch_id, deleted_at)`
    )
    .eq('id', id)
    .eq('organization_id', organizationId)
    .is('planned_classes.deleted_at', null)
    .maybeSingle()
  return data
}

/** Records the change on the lead's CRM timeline (students have no timeline). */
async function leadActivity(
  organizationId: string,
  userId: string,
  leadId: string | null,
  data: { className: string; status?: EntryStatus; deposit?: number | null; removed?: boolean; movedFrom?: string }
) {
  if (!leadId) return
  const admin = createAdminClient()
  const { error } = await admin.from('lead_activities').insert({
    organization_id: organizationId,
    lead_id: leadId,
    type: 'planned_class',
    data: data as Json,
    created_by: userId,
  })
  if (error) console.error('Error adding planned class activity:', error)
}

// ---------------------------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------------------------

/** Planned classes with how many people stand where, plus form options. */
export async function getPlannedClasses() {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const org = res.access.organizationId

  try {
    const admin = createAdminClient()
    const [classes, entries, options] = await Promise.all([
      admin
        .from('planned_classes')
        .select(
          `id, name, start_date, schedule_note, capacity, deposit_amount, status, notes, branch_id, dance_type_id, course_id,
           created_at, branches(name), dance_types(name), courses(name)`
        )
        .eq('organization_id', org)
        .is('deleted_at', null)
        .order('start_date', { ascending: true, nullsFirst: false }),
      admin.from('planned_class_entries').select('planned_class_id, status, deposit_amount').eq('organization_id', org),
      loadOptions(org),
    ])
    if (classes.error) throw classes.error
    if (entries.error) throw entries.error

    const counts = new Map<string, ReturnType<typeof emptyCounts>>()
    for (const e of entries.data ?? []) {
      const c = counts.get(e.planned_class_id) ?? emptyCounts()
      if (isEntryStatus(e.status)) c[e.status] += 1
      c.depositTotal += Number(e.deposit_amount ?? 0)
      counts.set(e.planned_class_id, c)
    }

    return {
      data: {
        classes: (classes.data ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          startDate: c.start_date,
          scheduleNote: c.schedule_note,
          capacity: c.capacity,
          depositAmount: c.deposit_amount === null ? null : Number(c.deposit_amount),
          status: (isPlannedClassStatus(c.status) ? c.status : 'planned') as PlannedClassStatus,
          notes: c.notes,
          branchId: c.branch_id,
          branchName: c.branches?.name ?? null,
          danceTypeId: c.dance_type_id,
          danceTypeName: c.dance_types?.name ?? null,
          courseId: c.course_id,
          courseName: c.courses?.name ?? null,
          counts: counts.get(c.id) ?? emptyCounts(),
        })),
        options,
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getPlannedClasses:', error)
    return { error: await actionError('fetchPlannedClassesFailed') }
  }
}

/** One planned class with everyone on its list. */
export async function getPlannedClass(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const org = res.access.organizationId

  try {
    const admin = createAdminClient()
    const [cls, entries, others, options] = await Promise.all([
      admin
        .from('planned_classes')
        .select(
          `id, name, start_date, schedule_note, capacity, deposit_amount, status, notes, branch_id, dance_type_id, course_id,
           branches(name), dance_types(name), courses(name)`
        )
        .eq('id', id)
        .eq('organization_id', org)
        .is('deleted_at', null)
        .maybeSingle(),
      admin
        .from('planned_class_entries')
        .select(
          `id, lead_id, student_id, status, status_changed_at, preferred_note, deposit_amount, deposit_paid_at,
           cash_transaction_id, note, created_at, payment_card_id, payment_cards(id, name),
           leads(id, first_name, last_name, phone, status, student_id, deleted_at),
           students(id, first_name, last_name, phone, payment_cards(id, name))`
        )
        .eq('planned_class_id', id)
        .eq('organization_id', org)
        .order('created_at'),
      // Other open classes people can be moved to
      admin
        .from('planned_classes')
        .select('id, name, start_date')
        .eq('organization_id', org)
        .eq('status', 'planned')
        .neq('id', id)
        .is('deleted_at', null)
        .order('start_date', { ascending: true, nullsFirst: false }),
      loadOptions(org),
    ])
    if (cls.error) throw cls.error
    if (!cls.data) return { error: await actionError('plannedClassNotFound') }
    if (entries.error) throw entries.error

    const c = cls.data
    return {
      data: {
        plannedClass: {
          id: c.id,
          name: c.name,
          startDate: c.start_date,
          scheduleNote: c.schedule_note,
          capacity: c.capacity,
          depositAmount: c.deposit_amount === null ? null : Number(c.deposit_amount),
          status: (isPlannedClassStatus(c.status) ? c.status : 'planned') as PlannedClassStatus,
          notes: c.notes,
          branchId: c.branch_id,
          branchName: c.branches?.name ?? null,
          danceTypeId: c.dance_type_id,
          danceTypeName: c.dance_types?.name ?? null,
          courseId: c.course_id,
          courseName: c.courses?.name ?? null,
        },
        entries: (entries.data ?? [])
          .filter((e) => !e.leads?.deleted_at)
          .map((e) => {
            const person = e.students ?? e.leads
            // A student's own card wins over what was marked on the list
            const studentCard = e.students?.payment_cards ?? null
            const card = studentCard ?? e.payment_cards
            return {
              cardId: card?.id ?? null,
              cardName: card?.name ?? null,
              cardFromStudent: !!studentCard,
              id: e.id,
              leadId: e.lead_id,
              studentId: e.student_id ?? e.leads?.student_id ?? null,
              isStudent: !!e.student_id,
              leadStatus: e.leads?.status ?? null,
              name: personName(person),
              phone: person?.phone ?? null,
              status: (isEntryStatus(e.status) ? e.status : 'confirmed') as EntryStatus,
              statusChangedAt: e.status_changed_at,
              preferredNote: e.preferred_note,
              depositAmount: e.deposit_amount === null ? null : Number(e.deposit_amount),
              depositPaidAt: e.deposit_paid_at,
              inCashRegister: !!e.cash_transaction_id,
              note: e.note,
              createdAt: e.created_at,
            }
          }),
        otherClasses: others.data ?? [],
        options,
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getPlannedClass:', error)
    return { error: await actionError('fetchPlannedClassesFailed') }
  }
}

/** Leads and students matching a name or phone, for adding someone to a class. */
export async function searchPeopleForPlannedClass(query: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const org = res.access.organizationId
  const q = sanitizeSearch(query)
  if (q.length < 2) return { data: [] }
  const digits = q.replace(/\D/g, '')
  const filters = [`first_name.ilike.%${q}%`, `last_name.ilike.%${q}%`]
  if (digits.length >= 4) filters.push(`phone_key.like.%${digits.slice(-10)}%`)

  try {
    const admin = createAdminClient()
    const [leads, students] = await Promise.all([
      admin
        .from('leads')
        .select('id, first_name, last_name, phone, status, student_id')
        .eq('organization_id', org)
        .is('deleted_at', null)
        .or(filters.join(','))
        .order('created_at', { ascending: false })
        .limit(10),
      admin
        .from('students')
        .select('id, first_name, last_name, phone, payment_card_id')
        .eq('organization_id', org)
        .is('deleted_at', null)
        .or(filters.join(','))
        .order('first_name')
        .limit(10),
    ])
    if (leads.error) throw leads.error
    if (students.error) throw students.error
    // A lead that already became a student shows up once, as the student
    const studentIds = new Set((students.data ?? []).map((s) => s.id))
    return {
      data: [
        ...(students.data ?? []).map((s) => ({
          kind: 'student' as const,
          id: s.id,
          name: personName(s),
          phone: s.phone,
          cardId: s.payment_card_id,
        })),
        ...(leads.data ?? [])
          .filter((l) => !l.student_id || !studentIds.has(l.student_id))
          .map((l) => ({ kind: 'lead' as const, id: l.id, name: personName(l), phone: l.phone, cardId: null as string | null })),
      ],
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in searchPeopleForPlannedClass:', error)
    return { error: await actionError('fetchPlannedClassesFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------------------------

export type PlannedClassInput = {
  name: string
  startDate?: string | null
  scheduleNote?: string | null
  capacity?: number | null
  depositAmount?: number | null
  branchId?: string | null
  danceTypeId?: string | null
  notes?: string | null
}

export async function savePlannedClass(input: PlannedClassInput, id?: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res

  try {
    const name = clean(input.name, 120)
    if (!name) return { error: await actionError('invalidPlannedClassName') }
    const refs = await ownRefs(access.organizationId, { branchId: input.branchId, danceTypeId: input.danceTypeId })
    const capacity =
      typeof input.capacity === 'number' && Number.isInteger(input.capacity) && input.capacity > 0 ? input.capacity : null
    const fields = {
      name,
      start_date: validDate(input.startDate),
      schedule_note: clean(input.scheduleNote, 200),
      capacity,
      deposit_amount: money(input.depositAmount),
      branch_id: refs.branchId,
      dance_type_id: refs.danceTypeId,
      notes: cleanText(input.notes),
    }

    const admin = createAdminClient()
    if (id) {
      const existing = await loadClass(access.organizationId, id)
      if (!existing) return { error: await actionError('plannedClassNotFound') }
      const { error } = await admin.from('planned_classes').update(fields).eq('id', id).eq('organization_id', access.organizationId)
      if (error) throw error
      return { data: { id } }
    }
    const { data, error } = await admin
      .from('planned_classes')
      .insert({ ...fields, organization_id: access.organizationId, created_by: access.userId })
      .select('id')
      .single()
    if (error) throw error
    return { data }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in savePlannedClass:', error)
    return { error: await actionError('savePlannedClassFailed') }
  }
}

/** planned ↔ opened (linked to the real course) ↔ cancelled */
export async function setPlannedClassStatus(id: string, status: string, courseId?: string | null) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  if (!isPlannedClassStatus(status)) return { error: await actionError('invalidInput') }

  try {
    const cls = await loadClass(access.organizationId, id)
    if (!cls) return { error: await actionError('plannedClassNotFound') }
    const update: TablesUpdate<'planned_classes'> = { status }
    if (status === 'opened') {
      const refs = await ownRefs(access.organizationId, { courseId })
      update.course_id = refs.courseId
    }
    const admin = createAdminClient()
    const { error } = await admin.from('planned_classes').update(update).eq('id', id).eq('organization_id', access.organizationId)
    if (error) throw error
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in setPlannedClassStatus:', error)
    return { error: await actionError('savePlannedClassFailed') }
  }
}

/** Soft delete. Pre-registration fees stay in the cash register. */
export async function deletePlannedClass(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  try {
    const cls = await loadClass(access.organizationId, id)
    if (!cls) return { error: await actionError('plannedClassNotFound') }
    const admin = createAdminClient()
    const { error } = await admin
      .from('planned_classes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', access.organizationId)
    if (error) throw error
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in deletePlannedClass:', error)
    return { error: await actionError('deletePlannedClassFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// People on the list
// ---------------------------------------------------------------------------------------------

export type PlannedClassPerson =
  | { kind: 'lead'; id: string }
  | { kind: 'student'; id: string }
  | { kind: 'new'; firstName: string; lastName?: string | null; phone?: string | null }

export type EntryInput = {
  status: string
  preferredNote?: string | null
  note?: string | null
  /** Payment card (Multisport, Benefit, …); null = none */
  paymentCardId?: string | null
}

/** Adds a lead, a student, or a new lead (created in the CRM) to the class list. */
export async function addPlannedClassEntry(classId: string, person: PlannedClassPerson, input: EntryInput) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  // A fee is taken with recordPlannedClassDeposit, so a new entry can't start as "deposit"
  const status: EntryStatus = isEntryStatus(input.status) && input.status !== 'deposit' ? input.status : 'confirmed'

  try {
    const cls = await loadClass(org, classId)
    if (!cls) return { error: await actionError('plannedClassNotFound') }
    const admin = createAdminClient()

    let leadId: string | null = null
    let studentId: string | null = null
    let leadStatus: string | null = null
    if (person.kind === 'new') {
      const firstName = clean(person.firstName)
      if (!firstName) return { error: await actionError('invalidLeadName') }
      const { data, error } = await admin
        .from('leads')
        .insert({
          organization_id: org,
          first_name: firstName,
          last_name: clean(person.lastName),
          phone: clean(person.phone, 30),
          source: 'other',
          status: 'interested',
          branch_id: cls.branch_id,
          interested_dance_type_id: cls.dance_type_id,
          created_by: access.userId,
        })
        .select('id')
        .single()
      if (error) throw error
      leadId = data.id
    } else if (person.kind === 'lead') {
      const { data } = await admin
        .from('leads')
        .select('id, status')
        .eq('id', person.id)
        .eq('organization_id', org)
        .is('deleted_at', null)
        .maybeSingle()
      if (!data) return { error: await actionError('leadNotFound') }
      leadId = data.id
      leadStatus = data.status
    } else {
      const { data } = await admin
        .from('students')
        .select('id')
        .eq('id', person.id)
        .eq('organization_id', org)
        .is('deleted_at', null)
        .maybeSingle()
      if (!data) return { error: await actionError('studentNotFound') }
      studentId = data.id
    }

    const { data, error } = await admin
      .from('planned_class_entries')
      .insert({
        organization_id: org,
        planned_class_id: cls.id,
        lead_id: leadId,
        student_id: studentId,
        status,
        preferred_note: status === 'other_date' ? clean(input.preferredNote, 200) : null,
        note: clean(input.note, 500),
        payment_card_id: await ownCardId(org, input.paymentCardId),
        created_by: access.userId,
      })
      .select('id')
      .single()
    if (error) {
      if (error.code === '23505') return { error: await actionError('alreadyInPlannedClass') }
      throw error
    }

    // An early-stage lead who wants this class is at least "interested"
    if (leadId && leadStatus && ['new', 'contacted'].includes(leadStatus) && status !== 'cancelled') {
      const { error: statusError } = await admin
        .from('leads')
        .update({ status: 'interested', status_changed_at: new Date().toISOString(), lost_reason: null })
        .eq('id', leadId)
        .eq('organization_id', org)
      if (!statusError) {
        await admin.from('lead_activities').insert({
          organization_id: org,
          lead_id: leadId,
          type: 'status_change',
          data: { from: leadStatus, to: 'interested', lostReason: null },
          created_by: access.userId,
        })
      }
    }
    await leadActivity(org, access.userId, leadId, { className: cls.name, status })
    return { data }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in addPlannedClassEntry:', error)
    return { error: await actionError('savePlannedClassEntryFailed') }
  }
}

/** Status, "waiting for" note and free note of one person on the list. */
export async function updatePlannedClassEntry(id: string, input: EntryInput) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  if (!isEntryStatus(input.status)) return { error: await actionError('invalidInput') }

  try {
    const entry = await loadEntry(org, id)
    if (!entry) return { error: await actionError('plannedClassEntryNotFound') }
    // "deposit" is set by recording the fee
    if (input.status === 'deposit' && entry.deposit_amount === null) return { error: await actionError('recordDepositFirst') }

    const update: TablesUpdate<'planned_class_entries'> = {
      preferred_note: input.status === 'other_date' ? clean(input.preferredNote, 200) : null,
      note: clean(input.note, 500),
    }
    // Quick status changes don't send the card, so leave it as it is then
    if (input.paymentCardId !== undefined) update.payment_card_id = await ownCardId(org, input.paymentCardId)
    if (entry.status !== input.status) {
      update.status = input.status
      update.status_changed_at = new Date().toISOString()
    }
    const admin = createAdminClient()
    const { error } = await admin.from('planned_class_entries').update(update).eq('id', id).eq('organization_id', org)
    if (error) throw error
    if (entry.status !== input.status) {
      await leadActivity(org, access.userId, entry.lead_id, { className: entry.planned_classes.name, status: input.status })
    }
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in updatePlannedClassEntry:', error)
    return { error: await actionError('savePlannedClassEntryFailed') }
  }
}

/** Same status for several people at once ("deposit" is only set by recording a fee). */
export async function bulkSetPlannedClassEntryStatus(ids: string[], status: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  if (!isEntryStatus(status) || status === 'deposit') return { error: await actionError('invalidInput') }
  if (ids.length === 0 || ids.length > 500) return { error: await actionError('invalidInput') }

  try {
    const admin = createAdminClient()
    const { data: entries, error: readError } = await admin
      .from('planned_class_entries')
      .select('id, lead_id, status, planned_classes!inner(name, deleted_at)')
      .in('id', ids)
      .eq('organization_id', org)
      .is('planned_classes.deleted_at', null)
    if (readError) throw readError
    const changing = (entries ?? []).filter((e) => e.status !== status)
    if (changing.length === 0) return { data: { updated: 0 } }
    const update: TablesUpdate<'planned_class_entries'> = { status, status_changed_at: new Date().toISOString() }
    if (status !== 'other_date') update.preferred_note = null
    const { error } = await admin
      .from('planned_class_entries')
      .update(update)
      .in(
        'id',
        changing.map((e) => e.id)
      )
      .eq('organization_id', org)
    if (error) throw error
    for (const e of changing) {
      await leadActivity(org, access.userId, e.lead_id, { className: e.planned_classes.name, status })
    }
    return { data: { updated: changing.length } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in bulkSetPlannedClassEntryStatus:', error)
    return { error: await actionError('savePlannedClassEntryFailed') }
  }
}

/** Takes someone off the list. A paid fee stays in the cash register. */
export async function removePlannedClassEntry(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  try {
    const entry = await loadEntry(org, id)
    if (!entry) return { error: await actionError('plannedClassEntryNotFound') }
    const admin = createAdminClient()
    const { error } = await admin.from('planned_class_entries').delete().eq('id', id).eq('organization_id', org)
    if (error) throw error
    await leadActivity(org, access.userId, entry.lead_id, { className: entry.planned_classes.name, removed: true })
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in removePlannedClassEntry:', error)
    return { error: await actionError('savePlannedClassEntryFailed') }
  }
}

/**
 * Records the pre-registration fee: an income in the cash register (category
 * "pre_registration") and the person moves to "deposit". A card holder can be marked here
 * too; without an amount only the card is saved and nothing goes to the cash register.
 */
export async function recordPlannedClassDeposit(
  id: string,
  input: { amount: number; branchId?: string | null; paymentCardId?: string | null }
) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  const amount = money(input.amount)
  if (amount === null || (amount <= 0 && !input.paymentCardId)) return { error: await actionError('invalidAmount') }

  try {
    const entry = await loadEntry(org, id)
    if (!entry) return { error: await actionError('plannedClassEntryNotFound') }
    if (entry.deposit_amount !== null) return { error: await actionError('depositAlreadyRecorded') }
    const cardId = await ownCardId(org, input.paymentCardId)
    if (input.paymentCardId && !cardId) return { error: await actionError('paymentCardNotFound') }
    if (amount === 0) {
      const { error } = await createAdminClient()
        .from('planned_class_entries')
        .update({ payment_card_id: cardId })
        .eq('id', id)
        .eq('organization_id', org)
      if (error) throw error
      return { success: true }
    }
    const refs = await ownRefs(org, { branchId: entry.planned_classes.branch_id ?? input.branchId })
    if (!refs.branchId) return { error: await actionError('invalidBranch') }

    const person = personName(entry.students ?? entry.leads)
    const admin = createAdminClient()
    const { data: cash, error: cashError } = await admin
      .from('cash_transactions')
      .insert({
        branch_id: refs.branchId,
        type: 'income',
        amount,
        category: 'pre_registration',
        description: `${person} · ${entry.planned_classes.name}`.slice(0, 255),
      })
      .select('id')
      .single()
    if (cashError) throw cashError

    const now = new Date().toISOString()
    const { error } = await admin
      .from('planned_class_entries')
      .update({
        status: 'deposit',
        status_changed_at: now,
        preferred_note: null,
        deposit_amount: amount,
        deposit_paid_at: now,
        cash_transaction_id: cash.id,
        ...(cardId ? { payment_card_id: cardId } : {}),
      })
      .eq('id', id)
      .eq('organization_id', org)
    if (error) {
      // Keep the cash register and the list in step
      await admin.from('cash_transactions').delete().eq('id', cash.id)
      throw error
    }
    // A student's fee goes to their balance (a lead's when they become a student)
    if (entry.student_id) {
      const { error: balanceError } = await admin.from('student_balance_entries').insert({
        organization_id: org,
        student_id: entry.student_id,
        kind: 'deposit',
        amount,
        cash_transaction_id: cash.id,
        note: `Ön kayıt: ${entry.planned_classes.name}`.slice(0, 500),
        created_by: access.userId,
      })
      if (balanceError) console.error('Error adding pre-registration deposit to balance:', balanceError)
    }
    void logOperation(
      'CREATE',
      'cash_register',
      cash.id,
      { after: { type: 'income', amount, category: 'pre_registration', branchId: refs.branchId } },
      org
    )
    await leadActivity(org, access.userId, entry.lead_id, {
      className: entry.planned_classes.name,
      status: 'deposit',
      deposit: amount,
    })
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in recordPlannedClassDeposit:', error)
    return { error: await actionError('recordDepositFailed') }
  }
}

/** Undoes a fee recorded by mistake: removes its cash register entry; the person goes back to "confirmed". */
export async function undoPlannedClassDeposit(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  try {
    const entry = await loadEntry(org, id)
    if (!entry) return { error: await actionError('plannedClassEntryNotFound') }
    const admin = createAdminClient()
    if (entry.cash_transaction_id) {
      // Scoped to the organization through the branch
      const { data: cash } = await admin
        .from('cash_transactions')
        .select('id, amount, branches!inner(organization_id)')
        .eq('id', entry.cash_transaction_id)
        .eq('branches.organization_id', org)
        .maybeSingle()
      if (cash) {
        const { error: delError } = await admin.from('cash_transactions').delete().eq('id', cash.id)
        if (delError) throw delError
        void logOperation('DELETE', 'cash_register', cash.id, { before: { amount: cash.amount, category: 'pre_registration' } }, org)
      }
    }
    const { error } = await admin
      .from('planned_class_entries')
      .update({
        status: 'confirmed',
        status_changed_at: new Date().toISOString(),
        deposit_amount: null,
        deposit_paid_at: null,
        cash_transaction_id: null,
      })
      .eq('id', id)
      .eq('organization_id', org)
    if (error) throw error
    await leadActivity(org, access.userId, entry.lead_id, { className: entry.planned_classes.name, status: 'confirmed' })
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in undoPlannedClassDeposit:', error)
    return { error: await actionError('recordDepositFailed') }
  }
}

/**
 * Moves people to another planned class ("waiting for another date" → that date's class).
 * A paid fee moves with them. People already on the target list are skipped.
 */
export async function movePlannedClassEntries(ids: string[], targetClassId: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  if (ids.length === 0 || ids.length > 500) return { error: await actionError('invalidInput') }

  try {
    const target = await loadClass(org, targetClassId)
    if (!target) return { error: await actionError('plannedClassNotFound') }
    const admin = createAdminClient()
    const [{ data: entries, error: readError }, { data: existing }] = await Promise.all([
      admin
        .from('planned_class_entries')
        .select('id, lead_id, student_id, deposit_amount, planned_class_id, planned_classes!inner(name, deleted_at)')
        .in('id', ids)
        .eq('organization_id', org)
        .is('planned_classes.deleted_at', null),
      admin.from('planned_class_entries').select('lead_id, student_id').eq('planned_class_id', target.id).eq('organization_id', org),
    ])
    if (readError) throw readError
    const onTarget = new Set((existing ?? []).map((e) => e.lead_id ?? e.student_id))

    let moved = 0
    let skipped = 0
    for (const e of entries ?? []) {
      if (e.planned_class_id === target.id || onTarget.has(e.lead_id ?? e.student_id)) {
        skipped += 1
        continue
      }
      const status: EntryStatus = e.deposit_amount !== null ? 'deposit' : 'confirmed'
      const { error } = await admin
        .from('planned_class_entries')
        .update({ planned_class_id: target.id, status, status_changed_at: new Date().toISOString(), preferred_note: null })
        .eq('id', e.id)
        .eq('organization_id', org)
      if (error) {
        console.error('Error moving planned class entry:', error)
        skipped += 1
        continue
      }
      moved += 1
      await leadActivity(org, access.userId, e.lead_id, { className: target.name, status, movedFrom: e.planned_classes.name })
    }
    return { data: { moved, skipped } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in movePlannedClassEntries:', error)
    return { error: await actionError('savePlannedClassEntryFailed') }
  }
}
