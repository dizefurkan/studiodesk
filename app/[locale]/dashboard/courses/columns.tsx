'use client'

import { Link } from '@/i18n/navigation'
import { ColumnDef } from '@tanstack/react-table'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Edit2, Trash2 } from 'lucide-react'
import { formatTime } from '@/lib/utils/formatTime'
import { ColumnHeader } from '@/components/table/column-header'
import { CourseInstructorsCell } from '@/components/courses/CourseInstructorsCell'

export interface Course {
  id: string
  name: string
  day_of_week: number
  start_time: string
  end_time: string
  branch_id: string
  dance_type_id: string
  branches?: { name: string }
  dance_types?: { name: string }
  course_instructors?: Array<{ instructors?: { id: string; first_name: string; last_name: string } }>
  studentCount?: number
  attendanceCount?: number
  /** Labels such as level ("Başlangıç") */
  labels?: Array<{ id: string; name: string }>
}

interface ColumnsProps {
  onDelete: (course: Course) => void
  /** Weekday names in the app locale, index 0 = Sunday (from useLocaleNames). */
  days: string[]
  visibleColumns?: {
    name?: boolean
    branch?: boolean
    danceType?: boolean
    schedule?: boolean
    students?: boolean
    instructors?: boolean
    attendance?: boolean
    actions?: boolean
  }
}

export function getCourseColumns({
  onDelete,
  days,
  visibleColumns = {
    name: true,
    branch: true,
    danceType: true,
    schedule: true,
    students: true,
    instructors: true,
    attendance: true,
    actions: true,
  },
}: ColumnsProps): ColumnDef<Course>[] {
  const columns: ColumnDef<Course>[] = []

  if (visibleColumns.name !== false) {
    columns.push({
      accessorKey: 'name',
      header: () => <ColumnHeader k="name" />,
      cell: ({ row }) => (
        <div className="min-w-0 space-y-1">
          <Link
            href={`/dashboard/courses/${row.original.id}`}
            className="font-medium text-foreground hover:text-primary"
          >
            {row.original.name}
          </Link>
          {!!row.original.labels?.length && (
            <div className="flex flex-wrap gap-1">
              {row.original.labels.map((l) => (
                <Badge key={l.id} variant="outline" className="font-normal">
                  {l.name}
                </Badge>
              ))}
            </div>
          )}
        </div>
      ),
    })
  }

  if (visibleColumns.branch !== false) {
    columns.push({
      accessorKey: 'branch_id',
      header: () => <ColumnHeader k="branch" />,
      cell: ({ row }) => (
        <Badge className="bg-primary/10 text-primary">
          {row.original.branches?.name || '-'}
        </Badge>
      ),
    })
  }

  if (visibleColumns.danceType !== false) {
    columns.push({
      accessorKey: 'dance_type_id',
      header: () => <ColumnHeader k="danceType" />,
      cell: ({ row }) => (
        <Badge className="bg-purple-50 text-purple-700 dark:bg-purple-900 dark:text-purple-200">
          {row.original.dance_types?.name || '-'}
        </Badge>
      ),
    })
  }

  if (visibleColumns.schedule !== false) {
    columns.push({
      id: 'schedule',
      header: () => <ColumnHeader k="schedule" />,
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {days[row.original.day_of_week]} {formatTime(row.original.start_time)} - {formatTime(row.original.end_time)}
        </span>
      ),
    })
  }

  if (visibleColumns.students !== false) {
    columns.push({
      accessorKey: 'studentCount',
      header: () => <ColumnHeader k="students" />,
      cell: ({ row }) => (
        <Badge className="bg-cyan-50 text-cyan-700 dark:bg-cyan-900 dark:text-cyan-200">
          {row.original.studentCount || 0}
        </Badge>
      ),
    })
  }

  if (visibleColumns.instructors !== false) {
    columns.push({
      id: 'instructors',
      header: () => <ColumnHeader k="instructors" />,
      cell: ({ row }) => (
        <CourseInstructorsCell
          instructors={(row.original.course_instructors || []).flatMap((ci) => (ci.instructors ? [ci.instructors] : []))}
        />
      ),
    })
  }

  if (visibleColumns.attendance !== false) {
    columns.push({
      accessorKey: 'attendanceCount',
      header: () => <ColumnHeader k="attendance" />,
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">{row.original.attendanceCount || 0}</span>
      ),
    })
  }

  if (visibleColumns.actions !== false) {
    columns.push({
      id: 'actions',
      header: () => <ColumnHeader k="actions" />,
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <Link href={`/dashboard/courses/${row.original.id}/edit`}>
            <Button
              variant="ghost"
              size="sm"
              className="text-primary hover:bg-primary/10"
            >
              <Edit2 size={16} />
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:bg-destructive/10"
            onClick={() => onDelete(row.original)}
          >
            <Trash2 size={16} />
          </Button>
        </div>
      ),
    })
  }

  return columns
}
