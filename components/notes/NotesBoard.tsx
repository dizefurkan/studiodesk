'use client'

import { useTranslations } from 'next-intl'
import { ArrowRight, Plus, StickyNote } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { notesDock } from '@/lib/notes/dockStore'
import type { Note } from '@/lib/notes/options'
import { NoteCard } from './NoteCard'

const SHOWN = 8

/** The notes on the home screen, most urgent first. */
export function NotesBoard({ notes }: { notes: Note[] }) {
  const t = useTranslations('notes')
  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="border-b border-border pb-4">
        <CardTitle className="flex items-center gap-2">
          <StickyNote className="size-4" /> {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
        <CardAction className="flex gap-1">
          {notes.length > SHOWN && (
            <Button variant="ghost" size="sm" onClick={() => notesDock.showStream()}>
              {t('seeAll', { count: notes.length })} <ArrowRight />
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => notesDock.newNote()}>
            <Plus /> {t('add')}
          </Button>
        </CardAction>
      </CardHeader>
      {notes.length === 0 ? (
        <CardContent className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</CardContent>
      ) : (
        <CardContent className="grid gap-3 py-4 sm:grid-cols-2 lg:grid-cols-4">
          {notes.slice(0, SHOWN).map((n) => (
            <NoteCard key={n.id} note={n} />
          ))}
        </CardContent>
      )}
    </Card>
  )
}
