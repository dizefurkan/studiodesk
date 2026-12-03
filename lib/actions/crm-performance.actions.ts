'use server'

import { unstable_rethrow } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { actionError } from '@/lib/i18n/actionError'
import { crmAccess } from '@/lib/crm/access'
import { LEAD_SOURCES, LOST_REASONS, type LeadStatus } from '@/lib/crm/constants'

/** Pipeline order of the funnel; "lost" is not a stage. */
const FUNNEL: LeadStatus[] = ['new', 'contacted', 'interested', 'trial', 'payment_pending', 'won']
const stageIndex = (s: unknown) => FUNNEL.indexOf(s as LeadStatus)

export type PerformanceRange = '30d' | '90d' | '6m' | '12m' | 'all'
const RANGE_DAYS: Record<Exclude<PerformanceRange, 'all'>, number> = { '30d': 30, '90d': 90, '6m': 183, '12m': 365 }

/**
 * CRM numbers for the leads added in a period (optionally one branch): conversion, funnel,
 * sources, lost reasons, interest by class, and the last six months' trend.
 */
export async function getCrmPerformance(input: { range?: PerformanceRange; branchId?: string | null } = {}) {
  const res = await crmAccess()
  if ('error' in res) return { error: res.error }
  const org = res.access.organizationId
  const range = input.range ?? '90d'

  try {
    const admin = createAdminClient()
    let query = admin
      .from('leads')
      .select(
        `id, created_at, status, source, lost_reason, converted_at, branch_id,
         interested_course_id, interested_dance_type_id, dance_types(name),
         interested_course:courses!leads_interested_course_id_fkey(name)`
      )
      .eq('organization_id', org)
      .is('deleted_at', null)
      .limit(5000)
    if (input.branchId) query = query.eq('branch_id', input.branchId)
    const { data: allLeads, error } = await query
    if (error) throw error

    const now = Date.now()
    const from = range === 'all' ? 0 : now - RANGE_DAYS[range] * 86_400_000
    const leads = (allLeads ?? []).filter((l) => new Date(l.created_at).getTime() >= from)

    // Furthest stage each lead reached, from its status history
    const ids = leads.map((l) => l.id)
    const reached = new Map<string, number>()
    for (const l of leads) reached.set(l.id, Math.max(0, stageIndex(l.status)))
    for (let i = 0; i < ids.length; i += 500) {
      const { data: changes } = await admin
        .from('lead_activities')
        .select('lead_id, data')
        .eq('organization_id', org)
        .eq('type', 'status_change')
        .in('lead_id', ids.slice(i, i + 500))
      for (const c of changes ?? []) {
        const to = stageIndex((c.data as { to?: string } | null)?.to)
        if (to > (reached.get(c.lead_id) ?? 0)) reached.set(c.lead_id, to)
      }
    }

    const total = leads.length
    const won = leads.filter((l) => l.status === 'won')
    const lost = leads.filter((l) => l.status === 'lost')
    const open = total - won.length - lost.length
    const closeDays = won
      .filter((l) => l.converted_at)
      .map((l) => (new Date(l.converted_at!).getTime() - new Date(l.created_at).getTime()) / 86_400_000)
    const avgCloseDays = closeDays.length ? closeDays.reduce((a, b) => a + b, 0) / closeDays.length : null

    const funnel = FUNNEL.map((stage, i) => ({
      stage,
      count: [...reached.values()].filter((r) => r >= i).length,
    }))

    const sources = LEAD_SOURCES.map((source) => {
      const of = leads.filter((l) => l.source === source)
      return { source, leads: of.length, won: of.filter((l) => l.status === 'won').length }
    })
      .filter((s) => s.leads > 0)
      .sort((a, b) => b.leads - a.leads)

    const lostReasons = LOST_REASONS.map((reason) => ({
      reason,
      count: lost.filter((l) => l.lost_reason === reason).length,
    }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count)

    // Interest by class (the course when chosen, else the class type)
    const interestMap = new Map<string, { name: string; leads: number; won: number }>()
    for (const l of leads) {
      const name = l.interested_course?.name ?? l.dance_types?.name
      if (!name) continue
      const key = l.interested_course_id ?? `dt:${l.interested_dance_type_id}`
      const row = interestMap.get(key) ?? { name, leads: 0, won: 0 }
      row.leads++
      if (l.status === 'won') row.won++
      interestMap.set(key, row)
    }
    const interest = [...interestMap.values()].sort((a, b) => b.leads - a.leads).slice(0, 10)

    // Last six calendar months, regardless of the range: new leads and enrolments per month
    const months: { month: string; leads: number; won: number }[] = []
    const d = new Date()
    for (let i = 5; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1)
      months.push({ month: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, leads: 0, won: 0 })
    }
    for (const l of allLeads ?? []) {
      const created = months.find((m) => l.created_at.startsWith(m.month))
      if (created) created.leads++
      if (l.converted_at) {
        const converted = months.find((m) => l.converted_at!.startsWith(m.month))
        if (converted) converted.won++
      }
    }

    return {
      data: {
        total,
        open,
        won: won.length,
        lost: lost.length,
        conversionRate: total ? won.length / total : null,
        lostRate: total ? lost.length / total : null,
        avgCloseDays,
        funnel,
        sources,
        lostReasons,
        interest,
        months,
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getCrmPerformance:', error)
    return { error: await actionError('fetchLeadsFailed') }
  }
}
