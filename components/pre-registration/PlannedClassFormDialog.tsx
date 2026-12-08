'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/common/ResponsiveDialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { DatePicker } from '@/components/common/DatePicker'
import { savePlannedClass } from '@/lib/actions/planned-classes.actions'
import { toDateString } from '@/lib/i18n/dates'
import { NONE, dateOnlyToDate, type PlannedClassInfo, type PlannedClassOptions } from './types'

/** Create or edit a planned class. Only the name is required. */
export function PlannedClassFormDialog({
  open,
  onOpenChange,
  options,
  plannedClass,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: PlannedClassOptions
  plannedClass?: PlannedClassInfo
}) {
  const t = useTranslations('preRegistration.form')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{plannedClass ? t('titleEdit') : t('titleAdd')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <PlannedClassForm options={options} plannedClass={plannedClass} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function PlannedClassForm({
  options,
  plannedClass,
  onClose,
}: {
  options: PlannedClassOptions
  plannedClass?: PlannedClassInfo
  onClose: () => void
}) {
  const t = useTranslations('preRegistration.form')
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const singleBranch = options.branches.length === 1 ? options.branches[0].id : ''
  const [v, setV] = useState({
    name: plannedClass?.name ?? '',
    startDate: plannedClass?.startDate ?? '',
    scheduleNote: plannedClass?.scheduleNote ?? '',
    capacity: plannedClass?.capacity ? String(plannedClass.capacity) : '',
    depositAmount: plannedClass?.depositAmount != null ? String(plannedClass.depositAmount) : '',
    branchId: plannedClass?.branchId ?? singleBranch,
    danceTypeId: plannedClass?.danceTypeId ?? '',
    notes: plannedClass?.notes ?? '',
  })
  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((prev) => ({ ...prev, [key]: value }))

  const submit = async () => {
    if (!v.name.trim()) {
      setNameError(t('nameRequired'))
      return
    }
    setNameError(null)
    const capacity = Number.parseInt(v.capacity, 10)
    const deposit = Number.parseFloat(v.depositAmount.replace(',', '.'))
    setPending(true)
    const res = await savePlannedClass(
      {
        name: v.name,
        startDate: v.startDate || null,
        scheduleNote: v.scheduleNote,
        capacity: Number.isFinite(capacity) ? capacity : null,
        depositAmount: Number.isFinite(deposit) ? deposit : null,
        branchId: v.branchId || null,
        danceTypeId: v.danceTypeId || null,
        notes: v.notes,
      },
      plannedClass?.id
    )
    setPending(false)
    if (res.error || !res.data) {
      toast.error(res.error)
      return
    }
    toast.success(plannedClass ? t('updated') : t('created'))
    onClose()
    if (plannedClass) router.refresh()
    else router.push(`/dashboard/pre-registration/${res.data.id}`)
  }

  return (
    <>
      <FieldGroup>
        <Field data-invalid={!!nameError}>
          <FieldLabel htmlFor="pc-name">{t('name')}</FieldLabel>
          <Input
            id="pc-name"
            value={v.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder={t('namePlaceholder')}
            aria-invalid={!!nameError}
            autoFocus
          />
          {nameError && <FieldError>{nameError}</FieldError>}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="pc-start">{t('startDate')}</FieldLabel>
            <div className="flex gap-2">
              <DatePicker
                id="pc-start"
                className="flex-1"
                value={dateOnlyToDate(v.startDate)}
                onDateChange={(d) => set('startDate', toDateString(d))}
              />
              {v.startDate && (
                <Button type="button" variant="ghost" onClick={() => set('startDate', '')}>
                  {t('clear')}
                </Button>
              )}
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor="pc-schedule">{t('scheduleNote')}</FieldLabel>
            <Input
              id="pc-schedule"
              value={v.scheduleNote}
              onChange={(e) => set('scheduleNote', e.target.value)}
              placeholder={t('scheduleNotePlaceholder')}
            />
          </Field>
          {options.branches.length > 1 && (
            <Field>
              <FieldLabel htmlFor="pc-branch">{t('branch')}</FieldLabel>
              <Select value={v.branchId || NONE} onValueChange={(value) => set('branchId', value === NONE ? '' : value)}>
                <SelectTrigger id="pc-branch" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t('none')}</SelectItem>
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
            <FieldLabel htmlFor="pc-dance-type">{t('danceType')}</FieldLabel>
            <Select value={v.danceTypeId || NONE} onValueChange={(value) => set('danceTypeId', value === NONE ? '' : value)}>
              <SelectTrigger id="pc-dance-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t('none')}</SelectItem>
                {options.danceTypes.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="pc-capacity">{t('capacity')}</FieldLabel>
            <Input
              id="pc-capacity"
              type="number"
              inputMode="numeric"
              min={1}
              value={v.capacity}
              onChange={(e) => set('capacity', e.target.value)}
              placeholder={t('capacityPlaceholder')}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="pc-deposit">{t('depositAmount')}</FieldLabel>
            <Input
              id="pc-deposit"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={v.depositAmount}
              onChange={(e) => set('depositAmount', e.target.value)}
            />
            <FieldDescription>{t('depositHint')}</FieldDescription>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="pc-notes">{t('notes')}</FieldLabel>
          <Textarea id="pc-notes" rows={3} value={v.notes} onChange={(e) => set('notes', e.target.value)} />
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
