'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  Ellipsis,
  Eraser,
  MessageCircle,
  MessagesSquare,
  SlidersHorizontal,
  TriangleAlert,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FormattedDate } from '@/components/common/FormattedDate'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/common/ResponsiveDialog'
import { useServerAction } from '@/hooks/useServerAction'
import { setManualVote, setPollOptionRole, type getPollDetail } from '@/lib/actions/whatsapp.actions'
import { FillInCard, PartnerDialog, useInviteText } from './PartnerFinder'
import type { ActionData } from '@/lib/types/actions'
import { OPTION_ROLES, type Gender, type OptionRole } from '@/lib/whatsapp/polls'
import { cn } from '@/lib/utils'
import { GenderToggle } from './GenderToggle'
import { GroupMembersSheet } from './GroupMembersSheet'

type Poll = ActionData<typeof getPollDetail>
type Vote = Poll['votes'][number]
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
  /** Their answer now: coming, not coming, or none yet */
  answer: 'yes' | 'no' | null
  /** Corrected by hand on this page */
  manual?: boolean
  /** A newer WhatsApp vote could not be read: the answer may be out of date */
  unreadable?: boolean
}

/** Correct an answer by hand when WhatsApp's vote didn't come through */
function AnswerMenu({ pollId, person }: { pollId: string; person: Person }) {
  const t = useTranslations('whatsapp.poll.manual')
  const { pending, run } = useServerAction()
  const set = (choice: 'yes' | 'no' | 'clear') => run(() => setManualVote(pollId, person.key, choice), { success: t('saved') })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={pending}
          aria-label={t('menu', { name: person.name })}
          className="rounded-full text-muted-foreground hover:text-primary disabled:opacity-50"
        >
          <Ellipsis className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        <DropdownMenuLabel>{t('title')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={person.answer === 'yes'} onSelect={() => set('yes')}>
          <Check /> {t('yes')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={person.answer === 'no'} onSelect={() => set('no')}>
          <X /> {t('no')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={person.answer === null} onSelect={() => set('clear')}>
          <Eraser /> {t('clear')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const genderOf = (p: Person): Gender | null => p.declaredGender ?? p.student?.gender ?? null

/** People split into women, men and unknown, each group with its count. */
/** A contact known only by number ("905321234567") reads better as "0532 123 45 67" */
const displayName = (name: string) => {
  const m = /^90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(name)
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : name
}

/** One person as a compact pill: name (links to the student), credits left, and quick actions. */
function PersonPill({
  pollId,
  person,
  credits,
  card,
}: {
  pollId: string
  person: Person
  credits: number | null
  card: string | null
}) {
  const t = useTranslations('whatsapp.poll')
  const gender = genderOf(person)
  return (
    <li
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-sm',
        !person.student && 'border-dashed text-muted-foreground',
        person.unreadable && 'border-warning/60'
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
      {person.unreadable && (
        <TriangleAlert className="size-3.5 shrink-0 text-warning" aria-label={t('manual.unreadable')}>
          <title>{t('manual.unreadable')}</title>
        </TriangleAlert>
      )}
      {person.manual && (
        <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground" title={t('manual.manualHint')}>
          {t('manual.badge')}
        </span>
      )}
      {/* No gender yet: set it right here so the couple balance counts them */}
      {!gender && person.student && <GenderToggle studentId={person.student.id} value={null} />}
      <AnswerMenu pollId={pollId} person={person} />
    </li>
  )
}

/** People split into women, men and unknown, each group a wrap of pills with its count. */
function GenderGroupedList({
  pollId,
  people,
  empty,
  credits,
  cards,
}: {
  pollId: string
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
                  pollId={pollId}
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
  answer: v.role === 'yes' ? 'yes' : v.role === 'no' ? 'no' : null,
  manual: v.manual,
  unreadable: v.unreadable,
})

export function PollDetailClient({ poll }: { poll: Poll }) {
  const t = useTranslations('whatsapp.poll')
  const coming = poll.votes.filter((v) => v.role === 'yes')
  const notComing = poll.votes.filter((v) => v.role === 'no')
  // People whose latest WhatsApp vote could not be read
  const unreadable = [...poll.votes.filter((v) => v.unreadable), ...poll.silent.filter((p) => p.unreadable)].map((p) => p.name)
  // Credits only mean something when the group is linked to a course (its class type)
  const credits = poll.course ? poll.credits : null
  const invite = useInviteText(poll)
  const [partnersOpen, setPartnersOpen] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [groupOpen, setGroupOpen] = useState(false)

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

      {unreadable.length > 0 && (
        <Alert>
          <TriangleAlert />
          <AlertTitle>{t('manual.alertTitle', { count: unreadable.length })}</AlertTitle>
          <AlertDescription>{t('manual.alertBody', { names: unreadable.join(', ') })}</AlertDescription>
        </Alert>
      )}

      {(coming.length > 0 || poll.invitations.length > 0) && (
        <FillInCard poll={poll} inviteText={invite.text} onFindPartners={() => setPartnersOpen(true)} />
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>
              {t('comingList')} <span className="font-normal text-muted-foreground tabular-nums">{coming.length}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <GenderGroupedList pollId={poll.id} people={coming.map(fromVote)} empty={t('nobody')} credits={credits} cards={poll.cards} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              {t('notComingList')} <span className="font-normal text-muted-foreground tabular-nums">{notComing.length}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <GenderGroupedList pollId={poll.id} people={notComing.map(fromVote)} empty={t('nobody')} credits={credits} cards={poll.cards} />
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
              pollId={poll.id}
              people={poll.silent.map((p) => ({
                key: p.contactId,
                name: p.name,
                declaredGender: null,
                student: p.student,
                phone: p.phone,
                answer: null,
                unreadable: p.unreadable,
              }))}
              empty={t('nobody')}
              credits={credits}
              cards={poll.cards}
            />
          </CardContent>
        </Card>
      </div>


      <PartnerDialog
        poll={poll}
        open={partnersOpen}
        onOpenChange={setPartnersOpen}
        body={invite.body}
        onBodyChange={invite.setBody}
        inviteText={invite.text}
      />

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
