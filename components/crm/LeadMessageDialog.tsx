'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { MessageCircle, MessageSquareText } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogFooter, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { logLeadMessage } from '@/lib/actions/crm.actions'
import { messageLink, normalizePhone, renderTemplate, type MessageChannel } from '@/lib/messages/template'
import { NONE, type CrmTemplate } from './types'

export type MessageTarget = {
  id: string
  firstName: string
  lastName: string | null
  phone: string | null
  courseName: string | null
}

/**
 * WhatsApp / SMS to a lead from the user's own phone: pick a template (lead follow-up ones
 * first), adjust the text, open it; the message is recorded on the lead's timeline.
 */
export function LeadMessageDialog({
  target,
  onOpenChange,
  templates,
  studioName,
}: {
  target: MessageTarget | null
  onOpenChange: (open: boolean) => void
  templates: CrmTemplate[]
  studioName: string
}) {
  const t = useTranslations('crm.messageDialog')
  return (
    <ResponsiveDialog open={!!target} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title', { name: target?.firstName ?? '' })}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {target && (
          <MessageForm target={target} templates={templates} studioName={studioName} onClose={() => onOpenChange(false)} />
        )}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function MessageForm({
  target,
  templates,
  studioName,
  onClose,
}: {
  target: MessageTarget
  templates: CrmTemplate[]
  studioName: string
  onClose: () => void
}) {
  const t = useTranslations('crm.messageDialog')
  const router = useRouter()
  const sorted = [...templates].sort(
    (a, b) => Number(b.category === 'lead_followup') - Number(a.category === 'lead_followup')
  )
  const fill = (body: string) =>
    renderTemplate(body, {
      first_name: target.firstName,
      last_name: target.lastName ?? '',
      course: target.courseName ?? '',
      studio: studioName,
    })
  const first = sorted.find((tpl) => tpl.category === 'lead_followup')
  const [templateId, setTemplateId] = useState(first?.id ?? '')
  const [body, setBody] = useState(first ? fill(first.body) : '')
  const phone = normalizePhone(target.phone)

  const open = (channel: MessageChannel) => {
    if (!phone || !body.trim()) return
    window.open(messageLink(channel, phone, body), '_blank', 'noopener,noreferrer')
    void logLeadMessage(target.id, { templateId: templateId || null, channel, body }).then((res) => {
      if (res.error) toast.error(res.error)
      else router.refresh()
    })
    onClose()
  }

  if (!phone) {
    return <p className="text-sm text-muted-foreground">{t('noPhone')}</p>
  }

  return (
    <>
      <FieldGroup>
        {sorted.length > 0 && (
          <Field>
            <FieldLabel htmlFor="lead-msg-template">{t('template')}</FieldLabel>
            <Select
              value={templateId || NONE}
              onValueChange={(v) => {
                const id = v === NONE ? '' : v
                setTemplateId(id)
                const tpl = sorted.find((x) => x.id === id)
                if (tpl) setBody(fill(tpl.body))
              }}
            >
              <SelectTrigger id="lead-msg-template" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t('noTemplate')}</SelectItem>
                {sorted.map((tpl) => (
                  <SelectItem key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="lead-msg-body">{t('body')}</FieldLabel>
          <Textarea id="lead-msg-body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
      </FieldGroup>
      <ResponsiveDialogFooter>
        <Button variant="outline" onClick={() => open('sms')} disabled={!body.trim()}>
          <MessageSquareText /> {t('sms')}
        </Button>
        <Button onClick={() => open('whatsapp')} disabled={!body.trim()}>
          <MessageCircle /> {t('whatsapp')}
        </Button>
      </ResponsiveDialogFooter>
    </>
  )
}
