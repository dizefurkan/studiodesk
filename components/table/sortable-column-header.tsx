'use client'

import type { Column } from '@tanstack/react-table'
import { useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Translated column header that sorts the column on click (keys under `table.*`):
 * `header: ({ column }) => <SortableColumnHeader column={column} k="name" />`.
 * Clicking cycles ascending → descending → unsorted.
 */
export function SortableColumnHeader<TData, TValue>({ column, k }: { column: Column<TData, TValue>; k: string }) {
  const t = useTranslations('table')
  const sorted = column.getIsSorted()
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ArrowUpDown
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2 h-8 px-2"
      onClick={column.getToggleSortingHandler()}
      aria-label={t('sortBy', { column: t(k) })}
    >
      {t(k)}
      <Icon className={cn(!sorted && 'text-muted-foreground')} />
    </Button>
  )
}
