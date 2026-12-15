'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ColumnDef } from '@tanstack/react-table'
import { ChevronRight, CircleCheck } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { DataTable } from '@/components/table/data-table'
import { ColumnHeader } from '@/components/table/column-header'
import { SortableColumnHeader } from '@/components/table/sortable-column-header'
import type { FilterConfig, FilterValues } from '@/components/table/data-table-filters'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/common/EmptyState'
import { FormattedDate } from '@/components/common/FormattedDate'
import type { WhatsAppOverview } from './WhatsAppClient'

type Poll = WhatsAppOverview['polls'][number]

/** People still missing once the invited who said yes are counted */
function gapOf(p: Poll) {
  if (!p.need) return null
  const coming = p.invitations.filter((i) => i.status === 'coming' && i.gender === p.need!.gender).length
  return { gender: p.need.gender, need: p.need.count, remaining: Math.max(0, p.need.count - coming) }
}

const firstLabel = (p: Poll) => p.labels.map((l) => l.name).sort((a, b) => a.localeCompare(b, 'tr'))[0] ?? '\uffff'

export function PollsTab({ polls, connected }: { polls: Poll[]; connected: boolean }) {
  const t = useTranslations('whatsapp.polls')
  const tf = useTranslations('whatsapp.fillIn')
  const tg = useTranslations('whatsapp.gender')
  const [search, setSearch] = useState('')
  const [filterValues, setFilterValues] = useState<FilterValues>({})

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
        id: 'labels',
        accessorFn: firstLabel,
        header: ({ column }) => <SortableColumnHeader column={column} k="labels" />,
        cell: ({ row }) =>
          row.original.labels.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {row.original.labels.map((l) => (
                <Badge key={l.id} variant="outline" className="font-normal">
                  {l.name}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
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
      {
        id: 'gap',
        // Polls still short come first when sorted
        accessorFn: (p) => gapOf(p)?.remaining ?? -1,
        header: ({ column }) => <SortableColumnHeader column={column} k="fillIns" />,
        meta: { className: 'w-full' },
        cell: ({ row }) => {
          const p = row.original
          const gap = gapOf(p)
          return (
            <div className="space-y-1.5">
              {gap ? (
                gap.remaining === 0 ? (
                  <Badge variant="secondary" className="bg-success/15 text-success">
                    <CircleCheck /> {t('gapFilled')}
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="bg-warning/15 text-warning">
                    {t('gapOpen', { count: gap.remaining, gender: tg(`${gap.gender}Lower`) })}
                  </Badge>
                )
              ) : (
                <span className="text-xs text-muted-foreground">{p.yes > 0 ? t('balanced') : '—'}</span>
              )}
              {p.invitations.length > 0 && (
                <ul className="flex flex-wrap gap-1">
                  {p.invitations.map((i, n) => (
                    <li
                      key={`${i.name}-${n}`}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-xs',
                        i.status === 'coming' && 'border-success/40 text-success',
                        i.status === 'declined' && 'text-muted-foreground line-through'
                      )}
                      title={tf(`statuses.${i.status}`)}
                    >
                      {i.name}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        },
      },
    ],
    [t, tf, tg]
  )

  const labelOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of polls) for (const l of p.labels) map.set(l.id, l.name)
    return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'tr'))
  }, [polls])
  const filters: FilterConfig[] = [
    ...(labelOptions.length > 0 ? [{ id: 'label', label: t('labelFilter'), type: 'select' as const, options: labelOptions }] : []),
    {
      id: 'gap',
      label: t('gapFilter'),
      type: 'select',
      options: [
        { value: 'open', label: t('gapFilters.open') },
        { value: 'filled', label: t('gapFilters.filled') },
        { value: 'invited', label: t('gapFilters.invited') },
      ],
    },
  ]

  if (polls.length === 0) {
    return <EmptyState title={t('emptyTitle')} description={connected ? t('emptyConnected') : t('emptyNotConnected')} />
  }

  const q = search.trim().toLocaleLowerCase('tr')
  const labelId = typeof filterValues.label === 'string' ? filterValues.label : ''
  const gapFilter = typeof filterValues.gap === 'string' ? filterValues.gap : ''
  const visible = polls.filter((p) => {
    if (q && ![p.question, p.courseName, p.groupSubject].some((v) => (v ?? '').toLocaleLowerCase('tr').includes(q))) return false
    if (labelId && !p.labels.some((l) => l.id === labelId)) return false
    const gap = gapOf(p)
    if (gapFilter === 'open' && !(gap && gap.remaining > 0)) return false
    if (gapFilter === 'filled' && !(gap && gap.remaining === 0)) return false
    if (gapFilter === 'invited' && p.invitations.length === 0) return false
    return true
  })

  return (
    <DataTable
      columns={columns}
      data={visible}
      enableSearch
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={t('search')}
      filters={filters}
      filterValues={filterValues}
      onFilterChange={(id, value) => setFilterValues((prev) => ({ ...prev, [id]: value }))}
      onClearFilters={() => setFilterValues({})}
      enablePagination={false}
    />
  )
}
