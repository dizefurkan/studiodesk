'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
import { useLocale, useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { Check, CheckCheck, ChevronsUpDown, ExternalLink, MessageCircle, MessageSquare, SkipForward } from 'lucide-react'
import { Link, useRouter } from '@/i18n/navigation'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { SearchInput } from '@/components/table/search-input'
import { DataTablePagination } from '@/components/table/data-table-pagination'
import { getMessageRecipients, logMessage } from '@/lib/actions/messages.actions'
import { LOW_CREDITS } from '@/lib/students/listOptions'
import {
  COURSE_AUDIENCES,
  MESSAGE_AUDIENCES,
  messageLink,
  renderTemplate,
  type MessageAudience,
  type MessageChannel,
} from '@/lib/messages/template'
import type { ActionData } from '@/lib/types/actions'
import type { getMessageTemplates } from '@/lib/actions/messages.actions'

type Template = ActionData<typeof getMessageTemplates>[number]
type Recipient = ActionData<typeof getMessageRecipients>[number]

const CUSTOM = 'custom'
/** Credit filters: everyone, or students with at most this many credits left (card holders left out) */
const CREDIT_FILTERS = ['all', '3', '1', '0'] as const
type CreditFilter = (typeof CREDIT_FILTERS)[number]
const SORTS = ['credits', 'name', 'course'] as const
type Sort = (typeof SORTS)[number]

/** Several classes picked from a searchable list; none picked means "all classes" (or "pick one"). */
function CourseMultiSelect({
  courses,
  value,
  onChange,
  emptyLabel,
}: {
  courses: { id: string; name: string }[]
  value: string[]
  onChange: (ids: string[]) => void
  emptyLabel: string
}) {
  const t = useTranslations('messages.send')
  const [open, setOpen] = useState(false)
  const picked = courses.filter((c) => value.includes(c.id))
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id="message-course" variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
          <span className={cn('truncate', picked.length === 0 && 'text-muted-foreground')}>
            {picked.length === 0
              ? emptyLabel
              : picked.length === 1
                ? picked[0].name
                : t('coursesPicked', { count: picked.length })}
          </span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder={t('searchCourse')} />
          <CommandList>
            <CommandEmpty>{t('noCourseMatch')}</CommandEmpty>
            <CommandGroup>
              {courses.map((c) => {
                const isOn = value.includes(c.id)
                return (
                  <CommandItem key={c.id} value={c.name} onSelect={() => toggle(c.id)}>
                    <Check className={cn(!isOn && 'opacity-0')} />
                    <span className="truncate">{c.name}</span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
          {value.length > 0 && (
            <div className="border-t p-1">
              <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange([])}>
                {t('clearCourses')}
              </Button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Credits left, colored so the ones running out stand out. */
function CreditsBadge({ r }: { r: Recipient }) {
  const t = useTranslations('messages.send')
  if (r.paysWithCard) {
    return (
      <Badge variant="outline" className="min-w-16 justify-center">
        {r.cardName ?? t('card')}
      </Badge>
    )
  }
  return (
    <Badge
      variant="secondary"
      className={cn(
        'min-w-16 justify-center font-semibold tabular-nums',
        r.credits <= 0 && 'bg-danger/15 text-danger',
        r.credits > 0 && r.credits <= LOW_CREDITS && 'bg-warning/15 text-warning'
      )}
    >
      {t('credits', { count: r.credits })}
    </Badge>
  )
}

/**
 * Pick a template (or write a message), pick who gets it, then open WhatsApp / SMS on this
 * phone for each student with the message already filled in. Every opened message is logged.
 */
export function SendPanel({
  templates,
  courses,
  labels,
  studioName,
  initialAudience,
  initialCourseIds,
  initialLabelId,
  initialTemplateId,
}: {
  templates: Template[]
  courses: { id: string; name: string }[]
  labels: { id: string; name: string }[]
  studioName: string
  initialAudience: MessageAudience
  initialCourseIds?: string[]
  initialLabelId?: string
  initialTemplateId?: string
}) {
  const t = useTranslations('messages')
  const locale = useLocale()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [templateId, setTemplateId] = useState(initialTemplateId ?? templates[0]?.id ?? CUSTOM)
  const [body, setBody] = useState(templates.find((x) => x.id === (initialTemplateId ?? templates[0]?.id))?.body ?? '')
  const [channel, setChannel] = useState<MessageChannel>('whatsapp')
  const [audience, setAudience] = useState<MessageAudience>(initialAudience)
  const [courseIds, setCourseIds] = useState<string[]>(initialCourseIds ?? [])
  const [labelId, setLabelId] = useState(initialLabelId ?? '')
  const needsCourse = COURSE_AUDIENCES.includes(audience)
  const [sent, setSent] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [creditFilter, setCreditFilter] = useState<CreditFilter>('all')
  // 'all' | 'withCard' | 'noCard' | a card's name
  const [cardFilter, setCardFilter] = useState('all')
  const [sort, setSort] = useState<Sort>('credits')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const courseKey = courseIds.join(',')

  // Cached per audience: switching back to a list seen before shows it at once
  const recipientsQuery = useQuery({
    queryKey: ['message-recipients', audience, courseKey, labelId],
    queryFn: () =>
      unwrap(
        getMessageRecipients({
          audience,
          courseIds: courseKey ? courseKey.split(',') : undefined,
          labelId: labelId || undefined,
        })
      ),
  })
  const recipients = useMemo<Recipient[]>(() => recipientsQuery.data ?? [], [recipientsQuery.data])
  const loading = recipientsQuery.isPending

  // A different audience starts with nothing opened, on the first page
  const audienceKey = `${audience}|${courseKey}|${labelId}`
  const [lastAudienceKey, setLastAudienceKey] = useState(audienceKey)
  if (audienceKey !== lastAudienceKey) {
    setLastAudienceKey(audienceKey)
    setSent(new Set())
    setPage(1)
  }

  // Keep the choice in the URL so a reload or a shared link opens the same list
  const syncUrl = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString())
    for (const [k, v] of Object.entries(patch)) {
      if (v) params.set(k, v)
      else params.delete(k)
    }
    router.replace(`?${params.toString()}`, { scroll: false })
  }

  const dateFmt = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale])
  const pickedCourseNames = courses.filter((c) => courseIds.includes(c.id)).map((c) => c.name)
  const render = (r: Recipient) =>
    renderTemplate(body, {
      first_name: r.firstName,
      last_name: r.lastName,
      credits: String(r.credits),
      package: r.packageName ?? '',
      expires: r.expires ? dateFmt.format(new Date(`${r.expires}T00:00:00`)) : '',
      // The student's own class among the picked ones; for invitations, the class they're invited to
      course: !needsCourse ? '' : r.courses.length > 0 ? r.courses.join(', ') : pickedCourseNames.join(', '),
      studio: studioName,
    })

  // Card students have nothing to renew, so payment reminders skip them
  const isPaymentReminder = templates.find((x) => x.id === templateId)?.category === 'payment_reminder'
  const skippedForCard = (r: Recipient) => r.paysWithCard && isPaymentReminder

  // Search, credit filter and sort apply to the list and to "open next"
  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale)
    const max = creditFilter === 'all' ? null : Number(creditFilter)
    const rows = recipients.filter(
      (r) =>
        (!q || `${r.firstName} ${r.lastName} ${r.rawPhone ?? ''}`.toLocaleLowerCase(locale).includes(q)) &&
        (max === null || (!r.paysWithCard && r.credits <= max)) &&
        (cardFilter === 'all' ||
          (cardFilter === 'withCard'
            ? r.paysWithCard
            : cardFilter === 'noCard'
              ? !r.paysWithCard
              : r.paysWithCard && (r.cardName ?? '') === cardFilter))
    )
    const byName = (a: Recipient, b: Recipient) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, locale)
    // Card holders have no credits to count, so they go last when sorting by credits
    const creditValue = (r: Recipient) => (r.paysWithCard ? Number.MAX_SAFE_INTEGER : r.credits)
    return [...rows].sort((a, b) =>
      sort === 'credits'
        ? creditValue(a) - creditValue(b) || byName(a, b)
        : sort === 'course'
          ? (a.classes[0] ?? '￿').localeCompare(b.classes[0] ?? '￿', locale) || byName(a, b)
          : byName(a, b)
    )
  }, [recipients, query, creditFilter, cardFilter, sort, locale])

  // Cards the recipients use (Multisport, …), for the card filter
  const cardNames = useMemo(
    () => [...new Set(recipients.filter((r) => r.paysWithCard && r.cardName).map((r) => r.cardName!))].sort((a, b) => a.localeCompare(b, locale)),
    [recipients, locale]
  )

  // Back to the first page whenever the list itself changes
  const listKey = `${query}|${creditFilter}|${cardFilter}|${sort}`
  const [lastListKey, setLastListKey] = useState(listKey)
  if (listKey !== lastListKey) {
    setLastListKey(listKey)
    setPage(1)
  }
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const sendable = visible.filter((r) => r.phone && !r.optOut && !skippedForCard(r))
  const nextUp = sendable.find((r) => !sent.has(r.id))
  const previewFor = nextUp ?? sendable[0] ?? visible[0]

  const markSent = (r: Recipient, text: string) => {
    setSent((prev) => new Set(prev).add(r.id))
    void logMessage({ studentId: r.id, templateId: templateId === CUSTOM ? null : templateId, channel, body: text })
  }

  const openNext = () => {
    if (!nextUp?.phone) return
    const text = render(nextUp)
    window.open(messageLink(channel, nextUp.phone, text), '_blank', 'noopener')
    markSent(nextUp, text)
  }

  const ChannelIcon = channel === 'whatsapp' ? MessageCircle : MessageSquare

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr] lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle>{t('send.compose')}</CardTitle>
          <CardDescription>{t('send.composeHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="message-template">{t('send.template')}</FieldLabel>
              <Select
                value={templateId}
                onValueChange={(v) => {
                  setTemplateId(v)
                  if (v !== CUSTOM) setBody(templates.find((x) => x.id === v)?.body ?? '')
                  syncUrl({ template: v === CUSTOM ? null : v })
                }}
              >
                <SelectTrigger id="message-template" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={CUSTOM}>{t('send.custom')}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="message-body">{t('send.message')}</FieldLabel>
              <Textarea
                id="message-body"
                rows={7}
                maxLength={2000}
                value={body}
                onChange={(e) => {
                  setBody(e.target.value)
                  if (templateId !== CUSTOM) setTemplateId(CUSTOM)
                }}
              />
              <FieldDescription>{t('send.messageHint')}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>{t('send.channel')}</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                value={channel}
                onValueChange={(v) => v && setChannel(v as MessageChannel)}
                className="w-full"
              >
                <ToggleGroupItem value="whatsapp" className="flex-1">
                  <MessageCircle /> WhatsApp
                </ToggleGroupItem>
                <ToggleGroupItem value="sms" className="flex-1">
                  <MessageSquare /> SMS
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>
            <Field>
              <FieldLabel htmlFor="message-audience">{t('send.audience')}</FieldLabel>
              <Select
                value={audience}
                onValueChange={(v) => {
                  setAudience(v as MessageAudience)
                  const a = v as MessageAudience
                  syncUrl({
                    audience: a === 'all' ? null : a,
                    course: COURSE_AUDIENCES.includes(a) ? courseKey || null : null,
                    label: a === 'label' ? labelId || null : null,
                  })
                }}
              >
                <SelectTrigger id="message-audience" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MESSAGE_AUDIENCES.map((a) => (
                    <SelectItem key={a} value={a}>
                      {t(`audiences.${a}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {audience === 'label' && (
              <Field>
                <FieldLabel htmlFor="message-label">{t('send.label')}</FieldLabel>
                <Select
                  value={labelId}
                  onValueChange={(v) => {
                    setLabelId(v)
                    syncUrl({ label: v })
                  }}
                >
                  <SelectTrigger id="message-label" className="w-full">
                    <SelectValue placeholder={t('send.selectLabel')} />
                  </SelectTrigger>
                  <SelectContent>
                    {labels.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {labels.length === 0 && <FieldDescription>{t('send.noLabels')}</FieldDescription>}
              </Field>
            )}
            {needsCourse && (
              <Field>
                <FieldLabel htmlFor="message-course">{t('send.courses')}</FieldLabel>
                <CourseMultiSelect
                  courses={courses}
                  value={courseIds}
                  onChange={(ids) => {
                    setCourseIds(ids)
                    syncUrl({ course: ids.join(',') || null })
                  }}
                  emptyLabel={audience === 'course' ? t('send.allCourses') : t('send.selectCourse')}
                />
                {audience === 'course' && <FieldDescription>{t('send.coursesHint')}</FieldDescription>}
              </Field>
            )}
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{t('send.recipients')}</CardTitle>
            <CardDescription>
              {t('send.recipientsSummary', { total: sendable.length, sent: sent.size })}
            </CardDescription>
          </div>
          <Button onClick={openNext} disabled={!nextUp || !body.trim()}>
            {nextUp ? <SkipForward /> : <CheckCheck />}
            {nextUp ? t('send.openNext', { name: nextUp.firstName }) : t('send.allDone')}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* One preview instead of the same text under every name */}
          {previewFor && body.trim() && (
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-xs font-medium text-muted-foreground">
                {t('send.previewFor', { name: `${previewFor.firstName} ${previewFor.lastName}` })}
              </p>
              <p className="mt-1 text-sm whitespace-pre-line">{render(previewFor)}</p>
            </div>
          )}

          {recipients.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput value={query} onChange={setQuery} placeholder={t('send.searchRecipients')} />
              <Select value={creditFilter} onValueChange={(v) => setCreditFilter(v as CreditFilter)}>
                <SelectTrigger className="w-auto" aria-label={t('send.creditFilter')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CREDIT_FILTERS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f === 'all' ? t('send.creditFilters.all') : f === '0' ? t('send.creditFilters.none') : t('send.creditFilters.atMost', { count: Number(f) })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {cardNames.length > 0 && (
                <Select value={cardFilter} onValueChange={setCardFilter}>
                  <SelectTrigger className="w-auto" aria-label={t('send.cardFilter')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('send.cardFilters.all')}</SelectItem>
                    <SelectItem value="withCard">{t('send.cardFilters.withCard')}</SelectItem>
                    {cardNames.length > 1 &&
                      cardNames.map((n) => (
                        <SelectItem key={n} value={n}>
                          {n}
                        </SelectItem>
                      ))}
                    <SelectItem value="noCard">{t('send.cardFilters.noCard')}</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
                <SelectTrigger className="w-auto" aria-label={t('send.sort')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORTS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`send.sorts.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : recipients.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {audience === 'course_invite' && courseIds.length === 0
                ? t('send.pickCourse')
                : audience === 'label' && !labelId
                  ? t('send.pickLabel')
                  : audience === 'course_invite'
                    ? t('send.noInviteRecipients')
                    : audience === 'birthday'
                      ? t('send.noBirthdays')
                      : t('send.noRecipients')}
            </p>
          ) : visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t('send.noFilterMatch')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {pageRows.map((r) => {
                const disabledReason = r.optOut
                  ? t('send.optedOut')
                  : skippedForCard(r)
                    ? t('send.cardPayer')
                    : !r.phone
                      ? t('send.noPhone')
                      : null
                const isSent = sent.has(r.id)
                return (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <CreditsBadge r={r} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/dashboard/students/${r.id}`} className="truncate font-medium hover:underline">
                            {r.firstName} {r.lastName}
                          </Link>
                          {r.expiringSoon && r.expires && (
                            <Badge variant="outline">
                              {t('send.expires', { date: dateFmt.format(new Date(`${r.expires}T00:00:00`)) })}
                            </Badge>
                          )}
                          {isSent && (
                            <Badge variant="outline" className="text-success">
                              <CheckCheck /> {t('send.sent')}
                            </Badge>
                          )}
                        </div>
                        {r.classes.length > 0 ? (
                          <p className="truncate text-xs text-muted-foreground">{r.classes.join(' · ')}</p>
                        ) : (
                          <p className="text-xs text-muted-foreground">{t('send.noClass')}</p>
                        )}
                      </div>
                    </div>
                    {disabledReason ? (
                      <span className="shrink-0 text-xs text-muted-foreground">{disabledReason}</span>
                    ) : (
                      <Button
                        asChild
                        size="sm"
                        variant={isSent ? 'outline' : 'default'}
                        className="shrink-0"
                        aria-disabled={!body.trim()}
                      >
                        <a
                          href={messageLink(channel, r.phone!, render(r))}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            if (!body.trim()) {
                              e.preventDefault()
                              return
                            }
                            markSent(r, render(r))
                          }}
                        >
                          <ChannelIcon /> {isSent ? t('send.openAgain') : t('send.open')}
                          <ExternalLink className="opacity-60" />
                        </a>
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {visible.length > pageSize && (
            <DataTablePagination
              shown={pageRows.length}
              totalItems={visible.length}
              currentPage={currentPage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size)
                setPage(1)
              }}
            />
          )}
          <p className="text-xs text-muted-foreground">{t('send.consentNote')}</p>
        </CardContent>
      </Card>
    </div>
  )
}
