'use client'

import { useLocale, useTranslations } from 'next-intl'
import { CalendarClock, MessageCircle, MoreHorizontal, Phone } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { LeadStatusBadge } from './LeadStatusBadge'
import { fullName, type CrmLead } from './types'

/**
 * A lead as a card for phones and the board: tap to open; call, WhatsApp and the action sheet
 * are one thumb away on the right.
 */
export function LeadCard({
  lead,
  onMessage,
  onMenu,
  showStatus = true,
  className,
}: {
  lead: CrmLead
  onMessage: (lead: CrmLead) => void
  onMenu: (lead: CrmLead) => void
  showStatus?: boolean
  className?: string
}) {
  const t = useTranslations('crm')
  const ts = useTranslations('crm.source')
  const locale = useLocale()
  const late = !!lead.nextFollowUpAt && new Date(lead.nextFollowUpAt) < new Date()
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

  return (
    <article className={cn('flex items-stretch gap-1 rounded-xl border bg-card shadow-xs', className)}>
      <Link href={`/dashboard/crm/${lead.id}`} className="min-w-0 flex-1 p-3 active:bg-muted/50">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{fullName(lead.firstName, lead.lastName)}</span>
          {showStatus && <LeadStatusBadge status={lead.status} className="shrink-0" />}
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {[ts(lead.source), lead.courseName ?? lead.danceTypeName, lead.phone].filter(Boolean).join(' · ')}
        </p>
        {lead.nextFollowUpAt && (
          <p className={cn('mt-1 flex items-center gap-1 text-xs tabular-nums', late ? 'font-medium text-danger' : 'text-muted-foreground')}>
            <CalendarClock className="size-3.5" /> {when(lead.nextFollowUpAt)}
          </p>
        )}
      </Link>
      <div className="flex shrink-0 items-center pr-1">
        {lead.phone && (
          <>
            <Button variant="ghost" size="icon" className="size-10" asChild aria-label={t('row.call')}>
              <a href={`tel:${lead.phone}`}>
                <Phone />
              </a>
            </Button>
            <Button variant="ghost" size="icon" className="size-10" onClick={() => onMessage(lead)} aria-label={t('row.whatsapp')}>
              <MessageCircle />
            </Button>
          </>
        )}
        <Button variant="ghost" size="icon" className="size-10" onClick={() => onMenu(lead)} aria-label={t('row.actions')}>
          <MoreHorizontal />
        </Button>
      </div>
    </article>
  )
}
