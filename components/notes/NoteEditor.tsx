'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, RotateCcw, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { IconTooltip } from '@/components/common/IconTooltip'
import { DatePicker } from '@/components/common/DatePicker'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { daysFromToday, localDateTimeIso } from '@/components/crm/ReminderDialog'
import { useServerAction } from '@/hooks/useServerAction'
import { deleteNote, saveNote, setNoteDone } from '@/lib/actions/notes.actions'
import { NOTE_MAX_LENGTH, NOTE_PAPER, type Note, type NoteColor } from '@/lib/notes/options'
import { defaultReminderTime, timeOf } from '@/lib/notes/due'
import { ColorDots } from './ColorDots'
import { PinToggle, VisibilityToggle } from './NoteToggles'
import { StudentPicker, type PickedStudent } from './StudentPicker'

/** An opened note: text, student, reminder, colour and who sees it. */
export function NoteEditor({
  note,
  onClose,
  onLeave,
}: {
  note: Note
  onClose: () => void
  /** The note is leaving the open list (finished or deleted): hide it right away */
  onLeave: () => void
}) {
  const t = useTranslations('notes')
  const confirm = useConfirm()
  const { pending, run } = useServerAction()
  const [body, setBody] = useState(note.body)
  const [color, setColor] = useState<NoteColor>(note.color)
  const [isPrivate, setPrivate] = useState(note.isPrivate)
  const [pinned, setPinned] = useState(note.pinned)
  const [student, setStudent] = useState<PickedStudent | null>(
    note.studentId ? { id: note.studentId, name: note.studentName ?? '' } : null
  )
  const [due, setDue] = useState<{ date: Date; time: string } | null>(() => {
    if (!note.dueAt) return null
    const d = new Date(note.dueAt)
    return { date: d, time: timeOf(d) }
  })

  const pickDay = (date: Date) => setDue((prev) => ({ date, time: prev?.time ?? defaultReminderTime(date) }))
  const quick: [string, number][] = [
    [t('today'), 0],
    [t('tomorrow'), 1],
    [t('nextWeek'), 7],
  ]

  const save = () => {
    if (!body.trim() || pending) return
    run(
      () =>
        saveNote(
          {
            body,
            color,
            isPrivate,
            pinned,
            dueAt: due ? localDateTimeIso(due.date, due.time) : null,
            studentId: student?.id ?? null,
          },
          note.id
        ),
      { success: t('saved'), onSuccess: onClose }
    )
  }

  // Finishing and deleting don't wait for the server; a failure brings the note back with a message
  const leave = (action: () => Promise<{ error?: string }>, success: string) =>
    run(
      async () => {
        onLeave()
        onClose()
        return action()
      },
      { success }
    )

  const toggleDone = () => leave(() => setNoteDone(note.id, !note.doneAt), note.doneAt ? t('reopened') : t('completed'))

  const remove = async () => {
    if (!(await confirm({ title: t('deleteTitle'), description: t('deleteDescription'), destructive: true }))) return
    leave(() => deleteNote(note.id), t('deleted'))
  }

  return (
    <div className="space-y-3">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          // Enter saves, Shift+Enter starts a new line
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            save()
          }
        }}
        placeholder={t('bodyPlaceholder')}
        aria-label={t('body')}
        maxLength={NOTE_MAX_LENGTH}
        className={cn('max-h-48 min-h-20 resize-none border-foreground/10 dark:bg-transparent', NOTE_PAPER[color])}
      />

      <StudentPicker value={student} onChange={setStudent} />

      <div className="space-y-2">
        <div className="flex flex-wrap gap-1">
          {quick.map(([label, days]) => (
            <Button
              key={days}
              type="button"
              size="xs"
              variant={due && due.date.toDateString() === daysFromToday(days).toDateString() ? 'secondary' : 'outline'}
              onClick={() => pickDay(daysFromToday(days))}
            >
              {label}
            </Button>
          ))}
          {due && (
            <Button type="button" size="xs" variant="ghost" onClick={() => setDue(null)}>
              {t('noReminder')}
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <DatePicker value={due?.date} onDateChange={pickDay} placeholder={t('reminderDate')} className="h-8 min-w-0 flex-1" />
          {due && (
            <Input
              type="time"
              value={due.time}
              onChange={(e) => setDue({ ...due, time: e.target.value })}
              aria-label={t('reminderTime')}
              className="w-28"
            />
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ColorDots value={color} onChange={setColor} />
        <div className="flex gap-1">
          <PinToggle pinned={pinned} onChange={setPinned} />
          {note.mine && <VisibilityToggle isPrivate={isPrivate} onChange={setPrivate} />}
        </div>
      </div>

      <div className="flex items-center gap-1 border-t border-border pt-3">
        {note.canDelete && (
          <IconTooltip label={t('delete')}>
            <Button type="button" variant="ghost" size="icon-sm" onClick={remove} disabled={pending} aria-label={t('delete')}>
              <Trash2 />
            </Button>
          </IconTooltip>
        )}
        <Button type="button" variant="outline" size="sm" onClick={toggleDone} disabled={pending}>
          {note.doneAt ? <RotateCcw /> : <Check />} {note.doneAt ? t('reopen') : t('done')}
        </Button>
        <Button type="button" size="sm" className="ml-auto" onClick={save} disabled={pending || !body.trim()}>
          {pending && <Spinner />} {t('save')}
        </Button>
      </div>
      {note.authorName && <p className="text-xs text-muted-foreground">{t('writtenBy', { name: note.authorName })}</p>}
    </div>
  )
}
