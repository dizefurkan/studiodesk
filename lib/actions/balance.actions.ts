'use server'

import { unstable_rethrow } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMemberAccess } from '@/lib/auth/memberAccess'
import { actionError } from '@/lib/i18n/actionError'
import { logOperation } from '@/lib/actions/history.actions'
import {
  cashBranch,
  depositMoney,
  isPaymentMethod,
  isSaleMode,
  ownStudent,
  sellPackage,
  studentBalance,
  type PaymentMethod,
} from '@/lib/students/balance'

/**
 * Student balance (bakiye) actions: load money, give a package (paid now, from the balance,
 * on debt or as a gift), refund, and correct. Any member may take money and sell, as before;
 * refunds and corrections are for owners and managers.
 */

async function access(manage = false) {
  const a = await getMemberAccess()
  if (!a) return { error: await actionError('notAuthenticated') } as const
  if (manage && a.role !== 'owner' && a.role !== 'manager') return { error: await actionError('notAuthorized') } as const
  return { access: a } as const
}

const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Nakit', eft: 'EFT', card: 'Kredi kartı' }

/** The balance and its recent entries, newest first. */
export async function getStudentBalance(studentId: string) {
  const res = await access()
  if ('error' in res) return { error: res.error }
  const org = res.access.organizationId
  try {
    const admin = createAdminClient()
    const student = await ownStudent(admin, org, studentId)
    if (!student) return { error: await actionError('studentNotFound') }
    const { data, error } = await admin
      .from('student_balance_entries')
      .select('id, kind, amount, note, created_at, student_packages(id, is_gift, packages(name)), cash_transactions(category, description)')
      .eq('organization_id', org)
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw error
    const entries = (data ?? []).map((e) => ({
      id: e.id,
      kind: e.kind as 'deposit' | 'purchase' | 'gift' | 'refund' | 'adjustment',
      amount: Number(e.amount),
      note: e.note,
      createdAt: e.created_at,
      packageName: e.student_packages?.packages?.name ?? null,
      cashDescription: e.cash_transactions?.description ?? null,
    }))
    return {
      data: {
        balance: Math.round(entries.reduce((sum, e) => sum + e.amount, 0) * 100) / 100,
        entries,
        canManage: res.access.role === 'owner' || res.access.role === 'manager',
      },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in getStudentBalance:', error)
    return { error: await actionError('unexpected') }
  }
}

/** "Öğrenci bakiye yükle": money in, to the cash register and the student's balance. */
export async function topUpBalance(input: {
  studentId: string
  amount: number
  branchId?: string | null
  method?: string | null
  note?: string | null
}) {
  const res = await access()
  if ('error' in res) return { error: res.error }
  const { organizationId, userId } = res.access
  try {
    const admin = createAdminClient()
    const student = await ownStudent(admin, organizationId, input.studentId)
    if (!student) return { error: await actionError('studentNotFound') }
    const branchId = await cashBranch(admin, organizationId, input.branchId)
    if (!branchId) return { error: await actionError('invalidBranch') }
    const method: PaymentMethod = isPaymentMethod(input.method) ? input.method : 'cash'
    const note = input.note?.trim().slice(0, 500) || null
    const name = `${student.first_name} ${student.last_name}`
    const result = await depositMoney(admin, { organizationId, userId }, {
      studentId: student.id,
      studentName: name,
      amount: input.amount,
      branchId,
      category: 'balance_topup',
      description: `${name} — ${METHOD_LABEL[method]} ile bakiye yükleme${note ? ` (${note})` : ''}`,
      note,
    })
    if ('error' in result) return { error: await actionError(result.error) }
    return { data: { balance: await studentBalance(admin, organizationId, student.id) } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in topUpBalance:', error)
    return { error: await actionError('createTransactionFailed') }
  }
}

/**
 * Gives a package. `mode`: pay (money now), balance (from the balance; `allowDebt` lets it go
 * below zero) or gift. Without `allowDebt`, a balance too low returns `needsDebt` and nothing is saved.
 */
export async function givePackage(input: {
  studentId: string
  packageId: string
  mode: string
  price?: number | null
  credits?: number | null
  branchId?: string | null
  allowDebt?: boolean
  method?: string | null
  note?: string | null
}) {
  const res = await access()
  if ('error' in res) return { error: res.error }
  if (!isSaleMode(input.mode)) return { error: await actionError('invalidInput') }
  try {
    const admin = createAdminClient()
    const result = await sellPackage(
      admin,
      { organizationId: res.access.organizationId, userId: res.access.userId },
      {
        studentId: input.studentId,
        packageId: input.packageId,
        mode: input.mode,
        price: input.price,
        credits: input.credits,
        branchId: input.branchId,
        allowDebt: !!input.allowDebt,
        method: isPaymentMethod(input.method) ? input.method : null,
        note: input.note?.trim().slice(0, 500) || null,
      }
    )
    if ('error' in result) return { error: await actionError(result.error) }
    if ('needsDebt' in result) return { needsDebt: true as const, balance: result.balance, price: result.price }
    return { data: result }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in givePackage:', error)
    return { error: await actionError('createPackageRecordFailed') }
  }
}

/** Money paid back to the student: a cash register expense and a refund on the balance. */
export async function refundBalance(input: { studentId: string; amount: number; branchId?: string | null; note?: string | null }) {
  const res = await access(true)
  if ('error' in res) return { error: res.error }
  const { organizationId, userId } = res.access
  const amount = Math.round(Number(input.amount) * 100) / 100
  if (!(amount > 0)) return { error: await actionError('invalidAmount') }
  try {
    const admin = createAdminClient()
    const student = await ownStudent(admin, organizationId, input.studentId)
    if (!student) return { error: await actionError('studentNotFound') }
    const branchId = await cashBranch(admin, organizationId, input.branchId)
    if (!branchId) return { error: await actionError('invalidBranch') }
    const note = input.note?.trim().slice(0, 500) || null
    const { data: cash, error: cashError } = await admin
      .from('cash_transactions')
      .insert({
        branch_id: branchId,
        type: 'expense',
        amount,
        category: 'balance_refund',
        description: `${student.first_name} ${student.last_name} — bakiye iadesi${note ? ` (${note})` : ''}`.slice(0, 255),
      })
      .select('id')
      .single()
    if (cashError || !cash) throw cashError
    const { error } = await admin.from('student_balance_entries').insert({
      organization_id: organizationId,
      student_id: student.id,
      kind: 'refund',
      amount: -amount,
      cash_transaction_id: cash.id,
      note,
      created_by: userId,
    })
    if (error) {
      await admin.from('cash_transactions').delete().eq('id', cash.id)
      throw error
    }
    void logOperation('CREATE', 'cash_register', cash.id, { after: { type: 'expense', amount, category: 'balance_refund' } }, organizationId)
    return { data: { balance: await studentBalance(admin, organizationId, student.id) } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in refundBalance:', error)
    return { error: await actionError('createTransactionFailed') }
  }
}

/** A correction without money (e.g. an opening balance carried over). Either sign. */
export async function adjustBalance(input: { studentId: string; amount: number; note: string }) {
  const res = await access(true)
  if ('error' in res) return { error: res.error }
  const { organizationId, userId } = res.access
  const amount = Math.round(Number(input.amount) * 100) / 100
  const note = input.note?.trim().slice(0, 500)
  if (!amount || !Number.isFinite(amount)) return { error: await actionError('invalidAmount') }
  if (!note) return { error: await actionError('descriptionRequired') }
  try {
    const admin = createAdminClient()
    const student = await ownStudent(admin, organizationId, input.studentId)
    if (!student) return { error: await actionError('studentNotFound') }
    const { error } = await admin.from('student_balance_entries').insert({
      organization_id: organizationId,
      student_id: student.id,
      kind: 'adjustment',
      amount,
      note,
      created_by: userId,
    })
    if (error) throw error
    return { data: { balance: await studentBalance(admin, organizationId, student.id) } }
  } catch (error) {
    unstable_rethrow(error)
    console.error('Error in adjustBalance:', error)
    return { error: await actionError('unexpected') }
  }
}
