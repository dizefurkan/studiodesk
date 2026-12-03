import { notFound } from 'next/navigation'
import { getCrmOptions, getLead } from '@/lib/actions/crm.actions'
import { getMessageTemplates } from '@/lib/actions/messages.actions'
import { getMemberAccess } from '@/lib/auth/memberAccess'
import { redirect } from '@/i18n/navigation'
import { getLocale } from 'next-intl/server'
import { LeadDetailClient } from '@/components/crm/LeadDetailClient'

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await getMemberAccess()
  if (!access || access.role === 'instructor') {
    redirect({ href: '/dashboard/crm', locale: await getLocale() })
  }

  const [detail, options, templates] = await Promise.all([getLead(id), getCrmOptions(), getMessageTemplates()])
  if (!detail.data || !options.data) notFound()

  return (
    <LeadDetailClient
      detail={detail.data}
      options={options.data}
      templates={templates.data ?? []}
      studioName={access?.organizationName ?? ''}
    />
  )
}
