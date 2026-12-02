import type { SheetStudent } from '@/components/attendance/AttendanceSheet'

/** What an attendance sheet needs to know about one enrolled student. */
export type SheetStudentSource = {
  id: string
  first_name: string
  last_name: string
  payment_cards: { id: string; name: string; visit_fee: number; count_scanned_absent: boolean; deleted_at: string | null } | null
  student_packages:
    | Array<{
        id: string
        remaining_credits: number
        expire_date: string | null
        purchase_date: string
        packages: { dance_type_id: string } | null
      }>
    | null
}

/**
 * The student as the sheet for a lesson of `danceTypeId` on `date` sees them: credit balance
 * (usable packages plus any debt), the package the credit is taken from, and the card they pay
 * with per visit, if any.
 */
export function buildSheetStudent(s: SheetStudentSource, danceTypeId: string, date: string): SheetStudent {
  // Usable packages: this dance type, credits left, not expired on the lesson day.
  // The credit comes from the package that expires (or was bought) first.
  const ofType = (s.student_packages ?? []).filter((p) => p.packages?.dance_type_id === danceTypeId)
  const usable = ofType
    .filter((p) => p.remaining_credits > 0 && (!p.expire_date || p.expire_date.slice(0, 10) >= date))
    .sort(
      (a, b) =>
        (a.expire_date ?? '9999').localeCompare(b.expire_date ?? '9999') ||
        a.purchase_date.localeCompare(b.purchase_date)
    )
  // Out of credits: the lesson is put on the most recent package of this type and its
  // balance goes negative. Without any package of this type there is nothing to charge.
  const latest = [...ofType].sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))[0]
  const balance =
    usable.reduce((sum, p) => sum + p.remaining_credits, 0) +
    ofType.reduce((sum, p) => sum + Math.min(p.remaining_credits, 0), 0)
  return {
    id: s.id,
    first_name: s.first_name,
    last_name: s.last_name,
    credits: balance,
    packageId: usable[0]?.id ?? latest?.id ?? null,
    // Pays per visit with a card: no package needed, the visit is billed at the card's fee
    card:
      s.payment_cards && !s.payment_cards.deleted_at
        ? {
            id: s.payment_cards.id,
            name: s.payment_cards.name,
            visitFee: Number(s.payment_cards.visit_fee),
            countScannedAbsent: s.payment_cards.count_scanned_absent,
          }
        : null,
  }
}
