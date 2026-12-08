import { getTranslations } from 'next-intl/server'
import { Lock } from 'lucide-react'
import { getPlannedClasses } from '@/lib/actions/planned-classes.actions'
import { getMemberAccess } from '@/lib/auth/memberAccess'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { PageHeader } from '@/components/common/PageHeader'
import { PlannedClassesClient } from '@/components/pre-registration/PlannedClassesClient'

export default async function PreRegistrationPage() {
  const t = await getTranslations('preRegistration')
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

  const overview = await getPlannedClasses()
  if (!overview.data) throw new Error(overview.error ?? 'Planned classes could not be loaded')
  return <PlannedClassesClient overview={overview.data} />
}
