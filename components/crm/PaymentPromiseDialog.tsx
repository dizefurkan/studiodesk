'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Switch } from '@/components/ui/switch'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Item, ItemActions, ItemContent, ItemTitle } from '@/components/ui/item'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { DatePicker } from '@/components/common/DatePicker'
import { useServerAction } from '@/hooks/useServerAction'
import { savePaymentPromise } from '@/lib/actions/crm.actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { toDateString } from '@/lib/i18n/dates'
import { formatCurrency } from '@/lib/utils/format'
import { NONE, dateOnlyToDate } from './types'
import { PromiseStudentPicker, StudentCreditBadge, type PromiseCourse, type PromiseStudent } from './PromiseStudentPicker'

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
  students,
  courses,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: Options
  leadId?: string
  studentId?: string
  promise?: PromiseFormValue
  defaultBranchId?: string | null
  /** Offer a student picker (used where the dialog isn't opened for one person) */
  students?: PromiseStudent[]
  /** Classes for the student picker's class filter */
  courses?: PromiseCourse[]
}) {
  const t = useTranslations('crm.promiseDialog')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{promise ? t('titleEdit') : t('titleAdd')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && (
          <PromiseForm
            options={options}
            leadId={leadId}
            studentId={studentId}
            promise={promise}
            defaultBranchId={defaultBranchId}
            students={students}
            courses={courses}
            onClose={() => onOpenChange(false)}
          />
        )}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function PromiseForm({
  options,
  leadId,
  studentId,
  promise,
  defaultBranchId,
  students,
  courses,
  onClose,
}: {
  options: Options
  leadId?: string
  studentId?: string
  promise?: PromiseFormValue
  defaultBranchId?: string | null
  students?: PromiseStudent[]
  courses?: PromiseCourse[]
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
  const [pickedStudent, setPickedStudent] = useState('')
  const [giveCredits, setGiveCredits] = useState(true)
  const pickStudent = !!students && !promise && !studentId && !leadId
  // A new promise of a student can give the lessons right away; the money comes on the date
  const canGiveCredits = !promise && !leadId && (!!studentId || pickStudent)

  const submit = () => {
    if (pickStudent && !pickedStudent) {
      toast.error(t('studentRequired'))
      return
    }
    if (canGiveCredits && giveCredits && !packageId) {
      toast.error(t('packageRequired'))
      return
    }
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
            studentId: pickStudent ? pickedStudent : studentId,
            giveCredits: canGiveCredits && giveCredits,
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

  const chosen = pickStudent ? students?.find((s) => s.id === pickedStudent) : undefined

  // Step 1 of a new promise from the list page: who promised
  if (pickStudent && !chosen)
    return (
      <>
        <PromiseStudentPicker students={students ?? []} courses={courses ?? []} onPick={setPickedStudent} />
        <ResponsiveDialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ResponsiveDialogFooter>
      </>
    )

  return (
    <>
      <FieldGroup>
        {chosen && (
          <Item variant="outline" size="sm">
            <ItemContent>
              <ItemTitle>
                {chosen.name} <StudentCreditBadge student={chosen} />
              </ItemTitle>
            </ItemContent>
            <ItemActions>
              <Button type="button" variant="ghost" size="sm" onClick={() => setPickedStudent('')}>
                {t('changeStudent')}
              </Button>
            </ItemActions>
          </Item>
        )}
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
        {canGiveCredits && (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="promise-credits">{t('giveCredits')}</FieldLabel>
              <FieldDescription>{t('giveCreditsHint')}</FieldDescription>
            </FieldContent>
            <Switch id="promise-credits" checked={giveCredits} onCheckedChange={setGiveCredits} />
          </Field>
        )}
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
      <ResponsiveDialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          {t('cancel')}
        </Button>
        <Button onClick={submit} disabled={pending}>
          {pending && <Spinner />} {t('save')}
        </Button>
      </ResponsiveDialogFooter>
    </>
  )
}
