'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowLeft, MessageCircle, Scale, UserCheck, UserX, Users } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useServerAction } from '@/hooks/useServerAction'
import { setPollOptionRole, type getPollDetail } from '@/lib/actions/whatsapp.actions'
import { whatsappLink } from '@/lib/messages/template'
import type { ActionData } from '@/lib/types/actions'
import { OPTION_ROLES, type OptionRole } from '@/lib/whatsapp/polls'
import { GenderToggle } from './GenderToggle'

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

function VoterList({ votes, empty }: { votes: Vote[]; empty: string }) {
  const t = useTranslations('whatsapp.poll')
  const tg = useTranslations('whatsapp.gender')
  if (votes.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="divide-y">
      {votes.map((v) => (
        <li key={v.contactId} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{v.name}</p>
            <p className="truncate text-xs text-muted-foreground">{v.selected.join(', ')}</p>
          </div>
          {v.declaredGender ? (
            <Badge variant="secondary">{t('fromPoll', { gender: tg(v.declaredGender) })}</Badge>
          ) : v.student ? (
            <GenderToggle studentId={v.student.id} value={v.student.gender} />
          ) : (
            <Badge variant="outline">{t('notMatched')}</Badge>
          )}
        </li>
      ))}
    </ul>
  )
}

export function PollDetailClient({ poll }: { poll: Poll }) {
  const t = useTranslations('whatsapp.poll')
  const tg = useTranslations('whatsapp.gender')
  const coming = poll.votes.filter((v) => v.role === 'yes')
  const notComing = poll.votes.filter((v) => v.role === 'no')
  const [body, setBody] = useState(() => t('invite.body', { course: poll.course?.name ?? '' }))

  const firstName = (name: string) => name.split(' ')[0]
  const inviteText = (name: string) => `${t('invite.greeting', { name: firstName(name) })}\n${body}`

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/dashboard/whatsapp">
            <ArrowLeft />
            {t('back')}
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">{poll.question || t('untitled')}</h1>
        <p className="text-sm text-muted-foreground">
          {[poll.course?.name ?? t('noCourse'), poll.groupSubject].filter(Boolean).join(' · ')} ·{' '}
          <FormattedDate value={poll.sentAt} withTime />
        </p>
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
        <Alert>
          <Scale />
          <AlertTitle>
            {poll.need
              ? t('need', { count: poll.need.count, gender: tg(`${poll.need.gender}Lower`) })
              : t('balanced')}
          </AlertTitle>
          {poll.balance.unknown > 0 && <AlertDescription>{t('unknownHint', { count: poll.balance.unknown })}</AlertDescription>}
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('comingList')}</CardTitle>
          </CardHeader>
          <CardContent>
            <VoterList votes={coming} empty={t('nobody')} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('notComingList')}</CardTitle>
          </CardHeader>
          <CardContent>
            <VoterList votes={notComing} empty={t('nobody')} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('partners')}</CardTitle>
          <CardDescription>{t('partnersDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!poll.course ? (
            <p className="text-sm text-muted-foreground">{t('hints.noCourse')}</p>
          ) : poll.course.labels.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('hints.noLabels')}</p>
          ) : !poll.need ? (
            <p className="text-sm text-muted-foreground">{t('hints.noNeed')}</p>
          ) : poll.candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('hints.noCandidates', { gender: tg(`${poll.need.gender}Lower`) })}</p>
          ) : (
            <>
              <Field>
                <FieldLabel htmlFor="invite-body">{t('invite.label')}</FieldLabel>
                <Textarea id="invite-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} />
                <FieldDescription>{t('invite.help')}</FieldDescription>
              </Field>
              <ul className="divide-y">
                {poll.candidates.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <Link href={`/dashboard/students/${c.id}`} className="truncate text-sm font-medium hover:underline">
                        {c.name}
                      </Link>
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
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('options')}</CardTitle>
            <CardDescription>{t('optionsDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {poll.options.map((o) => (
                <li key={o.name} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate text-sm">{o.name}</span>
                  <OptionRoleSelect pollId={poll.id} option={o.name} role={o.role} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('silentList')}</CardTitle>
          </CardHeader>
          <CardContent>
            {poll.silent.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('nobody')}</p>
            ) : (
              <p className="text-sm text-muted-foreground">{poll.silent.map((s) => s.name).join(', ')}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
