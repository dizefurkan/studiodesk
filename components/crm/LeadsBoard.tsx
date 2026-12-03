'use client'

import { useRef, useState } from 'react'
import { useIsMobile } from '@/hooks/useIsMobile'
import { LeadCard } from './LeadCard'
import { useLocale, useTranslations } from 'next-intl'
import { MoreHorizontal } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LEAD_STATUSES, type LeadStatus } from '@/lib/crm/constants'
import { cn } from '@/lib/utils'
import { fullName, type CrmLead } from './types'

/** Cards shown per column before "show more" */
const PAGE = 30

/**
 * The pipeline as columns. Drag a card to another column to change its status (desktop), or
 * use the card's menu (touch). Dropping on "Enrolled" opens the convert dialog.
 */
export function LeadsBoard(props: {
  leads: CrmLead[]
  onStatus: (leadId: string, status: LeadStatus) => void
  onConvert: (lead: CrmLead) => void
  onMessage: (lead: CrmLead) => void
  onMenu: (lead: CrmLead) => void
}) {
  const mobile = useIsMobile()
  return mobile ? <MobileBoard {...props} /> : <DesktopBoard {...props} />
}

/**
 * Phone board (Trello mobile): one column per screen width, swiped sideways and snapping into
 * place; the stage strip on top shows the counts and jumps to a column. Cards move with the
 * action sheet ("next stage" is one tap).
 */
function MobileBoard({
  leads,
  onMessage,
  onMenu,
}: {
  leads: CrmLead[]
  onMessage: (lead: CrmLead) => void
  onMenu: (lead: CrmLead) => void
}) {
  const t = useTranslations('crm')
  const scroller = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [shown, setShown] = useState<Record<string, number>>({})

  const jump = (i: number) => {
    const el = scroller.current?.children[i] as HTMLElement | undefined
    el?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })
  }

  return (
    <div className="-mx-3 space-y-2">
      <div ref={strip} className="flex gap-1.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
        {LEAD_STATUSES.map((s, i) => (
          <button
            key={s}
            type="button"
            onClick={() => jump(i)}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap',
              active === i ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-foreground'
            )}
          >
            {t(`status.${s}`)}
            <span className={cn('tabular-nums', active === i ? 'opacity-80' : 'text-muted-foreground')}>
              {leads.filter((l) => l.status === s).length}
            </span>
          </button>
        ))}
      </div>
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          const width = (el.children[0] as HTMLElement | undefined)?.offsetWidth ?? el.clientWidth
          const index = Math.min(LEAD_STATUSES.length - 1, Math.round(el.scrollLeft / (width + 12)))
          if (index !== active) {
            setActive(index)
            // Keep the active stage visible in the strip while swiping
            const pill = strip.current?.children[index] as HTMLElement | undefined
            pill?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
          }
        }}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-3 px-3 pb-2 [scrollbar-width:none]"
      >
        {LEAD_STATUSES.map((status) => {
          const column = leads.filter((l) => l.status === status)
          const limit = shown[status] ?? PAGE
          return (
            <section
              key={status}
              aria-label={t(`status.${status}`)}
              className="flex w-[85vw] max-w-sm shrink-0 snap-start flex-col rounded-xl bg-muted/50 p-2"
            >
              <header className="flex items-center justify-between px-1 pb-2">
                <h3 className="text-sm font-semibold">{t(`status.${status}`)}</h3>
                <span className="text-xs text-muted-foreground tabular-nums">{column.length}</span>
              </header>
              <div className="flex min-h-32 flex-col gap-2">
                {column.length === 0 && <p className="py-8 text-center text-xs text-muted-foreground">{t('board.empty')}</p>}
                {column.slice(0, limit).map((l) => (
                  <LeadCard key={l.id} lead={l} showStatus={false} onMessage={onMessage} onMenu={onMenu} />
                ))}
                {column.length > limit && (
                  <Button variant="ghost" size="sm" onClick={() => setShown((s) => ({ ...s, [status]: limit + PAGE }))}>
                    {t('board.showMore', { count: column.length - limit })}
                  </Button>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function DesktopBoard({
  leads,
  onStatus,
  onConvert,
}: {
  leads: CrmLead[]
  onStatus: (leadId: string, status: LeadStatus) => void
  onConvert: (lead: CrmLead) => void
}) {
  const t = useTranslations('crm')
  const ts = useTranslations('crm.source')
  const locale = useLocale()
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<LeadStatus | null>(null)
  const [shown, setShown] = useState<Record<string, number>>({})

  const move = (lead: CrmLead, to: LeadStatus) => {
    if (lead.status === to || lead.status === 'won') return
    if (to === 'won') onConvert(lead)
    else onStatus(lead.id, to)
  }

  const now = new Date()
  const short = (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(iso))

  return (
    <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
      {LEAD_STATUSES.map((status) => {
        const column = leads.filter((l) => l.status === status)
        const limit = shown[status] ?? PAGE
        return (
          <section
            key={status}
            aria-label={t(`status.${status}`)}
            className={cn(
              'flex w-64 shrink-0 snap-start flex-col rounded-lg border bg-muted/40 transition-colors',
              over === status && 'border-primary bg-highlight/20'
            )}
            onDragOver={(e) => {
              if (!dragId) return
              e.preventDefault()
              setOver(status)
            }}
            onDragLeave={() => setOver((s) => (s === status ? null : s))}
            onDrop={(e) => {
              e.preventDefault()
              const lead = leads.find((l) => l.id === dragId)
              setDragId(null)
              setOver(null)
              if (lead) move(lead, status)
            }}
          >
            <header className="flex items-center justify-between px-3 py-2">
              <h3 className="text-sm font-semibold">{t(`status.${status}`)}</h3>
              <span className="text-xs text-muted-foreground tabular-nums">{column.length}</span>
            </header>
            <div className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
              {column.slice(0, limit).map((l) => {
                const late = l.nextFollowUpAt && new Date(l.nextFollowUpAt) < now
                return (
                  <article
                    key={l.id}
                    draggable={l.status !== 'won'}
                    onDragStart={(e) => {
                      setDragId(l.id)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragEnd={() => {
                      setDragId(null)
                      setOver(null)
                    }}
                    className={cn(
                      'rounded-md border bg-card p-2.5 text-sm shadow-xs',
                      l.status !== 'won' && 'cursor-grab active:cursor-grabbing',
                      dragId === l.id && 'opacity-50'
                    )}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <Link href={`/dashboard/crm/${l.id}`} className="min-w-0 font-medium hover:underline">
                        <span className="block truncate">{fullName(l.firstName, l.lastName)}</span>
                      </Link>
                      {l.status !== 'won' && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="-mt-1 -mr-1 size-6" aria-label={t('row.changeStatus')}>
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>{t('row.changeStatus')}</DropdownMenuLabel>
                            <DropdownMenuRadioGroup value={l.status} onValueChange={(v) => move(l, v as LeadStatus)}>
                              {LEAD_STATUSES.map((s) => (
                                <DropdownMenuRadioItem key={s} value={s}>
                                  {s === 'won' ? t('row.convert') : t(`status.${s}`)}
                                </DropdownMenuRadioItem>
                              ))}
                            </DropdownMenuRadioGroup>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {[ts(l.source), l.courseName ?? l.danceTypeName].filter(Boolean).join(' · ')}
                    </p>
                    {l.nextFollowUpAt && (
                      <p className={cn('mt-1 text-xs tabular-nums', late ? 'font-medium text-danger' : 'text-muted-foreground')}>
                        {t('board.followUp', { date: short(l.nextFollowUpAt) })}
                      </p>
                    )}
                  </article>
                )
              })}
              {column.length > limit && (
                <Button variant="ghost" size="sm" onClick={() => setShown((s) => ({ ...s, [status]: limit + PAGE }))}>
                  {t('board.showMore', { count: column.length - limit })}
                </Button>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
