/**
 * Planned classes (Ön kayıt sınıfları): values shared by server actions and the UI (client-safe).
 * They mirror the CHECK constraints in supabase/migrations/20261208000000_planned_classes.sql.
 */

/** Where a person stands for a planned class, in list order. */
export const ENTRY_STATUSES = ['confirmed', 'deposit', 'maybe', 'other_date', 'cancelled'] as const
export type EntryStatus = (typeof ENTRY_STATUSES)[number]
/** Statuses that count as "coming" for capacity */
export const COMMITTED_ENTRY_STATUSES: readonly EntryStatus[] = ['confirmed', 'deposit']

export const PLANNED_CLASS_STATUSES = ['planned', 'opened', 'cancelled'] as const
export type PlannedClassStatus = (typeof PLANNED_CLASS_STATUSES)[number]

export const isEntryStatus = (v: unknown): v is EntryStatus => (ENTRY_STATUSES as readonly unknown[]).includes(v)
export const isPlannedClassStatus = (v: unknown): v is PlannedClassStatus =>
  (PLANNED_CLASS_STATUSES as readonly unknown[]).includes(v)
