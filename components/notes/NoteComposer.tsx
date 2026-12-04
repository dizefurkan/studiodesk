'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { IconTooltip } from '@/components/common/IconTooltip'
import { daysFromToday, localDateTimeIso } from '@/components/crm/ReminderDialog'
import { useServerAction } from '@/hooks/useServerAction'
import { saveNote } from '@/lib/actions/notes.actions'
import { EMPTY_DRAFT, notesDock, useNotesDock } from '@/lib/notes/dockStore'
import { defaultReminderTime } from '@/lib/notes/due'
import { NOTE_MAX_LENGTH, NOTE_PAPER, type SendingNote } from '@/lib/notes/options'
import { ColorDots } from './ColorDots'
import { VisibilityToggle } from './NoteToggles'
import { StudentPicker } from './StudentPicker'

let sendCount = 0

/** The chat-style entry at the bottom of the panel: write, press Enter, the note appears above. */
export function NoteComposer({ onSending }: { onSending: (note: SendingNote) => void }) {
  const t = useTranslations('notes')
  const { open, draft, composeRequest } = useNotesDock()
  const { run } = useServerAction()
  const input = useRef<HTMLTextAreaElement>(null)

  // Focus when the panel opens or "add note" is pressed somewhere (not on phones: no surprise keyboard)
  useEffect(() => {
    if (!open || !window.matchMedia('(pointer: fine)').matches) return
    const frame = requestAnimationFrame(() => input.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open, composeRequest])

  const canSend = !!draft.text.trim()

  // The note shows up at once and the composer is free for the next one
  const send = () => {
    if (!canSend) return
    const sent = draft
    const date = sent.dueDays === null ? null : daysFromToday(sent.dueDays)
    notesDock.setDraft({ ...EMPTY_DRAFT, color: sent.color })
    run(async () => {
      onSending({ id: ++sendCount, body: sent.text, color: sent.color })
      const res = await saveNote({
        body: sent.text,
        color: sent.color,
        isPrivate: sent.isPrivate,
        pinned: false,
        dueAt: date ? localDateTimeIso(date, defaultReminderTime(date)) : null,
        studentId: sent.student?.id ?? null,
      })
      if (res.error) notesDock.restoreDraft(sent)
      return res
    })
  }

  const reminders: [string, number][] = [
    [t('today'), 0],
    [t('tomorrow'), 1],
    [t('nextWeek'), 7],
  ]

  return (
    <div className="space-y-2 border-t border-border p-3">
      <div className="flex flex-wrap items-center gap-1">
        {reminders.map(([label, days]) => (
          <Button
            key={days}
            type="button"
            size="xs"
            variant={draft.dueDays === days ? 'default' : 'outline'}
            aria-pressed={draft.dueDays === days}
            className="rounded-full"
            onClick={() => notesDock.setDraft({ dueDays: draft.dueDays === days ? null : days })}
          >
            {label}
          </Button>
        ))}
        <div className="ml-auto">
          <ColorDots value={draft.color} onChange={(color) => notesDock.setDraft({ color })} />
        </div>
      </div>
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <StudentPicker value={draft.student} onChange={(student) => notesDock.setDraft({ student })} />
        </div>
        <VisibilityToggle isPrivate={draft.isPrivate} onChange={(isPrivate) => notesDock.setDraft({ isPrivate })} />
      </div>
      <div
        className={cn(
          'flex items-end gap-2 rounded-3xl border border-input py-1.5 pr-1.5 pl-2 transition-colors focus-within:border-ring',
          NOTE_PAPER[draft.color]
        )}
      >
        <Textarea
          ref={input}
          value={draft.text}
          onChange={(e) => notesDock.setDraft({ text: e.target.value })}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter starts a new line
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
          rows={1}
          maxLength={NOTE_MAX_LENGTH}
          placeholder={t('composerPlaceholder')}
          aria-label={t('body')}
          className="max-h-32 min-h-9 resize-none border-0 bg-transparent py-1.5 focus-visible:ring-0 dark:bg-transparent"
        />
        <IconTooltip label={t('send')}>
          <Button type="button" size="icon" className="shrink-0 rounded-full" onClick={send} disabled={!canSend} aria-label={t('send')}>
            <ArrowUp />
          </Button>
        </IconTooltip>
      </div>
    </div>
  )
}
