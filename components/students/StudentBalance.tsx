'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowDownLeft, ArrowUpRight, Gift, MoreHorizontal, Package, Plus, SlidersHorizontal, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/common/ResponsiveDialog'
import { FormattedDate } from '@/components/common/FormattedDate'
import { PurchaseBranchField } from '@/components/packages/PurchaseBranchField'
import { adjustBalance, refundBalance, topUpBalance, type getStudentBalance } from '@/lib/actions/balance.actions'
import { PAYMENT_METHODS, type PaymentMethod } from '@/lib/students/balanceConstants'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import type { ActionData } from '@/lib/types/actions'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

type Balance = ActionData<typeof getStudentBalance>
type Entry = Balance['entries'][number]
type Action = 'topup' | 'refund' | 'adjust'

const ENTRY_ICON = {
  deposit: ArrowDownLeft,
  purchase: Package,
  gift: Gift,
  refund: ArrowUpRight,
  adjustment: SlidersHorizontal,
} as const

/**
 * The student's balance (bakiye): money paid in, packages bought from it, refunds. Negative
 * means the student owes (a package started on debt). Sidebar card on the student page.
 */
export function StudentBalance({ studentId, balance }: { studentId: string; balance: Balance }) {
  const t = useTranslations('studentBalance')
  const { currency } = useOrganizationPrefs()
  const [action, setAction] = useState<Action | null>(null)
  const [showAll, setShowAll] = useState(false)
  const entries = showAll ? balance.entries : balance.entries.slice(0, 5)

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          <Wallet className="size-4" /> {t('title')}
        </CardDescription>
        <CardTitle className={cn('text-2xl whitespace-nowrap tabular-nums', balance.balance < 0 && 'text-danger')}>
          {formatCurrency(balance.balance, currency)}
        </CardTitle>
        {balance.balance < 0 && <p className="text-xs text-danger">{t('owes')}</p>}
        <CardAction className="flex gap-1">
          <Button size="sm" onClick={() => setAction('topup')}>
            <Plus /> {t('topUp')}
          </Button>
          {balance.canManage && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon-sm" variant="outline" aria-label={t('more')}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setAction('refund')}>
                  <ArrowUpRight /> {t('refund')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setAction('adjust')}>
                  <SlidersHorizontal /> {t('adjust')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </CardAction>
      </CardHeader>
      <CardContent>
        {balance.entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <>
            <ul className="divide-y">
              {entries.map((e) => (
                <EntryRow key={e.id} entry={e} />
              ))}
            </ul>
            {balance.entries.length > 5 && (
              <Button variant="link" size="sm" className="px-0" onClick={() => setShowAll((v) => !v)}>
                {showAll ? t('showLess') : t('showAll', { count: balance.entries.length })}
              </Button>
            )}
          </>
        )}
      </CardContent>
      <MoneyDialog studentId={studentId} action={action} balance={balance.balance} onOpenChange={(o) => !o && setAction(null)} />
    </Card>
  )
}

function EntryRow({ entry }: { entry: Entry }) {
  const t = useTranslations('studentBalance')
  const { currency } = useOrganizationPrefs()
  const Icon = ENTRY_ICON[entry.kind]
  const label = entry.packageName ? `${t(`kind.${entry.kind}`)} · ${entry.packageName}` : t(`kind.${entry.kind}`)
  return (
    <li className="flex items-center gap-2 py-2 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate">{label}</p>
        <p className="truncate text-xs text-muted-foreground">
          <FormattedDate value={entry.createdAt} />
          {entry.note && ` · ${entry.note}`}
        </p>
      </div>
      <span className={cn('shrink-0 tabular-nums', entry.amount > 0 ? 'text-success' : entry.amount < 0 && 'text-foreground')}>
        {entry.amount > 0 ? '+' : ''}
        {formatCurrency(entry.amount, currency)}
      </span>
    </li>
  )
}

function MoneyDialog({
  studentId,
  action,
  balance,
  onOpenChange,
}: {
  studentId: string
  action: Action | null
  balance: number
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('studentBalance')
  return (
    <ResponsiveDialog open={!!action} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{action ? t(`${action}Title`) : ''}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{action ? t(`${action}Description`) : ''}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {action && <MoneyForm studentId={studentId} action={action} balance={balance} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function MoneyForm({ studentId, action, balance, onClose }: { studentId: string; action: Action; balance: number; onClose: () => void }) {
  const t = useTranslations('studentBalance')
  const { currency } = useOrganizationPrefs()
  const router = useRouter()
  const [amount, setAmount] = useState(action === 'refund' && balance > 0 ? String(balance) : '')
  const [direction, setDirection] = useState<'add' | 'remove'>('add')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [branchId, setBranchId] = useState('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async () => {
    const value = Number.parseFloat(amount.replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0) return void toast.error(t('amountRequired'))
    if (action === 'adjust' && !note.trim()) return void toast.error(t('noteRequired'))
    setPending(true)
    const res =
      action === 'topup'
        ? await topUpBalance({ studentId, amount: value, method, branchId: branchId || null, note })
        : action === 'refund'
          ? await refundBalance({ studentId, amount: value, branchId: branchId || null, note })
          : await adjustBalance({ studentId, amount: direction === 'add' ? value : -value, note })
    setPending(false)
    if (res.error) return void toast.error(res.error)
    toast.success(t(`${action}Saved`, { balance: formatCurrency(res.data?.balance ?? 0, currency) }))
    onClose()
    router.refresh()
  }

  return (
    <>
      <FieldGroup>
        {action === 'adjust' && (
          <ToggleGroup
            type="single"
            variant="outline"
            value={direction}
            onValueChange={(v) => v && setDirection(v as 'add' | 'remove')}
            className="w-full *:flex-1"
          >
            <ToggleGroupItem value="add">{t('adjustAdd')}</ToggleGroupItem>
            <ToggleGroupItem value="remove">{t('adjustRemove')}</ToggleGroupItem>
          </ToggleGroup>
        )}
        <Field>
          <FieldLabel htmlFor="balance-amount">{t('amount')}</FieldLabel>
          <Input
            id="balance-amount"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus
          />
          <FieldDescription>{t('current', { balance: formatCurrency(balance, currency) })}</FieldDescription>
        </Field>
        {action === 'topup' && (
          <Field>
            <FieldLabel>{t('method')}</FieldLabel>
            <ToggleGroup
              type="single"
              variant="outline"
              value={method}
              onValueChange={(v) => v && setMethod(v as PaymentMethod)}
              className="w-full *:flex-1"
              aria-label={t('method')}
            >
              {PAYMENT_METHODS.map((m) => (
                <ToggleGroupItem key={m} value={m}>
                  {t(`methods.${m}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
        )}
        {action !== 'adjust' && <PurchaseBranchField value={branchId} onChange={setBranchId} disabled={pending} />}
        <Field>
          <FieldLabel htmlFor="balance-note">{action === 'adjust' ? t('reason') : t('note')}</FieldLabel>
          <Input id="balance-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t(`${action}NotePlaceholder`)} />
        </Field>
      </FieldGroup>
      <ResponsiveDialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          {t('cancel')}
        </Button>
        <Button onClick={submit} disabled={pending}>
          {pending && <Spinner />} {t(`${action}Confirm`)}
        </Button>
      </ResponsiveDialogFooter>
    </>
  )
}
