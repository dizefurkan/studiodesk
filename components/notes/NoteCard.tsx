'use client'

import { useOptimistic } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Clock, Lock, Pin, RotateCcw } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { IconTooltip } from '@/components/common/IconTooltip'
import { useServerAction } from '@/hooks/useServerAction'
import { setNoteDone } from '@/lib/actions/notes.actions'
import { notesDock } from '@/lib/notes/dockStore'
import { NOTE_PAPER, type Note } from '@/lib/notes/options'

/** A sticky note in a list or on the board. Clicking the text opens it in the dock. */
export function NoteCard({
  note,
  showStudent = true,
  onChanged,
  className,
}: {
  note: Note
  showStudent?: boolean
  onChanged?: () => void
  className?: string
}) {
  const t = useTranslations('notes')
  const { pending, run } = useServerAction()
  // The tick answers at once; the list follows when the server has saved
  const [done, setDone] = useOptimistic(!!note.doneAt)
  const toggle = () => {
    const next = !done
    run(
      async () => {
        setDone(next)
        return setNoteDone(note.id, next)
      },
      { success: next ? t('completed') : t('reopened'), onSuccess: onChanged }
    )
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5 rounded-lg border border-foreground/10 p-3 shadow-sm transition-shadow hover:shadow-md', NOTE_PAPER[note.color], done && 'opacity-70', className)}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {showStudent &&
            (note.studentId ? (
              <Link href={`/dashboard/students/${note.studentId}`} className="block truncate text-sm font-semibold hover:underline">
                {note.studentName}
              </Link>
            ) : (
              <p className="truncate text-xs font-medium text-muted-foreground">{t('general')}</p>
            ))}
        </div>
        {note.pinned && (
          <IconTooltip label={t('pinned')}>
            <span className="shrink-0 text-muted-foreground" aria-label={t('pinned')}>
              <Pin className="size-3.5" />
            </span>
          </IconTooltip>
        )}
        {note.isPrivate && (
          <IconTooltip label={t('privateHint')}>
            <span className="shrink-0 text-muted-foreground" aria-label={t('onlyMe')}>
              <Lock className="size-3.5" />
            </span>
          </IconTooltip>
        )}
      </div>
      <Button
        variant="ghost"
        onClick={() => notesDock.openNote(note)}
        className={cn(
          'h-auto w-full flex-1 items-start justify-start rounded-sm p-0 text-left font-normal whitespace-pre-wrap hover:bg-transparent dark:hover:bg-transparent',
          done && 'line-through'
        )}
      >
        <span className="line-clamp-4 min-w-0 break-words">{note.body}</span>
      </Button>
      <div className="flex items-center justify-between gap-2">
        <p
          className={cn(
            'flex min-w-0 items-center gap-1 text-xs text-muted-foreground',
            !done && note.dueState === 'overdue' && 'font-medium text-danger',
            !done && note.dueState === 'today' && 'font-medium text-foreground'
          )}
        >
          {note.dueLabel && (
            <>
              <Clock className="size-3 shrink-0" />
              <span className="truncate">
                {!done && note.dueState === 'overdue' && `${t('overdue')} · `}
                {note.dueLabel}
              </span>
            </>
          )}
        </p>
        <IconTooltip label={done ? t('reopen') : t('done')}>
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={pending}
            onClick={toggle}
            aria-label={done ? t('reopen') : t('done')}
          >
            {done ? <RotateCcw /> : <Check />}
          </Button>
        </IconTooltip>
      </div>
    </div>
  )
}
