'use client'

import { useEffect, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, BookOpen, CalendarDays, MessageCircle, MessagesSquare, Scale, SlidersHorizontal, UserCheck, UserPlus, UserX, Users } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { FormattedDate } from '@/components/common/FormattedDate'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/common/ResponsiveDialog'
import { useServerAction } from '@/hooks/useServerAction'
import { searchPartnerStudents, setPollOptionRole, type getPollDetail } from '@/lib/actions/whatsapp.actions'
import { SearchInput } from '@/components/table/search-input'
import { Spinner } from '@/components/ui/spinner'
import { whatsappLink } from '@/lib/messages/template'
import type { ActionData } from '@/lib/types/actions'
import { OPTION_ROLES, type Gender, type OptionRole } from '@/lib/whatsapp/polls'
import { cn } from '@/lib/utils'
import { GenderToggle } from './GenderToggle'
import { GroupMembersSheet } from './GroupMembersSheet'

type Poll = ActionData<typeof getPollDetail>
type Vote = Poll['votes'][number]
type PartnerCandidate = { id: string; name: string; phone: string | null; courses: string[]; gender?: Gender | null }

/** Search box over all students for the partner dialog; `null` while the box is empty. */
function usePartnerSearch(query: string) {
  const [debounced, setDebounced] = useState('')
  const [results, setResults] = useState<PartnerCandidate[] | null>(null)
  const [loading, startLoading] = useTransition()

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    let cancelled = false
    if (debounced.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResults(null)
      return
    }
    startLoading(async () => {
      const res = await searchPartnerStudents(debounced)
      if (!cancelled) setResults(res.data ?? [])
    })
    return () => {
      cancelled = true
    }
  }, [debounced])

  return { results, loading: loading || query.trim() !== debounced }
}

function OptionRoleSelect({ pollId, option, role }: { pollId: string; option: string; role: OptionRole }) {
  const t = useTranslations('whatsapp.poll')
  const { pending, run } = useServerAction()
  return (
    <Select
      value={role}
      disabled={pending}
      onValueChange={(v) => run(() => setPollOptionRole(pollId, option, v as OptionRole))}
    >
      <SelectTrigger size="sm" className="w-44" aria-label={t('roleLabel', { option })}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {OPTION_ROLES.map((r) => (
          <SelectItem key={r} value={r}>
            {t(`roles.${r}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

type Person = {
  key: string
  name: string
  detail?: string
  /** "Kadın" / "Erkek" picked in the poll; wins over the student's gender */
  declaredGender: Gender | null
  student: { id: string; gender: Gender | null } | null
  /** International digits for a wa.me link (silent people only) */
  phone?: string | null
}

const genderOf = (p: Person): Gender | null => p.declaredGender ?? p.student?.gender ?? null

/** People split into women, men and unknown, each group with its count. */
/** A contact known only by number ("905321234567") reads better as "0532 123 45 67" */
const displayName = (name: string) => {
  const m = /^90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(name)
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : name
}

/** One person as a compact pill: name (links to the student), credits left, and quick actions. */
function PersonPill({ person, credits, card }: { person: Person; credits: number | null; card: string | null }) {
  const t = useTranslations('whatsapp.poll')
  const gender = genderOf(person)
  return (
    <li
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-sm',
        !person.student && 'border-dashed text-muted-foreground'
      )}
      title={person.detail}
    >
      {person.student ? (
        <Link href={`/dashboard/students/${person.student.id}`} className="truncate font-medium hover:text-primary hover:underline">
          {person.name}
        </Link>
      ) : (
        <span className="truncate tabular-nums" title={t('notMatched')}>
          {displayName(person.name)}
        </span>
      )}
      {card && (credits === null || credits <= 0) ? (
        <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground" title={t('paysWithCard', { card })}>
          {card}
        </span>
      ) : credits !== null && (
        <span
          className={cn(
            'rounded-full px-1.5 text-xs tabular-nums',
            credits > 0 ? 'bg-muted text-muted-foreground' : 'bg-danger/10 text-danger'
          )}
          title={t('creditsLeft', { count: credits })}
        >
          {t('creditsShort', { count: credits })}
        </span>
      )}
      {person.phone && (
        <a
          href={`https://wa.me/${person.phone}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('openChat', { name: person.name })}
          className="text-muted-foreground hover:text-primary"
        >
          <MessageCircle className="size-3.5" />
        </a>
      )}
      {/* No gender yet: set it right here so the couple balance counts them */}
      {!gender && person.student && <GenderToggle studentId={person.student.id} value={null} />}
    </li>
  )
}

/** People split into women, men and unknown, each group a wrap of pills with its count. */
function GenderGroupedList({
  people,
  empty,
  credits,
  cards,
}: {
  people: Person[]
  empty: string
  credits: Record<string, number> | null
  cards: Record<string, string>
}) {
  const t = useTranslations('whatsapp.poll')
  const tg = useTranslations('whatsapp.gender')
  if (people.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>

  const groups: { key: string; title: string; items: Person[] }[] = [
    { key: 'female', title: tg('female'), items: people.filter((p) => genderOf(p) === 'female') },
    { key: 'male', title: tg('male'), items: people.filter((p) => genderOf(p) === 'male') },
    { key: 'unknown', title: t('unknownGender'), items: people.filter((p) => genderOf(p) === null) },
  ]

  return (
    <div className="space-y-3">
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <section key={g.key} aria-label={g.title} className="space-y-1.5">
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {g.title} <span className="tabular-nums">{g.items.length}</span>
            </h3>
            <ul className="flex flex-wrap gap-1.5">
              {g.items.map((v) => (
                <PersonPill
                  key={v.key}
                  person={v}
                  credits={credits && v.student ? (credits[v.student.id] ?? 0) : null}
                  card={v.student ? (cards[v.student.id] ?? null) : null}
                />
              ))}
            </ul>
          </section>
        ))}
    </div>
  )
}

const fromVote = (v: Vote): Person => ({
  key: v.contactId,
  name: v.name,
  detail: v.selected.join(', '),
  declaredGender: v.declaredGender,
  student: v.student,
})

export function PollDetailClient({ poll }: { poll: Poll }) {
  const t = useTranslations('whatsapp.poll')
  const tg = useTranslations('whatsapp.gender')
  const coming = poll.votes.filter((v) => v.role === 'yes')
  const notComing = poll.votes.filter((v) => v.role === 'no')
  // Credits only mean something when the group is linked to a course (its class type)
  const credits = poll.course ? poll.credits : null
  const [body, setBody] = useState(() => t('invite.body', { course: poll.course?.name ?? '' }))
  const [partnersOpen, setPartnersOpen] = useState(false)
  const [partnerQuery, setPartnerQuery] = useState('')
  const partnerSearch = usePartnerSearch(partnerQuery)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [groupOpen, setGroupOpen] = useState(false)

  const firstName = (name: string) => name.split(' ')[0]
  const inviteText = (name: string) => `${t('invite.greeting', { name: firstName(name) })}\n${body}`

  const partnerRow = (c: PartnerCandidate) => (
    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Link href={`/dashboard/students/${c.id}`} className="truncate text-sm font-medium hover:underline">
            {c.name}
          </Link>
          {c.gender && <span className="text-xs text-muted-foreground">{tg(c.gender)}</span>}
        </div>
        {c.courses.length > 0 && <p className="truncate text-xs text-muted-foreground">{c.courses.join(', ')}</p>}
      </div>
      {c.phone ? (
        <Button asChild variant="outline" size="sm">
          <a href={whatsappLink(c.phone, inviteText(c.name))} target="_blank" rel="noopener noreferrer">
            <MessageCircle />
            {t('invite.send')}
          </a>
        </Button>
      ) : (
        <Badge variant="outline">{t('noPhone')}</Badge>
      )}
    </li>
  )

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/dashboard/whatsapp">
            <ArrowLeft />
            {t('back')}
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{poll.question || t('untitled')}</h1>
          <Button variant="outline" size="sm" onClick={() => setOptionsOpen(true)}>
            <SlidersHorizontal /> {t('options')}
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="size-4" />
            {poll.course ? (
              <Link href={`/dashboard/courses/${poll.course.id}`} className="text-foreground hover:text-primary hover:underline">
                {poll.course.name}
              </Link>
            ) : (
              t('noCourse')
            )}
          </span>
          {poll.groupId && (
            <span className="inline-flex items-center gap-1.5">
              <MessagesSquare className="size-4" />
              <button
                type="button"
                onClick={() => setGroupOpen(true)}
                className="text-foreground hover:text-primary hover:underline"
              >
                {poll.groupSubject ?? t('group')}
              </button>
              <span>· {t('memberCount', { count: poll.memberCount })}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-4" />
            <FormattedDate value={poll.sentAt} withTime />
          </span>
        </div>
        {poll.course && poll.course.labels.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {poll.course.labels.map((l) => (
              <Badge key={l.id} variant="secondary">
                {l.name}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <UserCheck className="size-4" /> {t('coming')}
            </CardDescription>
            <CardTitle className="text-3xl">{coming.length}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {t('genderSplit', { female: poll.balance.female, male: poll.balance.male, unknown: poll.balance.unknown })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <UserX className="size-4" /> {t('notComing')}
            </CardDescription>
            <CardTitle className="text-3xl">{notComing.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <Users className="size-4" /> {t('silent')}
            </CardDescription>
            <CardTitle className="text-3xl">{poll.silent.length}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {coming.length > 0 && (
        <Card className="gap-0 py-4">
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="flex items-center gap-2 font-medium">
                <Scale className="size-4 text-muted-foreground" />
                {poll.need
                  ? t('need', { count: poll.need.count, gender: tg(`${poll.need.gender}Lower`) })
                  : t('balanced')}
              </p>
              {poll.balance.unknown > 0 && (
                <p className="text-sm text-muted-foreground">{t('unknownHint', { count: poll.balance.unknown })}</p>
              )}
            </div>
            {poll.need && (
              <Button onClick={() => setPartnersOpen(true)}>
                <UserPlus /> {t('findPartners')}
                {poll.candidates.length > 0 && (
                  <Badge variant="secondary" className="tabular-nums">
                    {poll.candidates.length}
                  </Badge>
                )}
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>
              {t('comingList')} <span className="font-normal text-muted-foreground tabular-nums">{coming.length}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <GenderGroupedList people={coming.map(fromVote)} empty={t('nobody')} credits={credits} cards={poll.cards} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              {t('notComingList')} <span className="font-normal text-muted-foreground tabular-nums">{notComing.length}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <GenderGroupedList people={notComing.map(fromVote)} empty={t('nobody')} credits={credits} cards={poll.cards} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              {t('silentList')} <span className="font-normal text-muted-foreground tabular-nums">{poll.silent.length}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <GenderGroupedList
              people={poll.silent.map((p) => ({
                key: p.contactId,
                name: p.name,
                declaredGender: null,
                student: p.student,
                phone: p.phone,
              }))}
              empty={t('nobody')}
              credits={credits}
              cards={poll.cards}
            />
          </CardContent>
        </Card>
      </div>


      {poll.need && (
        <ResponsiveDialog open={partnersOpen} onOpenChange={setPartnersOpen} guardUnsaved={false}>
          <ResponsiveDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>
                {t('need', { count: poll.need.count, gender: tg(`${poll.need.gender}Lower`) })}
              </ResponsiveDialogTitle>
              <ResponsiveDialogDescription>{t('partnersDescription')}</ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <div className="space-y-4">
              <Field>
                <FieldLabel htmlFor="invite-body">{t('invite.label')}</FieldLabel>
                <Textarea id="invite-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
                <FieldDescription>{t('invite.help')}</FieldDescription>
              </Field>
              <div className="flex items-center gap-2">
                <SearchInput value={partnerQuery} onChange={setPartnerQuery} placeholder={t('partnerSearch')} />
                {partnerSearch.loading && partnerQuery.trim().length >= 2 && <Spinner />}
              </div>
              {partnerSearch.results !== null ? (
                partnerSearch.results.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('partnerSearchEmpty')}</p>
                ) : (
                  <ul className="divide-y">
                    {partnerSearch.results.map((c) => partnerRow(c))}
                  </ul>
                )
              ) : !poll.course ? (
                <p className="text-sm text-muted-foreground">{t('hints.noCourse')}</p>
              ) : poll.course.labels.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('hints.noLabels')}</p>
              ) : poll.candidates.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('hints.noCandidates', { gender: tg(`${poll.need.gender}Lower`) })}</p>
              ) : (
                <ul className="divide-y">{poll.candidates.map((c) => partnerRow(c))}</ul>
              )}
            </div>
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      )}

      <GroupMembersSheet
        key={groupOpen ? 'open' : 'closed'}
        group={groupOpen && poll.groupId ? { id: poll.groupId, subject: poll.groupSubject } : null}
        onOpenChange={(o) => !o && setGroupOpen(false)}
      />

      <ResponsiveDialog open={optionsOpen} onOpenChange={setOptionsOpen} guardUnsaved={false}>
        <ResponsiveDialogContent className="sm:max-w-lg">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>{t('options')}</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>{t('optionsDescription')}</ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ul className="divide-y">
            {poll.options.map((o) => (
              <li key={o.name} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-sm">{o.name}</span>
                <OptionRoleSelect pollId={poll.id} option={o.name} role={o.role} />
              </li>
            ))}
          </ul>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </div>
  )
}
