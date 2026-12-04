export const NOTE_COLORS = ['yellow', 'green', 'blue', 'pink'] as const
export type NoteColor = (typeof NOTE_COLORS)[number]

export const NOTE_MAX_LENGTH = 1000

/** Sticky-note paper (tokens in app/globals.css) */
export const NOTE_PAPER: Record<NoteColor, string> = {
  yellow: 'bg-note-yellow',
  green: 'bg-note-green',
  blue: 'bg-note-blue',
  pink: 'bg-note-pink',
}

export type Note = {
  id: string
  body: string
  color: NoteColor
  isPrivate: boolean
  pinned: boolean
  dueAt: string | null
  /** Computed on the server in the studio's time zone */
  dueState: 'overdue' | 'today' | 'later' | null
  dueLabel: string | null
  doneAt: string | null
  createdAt: string
  createdLabel: string
  studentId: string | null
  studentName: string | null
  authorName: string | null
  /** Written by the signed-in user: only they may change who sees it */
  mine: boolean
  canDelete: boolean
}

export type NoteInput = {
  body: string
  color: NoteColor
  isPrivate: boolean
  pinned: boolean
  dueAt: string | null
  studentId: string | null
}

/** A note that was sent but isn't back from the server yet */
export type SendingNote = { id: number; body: string; color: NoteColor }
