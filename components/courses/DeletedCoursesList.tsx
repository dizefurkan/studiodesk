'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { useLocaleNames } from '@/hooks/useLocaleNames'
import { restoreCourse, type getDeletedCourses } from '@/lib/actions/courses.actions'
import type { ActionData } from '@/lib/types/actions'
import { formatTime } from '@/lib/utils/formatTime'

type DeletedCourse = ActionData<typeof getDeletedCourses>[number]

/** Deleted courses with who deleted them, when and why; each can be restored with its students. */
export function DeletedCoursesList({ courses }: { courses: DeletedCourse[] }) {
  const t = useTranslations('courses.deletedList')
  const locale = useLocale()
  const router = useRouter()
  const confirm = useConfirm()
  const { DAYS } = useLocaleNames()
  const [restoring, setRestoring] = useState<string | null>(null)

  const restore = async (course: DeletedCourse) => {
    const ok = await confirm({
      title: t('restoreTitle', { name: course.name }),
      description: t('restoreDescription'),
      confirmLabel: t('restore'),
    })
    if (!ok) return
    setRestoring(course.id)
    const res = await restoreCourse(course.id)
    setRestoring(null)
    if (res.error) return void toast.error(res.error)
    toast.success(t('restored', { count: res.restoredStudents ?? 0 }))
    router.refresh()
  }

  if (courses.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyDescription>{t('empty')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })

  return (
    <ItemGroup className="gap-2">
      {courses.map((c) => (
        <Item key={c.id} variant="outline" size="sm">
          <ItemContent>
            <ItemTitle>{c.name}</ItemTitle>
            <ItemDescription className="line-clamp-none">
              {[
                `${DAYS[c.dayOfWeek]} ${formatTime(c.startTime)}–${formatTime(c.endTime)}`,
                c.branchName,
                c.danceTypeName,
                t('students', { count: c.studentCount }),
              ]
                .filter(Boolean)
                .join(' • ')}
              <br />
              {[
                t('deletedOn', { date: dateFormat.format(new Date(c.deletedAt)) }),
                c.deletedBy && t('deletedBy', { name: c.deletedBy }),
                c.deletedReason && t('reason', { reason: c.deletedReason }),
              ]
                .filter(Boolean)
                .join(' • ')}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button variant="outline" size="sm" onClick={() => restore(c)} disabled={restoring !== null}>
              {restoring === c.id ? <Spinner /> : <RotateCcw />} {t('restore')}
            </Button>
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  )
}
