'use client'

import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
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
  // The organization's branches, cached for every sale form
  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await unwrap(getBranches(undefined, 1, 200))).map((b) => ({ id: b.id, name: b.name })),
    staleTime: 5 * 60_000,
  })

  // Preselect once the branches are known; the parent keeps the chosen value afterwards
  useEffect(() => {
    if (value || branches.length === 0) return
    const preferred = branches.find((b) => b.id === defaultBranchId) ?? branches[0]
    if (preferred) onChange(preferred.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branches])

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
