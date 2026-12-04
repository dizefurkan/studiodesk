'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { notesDock } from '@/lib/notes/dockStore'
import type { Note } from '@/lib/notes/options'
import { NoteCard } from './NoteCard'

/** A student's sticky notes on their page, with the finished ones behind a toggle. */
export function StudentNotes({
  studentId,
  studentName,
  open,
  done,
}: {
  studentId: string
  studentName: string
  open: Note[]
  done: Note[]
}) {
  const t = useTranslations('notes')
  const [showDone, setShowDone] = useState(false)
  return (
    <Card className="gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t('title')}</h2>
        <Button variant="outline" size="sm" onClick={() => notesDock.newNote({ id: studentId, name: studentName })}>
          <Plus /> {t('add')}
        </Button>
      </div>
      {open.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('emptyStudent')}</p>
      ) : (
        open.map((n) => <NoteCard key={n.id} note={n} showStudent={false} />)
      )}
      {done.length > 0 && (
        <>
          <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => setShowDone((v) => !v)}>
            {showDone ? t('hideDone') : t('showDone', { count: done.length })}
          </Button>
          {showDone && done.map((n) => <NoteCard key={n.id} note={n} showStudent={false} />)}
        </>
      )}
    </Card>
  )
}
