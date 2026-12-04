'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ColumnDef } from '@tanstack/react-table'
import { Info, Users } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DataTable } from '@/components/table/data-table'
import { SearchInput } from '@/components/table/search-input'
import { ColumnHeader } from '@/components/table/column-header'
import { EmptyState } from '@/components/common/EmptyState'
import { useServerAction } from '@/hooks/useServerAction'
import { linkGroupToCourse } from '@/lib/actions/whatsapp.actions'
import type { WhatsAppOverview } from './WhatsAppClient'
import { GroupMembersSheet } from './GroupMembersSheet'

type Group = WhatsAppOverview['groups'][number]
type Course = WhatsAppOverview['courses'][number]

const NONE = '__none'

function CourseSelect({ group, courses }: { group: Group; courses: Course[] }) {
  const t = useTranslations('whatsapp.groups')
  const { pending, run } = useServerAction()
  return (
    <Select
      value={group.courseId ?? NONE}
      disabled={pending}
      onValueChange={(v) => run(() => linkGroupToCourse(group.id, v === NONE ? null : v), { success: t('linked') })}
    >
      <SelectTrigger size="sm" className="w-full min-w-44 sm:w-60" aria-label={t('courseLabel')}>
        <SelectValue placeholder={t('pickCourse')} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{t('noCourse')}</SelectItem>
        {courses.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function GroupsTab({ groups, courses, connected }: { groups: Group[]; courses: Course[]; connected: boolean }) {
  const t = useTranslations('whatsapp.groups')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Group | null>(null)

  const columns = useMemo<ColumnDef<Group>[]>(
    () => [
      {
        accessorKey: 'subject',
        header: () => <ColumnHeader k="whatsappGroup" />,
        cell: ({ row }) => <span className="font-medium">{row.original.subject ?? t('untitled')}</span>,
      },
      {
        id: 'course',
        header: () => <ColumnHeader k="course" />,
        cell: ({ row }) => <CourseSelect group={row.original} courses={courses} />,
      },
      {
        id: 'members',
        header: () => <ColumnHeader k="matchedMembers" />,
        cell: ({ row }) => {
          const g = row.original
          if (!g.courseId) return <span className="text-sm text-muted-foreground">{t('people', { count: g.participantCount })}</span>
          return (
            <Badge variant={g.matched < g.members ? 'outline' : 'secondary'}>
              {t('matched', { matched: g.matched, total: g.members })}
            </Badge>
          )
        },
      },
      {
        id: 'actions',
        header: () => <ColumnHeader k="actions" />,
        cell: ({ row }) => (
          <Button variant="outline" size="sm" disabled={!row.original.courseId} onClick={() => setOpen(row.original)}>
            <Users />
            {t('members')}
          </Button>
        ),
      },
    ],
    [courses, t]
  )

  if (groups.length === 0) {
    return <EmptyState title={t('emptyTitle')} description={connected ? t('emptyConnected') : t('emptyNotConnected')} />
  }

  const q = search.trim().toLocaleLowerCase('tr')
  const visible = q ? groups.filter((g) => (g.subject ?? '').toLocaleLowerCase('tr').includes(q)) : groups
  const linked = visible.filter((g) => g.courseId)
  const others = visible.filter((g) => !g.courseId)

  return (
    <div className="space-y-6">
      <Alert>
        <Info />
        <AlertDescription>{t('privacyHint')}</AlertDescription>
      </Alert>
      <div className="max-w-sm">
        <SearchInput value={search} onChange={setSearch} placeholder={t('search')} onClear={() => setSearch('')} />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          {t('linkedTitle')} <span className="text-muted-foreground">({linked.length})</span>
        </h2>
        {linked.length ? (
          <DataTable columns={columns} data={linked} enablePagination={false} />
        ) : (
          <p className="text-sm text-muted-foreground">{q ? t('noMatch') : t('linkedEmpty')}</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          {t('othersTitle')} <span className="text-muted-foreground">({others.length})</span>
        </h2>
        {others.length ? (
          <DataTable columns={columns} data={others} enablePagination={false} />
        ) : (
          <p className="text-sm text-muted-foreground">{q ? t('noMatch') : t('othersEmpty')}</p>
        )}
      </section>

      <GroupMembersSheet key={open?.id ?? 'closed'} group={open} onOpenChange={(o) => !o && setOpen(null)} />
    </div>
  )
}
