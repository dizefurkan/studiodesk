'use client'

import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import { useServerAction } from '@/hooks/useServerAction'
import { getGroupMembers, linkContactToStudent } from '@/lib/actions/whatsapp.actions'
import type { ActionData } from '@/lib/types/actions'
import { GenderToggle } from './GenderToggle'
import { StudentCombobox } from './StudentCombobox'

type Members = ActionData<typeof getGroupMembers>

/** Members of one WhatsApp group: match each one to a student (and set gender) */
export function GroupMembersSheet({
  group,
  onOpenChange,
}: {
  group: { id: string; subject: string | null } | null
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('whatsapp.members')
  const { pending, run } = useServerAction()
  const groupId = group?.id ?? null
  // Cached per group: reopening the members of a group is instant
  const membersQuery = useQuery({
    queryKey: ['group-members', groupId],
    queryFn: () => unwrap(getGroupMembers(groupId!)),
    enabled: !!groupId,
  })
  const data: Members | null = membersQuery.data ?? null
  const load = () => void membersQuery.refetch()

  const studentById = new Map((data?.students ?? []).map((s) => [s.id, s]))

  const link = (contactId: string, studentId: string | null) =>
    run(() => linkContactToStudent(contactId, studentId), {
      success: t('saved'),
      onSuccess: load,
    })

  return (
    <Sheet open={!!group} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{group?.subject ?? t('title')}</SheetTitle>
          <SheetDescription>{t('description')}</SheetDescription>
        </SheetHeader>
        {!data ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          <ul className="divide-y px-4 pb-6">
            {data.members.map((m) => {
              const student = m.student ? studentById.get(m.student.id) : null
              return (
                <li key={m.contactId} className="flex flex-col gap-2 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {m.name ?? t('noName')}
                      {m.isAdmin && (
                        <Badge variant="outline" className="ml-2">
                          {t('admin')}
                        </Badge>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{m.phone ? `+${m.phone}` : t('hiddenNumber')}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StudentCombobox
                      students={data.students}
                      value={m.student?.id ?? null}
                      disabled={pending}
                      onChange={(id) => link(m.contactId, id)}
                    />
                    {m.student && <GenderToggle studentId={m.student.id} value={student?.gender ?? m.student.gender} onSaved={load} />}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  )
}
