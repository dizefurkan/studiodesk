// Server code only (server actions call it); no 'use server' — these are building blocks.
import { createAdminClient } from '@/lib/supabase/admin'
import { logOperation } from '@/lib/actions/history.actions'
import { recalculateEarningsForStudentPackage } from '@/lib/earnings/sessionEarnings'
import type { ActionErrorKey } from '@/lib/i18n/actionError'
import { PAYMENT_METHODS, SALE_MODES, isPaymentMethod, isSaleMode, type PaymentMethod, type SaleMode } from './balanceConstants'

/**
 * Student balance (bakiye): money and lessons kept apart.
 *  - Money in (cash register income "balance_topup" or a package sale) → a `deposit` entry.
 *  - A package is bought from the balance → a `purchase` entry (−price) and the price is stored
 *    on the student package; a lesson is worth price ÷ lessons for instructor pay.
 *  - "Borçlu başlat": a purchase may take the balance below zero (debt) when allowed.
 *  - A gift package costs nothing → a `gift` entry (0) and `is_gift`.
 * The balance is the sum of a student's entries. Every query here is scoped to the organization.
 */

type Admin = ReturnType<typeof createAdminClient>

export { PAYMENT_METHODS, SALE_MODES, isPaymentMethod, isSaleMode, type PaymentMethod, type SaleMode }

const money = (v: number) => Math.round(v * 100) / 100

export async function studentBalance(admin: Admin, organizationId: string, studentId: string) {
  const { data } = await admin
    .from('student_balance_entries')
    .select('amount')
    .eq('organization_id', organizationId)
    .eq('student_id', studentId)
  return money((data ?? []).reduce((sum, e) => sum + Number(e.amount), 0))
}

/** The student, if it belongs to the organization */
export async function ownStudent(admin: Admin, organizationId: string, studentId: string) {
  const { data } = await admin
    .from('students')
    .select('id, first_name, last_name')
    .eq('id', studentId)
    .eq('organization_id', organizationId)
    .is('deleted_at', null)
    .maybeSingle()
  return data
}

/** The chosen branch when it is the organization's, else the organization's first branch */
export async function cashBranch(admin: Admin, organizationId: string, branchId?: string | null) {
  if (branchId) {
    const { data } = await admin
      .from('branches')
      .select('id')
      .eq('id', branchId)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .maybeSingle()
    return data?.id ?? null
  }
  const { data } = await admin
    .from('branches')
    .select('id')
    .eq('organization_id', organizationId)
    .is('deleted_at', null)
    .order('created_at')
    .limit(1)
  return data?.[0]?.id ?? null
}

/** Money received: a cash register income and the matching deposit on the balance. */
export async function depositMoney(
  admin: Admin,
  ctx: { organizationId: string; userId: string },
  input: {
    studentId: string
    studentName: string
    amount: number
    branchId: string
    category?: 'balance_topup' | 'package_sale' | 'pre_registration'
    description: string
    studentPackageId?: string | null
    note?: string | null
  }
): Promise<{ cashId: string } | { error: ActionErrorKey }> {
  const amount = money(input.amount)
  if (!(amount > 0)) return { error: 'invalidAmount' }
  const { data: cash, error: cashError } = await admin
    .from('cash_transactions')
    .insert({
      branch_id: input.branchId,
      type: 'income',
      amount,
      category: input.category ?? 'balance_topup',
      description: input.description.slice(0, 255),
      student_package_id: input.studentPackageId ?? null,
    })
    .select('id')
    .single()
  if (cashError || !cash) {
    console.error('Error creating balance income:', cashError)
    return { error: 'createTransactionFailed' }
  }
  const { error } = await admin.from('student_balance_entries').insert({
    organization_id: ctx.organizationId,
    student_id: input.studentId,
    kind: 'deposit',
    amount,
    cash_transaction_id: cash.id,
    student_package_id: input.studentPackageId ?? null,
    note: input.note ?? null,
    created_by: ctx.userId,
  })
  if (error) {
    console.error('Error adding deposit entry:', error)
    await admin.from('cash_transactions').delete().eq('id', cash.id)
    return { error: 'createTransactionFailed' }
  }
  void logOperation(
    'CREATE',
    'cash_register',
    cash.id,
    { after: { type: 'income', amount, category: input.category ?? 'balance_topup', studentId: input.studentId } },
    ctx.organizationId
  )
  return { cashId: cash.id }
}

export type SellResult =
  | { studentPackageId: string; price: number; balance: number }
  | { needsDebt: true; balance: number; price: number }
  | { error: ActionErrorKey }

/**
 * Gives a package to a student.
 *  - pay:     money is taken now: cash income (package sale) + deposit, then the purchase.
 *  - balance: paid from the balance; below zero only with `allowDebt` ("borçlu başlat").
 *  - gift:    no money, price 0.
 */
export async function sellPackage(
  admin: Admin,
  ctx: { organizationId: string; userId: string },
  input: {
    studentId: string
    packageId: string
    mode: SaleMode
    /** Price override (pay / balance); the package's price otherwise */
    price?: number | null
    /** Gifts only: credits given, when not the package's own count (e.g. a 3-lesson gift).
     *  Paid packages keep their count, since a lesson's value is price ÷ the package's lessons. */
    credits?: number | null
    branchId?: string | null
    allowDebt?: boolean
    method?: PaymentMethod | null
    note?: string | null
  }
): Promise<SellResult> {
  const student = await ownStudent(admin, ctx.organizationId, input.studentId)
  if (!student) return { error: 'studentNotFound' }
  const { data: pkg } = await admin
    .from('packages')
    .select('id, name, price, total_credits')
    .eq('id', input.packageId)
    .eq('organization_id', ctx.organizationId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!pkg) return { error: 'packageNotFound' }

  const price =
    input.mode === 'gift'
      ? 0
      : money(typeof input.price === 'number' && Number.isFinite(input.price) && input.price >= 0 ? input.price : Number(pkg.price))
  const name = `${student.first_name} ${student.last_name}`

  let branchId: string | null = null
  if (input.mode === 'pay' && price > 0) {
    branchId = await cashBranch(admin, ctx.organizationId, input.branchId)
    if (!branchId) return { error: 'invalidBranch' }
  }

  const before = await studentBalance(admin, ctx.organizationId, student.id)
  if (input.mode === 'balance' && before < price && !input.allowDebt) {
    return { needsDebt: true, balance: before, price }
  }

  const { data: sp, error: spError } = await admin
    .from('student_packages')
    .insert({
      student_id: student.id,
      package_id: pkg.id,
      remaining_credits:
        input.mode === 'gift' &&
        typeof input.credits === 'number' &&
        Number.isInteger(input.credits) &&
        input.credits > 0 &&
        input.credits <= 999
          ? input.credits
          : pkg.total_credits,
      purchase_date: new Date().toISOString(),
      price,
      is_gift: input.mode === 'gift',
    })
    .select('id')
    .single()
  if (spError || !sp) {
    console.error('Error creating student package:', spError)
    return { error: 'createPackageRecordFailed' }
  }

  if (input.mode === 'pay' && price > 0 && branchId) {
    const method = input.method && input.method !== 'cash' ? ` (${input.method.toUpperCase()})` : ''
    const deposit = await depositMoney(admin, ctx, {
      studentId: student.id,
      studentName: name,
      amount: price,
      branchId,
      category: 'package_sale',
      description: `${pkg.name} – ${name}${method}`,
      studentPackageId: sp.id,
      note: input.note,
    })
    if ('error' in deposit) {
      await admin.from('student_packages').delete().eq('id', sp.id)
      return deposit
    }
  }

  const { error: entryError } = await admin.from('student_balance_entries').insert({
    organization_id: ctx.organizationId,
    student_id: student.id,
    kind: input.mode === 'gift' ? 'gift' : 'purchase',
    amount: -price,
    student_package_id: sp.id,
    note: input.note ?? null,
    created_by: ctx.userId,
  })
  if (entryError) console.error('Error adding purchase entry:', entryError)

  void logOperation(
    'CREATE',
    'student_package',
    sp.id,
    {
      after: {
        studentId: student.id,
        packageName: pkg.name,
        packageId: pkg.id,
        totalCredits: pkg.total_credits,
        price,
        mode: input.mode,
        ...(input.mode === 'balance' && before < price ? { onDebt: true } : {}),
      },
    },
    ctx.organizationId
  )

  return { studentPackageId: sp.id, price, balance: money(before + (input.mode === 'pay' ? price : 0) - price) }
}

/**
 * The money for a package given on credit (payment promise) arrives: a deposit that settles the
 * debt. When the amount differs from what was charged, the package's price follows it so lessons
 * are worth what was actually paid.
 */
export async function settlePackageDebt(
  admin: Admin,
  organizationId: string,
  userId: string,
  input: { studentPackageId: string; amount: number; branchId: string; description: string }
) {
  const { data: sp } = await admin
    .from('student_packages')
    .select('id, student_id, price, students!inner(organization_id, first_name, last_name)')
    .eq('id', input.studentPackageId)
    .eq('students.organization_id', organizationId)
    .maybeSingle()
  if (!sp) return { error: 'studentNotFound' as const }
  const amount = Math.round(input.amount * 100) / 100
  if (amount > 0) {
    const result = await depositMoney(admin, { organizationId, userId }, {
      studentId: sp.student_id,
      studentName: `${sp.students.first_name} ${sp.students.last_name}`,
      amount,
      branchId: input.branchId,
      category: 'package_sale',
      description: input.description,
      studentPackageId: sp.id,
    })
    if ('error' in result) return result
  }
  // Packages given on credit before the balance existed have no purchase entry yet
  const { data: purchase } = await admin
    .from('student_balance_entries')
    .select('id')
    .eq('organization_id', organizationId)
    .eq('student_package_id', sp.id)
    .eq('kind', 'purchase')
    .limit(1)
  if (!purchase?.length) {
    await admin.from('student_balance_entries').insert({
      organization_id: organizationId,
      student_id: sp.student_id,
      kind: 'purchase',
      amount: -amount,
      student_package_id: sp.id,
      created_by: userId,
    })
  }
  if (sp.price === null || Number(sp.price) !== amount) {
    await admin.from('student_packages').update({ price: amount }).eq('id', sp.id)
    await admin
      .from('student_balance_entries')
      .update({ amount: -amount })
      .eq('organization_id', organizationId)
      .eq('student_package_id', sp.id)
      .eq('kind', 'purchase')
  }
  const earnings = await recalculateEarningsForStudentPackage(sp.id)
  if (earnings.error) console.error('[settlePackageDebt] earnings', earnings.error)
  return { success: true as const }
}
