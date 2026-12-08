'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { X } from 'lucide-react'
import { useRouter } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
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
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useServerAction } from '@/hooks/useServerAction'
import {
  addPlannedClassEntry,
  movePlannedClassEntries,
  recordPlannedClassDeposit,
  searchPeopleForPlannedClass,
  setPlannedClassStatus,
  updatePlannedClassEntry,
  type PlannedClassPerson,
} from '@/lib/actions/planned-classes.actions'
import { ENTRY_STATUSES, type EntryStatus } from '@/lib/crm/plannedClasses'
import type { ActionData } from '@/lib/types/actions'
import { NONE, type OtherPlannedClass, type PlannedClassEntry, type PlannedClassInfo, type PlannedClassOptions } from './types'

type Found = ActionData<typeof searchPeopleForPlannedClass>[number]

/** Statuses a person can be put in by hand ("deposit" comes from recording the fee) */
const MANUAL_STATUSES = ENTRY_STATUSES.filter((s) => s !== 'deposit')

function StatusFields({
  status,
  onStatus,
  preferredNote,
  onPreferredNote,
  allowDeposit,
}: {
  status: EntryStatus
  onStatus: (s: EntryStatus) => void
  preferredNote: string
  onPreferredNote: (v: string) => void
  allowDeposit: boolean
}) {
  const t = useTranslations('preRegistration.entryForm')
  const ts = useTranslations('preRegistration.entryStatus')
  const statuses = allowDeposit ? ENTRY_STATUSES : MANUAL_STATUSES
  return (
    <>
      <Field>
        <FieldLabel htmlFor="entry-status">{t('status')}</FieldLabel>
        <Select value={status} onValueChange={(v) => onStatus(v as EntryStatus)}>
          <SelectTrigger id="entry-status" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statuses.map((s) => (
              <SelectItem key={s} value={s}>
                {ts(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!allowDeposit && <FieldDescription>{t('depositHint')}</FieldDescription>}
      </Field>
      {status === 'other_date' && (
        <Field>
          <FieldLabel htmlFor="entry-preferred">{t('preferredNote')}</FieldLabel>
          <Input
            id="entry-preferred"
            value={preferredNote}
            onChange={(e) => onPreferredNote(e.target.value)}
            placeholder={t('preferredNotePlaceholder')}
          />
        </Field>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------------------------
// Add someone to the list
// ---------------------------------------------------------------------------------------------

export function AddPersonDialog({
  classId,
  open,
  onOpenChange,
}: {
  classId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('preRegistration.addDialog')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <AddPersonForm classId={classId} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function AddPersonForm({ classId, onClose }: { classId: string; onClose: () => void }) {
  const t = useTranslations('preRegistration.addDialog')
  const tf = useTranslations('preRegistration.entryForm')
  const { pending, run } = useServerAction()
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Found[]>([])
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState<Found | null>(null)
  const [person, setPerson] = useState({ firstName: '', lastName: '', phone: '' })
  const [status, setStatus] = useState<EntryStatus>('confirmed')
  const [preferredNote, setPreferredNote] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const q = query.trim()
    const timer = setTimeout(async () => {
      if (q.length < 2) {
        setResults([])
        return
      }
      setSearching(true)
      const res = await searchPeopleForPlannedClass(q)
      setSearching(false)
      setResults(res.data ?? [])
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  const submit = () => {
    let who: PlannedClassPerson
    if (mode === 'existing') {
      if (!picked) return setError(t('pickPerson'))
      who = { kind: picked.kind, id: picked.id }
    } else {
      if (!person.firstName.trim()) return setError(t('firstNameRequired'))
      who = { kind: 'new', ...person }
    }
    setError(null)
    run(() => addPlannedClassEntry(classId, who, { status, preferredNote, note }), { success: t('added'), onSuccess: onClose })
  }

  return (
    <>
      <FieldGroup>
        <Tabs value={mode} onValueChange={(v) => setMode(v as 'existing' | 'new')}>
          <TabsList className="w-full">
            <TabsTrigger value="existing">{t('existing')}</TabsTrigger>
            <TabsTrigger value="new">{t('new')}</TabsTrigger>
          </TabsList>
        </Tabs>

        {mode === 'existing' ? (
          picked ? (
            <Item variant="outline" size="sm">
              <ItemContent>
                <ItemTitle>{picked.name}</ItemTitle>
                <ItemDescription>
                  {[picked.kind === 'student' ? t('student') : t('lead'), picked.phone].filter(Boolean).join(' · ')}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button variant="ghost" size="icon-sm" onClick={() => setPicked(null)} aria-label={t('change')}>
                  <X />
                </Button>
              </ItemActions>
            </Item>
          ) : (
            <div className="space-y-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchPlaceholder')}
                aria-label={t('searchPlaceholder')}
                autoFocus
              />
              <div className="max-h-60 overflow-y-auto">
                {searching ? (
                  <div className="flex justify-center py-4">
                    <Spinner />
                  </div>
                ) : results.length === 0 ? (
                  query.trim().length >= 2 && <p className="py-4 text-center text-sm text-muted-foreground">{t('noResults')}</p>
                ) : (
                  <ItemGroup className="gap-2">
                    {results.map((r) => (
                      <Item key={`${r.kind}-${r.id}`} variant="outline" size="sm" asChild>
                        <button type="button" onClick={() => setPicked(r)} className="text-left">
                          <ItemContent>
                            <ItemTitle>{r.name}</ItemTitle>
                            {r.phone && <ItemDescription>{r.phone}</ItemDescription>}
                          </ItemContent>
                          <ItemActions>
                            <Badge variant="secondary">{r.kind === 'student' ? t('student') : t('lead')}</Badge>
                          </ItemActions>
                        </button>
                      </Item>
                    ))}
                  </ItemGroup>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="new-first-name">{t('firstName')}</FieldLabel>
              <Input
                id="new-first-name"
                value={person.firstName}
                onChange={(e) => setPerson((p) => ({ ...p, firstName: e.target.value }))}
                autoFocus
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="new-last-name">{t('lastName')}</FieldLabel>
              <Input
                id="new-last-name"
                value={person.lastName}
                onChange={(e) => setPerson((p) => ({ ...p, lastName: e.target.value }))}
              />
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="new-phone">{t('phone')}</FieldLabel>
              <Input
                id="new-phone"
                type="tel"
                inputMode="tel"
                value={person.phone}
                onChange={(e) => setPerson((p) => ({ ...p, phone: e.target.value }))}
              />
              <FieldDescription>{t('newHint')}</FieldDescription>
            </Field>
          </div>
        )}

        <StatusFields
          status={status}
          onStatus={setStatus}
          preferredNote={preferredNote}
          onPreferredNote={setPreferredNote}
          allowDeposit={false}
        />
        <Field>
          <FieldLabel htmlFor="entry-note">{tf('note')}</FieldLabel>
          <Input id="entry-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tf('notePlaceholder')} />
        </Field>
        {error && <FieldError>{error}</FieldError>}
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

// ---------------------------------------------------------------------------------------------
// Status and notes of one person
// ---------------------------------------------------------------------------------------------

export function EntryDialog({ entry, onOpenChange }: { entry: PlannedClassEntry | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('preRegistration.entryForm')
  return (
    <ResponsiveDialog open={!!entry} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{entry?.name}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {entry && <EntryForm entry={entry} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function EntryForm({ entry, onClose }: { entry: PlannedClassEntry; onClose: () => void }) {
  const t = useTranslations('preRegistration.entryForm')
  const { pending, run } = useServerAction()
  const [status, setStatus] = useState<EntryStatus>(entry.status)
  const [preferredNote, setPreferredNote] = useState(entry.preferredNote ?? '')
  const [note, setNote] = useState(entry.note ?? '')

  const submit = () =>
    run(() => updatePlannedClassEntry(entry.id, { status, preferredNote, note }), { success: t('saved'), onSuccess: onClose })

  return (
    <>
      <FieldGroup>
        <StatusFields
          status={status}
          onStatus={setStatus}
          preferredNote={preferredNote}
          onPreferredNote={setPreferredNote}
          allowDeposit={entry.depositAmount !== null}
        />
        <Field>
          <FieldLabel htmlFor="entry-edit-note">{t('note')}</FieldLabel>
          <Input id="entry-edit-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('notePlaceholder')} />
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

// ---------------------------------------------------------------------------------------------
// Pre-registration fee
// ---------------------------------------------------------------------------------------------

export function DepositDialog({
  entry,
  plannedClass,
  options,
  onOpenChange,
}: {
  entry: PlannedClassEntry | null
  plannedClass: PlannedClassInfo
  options: PlannedClassOptions
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('preRegistration.depositDialog')
  return (
    <ResponsiveDialog open={!!entry} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description', { name: entry?.name ?? '' })}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {entry && <DepositForm entry={entry} plannedClass={plannedClass} options={options} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function DepositForm({
  entry,
  plannedClass,
  options,
  onClose,
}: {
  entry: PlannedClassEntry
  plannedClass: PlannedClassInfo
  options: PlannedClassOptions
  onClose: () => void
}) {
  const t = useTranslations('preRegistration.depositDialog')
  const { pending, run } = useServerAction()
  const [amount, setAmount] = useState(plannedClass.depositAmount != null ? String(plannedClass.depositAmount) : '')
  const needsBranch = !plannedClass.branchId
  const [branchId, setBranchId] = useState(options.branches.length === 1 ? options.branches[0].id : '')
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    const value = Number.parseFloat(amount.replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0) return setError(t('amountRequired'))
    if (needsBranch && !branchId) return setError(t('branchRequired'))
    setError(null)
    run(() => recordPlannedClassDeposit(entry.id, { amount: value, branchId: branchId || null }), {
      success: t('saved'),
      onSuccess: onClose,
    })
  }

  return (
    <>
      <FieldGroup>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="deposit-amount">{t('amount')}</FieldLabel>
          <Input
            id="deposit-amount"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus
          />
        </Field>
        {needsBranch && options.branches.length > 1 && (
          <Field>
            <FieldLabel htmlFor="deposit-branch">{t('branch')}</FieldLabel>
            <Select value={branchId || NONE} onValueChange={(v) => setBranchId(v === NONE ? '' : v)}>
              <SelectTrigger id="deposit-branch" className="w-full">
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
        {error && <FieldError>{error}</FieldError>}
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

// ---------------------------------------------------------------------------------------------
// Move to another planned class
// ---------------------------------------------------------------------------------------------

export function MoveDialog({
  entryIds,
  otherClasses,
  onOpenChange,
  onMoved,
}: {
  entryIds: string[] | null
  otherClasses: OtherPlannedClass[]
  onOpenChange: (open: boolean) => void
  onMoved?: () => void
}) {
  const t = useTranslations('preRegistration.moveDialog')
  const count = entryIds?.length ?? 0
  return (
    <ResponsiveDialog open={!!entryIds} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description', { count })}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {entryIds && (
          <MoveForm
            entryIds={entryIds}
            otherClasses={otherClasses}
            onClose={() => onOpenChange(false)}
            onMoved={onMoved}
          />
        )}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function MoveForm({
  entryIds,
  otherClasses,
  onClose,
  onMoved,
}: {
  entryIds: string[]
  otherClasses: OtherPlannedClass[]
  onClose: () => void
  onMoved?: () => void
}) {
  const t = useTranslations('preRegistration.moveDialog')
  const router = useRouter()
  const [target, setTarget] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async () => {
    if (!target) return
    setPending(true)
    const res = await movePlannedClassEntries(entryIds, target)
    setPending(false)
    if (res.error || !res.data) return void toast.error(res.error)
    toast.success(t('moved', { count: res.data.moved }))
    if (res.data.skipped > 0) toast.warning(t('skipped', { count: res.data.skipped }))
    onClose()
    onMoved?.()
    router.refresh()
  }

  if (otherClasses.length === 0) {
    return (
      <>
        <p className="text-sm text-muted-foreground">{t('noOtherClasses')}</p>
        <ResponsiveDialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
        </ResponsiveDialogFooter>
      </>
    )
  }

  return (
    <>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="move-target">{t('target')}</FieldLabel>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger id="move-target" className="w-full">
              <SelectValue placeholder={t('targetPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              {otherClasses.map((c) => (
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
        <Button onClick={submit} disabled={pending || !target}>
          {pending && <Spinner />} {t('save')}
        </Button>
      </ResponsiveDialogFooter>
    </>
  )
}

// ---------------------------------------------------------------------------------------------
// The class opened: link it to the real course
// ---------------------------------------------------------------------------------------------

export function OpenClassDialog({
  plannedClass,
  options,
  open,
  onOpenChange,
}: {
  plannedClass: PlannedClassInfo
  options: PlannedClassOptions
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('preRegistration.openDialog')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <OpenClassForm plannedClass={plannedClass} options={options} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function OpenClassForm({
  plannedClass,
  options,
  onClose,
}: {
  plannedClass: PlannedClassInfo
  options: PlannedClassOptions
  onClose: () => void
}) {
  const t = useTranslations('preRegistration.openDialog')
  const { pending, run } = useServerAction()
  const courses = options.courses.filter(
    (c) =>
      (!plannedClass.branchId || c.branchId === plannedClass.branchId) &&
      (!plannedClass.danceTypeId || c.danceTypeId === plannedClass.danceTypeId)
  )
  const [courseId, setCourseId] = useState(plannedClass.courseId ?? '')

  const submit = () =>
    run(() => setPlannedClassStatus(plannedClass.id, 'opened', courseId || null), { success: t('saved'), onSuccess: onClose })

  return (
    <>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="open-course">{t('course')}</FieldLabel>
          <Select value={courseId || NONE} onValueChange={(v) => setCourseId(v === NONE ? '' : v)}>
            <SelectTrigger id="open-course" className="w-full">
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
          <FieldDescription>{t('depositHint')}</FieldDescription>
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
