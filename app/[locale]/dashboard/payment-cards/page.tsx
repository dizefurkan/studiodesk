import { getPaymentCards } from '@/lib/actions/payment-cards.actions'
import { PaymentCardsClient } from '@/components/payment-cards/PaymentCardsClient'

export default async function PaymentCardsPage() {
  const { data } = await getPaymentCards()
  return <PaymentCardsClient cards={data ?? []} />
}
