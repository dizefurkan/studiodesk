/**
 * A student's credit balance for one dance type: what is left on packages that have not
 * expired, plus any debt (negative balance), which stays until a new package settles it.
 * Same rule as the credits card on the student page and the attendance sheet.
 */
export function creditBalance(
  packages: ReadonlyArray<{ remaining_credits: number; expire_date?: string | null; dance_type_id?: string | null }>,
  danceTypeId: string,
  today: string
): { hasPackage: boolean; balance: number } {
  const ofType = packages.filter((p) => p.dance_type_id === danceTypeId)
  const balance = ofType.reduce((sum, p) => {
    if (p.remaining_credits < 0) return sum + p.remaining_credits
    const expired = !!p.expire_date && p.expire_date.slice(0, 10) < today
    return expired ? sum : sum + p.remaining_credits
  }, 0)
  return { hasPackage: ofType.length > 0, balance }
}
