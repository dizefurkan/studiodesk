import type { ActionData } from '@/lib/types/actions'
import type { getPlannedClass, getPlannedClasses } from '@/lib/actions/planned-classes.actions'

export type PlannedClassesOverview = ActionData<typeof getPlannedClasses>
export type PlannedClassListItem = PlannedClassesOverview['classes'][number]
export type PlannedClassOptions = PlannedClassesOverview['options']

export type PlannedClassDetail = ActionData<typeof getPlannedClass>
export type PlannedClassInfo = PlannedClassDetail['plannedClass']
export type PlannedClassEntry = PlannedClassDetail['entries'][number]
export type OtherPlannedClass = PlannedClassDetail['otherClasses'][number]

/** A date-only string ("2026-12-23") as a local Date (no time-zone shift) */
export const dateOnlyToDate = (value: string | null | undefined) => {
  if (!value) return undefined
  const [y, m, d] = value.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Value used by Select for "nothing chosen" (Radix Select can't hold an empty string) */
export const NONE = '__none__'
