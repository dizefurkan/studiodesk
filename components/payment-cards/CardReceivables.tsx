'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { format } from 'date-fns'
import { ArrowLeft, Undo2 } from 'lucide-react'
import { Link, useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DatePicker } from '@/components/common/DatePicker'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { useServerAction } from '@/hooks/useServerAction'
import {
  collectCardVisits,
  undoCardCollection,
  type CardCollection,
  type CardVisit,
} from '@/lib/actions/card-collections.actions'
import type { PaymentCard } from '@/lib/actions/payment-cards.actions'
import { formatDay, parseDateOnly } from '@/lib/i18n/dates'
import { formatCurrency } from '@/lib/utils/format'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'

const toStr = (d: Date) => format(d, 'yyyy-MM-dd')

/**
 * What the card companies owe: visits of periodic cards that have not been paid yet. Pick a
 * card and the period the company paid for, enter what was actually received, and mark it
 * collected: the amount becomes cash income (and instructor pay, for cards set to pay after
 * collection).
 */
export function CardReceivables({
  cards,
  cardId,
  from,
  to,
  today,
  visits,
  total,
  collections,
}: {
  cards: PaymentCard[]
  cardId?: string
  from: string
  to: string
  today: string
  visits: CardVisit[]
  total: number
  collections: CardCollection[]
}) {
  const t = useTranslations('cardReceivables')
  const locale = useLocale()
  const router = useRouter()
  const confirm = useConfirm()
  const { run, pending } = useServerAction()
  const { currency } = useOrganizationPrefs()
  const [received, setReceived] = useState<string>('')
  const [note, setNote] = useState('')

  const go = (next: { card?: string; from?: string; to?: string }) => {
    setReceived('')
    router.push(`/dashboard/payment-cards/receivables?card=${next.card ?? cardId}&from=${next.from ?? from}&to=${next.to ?? to}`)
  }
  const day = (date: string) => formatDay(locale, parseDateOnly(date), 'medium')
  const receivedValue = received === '' ? total : Number(received.replace(',', '.'))
  const receivedValid = Number.isFinite(receivedValue) && receivedValue >= 0
  const difference = receivedValid ? receivedValue - total : 0

  const collect = async () => {
    if (!cardId || !receivedValid) return
    if (
      !(await confirm({
        title: t('confirmTitle', { count: visits.length, amount: formatCurrency(receivedValue, currency) }),
        description: t('confirmDescription'),
        confirmLabel: t('collect'),
      }))
    )
      return
    run(() => collectCardVisits({ cardId, from, to, receivedAmount: receivedValue, note }), {
      success: t('collected'),
      onSuccess: () => {
        setReceived('')
        setNote('')
      },
    })
  }

  const undo = async (c: CardCollection) => {
    if (!(await confirm({ title: t('undoTitle'), description: t('undoDescription'), confirmLabel: t('undoAria'), destructive: true }))) return
    run(() => undoCardCollection(c.id), { success: t('undone') })
  }

  const header = (
    <Button variant="ghost" size="sm" asChild className="-ml-2 w-fit">
      <Link href="/dashboard/payment-cards">
        <ArrowLeft /> {t('back')}
      </Link>
    </Button>
  )

  if (cards.length === 0) {
    return (
      <div className="space-y-4 md:space-y-6">
        {header}
        <PageHeader title={t('title')} description={t('description')} />
        <EmptyState title={t('noPeriodicTitle')} description={t('noPeriodicDescription')} />
      </div>
    )
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {header}
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <Field className="sm:w-56">
          <FieldLabel htmlFor="receivable-card">{t('card')}</FieldLabel>
          <NativeSelect id="receivable-card" className="w-full" value={cardId} onChange={(e) => go({ card: e.target.value })}>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field className="sm:w-48">
          <FieldLabel htmlFor="receivable-from">{t('from')}</FieldLabel>
          <DatePicker
            id="receivable-from"
            value={parseDateOnly(from)}
            onDateChange={(d) => go({ from: toStr(d), to: to < toStr(d) ? toStr(d) : to })}
            disabled={(d) => toStr(d) > today}
          />
        </Field>
        <Field className="sm:w-48">
          <FieldLabel htmlFor="receivable-to">{t('to')}</FieldLabel>
          <DatePicker
            id="receivable-to"
            value={parseDateOnly(to)}
            onDateChange={(d) => go({ from: from > toStr(d) ? toStr(d) : from, to: toStr(d) })}
            disabled={(d) => toStr(d) > today}
          />
        </Field>
      </div>

      {visits.length === 0 ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} />
      ) : (
        <>
          <Card className="gap-0 p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('date')}</TableHead>
                  <TableHead>{t('student')}</TableHead>
                  <TableHead>{t('course')}</TableHead>
                  <TableHead className="text-right">{t('fee')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visits.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="whitespace-nowrap">{day(v.date)}</TableCell>
                    <TableCell className="font-medium">{v.studentName}</TableCell>
                    <TableCell className="text-muted-foreground">{v.courseName}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(v.fee, currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          <Card className="p-4">
            <FieldGroup>
              <p className="text-sm text-muted-foreground">
                {t('summary', { count: visits.length, total: formatCurrency(total, currency) })}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="received-amount">{t('received', { currency })}</FieldLabel>
                  <Input
                    id="received-amount"
                    inputMode="decimal"
                    value={received}
                    placeholder={String(total)}
                    onChange={(e) => setReceived(e.target.value)}
                    aria-invalid={!receivedValid}
                  />
                  {receivedValid && Math.abs(difference) >= 0.01 && (
                    <p className="text-xs text-warning">
                      {t(difference < 0 ? 'lessThanExpected' : 'moreThanExpected', {
                        amount: formatCurrency(Math.abs(difference), currency),
                      })}
                    </p>
                  )}
                </Field>
                <Field>
                  <FieldLabel htmlFor="received-note">{t('note')}</FieldLabel>
                  <Input id="received-note" value={note} placeholder={t('notePlaceholder')} onChange={(e) => setNote(e.target.value)} />
                </Field>
              </div>
              <Button onClick={collect} disabled={pending || !receivedValid} className="w-full sm:w-auto sm:self-start">
                {pending && <Spinner />} {t('collect')}
              </Button>
            </FieldGroup>
          </Card>
        </>
      )}

      {collections.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">{t('history')}</h2>
          <Card className="gap-0 divide-y divide-border p-0">
            {collections.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {day(c.period_from)} – {day(c.period_to)}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {t('historyLine', {
                      count: c.visit_count,
                      expected: formatCurrency(Number(c.expected_amount), currency),
                    })}
                    {c.note ? ` • ${c.note}` : ''}
                  </p>
                </div>
                <span className="font-medium tabular-nums">{formatCurrency(Number(c.received_amount), currency)}</span>
                <Button variant="ghost" size="sm" onClick={() => undo(c)} aria-label={t('undoAria')}>
                  <Undo2 size={16} />
                </Button>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  )
}
