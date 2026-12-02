'use server'

import { createServerSupabaseClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUser } from '@/lib/auth/getCurrentUser'
import { getOrganization } from '@/lib/auth/getOrganization'
import { logOperation } from '@/lib/actions/history.actions'
import { actionError } from '@/lib/i18n/actionError'
import type { Tables } from '@/lib/types/database.types'

export type PaymentCard = Tables<'payment_cards'>

export const SETTLEMENT_MODES = ['instant', 'periodic'] as const
export const EARNINGS_TIMINGS = ['visit', 'collection'] as const

export type PaymentCardInput = {
  name: string
  visitFee: number
  countScannedAbsent: boolean
  settlementMode: (typeof SETTLEMENT_MODES)[number]
  earningsTiming: (typeof EARNINGS_TIMINGS)[number]
}

/** The cards of the organization (a studio has a handful, so no paging). */
export async function getPaymentCards(): Promise<{ data?: PaymentCard[]; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  const supabase = await createServerSupabaseClient()
  const { data, error } = await supabase
    .from('payment_cards')
    .select('*')
    .eq('organization_id', organization.id)
    .is('deleted_at', null)
    .order('name')
  if (error) {
    console.error('Error fetching payment cards:', error)
    return { error: await actionError('fetchPaymentCardsFailed') }
  }
  return { data: data ?? [] }
}

/** Only instant settlement / per-visit earnings work for now; the rest is stored for later. */
function valid(input: PaymentCardInput): boolean {
  return (
    input.name.trim().length >= 2 &&
    Number.isFinite(input.visitFee) &&
    input.visitFee >= 0 &&
    (SETTLEMENT_MODES as readonly string[]).includes(input.settlementMode) &&
    (EARNINGS_TIMINGS as readonly string[]).includes(input.earningsTiming)
  )
}

export async function createPaymentCard(input: PaymentCardInput): Promise<{ data?: PaymentCard; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }
  if (!valid(input)) return { error: await actionError('invalidInput') }

  const supabase = await createServerSupabaseClient()
  const { data, error } = await supabase
    .from('payment_cards')
    .insert({
      organization_id: organization.id,
      name: input.name.trim(),
      visit_fee: input.visitFee,
      count_scanned_absent: input.countScannedAbsent,
      settlement_mode: input.settlementMode,
      earnings_timing: input.earningsTiming,
    })
    .select()
    .single()
  if (error || !data) {
    console.error('Error creating payment card:', error)
    return { error: await actionError('createPaymentCardFailed') }
  }
  void logOperation('CREATE', 'payment_card', data.id, { after: { name: data.name, visitFee: data.visit_fee } }, organization.id)
  return { data }
}

export async function updatePaymentCard(id: string, input: PaymentCardInput): Promise<{ data?: PaymentCard; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }
  if (!valid(input)) return { error: await actionError('invalidInput') }

  const supabase = await createServerSupabaseClient()
  const { data: before } = await supabase
    .from('payment_cards')
    .select('name, visit_fee')
    .eq('id', id)
    .eq('organization_id', organization.id)
    .is('deleted_at', null)
    .maybeSingle()
  if (!before) return { error: await actionError('paymentCardNotFound') }

  // Past visits keep the fee of their day (attendances.visit_fee), so this only changes the future
  const { data, error } = await supabase
    .from('payment_cards')
    .update({
      name: input.name.trim(),
      visit_fee: input.visitFee,
      count_scanned_absent: input.countScannedAbsent,
      settlement_mode: input.settlementMode,
      earnings_timing: input.earningsTiming,
    })
    .eq('id', id)
    .eq('organization_id', organization.id)
    .select()
    .single()
  if (error || !data) {
    console.error('Error updating payment card:', error)
    return { error: await actionError('updatePaymentCardFailed') }
  }
  void logOperation(
    'UPDATE',
    'payment_card',
    id,
    { before: { name: before.name, visitFee: before.visit_fee }, after: { name: data.name, visitFee: data.visit_fee } },
    organization.id
  )
  return { data }
}

/** A card students still pay with can't be deleted: move them to packages first. */
export async function deletePaymentCard(id: string): Promise<{ success?: boolean; error?: string }> {
  const user = await getCurrentUser()
  if (!user) return { error: await actionError('notAuthenticated') }
  const organization = await getOrganization()
  if (!organization) return { error: await actionError('noOrganization') }

  const supabase = await createServerSupabaseClient()
  const { data: card } = await supabase
    .from('payment_cards')
    .select('id, name')
    .eq('id', id)
    .eq('organization_id', organization.id)
    .is('deleted_at', null)
    .maybeSingle()
  if (!card) return { error: await actionError('paymentCardNotFound') }

  const { count } = await createAdminClient()
    .from('students')
    .select('id', { count: 'exact', head: true })
    .eq('payment_card_id', id)
    .eq('organization_id', organization.id)
    .is('deleted_at', null)
  if (count) return { error: await actionError('paymentCardHasStudents', { count }) }

  const { error } = await supabase
    .from('payment_cards')
    .update({ deleted_at: new Date().toISOString(), deleted_by: user.id })
    .eq('id', id)
    .eq('organization_id', organization.id)
  if (error) {
    console.error('Error deleting payment card:', error)
    return { error: await actionError('deletePaymentCardFailed') }
  }
  void logOperation('DELETE', 'payment_card', id, { before: { name: card.name } }, organization.id)
  return { success: true }
}
