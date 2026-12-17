import { getTranslations } from 'next-intl/server'
import { getOrganization } from '@/lib/auth/getOrganization'
import { todayInTimeZone } from '@/lib/i18n/dates'
import { getOpenPaymentPromises, getPromiseFormData } from '@/lib/actions/crm.actions'
import { PaymentPromisesClient } from '@/components/payment-promises/PaymentPromisesClient'
import { PageHeader } from '@/components/common/PageHeader'

export default async function PaymentPromisesPage() {
  const t = await getTranslations('paymentPromises')
  const organization = await getOrganization()
  const [promises, form] = await Promise.all([getOpenPaymentPromises(), getPromiseFormData()])

  if (!form.data) return <PageHeader title={t('title')} description={t('noAccess')} />

  return (
    <PaymentPromisesClient
      promises={promises.data}
      students={form.data.students}
      courses={form.data.courses}
      options={form.data.options}
      today={todayInTimeZone(organization?.timezone)}
    />
  )
}
