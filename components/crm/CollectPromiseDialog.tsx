'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useServerAction } from '@/hooks/useServerAction'
import { collectPaymentPromise } from '@/lib/actions/crm.actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'

type Options = {
  branches: { id: string; name: string }[]
  packages: { id: string; name: string; price: number }[]
}

export type CollectTarget = {
  id: string
  name: string
  amount: number | null
  packageId: string | null
  branchId: string | null
  /** The lessons were already given: only the money is recorded */
  onCredit?: boolean
}

/** A student pays what they promised: the package is sold and the amount goes to the cash register. */
export function CollectPromiseDialog({
  promise,
  onOpenChange,
  options,
}: {
  promise: CollectTarget | null
  onOpenChange: (open: boolean) => void
  options: Options
}) {
  const t = useTranslations('crm.collectDialog')
  return (
    <ResponsiveDialog open={!!promise} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title', { name: promise?.name ?? '' })}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {promise && <CollectForm promise={promise} options={options} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function CollectForm({ promise, options, onClose }: { promise: CollectTarget; options: Options; onClose: () => void }) {
  const t = useTranslations('crm.collectDialog')
  const { currency } = useOrganizationPrefs()
  const { pending, run } = useServerAction()
  const [packageId, setPackageId] = useState(promise.packageId ?? '')
  const pkg = options.packages.find((p) => p.id === packageId)
  const [price, setPrice] = useState(promise.amount != null ? String(promise.amount) : pkg ? String(pkg.price) : '')
  const [branchId, setBranchId] = useState(promise.branchId ?? (options.branches.length === 1 ? options.branches[0].id : ''))

  const submit = () => {
    if (!packageId) return void toast.error(t('packageRequired'))
    if (!branchId) return void toast.error(t('branchRequired'))
    const value = Number(price.replace(',', '.'))
    if (!Number.isFinite(value) || value < 0 || price.trim() === '') return void toast.error(t('amountInvalid'))
    run(() => collectPaymentPromise(promise.id, { packageId, price: value, branchId }), {
      success: t('collected'),
      onSuccess: onClose,
    })
  }

  return (
    <>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="collect-package">{t('package')}</FieldLabel>
          <Select
            disabled={promise.onCredit}
            value={packageId}
            onValueChange={(v) => {
              setPackageId(v)
              const p = options.packages.find((x) => x.id === v)
              if (p && promise.amount == null) setPrice(String(p.price))
            }}
          >
            <SelectTrigger id="collect-package" className="w-full">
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
          <FieldLabel htmlFor="collect-price">{t('price', { currency })}</FieldLabel>
          <Input
            id="collect-price"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-40"
          />
        </Field>
        {options.branches.length > 1 && (
          <Field>
            <FieldLabel htmlFor="collect-branch">{t('branch')}</FieldLabel>
            <Select value={branchId} onValueChange={setBranchId}>
              <SelectTrigger id="collect-branch" className="w-full">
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
