import { getOpenNotes } from '@/lib/actions/notes.actions'
import { NotesDock } from './NotesDock'

/** Loads the notes for the dock; wrap in Suspense so no page waits for it. */
export async function NotesDockLoader() {
  return <NotesDock notes={await getOpenNotes()} />
}
