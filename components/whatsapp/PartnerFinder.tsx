'use client'

import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
import { useTranslations } from 'next-intl'
import { Check, CircleCheck, MessageCircle, Plus, Scale, UserPlus, X } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/common/ResponsiveDialog'
import { SearchInput } from '@/components/table/search-input'
import { DataTablePagination } from '@/components/table/data-table-pagination'
import { useServerAction } from '@/hooks/useServerAction'
import {
  getPartnerFilterOptions,
  getPartnerPage,
  invitePartner,
  removeInvitation,
  setInvitationStatus,
  type getPollDetail,
} from '@/lib/actions/whatsapp.actions'
import { whatsappLink } from '@/lib/messages/template'
import { GenderToggle } from './GenderToggle'
import type { ActionData } from '@/lib/types/actions'
import { INVITATION_STATUSES, type InvitationStatus } from '@/lib/whatsapp/polls'

type Poll = ActionData<typeof getPollDetail>

const SOURCES = ['sameDay', 'suggested', 'classes', 'active', 'all'] as const
type Source = (typeof SOURCES)[number]
const SORTS = ['name', 'label', 'course'] as const
type Sort = (typeof SORTS)[number]
const ALL = 'all'
type GenderFilter = typeof ALL | 'female' | 'male' | 'unknown'

type SameDayEntry = Poll['sameDay'][string][number]

/** "20:00 dersine geliyor" / "davetli" / "aynı saatte": the student's other lessons that day */
function SameDayBadges({ entries }: { entries: SameDayEntry[] | undefined }) {
  const t = useTranslations('whatsapp.sameDay')
  if (!entries?.length) return null
  return (
    <>
      {entries.map((e) => (
        <Badge
          key={e.pollId}
          variant="outline"
          title={e.courseName}
          className={cn(
            'font-normal',
            e.overlaps ? 'border-transparent bg-danger/10 text-danger' : 'border-transparent bg-success/10 text-success'
          )}
        >
          {e.overlaps
            ? t('overlap', { time: e.start.slice(0, 5) })
            : t(`kinds.${e.kind}`, { time: e.start.slice(0, 5) })}
        </Badge>
      ))}
    </>
  )
}

/** Busy at the same time in another lesson that day: can't be invited here */
const overlapOf = (entries: SameDayEntry[] | undefined) => entries?.find((e) => e.overlaps) ?? null

/** How far the fill-ins go toward the missing women or men. */
export function fillProgress(poll: Poll) {
  const g = poll.need?.gender ?? null
  const ofGender = poll.invitations.filter((i) => !g || i.gender === g)
  const coming = ofGender.filter((i) => i.status === 'coming').length
  const invited = ofGender.filter((i) => i.status === 'invited').length
  const remaining = poll.need ? Math.max(0, poll.need.count - coming) : 0
  return { coming, invited, remaining, complete: !!poll.need && remaining === 0 }
}

/** The invitation message for one person: "Merhaba Ayşe," + the text the user wrote. */
export function useInviteText(poll: Poll) {
  const t = useTranslations('whatsapp.poll')
  const [body, setBody] = useState(() => t('invite.body', { course: poll.course?.name ?? '' }))
  const text = (name: string) => `${t('invite.greeting', { name: name.split(' ')[0] })}\n${body}`
  return { body, setBody, text }
}

function StatusSelect({ id, status }: { id: string; status: InvitationStatus }) {
  const t = useTranslations('whatsapp.fillIn')
  const { pending, run } = useServerAction()
  return (
    <Select value={status} disabled={pending} onValueChange={(v) => run(() => setInvitationStatus(id, v))}>
      <SelectTrigger
        size="sm"
        className={cn(
          'w-36',
          status === 'coming' && 'border-success/50 text-success',
          status === 'declined' && 'text-muted-foreground'
        )}
        aria-label={t('statusLabel')}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {INVITATION_STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            {t(`statuses.${s}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * The couple balance of the lesson and the people asked to fill the gap: each with where they
 * stand (asked / coming / can't come). Shows whether the gap is filled.
 */
export function FillInCard({
  poll,
  inviteText,
  onFindPartners,
}: {
  poll: Poll
  inviteText: (name: string) => string
  onFindPartners: () => void
}) {
  const t = useTranslations('whatsapp.poll')
  const tf = useTranslations('whatsapp.fillIn')
  const tg = useTranslations('whatsapp.gender')
  const { pending, run } = useServerAction()
  const progress = fillProgress(poll)

  return (
    <Card className="gap-0 py-4">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="flex items-center gap-2 font-medium">
              {progress.complete ? (
                <CircleCheck className="size-4 text-success" />
              ) : (
                <Scale className="size-4 text-muted-foreground" />
              )}
              {!poll.need
                ? t('balanced')
                : progress.complete
                  ? tf('complete', { count: poll.need.count, gender: tg(`${poll.need.gender}Lower`) })
                  : t('need', { count: progress.remaining, gender: tg(`${poll.need.gender}Lower`) })}
            </p>
            {poll.invitations.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {tf('summary', { invited: progress.invited, coming: progress.coming })}
              </p>
            )}
            {poll.balance.unknown > 0 && (
              <p className="text-sm text-muted-foreground">{t('unknownHint', { count: poll.balance.unknown })}</p>
            )}
          </div>
          {poll.need && (
            <Button variant={progress.complete ? 'outline' : 'default'} onClick={onFindPartners}>
              <UserPlus /> {t('findPartners')}
            </Button>
          )}
        </div>

        {poll.invitations.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {poll.invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Link href={`/dashboard/students/${i.studentId}`} className="truncate text-sm font-medium hover:underline">
                    {i.name}
                  </Link>
                  {i.gender && <span className="text-xs text-muted-foreground">{tg(i.gender)}</span>}
                  <SameDayBadges entries={poll.sameDay[i.studentId]} />
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusSelect id={i.id} status={i.status} />
                  {i.phone && (
                    <Button asChild variant="ghost" size="icon-sm" aria-label={t('openChat', { name: i.name })}>
                      <a href={whatsappLink(i.phone, inviteText(i.name))} target="_blank" rel="noopener noreferrer">
                        <MessageCircle />
                      </a>
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={pending}
                    aria-label={tf('remove', { name: i.name })}
                    onClick={() => run(() => removeInvitation(i.id))}
                  >
                    <X />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Pick people to fill the gap: the suggested same-level students, everyone in a current class,
 * or every active student. Search, filter by gender, class and label, sort; message them or put
 * them on the fill-in list.
 */
export function PartnerDialog({
  poll,
  open,
  onOpenChange,
  body,
  onBodyChange,
  inviteText,
}: {
  poll: Poll
  open: boolean
  onOpenChange: (open: boolean) => void
  body: string
  onBodyChange: (body: string) => void
  inviteText: (name: string) => string
}) {
  const t = useTranslations('whatsapp.poll')
  const tf = useTranslations('whatsapp.fillIn')
  const tg = useTranslations('whatsapp.gender')
  const ts = useTranslations('whatsapp.sameDay')
  const { pending, run } = useServerAction()
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  // Every filter starts wide open: all students, all genders, all classes and labels
  const [gender, setGender] = useState<GenderFilter>(ALL)
  const [source, setSource] = useState<Source>('all')
  const [courseId, setCourseId] = useState(ALL)
  const [labelId, setLabelId] = useState(ALL)
  const [sort, setSort] = useState<Sort>('name')
  const [page, setPage] = useState(1)
  const progress = fillProgress(poll)

  const invited = useMemo(() => new Set(poll.invitations.map((i) => i.studentId)), [poll.invitations])
  // Those who already said they are coming need no invitation
  const comingIds = useMemo(
    () => poll.votes.filter((v) => v.role === 'yes').map((v) => v.student?.id).filter((id): id is string => !!id),
    [poll.votes]
  )
  const suggestedIds = useMemo(() => poll.candidates.map((c) => c.id), [poll.candidates])
  // Coming to (or invited to) another lesson that day at another time: the easiest to ask
  const sameDayIds = useMemo(
    () => Object.entries(poll.sameDay).filter(([, es]) => !overlapOf(es)).map(([id]) => id),
    [poll.sameDay]
  )
  const sources = SOURCES.filter((s) => s !== 'sameDay' || poll.sameDayLessons.length > 0)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])

  const { data: options } = useQuery({
    queryKey: ['partner-filter-options'],
    queryFn: () => unwrap(getPartnerFilterOptions()),
    enabled: open,
  })

  // One page of students for the current filters, fetched from the server. Pages already seen
  // come from the cache; the previous page stays on screen while the next one loads.
  const { data: result, isFetching: loading } = useQuery({
    queryKey: ['partner-page', poll.id, source, gender, courseId, labelId, debounced, sort, page, sameDayIds],
    queryFn: () =>
      unwrap(
        getPartnerPage({
          source,
          gender,
          courseId: courseId === ALL ? null : courseId,
          labelId: labelId === ALL ? null : labelId,
          query: debounced,
          sort,
          page,
          suggestedIds,
          excludeIds: comingIds,
          sameDayIds,
        })
      ),
    enabled: open,
    placeholderData: keepPreviousData,
  })

  // Any filter change starts again from the first page
  const filterKey = `${source}|${gender}|${courseId}|${labelId}|${debounced}|${sort}`
  const [lastFilterKey, setLastFilterKey] = useState(filterKey)
  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey)
    setPage(1)
  }

  const rows = result?.rows ?? []

  const filterSelect = <T extends string>(
    value: T,
    onChange: (v: T) => void,
    label: string,
    options: { value: T; label: string }[]
  ) => (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger size="sm" className="w-auto max-w-56" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} guardUnsaved={false}>
      <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>
            {poll.need
              ? progress.complete
                ? tf('complete', { count: poll.need.count, gender: tg(`${poll.need.gender}Lower`) })
                : t('need', { count: progress.remaining, gender: tg(`${poll.need.gender}Lower`) })
              : t('findPartners')}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {poll.invitations.length > 0
              ? tf('summary', { invited: progress.invited, coming: progress.coming })
              : tf('dialogHint')}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <div className="space-y-4">
          <Field>
            <FieldLabel htmlFor="invite-body">{t('invite.label')}</FieldLabel>
            <Textarea id="invite-body" value={body} onChange={(e) => onBodyChange(e.target.value)} rows={2} />
            <FieldDescription>{t('invite.help')}</FieldDescription>
          </Field>

          {poll.sameDayLessons.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {ts('lessons', {
                lessons: poll.sameDayLessons.map((l) => `${l.start.slice(0, 5)} ${l.courseName}`).join(' · '),
              })}
            </p>
          )}

          <div className="space-y-2">
            <SearchInput value={query} onChange={setQuery} placeholder={t('partnerSearch')} />
            <div className="flex flex-wrap gap-2">
              {filterSelect(source, setSource, tf('source'), sources.map((s) => ({ value: s, label: tf(`sources.${s}`) })))}
              {filterSelect(gender, setGender, tf('gender'), [
                { value: ALL, label: tf('allGenders') },
                { value: 'female', label: tg('female') },
                { value: 'male', label: tg('male') },
                { value: 'unknown', label: tf('unknownGender') },
              ])}
              {filterSelect(courseId, setCourseId, tf('course'), [
                { value: ALL, label: tf('allCourses') },
                ...(options?.courses ?? []).map((c) => ({ value: c.id, label: c.name })),
              ])}
              {filterSelect(labelId, setLabelId, tf('label'), [
                { value: ALL, label: tf('allLabels') },
                ...(options?.labels ?? []).map((l) => ({ value: l.id, label: l.name })),
              ])}
              {filterSelect(sort, setSort, tf('sort'), SORTS.map((s) => ({ value: s, label: tf(`sorts.${s}`) })))}
            </div>
          </div>

          {!result ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {source === 'suggested' && !poll.course
                ? t('hints.noCourse')
                : source === 'suggested' && poll.course && poll.course.labels.length === 0
                  ? t('hints.noLabels')
                  : tf('noMatch')}
            </p>
          ) : (
            <>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                {tf('count', { count: result.total })}
                {loading && <Spinner className="size-3" />}
              </p>
              <ul className={cn('divide-y', loading && 'opacity-60')}>
                {rows.map((s) => {
                  const isInvited = invited.has(s.id)
                  const busy = overlapOf(poll.sameDay[s.id])
                  return (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link href={`/dashboard/students/${s.id}`} className="truncate text-sm font-medium hover:underline">
                            {s.name}
                          </Link>
                          {s.gender ? (
                            <span className="text-xs text-muted-foreground">{tg(s.gender)}</span>
                          ) : (
                            <GenderToggle studentId={s.id} value={null} />
                          )}
                          {!s.isActive && <Badge variant="outline">{tf('passive')}</Badge>}
                          <SameDayBadges entries={poll.sameDay[s.id]} />
                          {s.labels.map((l) => (
                            <Badge key={l.id} variant="outline" className="font-normal">
                              {l.name}
                            </Badge>
                          ))}
                        </div>
                        {s.courses.length > 0 && (
                          <p className="truncate text-xs text-muted-foreground">{s.courses.map((c) => c.name).join(', ')}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {s.phone && (
                          <Button asChild variant="ghost" size="sm">
                            <a href={whatsappLink(s.phone, inviteText(s.name))} target="_blank" rel="noopener noreferrer">
                              <MessageCircle /> {t('invite.send')}
                            </a>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant={isInvited ? 'secondary' : 'outline'}
                          disabled={isInvited || pending || !!busy}
                          title={busy ? ts('busyHint', { course: busy.courseName }) : undefined}
                          onClick={() => run(() => invitePartner(poll.id, s.id))}
                        >
                          {isInvited ? <Check /> : <Plus />}
                          {isInvited ? tf('added') : tf('add')}
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
              {result.total > result.pageSize && (
                <DataTablePagination
                  shown={rows.length}
                  totalItems={result.total}
                  currentPage={result.page}
                  pageSize={result.pageSize}
                  onPageChange={setPage}
                />
              )}
            </>
          )}
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
