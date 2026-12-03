'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { convertLead } from '@/lib/actions/crm.actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'
import { NONE, dateOnlyToDate, type CrmOptions } from './types'
import { DatePicker } from '@/components/common/DatePicker'
import { toDateString } from '@/lib/i18n/dates'

export type ConvertTarget = {
  id: string
  firstName: string
  lastName: string | null
  email: string | null
  phone: string | null
  branchId: string | null
  courseId: string | null
  /** A pending promise this conversion collects */
  promise?: { id: string; packageId: string | null; amount: number | null; branchId: string | null } | null
}

/** Lead → student in one step, optionally selling a package and enrolling in a course. */
export function ConvertLeadDialog({
  target,
  onOpenChange,
  options,
}: {
  target: ConvertTarget | null
  onOpenChange: (open: boolean) => void
  options: CrmOptions
}) {
  const t = useTranslations('crm.convertDialog')
  return (
    <ResponsiveDialog open={!!target} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {target && <ConvertForm target={target} options={options} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function ConvertForm({ target, options, onClose }: { target: ConvertTarget; options: CrmOptions; onClose: () => void }) {
  const t = useTranslations('crm.convertDialog')
  const { currency } = useOrganizationPrefs()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [firstName, setFirstName] = useState(target.firstName)
  const [lastName, setLastName] = useState(target.lastName ?? '')
  const [email, setEmail] = useState(target.email ?? '')
  const [phone, setPhone] = useState(target.phone ?? '')
  const promise = target.promise
  const [sell, setSell] = useState(!!promise)
  const [packageId, setPackageId] = useState(promise?.packageId ?? '')
  const startPkg = options.packages.find((p) => p.id === promise?.packageId)
  const [price, setPrice] = useState(
    promise?.amount != null ? String(promise.amount) : startPkg ? String(startPkg.price) : ''
  )
  const [branchId, setBranchId] = useState(
    promise?.branchId ?? target.branchId ?? (options.branches.length === 1 ? options.branches[0].id : '')
  )
  const [courseId, setCourseId] = useState(target.courseId ?? '')
  const [payLater, setPayLater] = useState(false)
  const [payDate, setPayDate] = useState('')
  const courses = options.courses.filter((c) => !branchId || c.branchId === branchId)

  const submit = async () => {
    if (!firstName.trim() || !lastName.trim()) return void toast.error(t('lastNameRequired'))
    let priceValue: number | null = null
    if (sell) {
      if (!packageId) return void toast.error(t('packageRequired'))
      if (!branchId) return void toast.error(t('branchRequired'))
      priceValue = Number(price.replace(',', '.'))
      if (price.trim() === '' || !Number.isFinite(priceValue) || priceValue < 0) return void toast.error(t('amountInvalid'))
      if (payLater && !payDate) return void toast.error(t('payDateRequired'))
    }
    setPending(true)
    const res = await convertLead(target.id, {
      firstName,
      lastName,
      email: email || null,
      phone: phone || null,
      packageId: sell ? packageId : null,
      price: priceValue,
      branchId: branchId || null,
      courseId: courseId || null,
      promiseId: sell ? (promise?.id ?? null) : null,
      payLaterDate: sell && payLater ? payDate : null,
    })
    setPending(false)
    if (res.error || !res.data) {
      toast.error(res.error)
      return
    }
    toast.success(res.data.merged ? t('mergedExisting') : t('converted'))
    for (const w of res.data.warnings) toast.warning(w)
    onClose()
    router.push(`/dashboard/students/${res.data.studentId}`)
  }

  return (
    <>
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="convert-first">{t('firstName')}</FieldLabel>
            <Input id="convert-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="convert-last">{t('lastName')}</FieldLabel>
            <Input id="convert-last" value={lastName} onChange={(e) => setLastName(e.target.value)} autoFocus={!lastName} />
          </Field>
          <Field>
            <FieldLabel htmlFor="convert-phone">{t('phone')}</FieldLabel>
            <Input id="convert-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="convert-email">{t('email')}</FieldLabel>
            <Input id="convert-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </div>

        <FieldSeparator />

        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="convert-sell">{t('sellPackage')}</FieldLabel>
            <FieldDescription>{t('sellPackageHint')}</FieldDescription>
          </FieldContent>
          <Switch id="convert-sell" checked={sell} onCheckedChange={setSell} />
        </Field>

        {sell && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="convert-package">{t('package')}</FieldLabel>
              <Select
                value={packageId}
                onValueChange={(v) => {
                  setPackageId(v)
                  const p = options.packages.find((x) => x.id === v)
                  if (p) setPrice(String(p.price))
                }}
              >
                <SelectTrigger id="convert-package" className="w-full">
                  <SelectValue placeholder={t('packagePlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {options.packages.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} · {formatCurrency(p.price, currency)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="convert-price">{t('price', { currency })}</FieldLabel>
              <Input
                id="convert-price"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </Field>
            {options.branches.length > 1 && (
              <Field>
                <FieldLabel htmlFor="convert-branch">{t('branch')}</FieldLabel>
                <Select value={branchId} onValueChange={setBranchId}>
                  <SelectTrigger id="convert-branch" className="w-full">
                    <SelectValue placeholder={t('branchPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    {options.branches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>
        )}

        {sell && (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="convert-later">{t('payLater')}</FieldLabel>
              <FieldDescription>{t('payLaterHint')}</FieldDescription>
            </FieldContent>
            <Switch id="convert-later" checked={payLater} onCheckedChange={setPayLater} />
          </Field>
        )}
        {sell && payLater && (
          <Field>
            <FieldLabel htmlFor="convert-pay-date">{t('payDate')}</FieldLabel>
            <DatePicker id="convert-pay-date" value={dateOnlyToDate(payDate)} onDateChange={(d) => setPayDate(toDateString(d))} />
          </Field>
        )}

        <Field>
          <FieldLabel htmlFor="convert-course">{t('course')}</FieldLabel>
          <Select value={courseId || NONE} onValueChange={(v) => setCourseId(v === NONE ? '' : v)}>
            <SelectTrigger id="convert-course" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t('noCourse')}</SelectItem>
              {courses.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </FieldGroup>
      <ResponsiveDialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          {t('cancel')}
        </Button>
        <Button onClick={submit} disabled={pending}>
          {pending && <Spinner />} {t('confirm')}
        </Button>
      </ResponsiveDialogFooter>
    </>
  )
}
