'use client'

import { useEffect, useOptimistic, useRef, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ChevronDown, MessagesSquare, StickyNote, X } from 'lucide-react'
import { useRouter } from '@/i18n/navigation'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { IconTooltip } from '@/components/common/IconTooltip'
import { useIsMobile } from '@/hooks/useIsMobile'
import { notesDock, useNotesDock } from '@/lib/notes/dockStore'
import { NOTE_PAPER, type Note, type SendingNote } from '@/lib/notes/options'
import { NoteComposer } from './NoteComposer'
import { NoteEditor } from './NoteEditor'
import { NoteStream } from './NoteStream'

type Optimistic = { sending: SendingNote[]; gone: string[] }
type Change = { sent: SendingNote } | { gone: string }
const NOTHING_PENDING: Optimistic = { sending: [], gone: [] }
const REFRESH_AFTER_MS = 60_000

const noSubscription = () => () => {}

const applyChange = (state: Optimistic, change: Change): Optimistic =>
  'sent' in change ? { ...state, sending: [...state.sending, change.sent] } : { ...state, gone: [...state.gone, change.gone] }

/**
 * Notes on every dashboard page, shaped like a chat assistant: a round button that unfolds a
 * panel with the notes as a conversation and a composer underneath. Opened notes become tabs.
 * On a computer the panel floats and stays open while moving between pages; on a phone it is
 * a bottom sheet.
 */
export function NotesDock({ notes: saved }: { notes: Note[] }) {
  const t = useTranslations('notes')
  const router = useRouter()
  const pathname = usePathname()
  const mobile = useIsMobile()
  // The dock is drawn in the browser only: it streams in late (Suspense) and its Radix ids could
  // otherwise differ from the server's and break hydration. Nothing on the page depends on it.
  const inBrowser = useSyncExternalStore(noSubscription, () => true, () => false)
  const { open, tabs, activeId } = useNotesDock()
  // What was just sent or removed shows right away; the server catches up behind
  const [optimistic, change] = useOptimistic(NOTHING_PENDING, applyChange)
  const notes = saved.filter((n) => !optimistic.gone.includes(n.id))
  const refreshedAt = useRef(0)
  const dueCount = notes.filter((n) => n.dueState === 'overdue' || n.dueState === 'today').length

  // Pages with their own bar along the bottom: sit above it
  const aboveBar = pathname.includes('/attendance') ? 'bottom-24' : /\/crm\/[^/]+$/.test(pathname) ? 'bottom-20 md:bottom-4' : 'bottom-4'

  // Pick up what teammates wrote meanwhile, without a request on every opening
  useEffect(() => {
    if (!open || Date.now() - refreshedAt.current < REFRESH_AFTER_MS) return
    refreshedAt.current = Date.now()
    router.refresh()
  }, [open, router])

  // A tab whose note is gone (finished or deleted elsewhere) is not shown
  const opened = tabs.flatMap((tab) => {
    const note = notes.find((n) => n.id === tab.noteId) ?? (tab.snapshot?.doneAt ? tab.snapshot : undefined)
    return note ? [note] : []
  })
  const active = opened.find((n) => n.id === activeId)

  const panel = (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 bg-ink px-4 py-3 text-ink-foreground">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-highlight text-highlight-foreground">
          <StickyNote className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{t('title')}</p>
          <p className="truncate text-xs opacity-70">{dueCount > 0 ? t('dueCount', { count: dueCount }) : t('description')}</p>
        </div>
        <IconTooltip label={t('close')} side="bottom">
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 rounded-full text-ink-foreground hover:bg-white/15 hover:text-ink-foreground dark:hover:bg-white/15"
            onClick={() => notesDock.setOpen(false)}
            aria-label={t('close')}
          >
            <ChevronDown />
          </Button>
        </IconTooltip>
      </header>

      {opened.length > 0 && (
        <nav aria-label={t('tabs')} className="flex gap-1 overflow-x-auto border-b border-border px-2 py-1.5">
          <Button size="sm" variant={active ? 'ghost' : 'secondary'} className="shrink-0 rounded-full" onClick={() => notesDock.select(null)}>
            <MessagesSquare /> {t('stream')}
          </Button>
          {opened.map((n) => (
            <div key={n.id} className={cn('flex shrink-0 items-center rounded-full border border-transparent pr-0.5', NOTE_PAPER[n.color], active?.id === n.id && 'border-ring')}>
              <Button variant="ghost" size="sm" className="max-w-32 rounded-full pr-1 hover:bg-transparent dark:hover:bg-transparent" onClick={() => notesDock.select(n.id)}>
                <span className="truncate">{n.studentName ?? n.body}</span>
              </Button>
              <IconTooltip label={t('closeTab')} side="bottom">
                <Button variant="ghost" size="icon-xs" className="rounded-full" onClick={() => notesDock.closeTab(n.id)} aria-label={t('closeTab')}>
                  <X />
                </Button>
              </IconTooltip>
            </div>
          ))}
        </nav>
      )}

      {/* Both views stay mounted so scroll position and unsaved edits survive switching tabs */}
      <div className={cn('flex min-h-0 flex-1 flex-col', active && 'hidden')}>
        <NoteStream notes={notes} sending={optimistic.sending} />
        <NoteComposer onSending={(sent) => change({ sent })} />
      </div>
      {opened.map((n) => (
        <div
          key={n.id}
          className={cn(
            'min-h-0 flex-1 overflow-y-auto p-4 duration-200 animate-in fade-in slide-in-from-right-4 motion-reduce:animate-none',
            active?.id !== n.id && 'hidden'
          )}
        >
          <NoteEditor note={n} onClose={() => notesDock.closeTab(n.id)} onLeave={() => change({ gone: n.id })} />
        </div>
      ))}
    </div>
  )

  const launcher = (
    <Button
      size="icon"
      className="relative size-14 rounded-full shadow-xl transition-transform duration-200 hover:scale-105 active:scale-95"
      onClick={() => notesDock.setOpen(!open)}
      aria-expanded={open}
      aria-label={open ? t('close') : t('title')}
    >
      <StickyNote className={cn('size-6! transition-all duration-200', open && 'scale-0 rotate-90 opacity-0')} />
      <ChevronDown className={cn('absolute size-6! transition-all duration-200', !open && 'scale-0 -rotate-90 opacity-0')} />
      {dueCount > 0 && !open && (
        <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-semibold text-white tabular-nums">
          {dueCount}
        </span>
      )}
    </Button>
  )

  if (!inBrowser) return null

  if (mobile) {
    return (
      <div className="print:hidden">
        <div className={cn('fixed left-4 z-30', aboveBar)}>{launcher}</div>
        <Sheet open={open} onOpenChange={notesDock.setOpen} guardUnsaved={false}>
          <SheetContent side="bottom" showCloseButton={false} className="h-[90dvh] gap-0 overflow-hidden rounded-t-3xl p-0">
            <SheetTitle className="sr-only">{t('title')}</SheetTitle>
            <SheetDescription className="sr-only">{t('description')}</SheetDescription>
            {panel}
          </SheetContent>
        </Sheet>
      </div>
    )
  }

  return (
    <div className={cn('pointer-events-none fixed right-4 z-40 flex flex-col items-end gap-3 print:hidden', aboveBar)}>
      <section
        role="dialog"
        aria-label={t('title')}
        inert={!open}
        onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && notesDock.setOpen(false)}
        className={cn(
          'h-[36rem] max-h-[calc(100dvh-12rem)] w-96 origin-bottom-right overflow-hidden rounded-3xl border border-border bg-popover text-popover-foreground shadow-2xl',
          'transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          open ? 'pointer-events-auto visible translate-y-0 scale-100 opacity-100' : 'invisible translate-y-4 scale-90 opacity-0'
        )}
      >
        {panel}
      </section>
      <div className="pointer-events-auto">{launcher}</div>
    </div>
  )
}
