'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { getPayAccess } from '@/lib/auth/payAccess'
import { actionError } from '@/lib/i18n/actionError'
import { logOperation } from '@/lib/actions/history.actions'
import { recalculateSessionEarnings } from '@/lib/earnings/sessionEarnings'
import { getCurrentUser } from '@/lib/auth/getCurrentUser'
import type { Tables } from '@/lib/types/database.types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const round2 = (n: number) => Math.round(n * 100) / 100

export type CardCollection = Tables<'card_collections'>

export type CardVisit = {
  id: string
  date: string
  fee: number
  studentName: string
  courseName: string
  branchId: string
}

type Admin = ReturnType<typeof createAdminClient>

/** Visits of a periodic card that the card company has not paid yet, within a period. */
async function pendingVisits(admin: Admin, organizationId: string, cardId: string, from: string, to: string) {
  const { data, error } = await admin
    .from('attendances')
    .select(
      `id, visit_fee, session_id, students(first_name, last_name),
       course_sessions!inner(session_date, courses(name, branch_id)),
       payment_cards!inner(organization_id)`
    )
    .eq('payment_cards.organization_id', organizationId)
    .eq('payment_card_id', cardId)
    .eq('card_receivable', true)
    .eq('card_scanned', true)
    .is('card_collection_id', null)
    .gte('course_sessions.session_date', from)
    .lte('course_sessions.session_date', to)
  if (error) {
    console.error('[pendingVisits]', error)
    return { error }
  }
  const visits = (data ?? [])
    .map((a) => ({
      id: a.id,
      sessionId: a.session_id,
      date: a.course_sessions?.session_date ?? '',
      fee: Number(a.visit_fee ?? 0),
      studentName: a.students ? `${a.students.first_name} ${a.students.last_name}` : '',
      courseName: a.course_sessions?.courses?.name ?? '',
      branchId: a.course_sessions?.courses?.branch_id ?? '',
    }))
    .sort((x, y) => x.date.localeCompare(y.date) || x.studentName.localeCompare(y.studentName))
  return { visits }
}

/** What the card company owes for a period, and the collections recorded so far for the card. */
export async function getCardReceivables(
  cardId: string,
  from: string,
  to: string
): Promise<{ data?: { visits: CardVisit[]; total: number; collections: CardCollection[] }; error?: string }> {
  const access = await getPayAccess()
  if (!access) return { error: await actionError('notAuthenticated') }
  if (!access.canManage) return { error: await actionError('noCardCollectionPermission') }
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) return { error: await actionError('invalidDateFormat') }

  const admin = createAdminClient()
  const res = await pendingVisits(admin, access.organizationId, cardId, from, to)
  if (!res.visits) return { error: await actionError('fetchCardReceivablesFailed') }
  const { data: collections } = await admin
    .from('card_collections')
    .select('*')
    .eq('organization_id', access.organizationId)
    .eq('payment_card_id', cardId)
    .order('created_at', { ascending: false })
    .limit(20)
  const visits: CardVisit[] = res.visits.map((v) => ({
    id: v.id,
    date: v.date,
    fee: v.fee,
    studentName: v.studentName,
    courseName: v.courseName,
    branchId: v.branchId,
  }))
  return { data: { visits, total: round2(visits.reduce((sum, v) => sum + v.fee, 0)), collections: collections ?? [] } }
}

/**
 * The card company paid for the visits of a period: they become income in the cash register
 * (the amount actually received; any difference from the fees is booked on the first branch)
 * and, for cards whose instructor pay counts after collection, the pay is calculated now.
 */
export async function collectCardVisits(input: {
  cardId: string
  from: string
  to: string
  receivedAmount: number
  note?: string
}): Promise<{ data?: { collectionId: string }; error?: string }> {
  const access = await getPayAccess()
  const user = await getCurrentUser()
  if (!access || !user) return { error: await actionError('notAuthenticated') }
  if (!access.canManage) return { error: await actionError('noCardCollectionPermission') }
  if (!DATE_RE.test(input.from) || !DATE_RE.test(input.to) || input.from > input.to)
    return { error: await actionError('invalidDateFormat') }
  if (!Number.isFinite(input.receivedAmount) || input.receivedAmount < 0) return { error: await actionError('invalidInput') }

  const admin = createAdminClient()
  const { data: card } = await admin
    .from('payment_cards')
    .select('id, name, earnings_timing')
    .eq('id', input.cardId)
    .eq('organization_id', access.organizationId)
    .maybeSingle()
  if (!card) return { error: await actionError('paymentCardNotFound') }

  const res = await pendingVisits(admin, access.organizationId, card.id, input.from, input.to)
  if (!res.visits) return { error: await actionError('collectCardVisitsFailed') }
  if (res.visits.length === 0) return { error: await actionError('noCardVisitsToCollect') }

  const expected = round2(res.visits.reduce((sum, v) => sum + v.fee, 0))
  const received = round2(input.receivedAmount)

  const { data: collection, error } = await admin
    .from('card_collections')
    .insert({
      organization_id: access.organizationId,
      payment_card_id: card.id,
      period_from: input.from,
      period_to: input.to,
      visit_count: res.visits.length,
      expected_amount: expected,
      received_amount: received,
      note: input.note?.trim() || null,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error || !collection) {
    console.error('[collectCardVisits]', error)
    return { error: await actionError('collectCardVisitsFailed') }
  }

  const { error: linkError } = await admin
    .from('attendances')
    .update({ card_collection_id: collection.id })
    .in('id', res.visits.map((v) => v.id))
    .is('card_collection_id', null)
  if (linkError) {
    console.error('[collectCardVisits] link', linkError)
    await admin.from('card_collections').delete().eq('id', collection.id)
    return { error: await actionError('collectCardVisitsFailed') }
  }

  // One cash entry per branch; the difference to the fees goes to the first branch
  const perBranch = new Map<string, number>()
  for (const v of res.visits) perBranch.set(v.branchId, round2((perBranch.get(v.branchId) ?? 0) + v.fee))
  const branchIds = [...perBranch.keys()]
  perBranch.set(branchIds[0], round2((perBranch.get(branchIds[0]) ?? 0) + (received - expected)))
  const rows = branchIds
    .map((branchId) => ({
      branch_id: branchId,
      type: 'income',
      category: 'card_visit',
      amount: perBranch.get(branchId) ?? 0,
      description: card.name,
      card_collection_id: collection.id,
    }))
    .filter((r) => r.amount > 0)
  if (rows.length > 0) {
    const { error: cashError } = await admin.from('cash_transactions').insert(rows)
    if (cashError) {
      console.error('[collectCardVisits] cash', cashError)
      await admin.from('attendances').update({ card_collection_id: null }).eq('card_collection_id', collection.id)
      await admin.from('card_collections').delete().eq('id', collection.id)
      return { error: await actionError('collectCardVisitsFailed') }
    }
  }

  if (card.earnings_timing === 'collection') {
    for (const sessionId of new Set(res.visits.map((v) => v.sessionId))) {
      const earnings = await recalculateSessionEarnings(sessionId)
      if (earnings.error) console.error('[collectCardVisits] earnings', earnings.error)
    }
  }

  void logOperation(
    'CREATE',
    'card_collection',
    collection.id,
    { after: { card: card.name, visits: res.visits.length, expected, received } },
    access.organizationId
  )
  return { data: { collectionId: collection.id } }
}

/** Undo a collection: the visits are owed again and their cash income (and pay) goes away. */
export async function undoCardCollection(id: string): Promise<{ success?: boolean; error?: string }> {
  const access = await getPayAccess()
  if (!access) return { error: await actionError('notAuthenticated') }
  if (!access.canManage) return { error: await actionError('noCardCollectionPermission') }

  const admin = createAdminClient()
  const { data: collection } = await admin
    .from('card_collections')
    .select('id, payment_card_id, visit_count, received_amount, payment_cards(name, earnings_timing)')
    .eq('id', id)
    .eq('organization_id', access.organizationId)
    .maybeSingle()
  if (!collection) return { error: await actionError('cardCollectionNotFound') }

  const { data: visits } = await admin.from('attendances').select('session_id').eq('card_collection_id', id)
  // Cash entries cascade; the visits are released by ON DELETE SET NULL
  const { error } = await admin.from('card_collections').delete().eq('id', id).eq('organization_id', access.organizationId)
  if (error) {
    console.error('[undoCardCollection]', error)
    return { error: await actionError('undoCardCollectionFailed') }
  }
  if (collection.payment_cards?.earnings_timing === 'collection') {
    for (const sessionId of new Set((visits ?? []).map((v) => v.session_id))) {
      const earnings = await recalculateSessionEarnings(sessionId)
      if (earnings.error) console.error('[undoCardCollection] earnings', earnings.error)
    }
  }
  void logOperation(
    'DELETE',
    'card_collection',
    id,
    { before: { card: collection.payment_cards?.name, visits: collection.visit_count, received: collection.received_amount } },
    access.organizationId
  )
  return { success: true }
}
