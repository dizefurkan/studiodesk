/**
 * CRM (lead tracking) values shared by server actions and the UI (client-safe).
 * They mirror the CHECK constraints in supabase/migrations/20261203000100_crm.sql.
 */

/** Pipeline order. `won` and `lost` close a lead; the rest are open. */
export const LEAD_STATUSES = ['new', 'contacted', 'interested', 'trial', 'payment_pending', 'won', 'lost'] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]
export const OPEN_LEAD_STATUSES: readonly LeadStatus[] = ['new', 'contacted', 'interested', 'trial', 'payment_pending']

export const LEAD_SOURCES = ['instagram', 'whatsapp', 'meta_ads', 'google', 'website', 'referral', 'walk_in', 'phone', 'other'] as const
export type LeadSource = (typeof LEAD_SOURCES)[number]

export const LOST_REASONS = ['price', 'schedule', 'location', 'no_answer', 'went_elsewhere', 'not_interested', 'other'] as const
export type LostReason = (typeof LOST_REASONS)[number]

/** Activities a user records by hand; the others are written by the system. */
export const MANUAL_ACTIVITY_TYPES = ['call', 'whatsapp', 'instagram', 'meeting', 'note'] as const
export type ManualActivityType = (typeof MANUAL_ACTIVITY_TYPES)[number]
/** Activity types that count as having reached the person */
export const CONTACT_ACTIVITY_TYPES: readonly string[] = ['call', 'whatsapp', 'instagram', 'meeting', 'message']

export const isLeadStatus = (v: unknown): v is LeadStatus => (LEAD_STATUSES as readonly unknown[]).includes(v)
export const isLeadSource = (v: unknown): v is LeadSource => (LEAD_SOURCES as readonly unknown[]).includes(v)
export const isLostReason = (v: unknown): v is LostReason => (LOST_REASONS as readonly unknown[]).includes(v)

/** Last 10 digits of a phone number, as the `phone_key` column computes it. */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  return digits ? digits.slice(-10) : null
}
