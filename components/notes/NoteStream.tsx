'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { BellRing, StickyNote } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { getDoneNotes } from '@/lib/actions/notes.actions'
import { notesDock, useNotesDock } from '@/lib/notes/dockStore'
import { NOTE_PAPER, type Note, type SendingNote } from '@/lib/notes/options'
import { NoteCard } from './NoteCard'

type View = 'all' | 'due' | 'done'

/** Notes as a conversation: the newest at the bottom, yours on the right, teammates' on the left. */
export function NoteStream({ notes, sending }: { notes: Note[]; sending: SendingNote[] }) {
  const t = useTranslations('notes')
  const { open } = useNotesDock()
  const [view, setView] = useState<View>('all')
  const [done, setDone] = useState<Note[] | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const loadDone = () => void getDoneNotes().then(setDone)
  const changeView = (next: string) => {
    if (!next) return
    setView(next as View)
    if (next === 'done') loadDone()
  }

  const due = notes.filter((n) => n.dueState === 'overdue' || n.dueState === 'today')
  const source = view === 'all' ? notes : view === 'due' ? due : done
  const shown = source && [...source].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const pending = view === 'all' ? sending : []
  const count = (shown?.length ?? 0) + pending.length

  // Like a chat: land on the newest message
  useEffect(() => {
    const el = scroller.current
    if (open && el) el.scrollTop = el.scrollHeight
  }, [open, view, count])

  const suggestions = [t('suggestions.forgot'), t('suggestions.classChange'), t('suggestions.studio')]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <ToggleGroup type="single" size="sm" value={view} onValueChange={changeView} aria-label={t('viewLabel')}>
          <ToggleGroupItem value="all" className="rounded-full px-3">
            {t('openTab')} <span className="text-muted-foreground tabular-nums">{notes.length}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="due" className="rounded-full px-3">
            <BellRing /> {t('dueTab')}
            {due.length > 0 && <span className="font-semibold text-danger tabular-nums">{due.length}</span>}
          </ToggleGroupItem>
          <ToggleGroupItem value="done" className="rounded-full px-3">
            {t('doneTab')}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth px-3 pb-3">
        {shown === null ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : count === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-highlight text-highlight-foreground">
              <StickyNote className="size-5" />
            </span>
            <p className="max-w-60 text-sm text-muted-foreground">
              {view === 'done' ? t('emptyDone') : view === 'due' ? t('emptyDue') : t('welcome')}
            </p>
            {view === 'all' && (
              <div className="flex flex-col items-center gap-1.5">
                {suggestions.map((s) => (
                  <Button key={s} variant="outline" size="sm" className="rounded-full font-normal" onClick={() => {
                    notesDock.setDraft({ text: s })
                    notesDock.newNote()
                  }}>
                    {s}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ) : (
          // mt-auto keeps a short conversation next to the composer
          <ul className="flex min-h-full flex-col justify-end gap-3">
            {shown.map((n) => (
              <li
                key={n.id}
                className={cn(
                  'flex max-w-[85%] flex-col gap-1 duration-300 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none',
                  n.mine ? 'items-end self-end' : 'items-start self-start'
                )}
              >
                <div className="w-full min-w-48">
                  <NoteCard
                    note={n}
                    onChanged={view === 'done' ? loadDone : undefined}
                    className={cn('rounded-2xl', n.mine ? 'rounded-br-sm' : 'rounded-bl-sm')}
                  />
                </div>
                <p className="px-1 text-[11px] text-muted-foreground">
                  {[n.mine ? null : n.authorName, n.createdLabel].filter(Boolean).join(' • ')}
                </p>
              </li>
            ))}
            {pending.map((n) => (
              <li key={`sending-${n.id}`} className="flex max-w-[85%] flex-col items-end gap-1 self-end duration-200 animate-in fade-in slide-in-from-bottom-4">
                <p className={cn('w-full min-w-48 rounded-2xl rounded-br-sm border border-foreground/10 p-3 text-sm break-words whitespace-pre-wrap opacity-70', NOTE_PAPER[n.color])}>
                  {n.body}
                </p>
                <p className="flex items-center gap-1 px-1 text-[11px] text-muted-foreground">
                  <Spinner className="size-3" /> {t('sending')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
