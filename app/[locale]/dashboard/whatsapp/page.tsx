import { getTranslations } from 'next-intl/server'
import { getWhatsAppOverview } from '@/lib/actions/whatsapp.actions'
import { PageHeader } from '@/components/common/PageHeader'
import { WhatsAppClient } from '@/components/whatsapp/WhatsAppClient'

export default async function WhatsAppPage() {
  const t = await getTranslations('whatsapp')
  const res = await getWhatsAppOverview()
  if (!res.data) return <PageHeader title={t('title')} description={res.error ?? undefined} />
  return <WhatsAppClient data={res.data} />
}
