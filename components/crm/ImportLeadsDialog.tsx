'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { findExistingPhones, importLeads } from '@/lib/actions/crm-groups.actions'
import { LEAD_SOURCES, phoneKey } from '@/lib/crm/constants'
import { parseLeadList, type ParsedLead } from '@/lib/crm/importParser'
import { NONE, fullName, type CrmOptions } from './types'

/**
 * Bring the list from the phone's notes (or a spreadsheet) in one go: paste, check the preview,
 * import. Rows whose phone is already on file are marked and skipped by default.
 */
export function ImportLeadsDialog({
  open,
  onOpenChange,
  options,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: CrmOptions
}) {
  const t = useTranslations('crm.import')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <ImportFlow options={options} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function ImportFlow({ options, onClose }: { options: CrmOptions; onClose: () => void }) {
  const t = useTranslations('crm.import')
  const ts = useTranslations('crm.source')
  const router = useRouter()
  const [text, setText] = useState('')
  const [rows, setRows] = useState<ParsedLead[] | null>(null)
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [existing, setExisting] = useState<Set<string>>(new Set())
  const [source, setSource] = useState<string>('other')
  const [branchId, setBranchId] = useState(options.branches.length === 1 ? options.branches[0].id : '')
  const [groupId, setGroupId] = useState('')
  const [skipExisting, setSkipExisting] = useState(true)
  const [busy, setBusy] = useState(false)

  const preview = async () => {
    const parsed = parseLeadList(text)
    if (parsed.length === 0) return void toast.error(t('nothingFound'))
    setBusy(true)
    const found = await findExistingPhones(parsed.map((r) => r.phone ?? ''))
    setBusy(false)
    setExisting(new Set(found.data ?? []))
    setExcluded(new Set())
    setRows(parsed)
  }

  const isExisting = (r: ParsedLead) => {
    const key = phoneKey(r.phone)
    return !!key && existing.has(key)
  }
  const chosen = useMemo(
    () => (rows ?? []).filter((r, i) => !excluded.has(i) && !(skipExisting && isExisting(r))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, excluded, skipExisting, existing]
  )

  const submit = async () => {
    if (chosen.length === 0) return
    setBusy(true)
    const res = await importLeads(
      chosen.map((r) => ({
        firstName: r.firstName,
        lastName: r.lastName,
        phone: r.phone,
        email: r.email,
        instagram: r.instagram,
        source: r.source,
        notes: r.notes,
      })),
      { source, branchId: branchId || null, groupId: groupId || null, skipExisting }
    )
    setBusy(false)
    if (res.error || !res.data) return void toast.error(res.error)
    toast.success(t('done', { created: res.data.created, skipped: res.data.skipped }))
    onClose()
    router.refresh()
  }

  if (!rows) {
    return (
      <>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="import-text">{t('pasteLabel')}</FieldLabel>
            <Textarea
              id="import-text"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('pastePlaceholder')}
              className="font-mono text-sm"
            />
            <FieldDescription>{t('pasteHint')}</FieldDescription>
          </Field>
        </FieldGroup>
        <ResponsiveDialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button onClick={preview} disabled={busy || !text.trim()}>
            {busy && <Spinner />} {t('preview')}
          </Button>
        </ResponsiveDialogFooter>
      </>
    )
  }

  const existingCount = rows.filter(isExisting).length

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="import-source">{t('defaultSource')}</FieldLabel>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger id="import-source" className="w-full">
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
        {options.branches.length > 1 && (
          <Field>
            <FieldLabel htmlFor="import-branch">{t('branch')}</FieldLabel>
            <Select value={branchId || NONE} onValueChange={(v) => setBranchId(v === NONE ? '' : v)}>
              <SelectTrigger id="import-branch" className="w-full">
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
        {options.groups.length > 0 && (
          <Field>
            <FieldLabel htmlFor="import-group">{t('group')}</FieldLabel>
            <Select value={groupId || NONE} onValueChange={(v) => setGroupId(v === NONE ? '' : v)}>
              <SelectTrigger id="import-group" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t('none')}</SelectItem>
                {options.groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>
      {existingCount > 0 && (
        <Field orientation="horizontal">
          <FieldLabel htmlFor="import-skip">{t('skipExisting', { count: existingCount })}</FieldLabel>
          <Switch id="import-skip" checked={skipExisting} onCheckedChange={setSkipExisting} />
        </Field>
      )}

      <div className="max-h-[45vh] overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <span className="sr-only">{t('include')}</span>
              </TableHead>
              <TableHead>{t('colName')}</TableHead>
              <TableHead>{t('colPhone')}</TableHead>
              <TableHead>{t('colSource')}</TableHead>
              <TableHead>{t('colNote')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => {
              const dup = isExisting(r)
              const off = excluded.has(i) || (skipExisting && dup)
              return (
                <TableRow key={i} className={off ? 'opacity-50' : undefined}>
                  <TableCell>
                    <Checkbox
                      checked={!off}
                      disabled={skipExisting && dup}
                      onCheckedChange={(c) =>
                        setExcluded((prev) => {
                          const next = new Set(prev)
                          if (c === true) next.delete(i)
                          else next.add(i)
                          return next
                        })
                      }
                      aria-label={t('include')}
                    />
                  </TableCell>
                  <TableCell className="font-medium whitespace-nowrap">
                    {fullName(r.firstName, r.lastName)}
                    {r.instagram && <span className="block text-xs font-normal text-muted-foreground">@{r.instagram}</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {r.phone ?? '—'}
                    {dup && (
                      <Badge variant="outline" className="ml-2 border-transparent bg-warning/15 text-warning">
                        {t('alreadyOnFile')}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{ts(r.source ?? source)}</TableCell>
                  <TableCell className="max-w-64 truncate text-muted-foreground" title={r.notes ?? undefined}>
                    {r.notes ?? '—'}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <ResponsiveDialogFooter className="sm:justify-between">
        <Button variant="ghost" onClick={() => setRows(null)} disabled={busy}>
          <ArrowLeft /> {t('back')}
        </Button>
        <Button onClick={submit} disabled={busy || chosen.length === 0}>
          {busy ? <Spinner /> : <Upload />} {t('importCount', { count: chosen.length })}
        </Button>
      </ResponsiveDialogFooter>
    </>
  )
}
