import { getOrganization } from '@/lib/auth/getOrganization'
import { addDaysToDateString, todayInTimeZone } from '@/lib/i18n/dates'
import { getPaymentCards } from '@/lib/actions/payment-cards.actions'
import { getCardReceivables } from '@/lib/actions/card-collections.actions'
import { CardReceivables } from '@/components/payment-cards/CardReceivables'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export default async function CardReceivablesPage({
  searchParams,
}: {
  searchParams: Promise<{ card?: string; from?: string; to?: string }>
}) {
  const organization = await getOrganization()

  const params = await searchParams
  const today = todayInTimeZone(organization?.timezone)
  const to = params.to && DATE_RE.test(params.to) ? params.to : today
  const from = params.from && DATE_RE.test(params.from) && params.from <= to ? params.from : addDaysToDateString(to, -13)

  const cards = ((await getPaymentCards()).data ?? []).filter((c) => c.settlement_mode === 'periodic')
  const card = cards.find((c) => c.id === params.card) ?? cards[0]
  const receivables = card ? (await getCardReceivables(card.id, from, to)).data : undefined

  return (
    <CardReceivables
      cards={cards}
      cardId={card?.id}
      from={from}
      to={to}
      today={today}
      visits={receivables?.visits ?? []}
      total={receivables?.total ?? 0}
      collections={receivables?.collections ?? []}
    />
  )
}
