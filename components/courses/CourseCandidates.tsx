'use client'

import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
import { useTranslations } from 'next-intl'
import { ChevronLeft, ChevronRight, Send, Tag, UserPlus, UsersRound } from 'lucide-react'
import { toast } from 'sonner'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/common/ResponsiveDialog'
import { getCourseCandidateSummary, getCourseCandidates } from '@/lib/actions/labels.actions'
import { addStudentToCourse } from '@/lib/actions/course-students.actions'


/**
 * Button with the number of active students who share a label (e.g. level) with the course
 * but aren't in it. The list opens in a dialog, one page at a time, searchable by name or phone:
 * invite them by message, or add them to the class directly.
 */
export function CourseCandidates({ courseId, onAdded }: { courseId: string; onAdded: () => void }) {
  const t = useTranslations('labels.candidates')
  const [open, setOpen] = useState(false)
  const { data: summary } = useQuery({
    queryKey: ['course-candidates', courseId, 'summary'],
    queryFn: () => unwrap(getCourseCandidateSummary(courseId)),
  })

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <UsersRound /> {t('title')}
        {summary?.hasLabels && summary.count > 0 && (
          <Badge variant="secondary" className="tabular-nums">
            {summary.count}
          </Badge>
        )}
      </Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen} guardUnsaved={false}>
        <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          {open && (
            <CandidateList
              courseId={courseId}
              onAdded={onAdded}
            />
          )}
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </>
  )
}

function CandidateList({ courseId, onAdded }: { courseId: string; onAdded: () => void }) {
  const t = useTranslations('labels.candidates')
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState<string | null>(null)
  const queryClient = useQueryClient()

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(query.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  // Pages already seen come from the cache; the previous page stays on screen while the next loads
  const { data: result, isFetching: loading } = useQuery({
    queryKey: ['course-candidates', courseId, 'list', debounced, page],
    queryFn: () => unwrap(getCourseCandidates(courseId, { query: debounced, page })),
    placeholderData: keepPreviousData,
  })

  const add = async (studentId: string) => {
    setAdding(studentId)
    const res = await addStudentToCourse(courseId, studentId)
    setAdding(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(t('added'))
    void queryClient.invalidateQueries({ queryKey: ['course-candidates', courseId] })
    onAdded()
  }

  if (!result) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    )
  }

  if (!result.hasLabels) {
    return (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Tag className="mt-0.5 size-4 shrink-0" /> {t('noLabels')}
      </p>
    )
  }

  const from = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1
  const to = Math.min(result.page * result.pageSize, result.total)

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          className="flex-1"
          autoFocus
        />
        {result.reachable > 0 && (
          <Button asChild>
            <Link href={`/dashboard/messages?audience=course_invite&course=${courseId}&category=class_invite`}>
              <Send /> {t('invite', { count: result.reachable })}
            </Link>
          </Button>
        )}
      </div>

      <div className={loading ? 'opacity-60 transition-opacity' : undefined}>
        {result.students.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{debounced ? t('noResults') : t('empty')}</p>
        ) : (
          <ItemGroup className="divide-y divide-border">
            {result.students.map((s) => (
              <Item key={s.id} size="sm" className="px-0">
                <ItemContent>
                  <ItemTitle>
                    <Link href={`/dashboard/students/${s.id}`} className="hover:text-primary">
                      {s.firstName} {s.lastName}
                    </Link>
                  </ItemTitle>
                  <ItemDescription className="flex flex-wrap items-center gap-1.5">
                    {s.labels.map((l) => (
                      <Badge key={l} variant="secondary" className="font-normal">
                        {l}
                      </Badge>
                    ))}
                    <span>{t('credits', { count: s.credits })}</span>
                    {s.optOut ? <span>· {t('optedOut')}</span> : !s.phone && <span>· {t('noPhone')}</span>}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button size="sm" variant="outline" onClick={() => add(s.id)} disabled={adding !== null}>
                    {adding === s.id ? <Spinner /> : <UserPlus />} {t('addToCourse')}
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        )}
      </div>

      {result.pageCount > 1 && (
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <span className="text-sm text-muted-foreground tabular-nums">
            {t('range', { from, to, total: result.total })}
          </span>
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={loading || result.page <= 1}
              aria-label={t('previous')}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage((p) => p + 1)}
              disabled={loading || result.page >= result.pageCount}
              aria-label={t('next')}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
