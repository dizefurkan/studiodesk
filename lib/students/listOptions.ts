/** Credit filter and sorting of the students list (values travel in the URL). */

/** "Running low": this many usable credits or fewer (course page, students list, home screen) */
export const LOW_CREDITS = 1

export const CREDIT_FILTERS = ['available', 'low', 'none', 'debt'] as const
export type CreditFilter = (typeof CREDIT_FILTERS)[number]

export const CREDIT_SORTS = ['creditsAsc', 'creditsDesc'] as const
export type CreditSort = (typeof CREDIT_SORTS)[number]

export const parseCreditFilter = (value: unknown): CreditFilter | undefined =>
  CREDIT_FILTERS.find((f) => f === value)

export const parseCreditSort = (value: unknown): CreditSort | undefined => CREDIT_SORTS.find((s) => s === value)

/** Payment method filter: a card id, or one of these */
export const PAYMENT_ANY_CARD = 'anyCard'
export const PAYMENT_PACKAGES = 'packages'

export function matchesPaymentFilter(cardId: string | undefined, filter: string): boolean {
  if (filter === PAYMENT_ANY_CARD) return !!cardId
  if (filter === PAYMENT_PACKAGES) return !cardId
  return cardId === filter
}

type PackageCredits = { remaining_credits: number; expire_date: string | null }

/** What is left to use: unexpired credits, or the debt (which does not expire) */
export function usableCredits(p: PackageCredits, today: string): number {
  const expired = !!p.expire_date && p.expire_date.slice(0, 10) < today
  return p.remaining_credits < 0 || !expired ? p.remaining_credits : 0
}

export function matchesCreditFilter(credits: number, filter: CreditFilter): boolean {
  if (filter === 'available') return credits > 0
  if (filter === 'low') return credits > 0 && credits <= LOW_CREDITS
  if (filter === 'none') return credits === 0
  return credits < 0
}
