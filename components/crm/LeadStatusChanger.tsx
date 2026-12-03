'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { setLeadStatus } from '@/lib/actions/crm.actions'
import { bulkSetLeadStatus } from '@/lib/actions/crm-groups.actions'
import { LOST_REASONS, type LeadStatus, type LostReason } from '@/lib/crm/constants'

/**
 * Changes a lead's status from a list or the detail page. "Lost" first asks for the reason;
 * "Enrolled" is not set here: it needs a student record (convert / merge).
 */
export function useLeadStatusChanger({ onDone }: { onDone?: () => void } = {}) {
  const t = useTranslations('crm')
  const router = useRouter()
  const [lostLeadIds, setLostLeadIds] = useState<string[] | null>(null)

  /** One lead, or many (bulk). */
  const change = async (leadIds: string | string[], status: LeadStatus) => {
    const ids = Array.isArray(leadIds) ? leadIds : [leadIds]
    if (ids.length === 0) return
    if (status === 'lost') {
      setLostLeadIds(ids)
      return
    }
    const res = ids.length === 1 ? await setLeadStatus(ids[0], status) : await bulkSetLeadStatus(ids, status)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      ids.length === 1
        ? t('statusChanged', { status: t(`status.${status}`) })
        : t('bulkStatusChanged', { count: ids.length, status: t(`status.${status}`) })
    )
    onDone?.()
    router.refresh()
  }

  const dialog = (
    <LostReasonDialog
      leadIds={lostLeadIds}
      onDone={onDone}
      onOpenChange={(open) => {
        if (!open) setLostLeadIds(null)
      }}
    />
  )
  return { change, dialog }
}

function LostReasonDialog({
  leadIds,
  onOpenChange,
  onDone,
}: {
  leadIds: string[] | null
  onOpenChange: (open: boolean) => void
  onDone?: () => void
}) {
  const t = useTranslations('crm.lostDialog')
  return (
    <ResponsiveDialog open={!!leadIds} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{leadIds && leadIds.length > 1 ? t('titleMany', { count: leadIds.length }) : t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {leadIds && (
          <LostReasonForm
            leadIds={leadIds}
            onClose={() => {
              onOpenChange(false)
            }}
            onDone={onDone}
          />
        )}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function LostReasonForm({ leadIds, onClose, onDone }: { leadIds: string[]; onClose: () => void; onDone?: () => void }) {
  const t = useTranslations('crm.lostDialog')
  const tr = useTranslations('crm.lostReason')
  const router = useRouter()
  const [reason, setReason] = useState<LostReason | ''>('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async () => {
    if (!reason) {
      toast.error(t('reasonRequired'))
      return
    }
    setPending(true)
    const res =
      leadIds.length === 1
        ? await setLeadStatus(leadIds[0], 'lost', { lostReason: reason, note })
        : await bulkSetLeadStatus(leadIds, 'lost', { lostReason: reason })
    setPending(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(t('saved'))
    onDone?.()
    onClose()
    router.refresh()
  }

  return (
    <>
      <FieldGroup>
        <Field>
          <FieldLabel>{t('reason')}</FieldLabel>
          <RadioGroup value={reason} onValueChange={(v) => setReason(v as LostReason)} className="grid grid-cols-2 gap-2">
            {LOST_REASONS.map((r) => (
              <div key={r} className="flex items-center gap-2">
                <RadioGroupItem value={r} id={`lost-${r}`} />
                <Label htmlFor={`lost-${r}`} className="font-normal">
                  {tr(r)}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </Field>
        <Field>
          <FieldLabel htmlFor="lost-note">{t('note')}</FieldLabel>
          <Textarea id="lost-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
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
