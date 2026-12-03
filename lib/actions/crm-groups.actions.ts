'use server'

import { unstable_rethrow } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { actionError } from '@/lib/i18n/actionError'
import { crmAccess } from '@/lib/crm/access'
import { isLeadSource, isLeadStatus, isLostReason, phoneKey } from '@/lib/crm/constants'
import type { Json } from '@/lib/types/database.types'

/**
 * CRM groups (free labels such as "Weekend waiting list"), bulk changes on many leads and the
 * import of a pasted list. Every query is scoped to the organization: the service role skips RLS.
 */

const MAX_GROUP_NAME = 60
const cleanName = (v: string) => v.replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------------------------

export async function getLeadGroups() {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error, data: [] }
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('lead_groups')
    .select('id, name, lead_group_members(leads(deleted_at, status))')
    .eq('organization_id', res.access.organizationId)
    .order('name')
  if (error) {
    console.error('Error fetching lead groups:', error)
    return { error: await actionError('fetchLeadsFailed'), data: [] }
  }
  return {
    data: (data ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      leadCount: (g.lead_group_members ?? []).filter((m) => m.leads && !m.leads.deleted_at).length,
    })),
  }
}

export async function createLeadGroup(rawName: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const name = cleanName(rawName)
  if (!name || name.length > MAX_GROUP_NAME) return { error: await actionError('invalidGroupName') }
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('lead_groups')
    .insert({ organization_id: res.access.organizationId, name, created_by: res.access.userId })
    .select('id, name')
    .single()
  if (error) {
    if (error.code === '23505') return { error: await actionError('groupExists') }
    console.error('Error creating lead group:', error)
    return { error: await actionError('saveGroupFailed') }
  }
  return { data }
}

export async function renameLeadGroup(id: string, rawName: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const name = cleanName(rawName)
  if (!name || name.length > MAX_GROUP_NAME) return { error: await actionError('invalidGroupName') }
  const admin = createAdminClient()
  const { error } = await admin.from('lead_groups').update({ name }).eq('id', id).eq('organization_id', res.access.organizationId)
  if (error) {
    if (error.code === '23505') return { error: await actionError('groupExists') }
    console.error('Error renaming lead group:', error)
    return { error: await actionError('saveGroupFailed') }
  }
  return { success: true }
}

export async function deleteLeadGroup(id: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const admin = createAdminClient()
  const { error } = await admin.from('lead_groups').delete().eq('id', id).eq('organization_id', res.access.organizationId)
  if (error) {
    console.error('Error deleting lead group:', error)
    return { error: await actionError('saveGroupFailed') }
  }
  return { success: true }
}

/** Lead ids that belong to the organization (and aren't deleted). */
async function ownLeadIds(organizationId: string, ids: string[]) {
  const unique = [...new Set(ids)].slice(0, 1000)
  if (unique.length === 0) return []
  const admin = createAdminClient()
  const { data } = await admin
    .from('leads')
    .select('id, status, student_id')
    .eq('organization_id', organizationId)
    .is('deleted_at', null)
    .in('id', unique)
  return data ?? []
}

async function ownGroupIds(organizationId: string, ids: string[]) {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return []
  const admin = createAdminClient()
  const { data } = await admin.from('lead_groups').select('id').eq('organization_id', organizationId).in('id', unique)
  return (data ?? []).map((g) => g.id)
}

/** Replaces the groups of one lead. */
export async function setLeadGroups(leadId: string, groupIds: string[]) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const org = res.access.organizationId
  try {
    const [lead] = await ownLeadIds(org, [leadId])
    if (!lead) return { error: await actionError('leadNotFound') }
    const groups = await ownGroupIds(org, groupIds)
    const admin = createAdminClient()
    const { error: delError } = await admin.from('lead_group_members').delete().eq('lead_id', leadId)
    if (delError) throw delError
    if (groups.length > 0) {
      const { error } = await admin.from('lead_group_members').insert(groups.map((group_id) => ({ lead_id: leadId, group_id })))
      if (error) throw error
    }
    return { success: true }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in setLeadGroups:', error)
    return { error: await actionError('saveGroupFailed') }
  }
}

/** Adds many leads to a group (bulk action); leads already in it are left as they are. */
export async function addLeadsToGroup(leadIds: string[], groupId: string) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const org = res.access.organizationId
  try {
    const [group] = await ownGroupIds(org, [groupId])
    if (!group) return { error: await actionError('groupNotFound') }
    const leads = await ownLeadIds(org, leadIds)
    if (leads.length === 0) return { data: { count: 0 } }
    const admin = createAdminClient()
    const { error } = await admin
      .from('lead_group_members')
      .upsert(
        leads.map((l) => ({ lead_id: l.id, group_id: group })),
        { onConflict: 'lead_id,group_id', ignoreDuplicates: true }
      )
    if (error) throw error
    return { data: { count: leads.length } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in addLeadsToGroup:', error)
    return { error: await actionError('saveGroupFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Bulk status
// ---------------------------------------------------------------------------------------------

/**
 * Sets the status of many leads. "Enrolled" can't be set this way (it needs a student record);
 * leads that are already enrolled keep their status.
 */
export async function bulkSetLeadStatus(leadIds: string[], status: string, options: { lostReason?: string | null } = {}) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  if (!isLeadStatus(status) || status === 'won') return { error: await actionError('invalidInput') }
  if (status === 'lost' && !isLostReason(options.lostReason)) return { error: await actionError('lostReasonRequired') }

  try {
    const leads = (await ownLeadIds(access.organizationId, leadIds)).filter((l) => l.status !== status && l.status !== 'won')
    if (leads.length === 0) return { data: { count: 0 } }
    const ids = leads.map((l) => l.id)
    const now = new Date().toISOString()
    const admin = createAdminClient()
    const { error } = await admin
      .from('leads')
      .update({
        status,
        status_changed_at: now,
        lost_reason: status === 'lost' ? (options.lostReason ?? null) : null,
      })
      .in('id', ids)
      .eq('organization_id', access.organizationId)
    if (error) throw error

    await admin.from('lead_activities').insert(
      leads.map((l) => ({
        organization_id: access.organizationId,
        lead_id: l.id,
        type: 'status_change',
        data: { from: l.status, to: status, lostReason: status === 'lost' ? options.lostReason : null } as Json,
        created_by: access.userId,
      }))
    )
    if (status === 'lost') {
      await admin
        .from('lead_reminders')
        .update({ done_at: now, done_by: access.userId })
        .in('lead_id', ids)
        .eq('organization_id', access.organizationId)
        .is('done_at', null)
      await admin
        .from('payment_promises')
        .update({ status: 'cancelled' })
        .in('lead_id', ids)
        .eq('organization_id', access.organizationId)
        .eq('status', 'pending')
    }
    return { data: { count: leads.length } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in bulkSetLeadStatus:', error)
    return { error: await actionError('saveLeadFailed') }
  }
}

/** Deletes many leads (soft delete); their pending payment promises are cancelled. */
export async function bulkDeleteLeads(leadIds: string[]) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  try {
    const ids = (await ownLeadIds(access.organizationId, leadIds)).map((l) => l.id)
    if (ids.length === 0) return { data: { count: 0 } }
    const admin = createAdminClient()
    const { error } = await admin
      .from('leads')
      .update({ deleted_at: new Date().toISOString(), deleted_by: access.userId })
      .in('id', ids)
      .eq('organization_id', access.organizationId)
    if (error) throw error
    await admin
      .from('payment_promises')
      .update({ status: 'cancelled' })
      .in('lead_id', ids)
      .eq('organization_id', access.organizationId)
      .eq('status', 'pending')
    return { data: { count: ids.length } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in bulkDeleteLeads:', error)
    return { error: await actionError('deleteLeadFailed') }
  }
}

// ---------------------------------------------------------------------------------------------
// Import (a list pasted from the phone's notes, or a CSV)
// ---------------------------------------------------------------------------------------------

export interface ImportLeadRow {
  firstName: string
  lastName?: string | null
  phone?: string | null
  email?: string | null
  instagram?: string | null
  source?: string | null
  notes?: string | null
}

/** Phone keys among the rows that already belong to a lead or a student (for the preview). */
export async function findExistingPhones(phones: string[]) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error, data: [] }
  const keys = [...new Set(phones.map(phoneKey).filter((k): k is string => !!k && k.length >= 7))].slice(0, 2000)
  if (keys.length === 0) return { data: [] }
  const admin = createAdminClient()
  const [leads, students] = await Promise.all([
    admin.from('leads').select('phone_key').eq('organization_id', res.access.organizationId).is('deleted_at', null).in('phone_key', keys),
    admin.from('students').select('phone_key').eq('organization_id', res.access.organizationId).is('deleted_at', null).in('phone_key', keys),
  ])
  const found = new Set([...(leads.data ?? []), ...(students.data ?? [])].map((r) => r.phone_key).filter(Boolean) as string[])
  return { data: [...found] }
}

/**
 * Saves many leads at once. Rows whose phone is already on a lead or student are skipped when
 * `skipExisting` is on; the same phone twice in the list is saved once.
 */
export async function importLeads(
  rows: ImportLeadRow[],
  options: { source: string; branchId?: string | null; groupId?: string | null; skipExisting?: boolean }
) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const { access } = res
  const org = access.organizationId
  if (rows.length === 0) return { error: await actionError('invalidInput') }
  if (rows.length > 1000) return { error: await actionError('importTooMany') }

  try {
    const admin = createAdminClient()
    let branchId: string | null = null
    if (options.branchId) {
      const { data } = await admin.from('branches').select('id').eq('id', options.branchId).eq('organization_id', org).is('deleted_at', null).maybeSingle()
      branchId = data?.id ?? null
    }
    const [groupId] = options.groupId ? await ownGroupIds(org, [options.groupId]) : []

    const existing = new Set<string>()
    if (options.skipExisting !== false) {
      const found = await findExistingPhones(rows.map((r) => r.phone ?? ''))
      for (const k of found.data ?? []) existing.add(k)
    }

    const clean = (v: string | null | undefined, max: number) => {
      const s = (v ?? '').replace(/\s+/g, ' ').trim()
      return s ? s.slice(0, max) : null
    }
    const seen = new Set<string>()
    const inserts: {
      organization_id: string
      first_name: string
      last_name: string | null
      phone: string | null
      email: string | null
      instagram: string | null
      source: string
      notes: string | null
      branch_id: string | null
      created_by: string
    }[] = []
    let skipped = 0
    for (const r of rows) {
      const firstName = clean(r.firstName, 255)
      if (!firstName) {
        skipped++
        continue
      }
      const phone = clean(r.phone, 30)
      const key = phoneKey(phone)
      if (key && key.length >= 7) {
        if (existing.has(key) || seen.has(key)) {
          skipped++
          continue
        }
        seen.add(key)
      }
      const email = clean(r.email, 255)?.toLowerCase() ?? null
      inserts.push({
        organization_id: org,
        first_name: firstName,
        last_name: clean(r.lastName, 255),
        phone,
        email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
        instagram: clean(r.instagram, 100)?.replace(/^@+/, '') || null,
        source: isLeadSource(r.source) ? r.source : isLeadSource(options.source) ? options.source : 'other',
        notes: (r.notes ?? '').trim().slice(0, 4000) || null,
        branch_id: branchId,
        created_by: access.userId,
      })
    }

    let created = 0
    for (let i = 0; i < inserts.length; i += 200) {
      const { data, error } = await admin.from('leads').insert(inserts.slice(i, i + 200)).select('id')
      if (error) throw error
      created += data?.length ?? 0
      if (groupId && data?.length) {
        await admin.from('lead_group_members').insert(data.map((d) => ({ lead_id: d.id, group_id: groupId })))
      }
    }
    return { data: { created, skipped } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in importLeads:', error)
    return { error: await actionError('importFailed') }
  }
}
