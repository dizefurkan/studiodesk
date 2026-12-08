'use client'

import { useEffect, useState, useTransition } from 'react'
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
import type { ActionData } from '@/lib/types/actions'

type Summary = ActionData<typeof getCourseCandidateSummary>
type CandidatePage = ActionData<typeof getCourseCandidates>

/**
 * Button with the number of active students who share a label (e.g. level) with the course
 * but aren't in it. The list opens in a dialog, one page at a time, searchable by name or phone:
 * invite them by message, or add them to the class directly.
 */
export function CourseCandidates({ courseId, onAdded }: { courseId: string; onAdded: () => void }) {
  const t = useTranslations('labels.candidates')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [open, setOpen] = useState(false)

  const loadSummary = () =>
    getCourseCandidateSummary(courseId).then((res) => {
      if (res.data) setSummary(res.data)
    })

  useEffect(() => {
    void loadSummary()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the course changes
  }, [courseId])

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
              onAdded={() => {
                void loadSummary()
                onAdded()
              }}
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
  const [result, setResult] = useState<CandidatePage | null>(null)
  const [loading, startLoading] = useTransition()
  const [adding, setAdding] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(query.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    let cancelled = false
    startLoading(async () => {
      const res = await getCourseCandidates(courseId, { query: debounced, page })
      if (cancelled) return
      if (res.error) toast.error(res.error)
      if (res.data) setResult(res.data)
    })
    return () => {
      cancelled = true
    }
  }, [courseId, debounced, page, reloadKey])

  const add = async (studentId: string) => {
    setAdding(studentId)
    const res = await addStudentToCourse(courseId, studentId)
    setAdding(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(t('added'))
    setReloadKey((k) => k + 1)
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
