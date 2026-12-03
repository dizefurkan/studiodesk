'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { DatePicker } from '@/components/common/DatePicker'
import { useServerAction } from '@/hooks/useServerAction'
import { addLeadReminder } from '@/lib/actions/crm.actions'

/** Local date + "HH:mm" → ISO timestamp */
export function localDateTimeIso(date: Date, time: string) {
  const [h, m] = (time || '10:00').split(':').map(Number)
  const d = new Date(date)
  d.setHours(h || 0, m || 0, 0, 0)
  return d.toISOString()
}

export function daysFromToday(days: number) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  return d
}

/** "Call back on …" reminder for a lead. */
export function ReminderDialog({
  leadId,
  open,
  onOpenChange,
}: {
  leadId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('crm.reminderDialog')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <ReminderForm leadId={leadId} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function ReminderForm({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const t = useTranslations('crm.reminderDialog')
  const { pending, run } = useServerAction()
  const [date, setDate] = useState<Date>(daysFromToday(1))
  const [time, setTime] = useState('10:00')
  const [note, setNote] = useState('')

  const quick: [string, number][] = [
    [t('tomorrow'), 1],
    [t('in3Days'), 3],
    [t('inAWeek'), 7],
  ]

  const submit = () =>
    run(() => addLeadReminder(leadId, { dueAt: localDateTimeIso(date, time), note }), {
      success: t('saved'),
      onSuccess: onClose,
    })

  return (
    <>
      <FieldGroup>
        <div className="flex flex-wrap gap-2">
          {quick.map(([label, days]) => (
            <Button key={days} type="button" size="sm" variant="outline" onClick={() => setDate(daysFromToday(days))}>
              {label}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field>
            <FieldLabel htmlFor="reminder-date">{t('date')}</FieldLabel>
            <DatePicker id="reminder-date" value={date} onDateChange={setDate} />
          </Field>
          <Field>
            <FieldLabel htmlFor="reminder-time">{t('time')}</FieldLabel>
            <Input id="reminder-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-28" />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="reminder-note">{t('note')}</FieldLabel>
          <Input id="reminder-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('notePlaceholder')} />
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
