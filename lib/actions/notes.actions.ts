'use server'

import { cache } from 'react'
import { getLocale } from 'next-intl/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUser } from '@/lib/auth/getCurrentUser'
import { getOrganization } from '@/lib/auth/getOrganization'
import { actionError } from '@/lib/i18n/actionError'
import { todayInTimeZone } from '@/lib/i18n/dates'
import { NOTE_COLORS, NOTE_MAX_LENGTH, type Note, type NoteColor, type NoteInput } from '@/lib/notes/options'
import type { Tables, TablesUpdate } from '@/lib/types/database.types'

/**
 * Sticky notes. Every member of the studio (instructors too) writes notes and works with the
 * team's; a private note exists only for its author. Reads go through the RLS client, which
 * enforces that; writes use the service role after the same client proved access.
 */

const NOTE_COLUMNS = '*, students(first_name, last_name)'
type NoteRow = Tables<'notes'> & { students: { first_name: string; last_name: string } | null }

const getNoteAccess = cache(async () => {
  const user = await getCurrentUser()
  if (!user) return null
  const organization = await getOrganization()
  if (!organization) return null
  const { data: membership } = await createAdminClient()
    .from('organization_users')
    .select('role')
    .eq('organization_id', organization.id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!membership) return null
  return {
    userId: user.id,
    organizationId: organization.id,
    timezone: organization.timezone,
    isManager: membership.role === 'owner' || membership.role === 'manager',
  }
})

type Access = NonNullable<Awaited<ReturnType<typeof getNoteAccess>>>

async function toNotes(access: Access, rows: NoteRow[]): Promise<Note[]> {
  const locale = await getLocale()
  const timeZone = access.timezone || undefined
  const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone })
  const day = new Intl.DateTimeFormat('en-CA', { timeZone })
  const today = todayInTimeZone(access.timezone)

  const authorIds = [...new Set(rows.flatMap((r) => (r.created_by ? [r.created_by] : [])))]
  const { data: authors } = authorIds.length
    ? await createAdminClient().from('profiles').select('id, full_name').in('id', authorIds)
    : { data: [] }
  const names = new Map((authors ?? []).map((a) => [a.id, a.full_name]))
  const now = Date.now()

  return rows.map((r) => {
    const due = r.due_at ? new Date(r.due_at) : null
    return {
      id: r.id,
      body: r.body,
      color: r.color as NoteColor,
      isPrivate: r.visibility === 'private',
      pinned: r.pinned,
      dueAt: r.due_at,
      dueState: !due ? null : due.getTime() < now ? 'overdue' : day.format(due) === today ? 'today' : 'later',
      dueLabel: due ? format.format(due) : null,
      doneAt: r.done_at,
      createdAt: r.created_at,
      createdLabel: format.format(new Date(r.created_at)),
      studentId: r.student_id,
      studentName: r.students ? `${r.students.first_name} ${r.students.last_name}` : null,
      authorName: r.created_by ? (names.get(r.created_by) ?? null) : null,
      mine: r.created_by === access.userId,
      canDelete: r.created_by === access.userId || access.isManager,
    }
  })
}

/** Overdue and today's reminders first, then pinned notes, then upcoming ones, then the newest */
function byUrgency(a: Note, b: Note) {
  const rank = (n: Note) => (n.dueState === 'overdue' ? 0 : n.dueState === 'today' ? 1 : n.pinned ? 2 : n.dueState ? 3 : 4)
  return rank(a) - rank(b) || (a.dueAt && b.dueAt ? a.dueAt.localeCompare(b.dueAt) : 0)
}

const loadNotes = cache(async (done: boolean, studentId: string | null): Promise<Note[]> => {
  const access = await getNoteAccess()
  if (!access) return []
  const supabase = await createServerSupabaseClient()
  let query = supabase
    .from('notes')
    .select(NOTE_COLUMNS)
    .eq('organization_id', access.organizationId)
    .is('deleted_at', null)
  query = done ? query.not('done_at', 'is', null).order('done_at', { ascending: false }).limit(30) : query.is('done_at', null).order('created_at', { ascending: false }).limit(200)
  if (studentId) query = query.eq('student_id', studentId)
  const { data, error } = await query
  if (error) {
    console.error('[loadNotes]', error)
    return []
  }
  const notes = await toNotes(access, data)
  return done ? notes : notes.sort(byUrgency)
})

export async function getOpenNotes(): Promise<Note[]> {
  return loadNotes(false, null)
}

export async function getDoneNotes(): Promise<Note[]> {
  return loadNotes(true, null)
}

export async function getStudentNotes(studentId: string): Promise<{ open: Note[]; done: Note[] }> {
  const [open, done] = await Promise.all([loadNotes(false, studentId), loadNotes(true, studentId)])
  return { open, done }
}

/** Active students, for linking a note */
export async function getNoteStudents(): Promise<Array<{ id: string; name: string }>> {
  const access = await getNoteAccess()
  if (!access) return []
  const { data } = await createAdminClient()
    .from('students')
    .select('id, first_name, last_name')
    .eq('organization_id', access.organizationId)
    .is('deleted_at', null)
    .eq('is_active', true)
    .order('first_name')
  return (data ?? []).map((s) => ({ id: s.id, name: `${s.first_name} ${s.last_name}` }))
}

/** The note, only if the signed-in user may see it */
async function visibleNote(access: Access, id: string) {
  const supabase = await createServerSupabaseClient()
  const { data } = await supabase
    .from('notes')
    .select('id, created_by, visibility')
    .eq('id', id)
    .eq('organization_id', access.organizationId)
    .is('deleted_at', null)
    .maybeSingle()
  return data
}

export async function saveNote(input: NoteInput, id?: string): Promise<{ error?: string }> {
  const access = await getNoteAccess()
  if (!access) return { error: await actionError('notAuthenticated') }

  const body = (input.body ?? '').trim().slice(0, NOTE_MAX_LENGTH)
  if (!body) return { error: await actionError('noteBodyRequired') }
  if (!NOTE_COLORS.includes(input.color)) return { error: await actionError('invalidInput') }
  const due = input.dueAt ? new Date(input.dueAt) : null
  if (due && Number.isNaN(due.getTime())) return { error: await actionError('invalidDate') }

  const admin = createAdminClient()
  if (input.studentId) {
    const { data: student } = await admin
      .from('students')
      .select('id')
      .eq('id', input.studentId)
      .eq('organization_id', access.organizationId)
      .maybeSingle()
    if (!student) return { error: await actionError('studentNotFound') }
  }

  const values = {
    body,
    color: input.color,
    pinned: !!input.pinned,
    due_at: due?.toISOString() ?? null,
    student_id: input.studentId || null,
  }
  const visibility = input.isPrivate ? 'private' : 'team'

  if (!id) {
    const { error } = await admin
      .from('notes')
      .insert({ ...values, visibility, organization_id: access.organizationId, created_by: access.userId })
    if (error) {
      console.error('[saveNote]', error)
      return { error: await actionError('saveNoteFailed') }
    }
    return {}
  }

  const note = await visibleNote(access, id)
  if (!note) return { error: await actionError('noteNotFound') }
  const changes: TablesUpdate<'notes'> = { ...values }
  // Only the author decides who sees a note
  if (note.created_by === access.userId) changes.visibility = visibility
  const { error } = await admin.from('notes').update(changes).eq('id', id).eq('organization_id', access.organizationId)
  if (error) {
    console.error('[saveNote]', error)
    return { error: await actionError('saveNoteFailed') }
  }
  return {}
}

async function updateNote(id: string, changes: TablesUpdate<'notes'>): Promise<{ error?: string }> {
  const access = await getNoteAccess()
  if (!access) return { error: await actionError('notAuthenticated') }
  if (!(await visibleNote(access, id))) return { error: await actionError('noteNotFound') }
  const { error } = await createAdminClient()
    .from('notes')
    .update(changes)
    .eq('id', id)
    .eq('organization_id', access.organizationId)
  if (error) {
    console.error('[updateNote]', error)
    return { error: await actionError('saveNoteFailed') }
  }
  return {}
}

export async function setNoteDone(id: string, done: boolean): Promise<{ error?: string }> {
  const user = await getCurrentUser()
  return updateNote(id, { done_at: done ? new Date().toISOString() : null, done_by: done ? (user?.id ?? null) : null })
}

/** Hidden, not erased. Only the author, owners and managers. */
export async function deleteNote(id: string): Promise<{ error?: string }> {
  const access = await getNoteAccess()
  if (!access) return { error: await actionError('notAuthenticated') }
  const note = await visibleNote(access, id)
  if (!note) return { error: await actionError('noteNotFound') }
  if (note.created_by !== access.userId && !access.isManager) return { error: await actionError('noteDeleteForbidden') }
  return updateNote(id, { deleted_at: new Date().toISOString(), deleted_by: access.userId })
}
