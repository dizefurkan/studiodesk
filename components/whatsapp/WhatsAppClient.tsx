'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PageHeader } from '@/components/common/PageHeader'
import type { ActionData } from '@/lib/types/actions'
import type { getWhatsAppOverview } from '@/lib/actions/whatsapp.actions'
import { ReaderConnectionCard } from './ReaderConnectionCard'
import { GroupsTab } from './GroupsTab'
import { PollsTab } from './PollsTab'

export type WhatsAppOverview = ActionData<typeof getWhatsAppOverview>
type Tab = 'polls' | 'groups' | 'connection'

/** Class WhatsApp groups read through a linked personal account: connection, groups, polls. */
export function WhatsAppClient({ data }: { data: WhatsAppOverview }) {
  const t = useTranslations('whatsapp')
  const router = useRouter()
  const connected = data.connector?.status === 'connected'
  const [tab, setTab] = useState<Tab>(connected ? (data.polls.length ? 'polls' : 'groups') : 'connection')

  // While waiting for the QR scan (or the first connection) the page follows the reader's state
  const waiting = data.connector && data.connector.status !== 'connected' && data.connector.status !== 'logged_out'
  useEffect(() => {
    if (!waiting) return
    const id = setInterval(() => router.refresh(), 4000)
    return () => clearInterval(id)
  }, [waiting, router])

  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('description')} />
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="polls">{t('tabs.polls')}</TabsTrigger>
          <TabsTrigger value="groups">{t('tabs.groups')}</TabsTrigger>
          <TabsTrigger value="connection">{t('tabs.connection')}</TabsTrigger>
        </TabsList>
        <TabsContent value="polls" className="mt-4">
          <PollsTab polls={data.polls} connected={!!data.connector} />
        </TabsContent>
        <TabsContent value="groups" className="mt-4">
          <GroupsTab groups={data.groups} courses={data.courses} connected={!!data.connector} />
        </TabsContent>
        <TabsContent value="connection" className="mt-4">
          <ReaderConnectionCard connector={data.connector} canManage={data.canManage} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
