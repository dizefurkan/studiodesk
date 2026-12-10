'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ColumnDef } from '@tanstack/react-table'
import { ChevronRight } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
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
        header: () => <ColumnHeader k="pollCourse" />,
        cell: ({ row }) => {
          const p = row.original
          return (
            <div className="min-w-0 space-y-0.5">
              <Link
                href={`/dashboard/whatsapp/polls/${p.id}`}
                className="group/poll inline-flex max-w-full items-center gap-2 font-medium"
              >
                <span className="truncate group-hover/poll:underline">{p.question || t('untitled')}</span>
                <Badge variant="outline" className="shrink-0 group-hover/poll:bg-muted">
                  {t('open')}
                  <ChevronRight />
                </Badge>
              </Link>
              {p.courseId ? (
                <Link
                  href={`/dashboard/courses/${p.courseId}`}
                  className="block truncate text-sm text-muted-foreground hover:text-foreground hover:underline"
                >
                  {p.courseName}
                </Link>
              ) : (
                <p className="truncate text-sm text-muted-foreground">
                  {t('noCourse')}
                  {p.groupSubject && ` · ${p.groupSubject}`}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                <FormattedDate value={p.sentAt} withTime />
              </p>
            </div>
          )
        },
      },
      {
        id: 'answers',
        header: () => <ColumnHeader k="answers" />,
        // Takes the spare width so the answers sit right next to the poll, not mid-table
        meta: { className: 'w-full' },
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
            <div className="space-y-1 text-left">
              <div className="flex flex-wrap justify-start gap-1">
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
