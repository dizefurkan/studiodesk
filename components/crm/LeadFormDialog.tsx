'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { z } from 'zod'
import { CircleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Link, useRouter } from '@/i18n/navigation'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { DatePicker } from '@/components/common/DatePicker'
import { createLead, updateLead, type LeadInput } from '@/lib/actions/crm.actions'
import { LEAD_SOURCES } from '@/lib/crm/constants'
import { toDateString } from '@/lib/i18n/dates'
import { NONE, dateOnlyToDate, fullName, type CrmOptions, type LeadDetailLead } from './types'

const makeLeadSchema = (t: (key: string) => string) =>
  z.object({
    firstName: z.string().trim().min(1, t('firstNameRequired')),
    email: z.union([z.literal(''), z.string().trim().email(t('invalidEmail'))]),
  })

type Duplicates = {
  leads: { id: string; first_name: string; last_name: string | null }[]
  students: { id: string; first_name: string; last_name: string }[]
}

/** Add a lead (quick: only the name is required) or edit one. */
export function LeadFormDialog({
  open,
  onOpenChange,
  options,
  lead,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: CrmOptions
  /** Editing this lead; omitted when adding */
  lead?: LeadDetailLead
}) {
  const t = useTranslations('crm.form')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{lead ? t('titleEdit') : t('titleAdd')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <LeadForm options={options} lead={lead} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function LeadForm({ options, lead, onClose }: { options: CrmOptions; lead?: LeadDetailLead; onClose: () => void }) {
  const t = useTranslations('crm.form')
  const ts = useTranslations('crm.source')
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [errors, setErrors] = useState<{ firstName?: string; email?: string }>({})
  const [duplicates, setDuplicates] = useState<Duplicates | null>(null)

  const singleBranch = options.branches.length === 1 ? options.branches[0].id : ''
  const [v, setV] = useState({
    firstName: lead?.firstName ?? '',
    lastName: lead?.lastName ?? '',
    phone: lead?.phone ?? '',
    email: lead?.email ?? '',
    instagram: lead?.instagram ?? '',
    source: lead?.source ?? 'instagram',
    sourceDetail: lead?.sourceDetail ?? '',
    branchId: lead?.branchId ?? singleBranch,
    danceTypeId: lead?.danceTypeId ?? '',
    courseId: lead?.courseId ?? '',
    trialDate: lead?.trialDate ?? '',
    trialCourseId: lead?.trialCourseId ?? '',
    trialAttended: lead?.trialAttended ?? false,
    notes: lead?.notes ?? '',
  })
  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((prev) => ({ ...prev, [key]: value }))
  // The Instagram handle is asked only for Instagram leads (or kept visible when one is already saved).
  const showInstagram = v.source === 'instagram' || !!lead?.instagram

  // Courses of the chosen branch / class type
  const courses = useMemo(
    () =>
      options.courses.filter(
        (c) => (!v.branchId || c.branchId === v.branchId) && (!v.danceTypeId || c.danceTypeId === v.danceTypeId)
      ),
    [options.courses, v.branchId, v.danceTypeId]
  )

  const submit = async (force = false) => {
    const parsed = makeLeadSchema(t).safeParse({ firstName: v.firstName, email: v.email })
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors
      setErrors({ firstName: flat.firstName?.[0], email: flat.email?.[0] })
      return
    }
    setErrors({})
    const input: LeadInput = {
      firstName: v.firstName,
      lastName: v.lastName,
      phone: v.phone,
      email: v.email,
      instagram: showInstagram ? v.instagram : '',
      source: v.source,
      sourceDetail: v.sourceDetail,
      branchId: v.branchId || null,
      danceTypeId: v.danceTypeId || null,
      courseId: v.courseId || null,
      trialDate: v.trialDate || null,
      trialCourseId: v.trialDate ? v.trialCourseId || null : null,
      trialAttended: v.trialDate ? v.trialAttended : null,
      notes: v.notes,
    }
    setPending(true)
    const res = lead ? await updateLead(lead.id, input) : await createLead(input, { force })
    setPending(false)
    if ('duplicates' in res && res.duplicates) {
      setDuplicates(res.duplicates)
      return
    }
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(lead ? t('updated') : t('created'))
    onClose()
    router.refresh()
  }

  return (
    <>
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={!!errors.firstName}>
            <FieldLabel htmlFor="lead-first-name">{t('firstName')}</FieldLabel>
            <Input
              id="lead-first-name"
              value={v.firstName}
              onChange={(e) => set('firstName', e.target.value)}
              aria-invalid={!!errors.firstName}
              autoFocus
            />
            {errors.firstName && <FieldError>{errors.firstName}</FieldError>}
          </Field>
          <Field>
            <FieldLabel htmlFor="lead-last-name">{t('lastName')}</FieldLabel>
            <Input id="lead-last-name" value={v.lastName} onChange={(e) => set('lastName', e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="lead-phone">{t('phone')}</FieldLabel>
            <Input
              id="lead-phone"
              type="tel"
              inputMode="tel"
              value={v.phone}
              onChange={(e) => set('phone', e.target.value)}
              placeholder={t('phonePlaceholder')}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="lead-source">{t('source')}</FieldLabel>
            <Select value={v.source} onValueChange={(value) => set('source', value)}>
              <SelectTrigger id="lead-source" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEAD_SOURCES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {ts(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {showInstagram && (
            <Field>
              <FieldLabel htmlFor="lead-instagram">{t('instagram')}</FieldLabel>
              <Input
                id="lead-instagram"
                value={v.instagram}
                onChange={(e) => set('instagram', e.target.value)}
                placeholder={t('instagramPlaceholder')}
              />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="lead-source-detail">{t('sourceDetail')}</FieldLabel>
            <Input
              id="lead-source-detail"
              value={v.sourceDetail}
              onChange={(e) => set('sourceDetail', e.target.value)}
              placeholder={t('sourceDetailPlaceholder')}
            />
          </Field>
        </div>

        <FieldSeparator />

        <div className="grid gap-4 sm:grid-cols-2">
          {options.branches.length > 1 && (
            <Field>
              <FieldLabel htmlFor="lead-branch">{t('branch')}</FieldLabel>
              <Select
                value={v.branchId || NONE}
                onValueChange={(value) => {
                  set('branchId', value === NONE ? '' : value)
                  set('courseId', '')
                }}
              >
                <SelectTrigger id="lead-branch" className="w-full">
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
            <FieldLabel htmlFor="lead-dance-type">{t('danceType')}</FieldLabel>
            <Select
              value={v.danceTypeId || NONE}
              onValueChange={(value) => {
                set('danceTypeId', value === NONE ? '' : value)
                set('courseId', '')
              }}
            >
              <SelectTrigger id="lead-dance-type" className="w-full">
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
          <Field className={options.branches.length > 1 ? 'sm:col-span-2' : undefined}>
            <FieldLabel htmlFor="lead-course">{t('course')}</FieldLabel>
            <Select value={v.courseId || NONE} onValueChange={(value) => set('courseId', value === NONE ? '' : value)}>
              <SelectTrigger id="lead-course" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t('none')}</SelectItem>
                {courses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <FieldSeparator />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="lead-trial-date">{t('trialDate')}</FieldLabel>
            <div className="flex gap-2">
              <DatePicker
                id="lead-trial-date"
                className="flex-1"
                value={dateOnlyToDate(v.trialDate)}
                onDateChange={(d) => set('trialDate', toDateString(d))}
              />
              {v.trialDate && (
                <Button type="button" variant="ghost" onClick={() => set('trialDate', '')}>
                  {t('clear')}
                </Button>
              )}
            </div>
          </Field>
          {v.trialDate && (
            <Field>
              <FieldLabel htmlFor="lead-trial-course">{t('trialCourse')}</FieldLabel>
              <Select
                value={v.trialCourseId || NONE}
                onValueChange={(value) => set('trialCourseId', value === NONE ? '' : value)}
              >
                <SelectTrigger id="lead-trial-course" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t('none')}</SelectItem>
                  {courses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {v.trialDate && lead && (
            <Field orientation="horizontal" className="sm:col-span-2">
              <FieldLabel htmlFor="lead-trial-attended">{t('trialAttended')}</FieldLabel>
              <Switch id="lead-trial-attended" checked={v.trialAttended} onCheckedChange={(c) => set('trialAttended', c)} />
            </Field>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={!!errors.email} className="sm:col-span-2">
            <FieldLabel htmlFor="lead-email">{t('email')}</FieldLabel>
            <Input
              id="lead-email"
              type="email"
              value={v.email}
              onChange={(e) => set('email', e.target.value)}
              aria-invalid={!!errors.email}
            />
            {errors.email && <FieldError>{errors.email}</FieldError>}
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="lead-notes">{t('notes')}</FieldLabel>
            <Textarea
              id="lead-notes"
              rows={3}
              value={v.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder={t('notesPlaceholder')}
            />
          </Field>
        </div>
      </FieldGroup>

      {duplicates && (
        <Alert>
          <CircleAlert />
          <AlertTitle>{t('duplicatesTitle')}</AlertTitle>
          <AlertDescription>
            <p>{t('duplicatesDescription')}</p>
            <ul className="mt-1 list-disc pl-4">
              {duplicates.students.map((s) => (
                <li key={s.id}>
                  <Link href={`/dashboard/students/${s.id}`} className="font-medium text-primary hover:underline">
                    {fullName(s.first_name, s.last_name)}
                  </Link>{' '}
                  · {t('duplicateStudent')}
                </li>
              ))}
              {duplicates.leads.map((l) => (
                <li key={l.id}>
                  <Link href={`/dashboard/crm/${l.id}`} className="font-medium text-primary hover:underline">
                    {fullName(l.first_name, l.last_name)}
                  </Link>{' '}
                  · {t('duplicateLead')}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <ResponsiveDialogFooter>
        <Button variant="outline" onClick={onClose} disabled={pending}>
          {t('cancel')}
        </Button>
        {duplicates ? (
          <Button onClick={() => submit(true)} disabled={pending}>
            {pending && <Spinner />} {t('saveAnyway')}
          </Button>
        ) : (
          <Button onClick={() => submit()} disabled={pending}>
            {pending && <Spinner />} {t('save')}
          </Button>
        )}
      </ResponsiveDialogFooter>
    </>
  )
}
