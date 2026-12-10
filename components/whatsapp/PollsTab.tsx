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
        header: () => <ColumnHeader k="coursePoll" />,
        cell: ({ row }) => {
          const p = row.original
          return (
            <div className="min-w-0 space-y-0.5">
              {p.courseId ? (
                <Link href={`/dashboard/courses/${p.courseId}`} className="block truncate text-sm font-medium hover:underline">
                  {p.courseName}
                </Link>
              ) : (
                <p className="truncate text-sm text-muted-foreground">
                  {t('noCourse')}
                  {p.groupSubject && ` · ${p.groupSubject}`}
                </p>
              )}
              <Link
                href={`/dashboard/whatsapp/polls/${p.id}`}
                className="block truncate text-sm text-muted-foreground hover:text-foreground hover:underline"
              >
                {p.question || t('untitled')}
              </Link>
            </div>
          )
        },
      },
      {
        accessorKey: 'sentAt',
        header: () => <ColumnHeader k="date" />,
        cell: ({ row }) => <FormattedDate value={row.original.sentAt} withTime />,
      },
      {
        id: 'answers',
        header: () => <ColumnHeader k="answers" />,
        cell: ({ row }) => {
          const p = row.original
          const { female, male, unknown } = p.yesByGender
          // Split by gender only when at least someone's gender is known
          const yesLabel =
            female + male > 0
              ? t('yesSplit', {
                  parts: [
                    t('female', { count: female }),
                    t('male', { count: male }),
                    ...(unknown > 0 ? [t('unknown', { count: unknown })] : []),
                  ].join(' · '),
                })
              : t('yes', { count: p.yes })
          return (
            <div className="space-y-1">
              <div className="flex flex-wrap gap-1">
                <Badge variant="secondary">{yesLabel}</Badge>
                <Badge variant="outline">{t('no', { count: p.no })}</Badge>
              </div>
              {p.memberCount !== null && (
                <p className="text-xs text-muted-foreground">{t('members', { count: p.memberCount })}</p>
              )}
            </div>
          )
        },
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
