'use client'

import { useTranslations } from 'next-intl'
import { ArrowRight, Check, Eye, MessageCircle, Phone, UserCheck } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { LEAD_STATUSES, OPEN_LEAD_STATUSES, type LeadStatus } from '@/lib/crm/constants'
import { cn } from '@/lib/utils'
import { fullName, type CrmLead } from './types'

/** The stage after this one, or null at the end (enrolled / lost). */
export function nextStatus(status: LeadStatus): LeadStatus | null {
  const i = OPEN_LEAD_STATUSES.indexOf(status)
  if (i < 0) return null
  return i === OPEN_LEAD_STATUSES.length - 1 ? 'won' : OPEN_LEAD_STATUSES[i + 1]
}

/**
 * The phone's action sheet for a lead (Trello's card menu): call, WhatsApp, open, one tap to the
 * next stage, or move to any stage. "Enrolled" goes through the convert dialog.
 */
export function LeadActionSheet({
  lead,
  onOpenChange,
  onMessage,
  onConvert,
  onStatus,
}: {
  lead: CrmLead | null
  onOpenChange: (open: boolean) => void
  onMessage: (lead: CrmLead) => void
  onConvert: (lead: CrmLead) => void
  onStatus: (leadId: string, status: LeadStatus) => void
}) {
  const t = useTranslations('crm')
  const ts = useTranslations('crm.source')
  const close = () => onOpenChange(false)
  const next = lead ? nextStatus(lead.status) : null

  const move = (to: LeadStatus) => {
    if (!lead) return
    close()
    if (to === 'won') onConvert(lead)
    else if (to !== lead.status) onStatus(lead.id, to)
  }

  return (
    <Sheet open={!!lead} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-2xl px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div aria-hidden className="mx-auto mt-1 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30" />
        {lead && (
          <>
            <SheetHeader className="p-0 pr-8 text-left">
              <SheetTitle>{fullName(lead.firstName, lead.lastName)}</SheetTitle>
              <SheetDescription>
                {[t(`status.${lead.status}`), ts(lead.source), lead.courseName ?? lead.danceTypeName].filter(Boolean).join(' · ')}
              </SheetDescription>
            </SheetHeader>

            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" className="h-14 flex-col gap-1" asChild disabled={!lead.phone}>
                <a href={lead.phone ? `tel:${lead.phone}` : undefined} onClick={close}>
                  <Phone /> <span className="text-xs">{t('row.call')}</span>
                </a>
              </Button>
              <Button
                variant="outline"
                className="h-14 flex-col gap-1"
                disabled={!lead.phone}
                onClick={() => {
                  close()
                  onMessage(lead)
                }}
              >
                <MessageCircle /> <span className="text-xs">{t('row.whatsapp')}</span>
              </Button>
              <Button variant="outline" className="h-14 flex-col gap-1" asChild>
                <Link href={`/dashboard/crm/${lead.id}`} onClick={close}>
                  <Eye /> <span className="text-xs">{t('row.open')}</span>
                </Link>
              </Button>
            </div>

            {next && (
              <Button size="lg" className="w-full justify-between" onClick={() => move(next)}>
                <span>{next === 'won' ? t('row.convert') : t('mobile.moveTo', { status: t(`status.${next}`) })}</span>
                {next === 'won' ? <UserCheck /> : <ArrowRight />}
              </Button>
            )}

            {lead.status !== 'won' && (
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">{t('mobile.moveAny')}</p>
                <ul className="divide-y rounded-lg border">
                  {LEAD_STATUSES.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => move(s)}
                        className={cn(
                          'flex w-full items-center justify-between px-3 py-3 text-left text-sm',
                          s === lead.status && 'font-semibold'
                        )}
                      >
                        {s === 'won' ? t('row.convert') : t(`status.${s}`)}
                        {s === lead.status && <Check className="size-4 text-primary" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
