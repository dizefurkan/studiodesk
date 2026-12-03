'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { DatePicker } from '@/components/common/DatePicker'
import { useServerAction } from '@/hooks/useServerAction'
import { savePaymentPromise } from '@/lib/actions/crm.actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { toDateString } from '@/lib/i18n/dates'
import { formatCurrency } from '@/lib/utils/format'
import { NONE, dateOnlyToDate } from './types'

export type PromiseFormValue = {
  id: string
  dueDate: string
  amount: number | null
  packageId: string | null
  branchId: string | null
  note: string | null
}

type Options = {
  branches: { id: string; name: string }[]
  packages: { id: string; name: string; price: number }[]
}

/** "Will pay on …" for a lead or an enrolled student; create or edit. */
export function PaymentPromiseDialog({
  open,
  onOpenChange,
  options,
  leadId,
  studentId,
  promise,
  defaultBranchId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: Options
  leadId?: string
  studentId?: string
  promise?: PromiseFormValue
  defaultBranchId?: string | null
}) {
  const t = useTranslations('crm.promiseDialog')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{promise ? t('titleEdit') : t('titleAdd')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        {open && (
          <PromiseForm
            options={options}
            leadId={leadId}
            studentId={studentId}
            promise={promise}
            defaultBranchId={defaultBranchId}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function PromiseForm({
  options,
  leadId,
  studentId,
  promise,
  defaultBranchId,
  onClose,
}: {
  options: Options
  leadId?: string
  studentId?: string
  promise?: PromiseFormValue
  defaultBranchId?: string | null
  onClose: () => void
}) {
  const t = useTranslations('crm.promiseDialog')
  const { currency } = useOrganizationPrefs()
  const { pending, run } = useServerAction()
  const [dueDate, setDueDate] = useState(promise?.dueDate ?? '')
  const [packageId, setPackageId] = useState(promise?.packageId ?? '')
  const [amount, setAmount] = useState(promise?.amount != null ? String(promise.amount) : '')
  const [branchId, setBranchId] = useState(
    promise?.branchId ?? defaultBranchId ?? (options.branches.length === 1 ? options.branches[0].id : '')
  )
  const [note, setNote] = useState(promise?.note ?? '')
  const selected = options.packages.find((p) => p.id === packageId)

  const submit = () => {
    if (!dueDate) {
      toast.error(t('dateRequired'))
      return
    }
    const value = amount.trim() === '' ? null : Number(amount.replace(',', '.'))
    if (value != null && (!Number.isFinite(value) || value < 0)) {
      toast.error(t('amountInvalid'))
      return
    }
    run(
      () =>
        savePaymentPromise(
          {
            leadId,
            studentId,
            dueDate,
            amount: value,
            packageId: packageId || null,
            branchId: branchId || null,
            note,
          },
          promise?.id
        ),
      { success: t('saved'), onSuccess: onClose }
    )
  }

  return (
    <>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="promise-date">{t('dueDate')}</FieldLabel>
          <DatePicker id="promise-date" value={dateOnlyToDate(dueDate)} onDateChange={(d) => setDueDate(toDateString(d))} />
        </Field>
        <Field>
          <FieldLabel htmlFor="promise-package">{t('package')}</FieldLabel>
          <Select value={packageId || NONE} onValueChange={(v) => setPackageId(v === NONE ? '' : v)}>
            <SelectTrigger id="promise-package" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t('noPackage')}</SelectItem>
              {options.packages.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name} · {formatCurrency(p.price, currency)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="promise-amount">{t('amount', { currency })}</FieldLabel>
          <Input
            id="promise-amount"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={selected ? String(selected.price) : undefined}
            className="w-40"
          />
          <FieldDescription>{t('amountHint')}</FieldDescription>
        </Field>
        {options.branches.length > 1 && (
          <Field>
            <FieldLabel htmlFor="promise-branch">{t('branch')}</FieldLabel>
            <Select value={branchId || NONE} onValueChange={(v) => setBranchId(v === NONE ? '' : v)}>
              <SelectTrigger id="promise-branch" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t('noBranch')}</SelectItem>
                {options.branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="promise-note">{t('note')}</FieldLabel>
          <Input id="promise-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('notePlaceholder')} />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          {t('cancel')}
        </Button>
        <Button onClick={submit} disabled={pending}>
          {pending && <Spinner />} {t('save')}
        </Button>
      </DialogFooter>
    </>
  )
}
