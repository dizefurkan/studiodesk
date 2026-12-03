import type { ActionData } from '@/lib/types/actions'
import type { getCrmOverview, getLead } from '@/lib/actions/crm.actions'

export type CrmOverview = ActionData<typeof getCrmOverview>
export type CrmLead = CrmOverview['leads'][number]
export type CrmReminder = CrmOverview['reminders'][number]
export type CrmPromise = CrmOverview['promises'][number]
export type CrmOptions = CrmOverview['options']

export type LeadDetail = ActionData<typeof getLead>
export type LeadDetailLead = LeadDetail['lead']

/** Message templates the WhatsApp dialog can start from */
export type CrmTemplate = { id: string; name: string; category: string; body: string }

export const fullName = (first: string | null | undefined, last: string | null | undefined) =>
  [first, last].filter(Boolean).join(' ')

/** A date-only string ("2026-12-15") as a local Date, for the date picker */
export const dateOnlyToDate = (value: string | null | undefined) => {
  if (!value) return undefined
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Value used by Select for "nothing chosen" (Radix Select can't hold an empty string) */
export const NONE = '__none__'
