'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { getBranches } from '@/lib/actions/branches.actions'

/**
 * Which branch's cash register a package sale goes to. Only shown when the organization has
 * more than one branch; with a single branch there is nothing to choose.
 * `value` is '' until the branches are loaded, then the default (or the first branch).
 */
export function PurchaseBranchField({
  value,
  onChange,
  defaultBranchId,
  disabled,
}: {
  value: string
  onChange: (branchId: string) => void
  /** Preselected branch, e.g. the course's branch */
  defaultBranchId?: string
  disabled?: boolean
}) {
  const t = useTranslations('purchaseBranch')
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([])

  useEffect(() => {
    let cancelled = false
    getBranches(undefined, 1, 200).then((res) => {
      if (cancelled) return
      const list = (res.data ?? []).map((b) => ({ id: b.id, name: b.name }))
      setBranches(list)
      const preferred = list.find((b) => b.id === defaultBranchId) ?? list[0]
      if (preferred) onChange(preferred.id)
    })
    return () => {
      cancelled = true
    }
    // Load once; the parent keeps the chosen value afterwards
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (branches.length < 2) return null

  return (
    <Field>
      <FieldLabel htmlFor="purchase-branch">{t('label')}</FieldLabel>
      <NativeSelect
        id="purchase-branch"
        className="w-full"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {branches.map((b) => (
          <NativeSelectOption key={b.id} value={b.id}>
            {b.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <FieldDescription>{t('hint')}</FieldDescription>
    </Field>
  )
}
