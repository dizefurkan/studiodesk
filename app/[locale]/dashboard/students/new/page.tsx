import { StudentForm } from '@/components/students/StudentForm'
import { getPaymentCards } from '@/lib/actions/payment-cards.actions'

export default async function NewStudentPage() {
  const { data: paymentCards } = await getPaymentCards()
  return (
    <div className="space-y-6">
      <StudentForm paymentCards={paymentCards ?? []} />
    </div>
  )
}
