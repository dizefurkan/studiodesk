import { getTranslations } from 'next-intl/server'
import { Lock } from 'lucide-react'
import { getCrmOverview } from '@/lib/actions/crm.actions'
import { getMessageTemplates } from '@/lib/actions/messages.actions'
import { getMemberAccess } from '@/lib/auth/memberAccess'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { PageHeader } from '@/components/common/PageHeader'
import { CrmClient } from '@/components/crm/CrmClient'

export default async function CrmPage() {
  const t = await getTranslations('crm')
  const access = await getMemberAccess()

  if (!access || access.role === 'instructor') {
    return (
      <div className="space-y-6">
        <PageHeader title={t('title')} description={t('description')} />
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Lock />
            </EmptyMedia>
            <EmptyTitle>{t('noAccess.title')}</EmptyTitle>
            <EmptyDescription>{t('noAccess.description')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    )
  }

  const [overview, templates] = await Promise.all([getCrmOverview(), getMessageTemplates()])
  if (!overview.data) throw new Error(overview.error ?? 'CRM could not be loaded')

  return <CrmClient overview={overview.data} templates={templates.data ?? []} studioName={access.organizationName} />
}
