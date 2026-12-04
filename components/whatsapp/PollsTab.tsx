'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ColumnDef } from '@tanstack/react-table'
import { ChevronRight } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/table/data-table'
import { ColumnHeader } from '@/components/table/column-header'
import { EmptyState } from '@/components/common/EmptyState'
import { FormattedDate } from '@/components/common/FormattedDate'
import type { WhatsAppOverview } from './WhatsAppClient'

type Poll = WhatsAppOverview['polls'][number]

export function PollsTab({ polls, connected }: { polls: Poll[]; connected: boolean }) {
  const t = useTranslations('whatsapp.polls')
  const [search, setSearch] = useState('')

  const columns = useMemo<ColumnDef<Poll>[]>(
    () => [
      {
        accessorKey: 'question',
        header: () => <ColumnHeader k="poll" />,
        cell: ({ row }) => (
          <Link href={`/dashboard/whatsapp/polls/${row.original.id}`} className="font-medium hover:underline">
            {row.original.question || t('untitled')}
          </Link>
        ),
      },
      {
        id: 'group',
        header: () => <ColumnHeader k="course" />,
        cell: ({ row }) => (
          <div className="min-w-0 text-sm">
            <p className="truncate">{row.original.courseName ?? t('noCourse')}</p>
            <p className="truncate text-xs text-muted-foreground">{row.original.groupSubject}</p>
          </div>
        ),
      },
      {
        accessorKey: 'sentAt',
        header: () => <ColumnHeader k="date" />,
        cell: ({ row }) => <FormattedDate value={row.original.sentAt} withTime />,
      },
      {
        id: 'answers',
        header: () => <ColumnHeader k="answers" />,
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge variant="secondary">{t('yes', { count: row.original.yes })}</Badge>
            <Badge variant="outline">{t('no', { count: row.original.no })}</Badge>
          </div>
        ),
      },
      {
        id: 'open',
        header: () => <ColumnHeader k="actions" />,
        cell: ({ row }) => (
          <Button asChild variant="ghost" size="sm">
            <Link href={`/dashboard/whatsapp/polls/${row.original.id}`}>
              {t('open')}
              <ChevronRight />
            </Link>
          </Button>
        ),
      },
    ],
    [t]
  )

  if (polls.length === 0) {
    return <EmptyState title={t('emptyTitle')} description={connected ? t('emptyConnected') : t('emptyNotConnected')} />
  }

  const q = search.trim().toLocaleLowerCase('tr')
  const visible = q
    ? polls.filter((p) =>
        [p.question, p.courseName, p.groupSubject].some((v) => (v ?? '').toLocaleLowerCase('tr').includes(q))
      )
    : polls

  return (
    <DataTable
      columns={columns}
      data={visible}
      enableSearch
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t('search')}
      enablePagination={false}
    />
  )
}
