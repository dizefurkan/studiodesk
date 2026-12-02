import { notFound } from 'next/navigation'
import { StudentForm } from '@/components/students/StudentForm'
import { getStudent } from '@/lib/actions/students.actions'
import { getPaymentCards } from '@/lib/actions/payment-cards.actions'

interface EditStudentPageProps {
  params: {
    id: string
  }
}

export default async function EditStudentPage({ params }: EditStudentPageProps) {
  const { id } = await params
  const [result, { data: paymentCards }] = await Promise.all([getStudent(id), getPaymentCards()])

  if (result.error || !result.data) {
    notFound()
  }

  return (
    <div className="space-y-6">
      <StudentForm student={result.data} paymentCards={paymentCards ?? []} />
    </div>
  )
}
