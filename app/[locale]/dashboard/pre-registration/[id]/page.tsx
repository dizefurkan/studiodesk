import { notFound } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { getPlannedClass } from '@/lib/actions/planned-classes.actions'
import { getMemberAccess } from '@/lib/auth/memberAccess'
import { redirect } from '@/i18n/navigation'
import { PlannedClassDetailClient } from '@/components/pre-registration/PlannedClassDetailClient'

export default async function PlannedClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const access = await getMemberAccess()
  if (!access || access.role === 'instructor') {
    redirect({ href: '/dashboard/pre-registration', locale: await getLocale() })
  }
  const detail = await getPlannedClass(id)
  if (!detail.data) notFound()
  return <PlannedClassDetailClient detail={detail.data} />
}
