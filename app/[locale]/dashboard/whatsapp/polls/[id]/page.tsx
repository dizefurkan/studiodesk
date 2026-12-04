import { notFound } from 'next/navigation'
import { getPollDetail } from '@/lib/actions/whatsapp.actions'
import { PollDetailClient } from '@/components/whatsapp/PollDetailClient'

export default async function WhatsAppPollPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const res = await getPollDetail(id)
  if (!res.data) notFound()
  return <PollDetailClient poll={res.data} />
}
