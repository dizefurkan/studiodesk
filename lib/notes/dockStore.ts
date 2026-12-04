'use client'

import { useSyncExternalStore } from 'react'
import type { Note, NoteColor } from './options'

/**
 * The notes assistant: a chat-like panel with a stream of notes, a composer, and tabs for the
 * notes that were opened. Anything in the app can open it. Open tabs survive a reload (only
 * their ids are stored, so note text never lands in localStorage).
 */
export type NoteTab = {
  noteId: string
  /** The note as it was when opened, for notes that aren't in the open list (done ones) */
  snapshot?: Note
}

/** What is being typed in the composer; kept here so closing the panel loses nothing */
export type NoteDraft = {
  text: string
  student: { id: string; name: string } | null
  /** Reminder in this many days */
  dueDays: number | null
  color: NoteColor
  isPrivate: boolean
}

export const EMPTY_DRAFT: NoteDraft = { text: '', student: null, dueDays: null, color: 'yellow', isPrivate: false }

type DockState = {
  open: boolean
  tabs: NoteTab[]
  /** Tab in front; null = the stream */
  activeId: string | null
  draft: NoteDraft
  /** Bumped when the composer should take the focus */
  composeRequest: number
}

const STORAGE_KEY = 'notes_dock'
const EMPTY: DockState = { open: false, tabs: [], activeId: null, draft: EMPTY_DRAFT, composeRequest: 0 }

let state: DockState | null = null
const listeners = new Set<() => void>()

function load(): DockState {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]') as Array<{ noteId: string }>
    return { ...EMPTY, tabs: saved.flatMap((t) => (t.noteId ? [{ noteId: t.noteId }] : [])) }
  } catch {
    return EMPTY
  }
}

const current = () => (state ??= load())

function set(patch: Partial<DockState>) {
  const previous = current()
  state = { ...previous, ...patch }
  if (patch.tabs) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tabs.map((t) => ({ noteId: t.noteId }))))
    } catch {
      // Storage may be unavailable (private mode): tabs still work for this visit
    }
  }
  listeners.forEach((l) => l())
}

export const notesDock = {
  setOpen: (open: boolean) => set({ open }),
  /** The panel on its stream */
  showStream: () => set({ open: true, activeId: null }),
  openNote: (note: Note) => {
    const { tabs } = current()
    const tab = { noteId: note.id, snapshot: note }
    set({
      open: true,
      activeId: note.id,
      tabs: tabs.some((t) => t.noteId === note.id) ? tabs.map((t) => (t.noteId === note.id ? tab : t)) : [...tabs, tab],
    })
  },
  /** The composer, optionally already about a student */
  newNote: (student?: { id: string; name: string }) => {
    const s = current()
    set({
      open: true,
      activeId: null,
      draft: student ? { ...s.draft, student } : s.draft,
      composeRequest: s.composeRequest + 1,
    })
  },
  select: (noteId: string | null) => set({ activeId: noteId }),
  closeTab: (noteId: string) => {
    const s = current()
    set({ tabs: s.tabs.filter((t) => t.noteId !== noteId), activeId: s.activeId === noteId ? null : s.activeId })
  },
  setDraft: (patch: Partial<NoteDraft>) => set({ draft: { ...current().draft, ...patch } }),
  /** Puts a failed note back, unless something new is already being typed */
  restoreDraft: (draft: NoteDraft) => {
    if (!current().draft.text) set({ draft })
  },
}

const subscribe = (onChange: () => void) => {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

export function useNotesDock() {
  return useSyncExternalStore(subscribe, current, () => EMPTY)
}
