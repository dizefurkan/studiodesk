'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { PaymentPromiseDialog, type PromiseFormValue } from '@/components/crm/PaymentPromiseDialog'
import { CollectPromiseDialog, type CollectTarget } from '@/components/crm/CollectPromiseDialog'
import { dateOnlyToDate, type CrmOptions } from '@/components/crm/types'
import { useServerAction } from '@/hooks/useServerAction'
import { cancelPaymentPromise, type getOpenPaymentPromises } from '@/lib/actions/crm.actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

type OpenPromise = Awaited<ReturnType<typeof getOpenPaymentPromises>>['data'][number]

/** Everyone who said they will pay later, whether they came from a lead or not. */
export function PaymentPromisesClient({
  promises,
  students,
  options,
  today,
}: {
  promises: OpenPromise[]
  students: { id: string; name: string }[]
  options: CrmOptions
  today: string
}) {
  const t = useTranslations('paymentPromises')
  const tp = useTranslations('crm.promises')
  const td = useTranslations('crm.detail')
  const { currency } = useOrganizationPrefs()
  const confirm = useConfirm()
  const { run } = useServerAction()
  const [dialog, setDialog] = useState<{ open: boolean; promise?: PromiseFormValue }>({ open: false })
  const [collect, setCollect] = useState<CollectTarget | null>(null)
  const total = promises.reduce((sum, p) => sum + Number(p.amount ?? 0), 0)

  const cancel = async (p: OpenPromise) => {
    if (
      !(await confirm({
        title: tp('cancelTitle', { name: p.name }),
        description: p.onCredit ? t('cancelOnCredit') : tp('cancelDescription'),
        confirmLabel: tp('cancel'),
        destructive: true,
      }))
    )
      return
    run(() => cancelPaymentPromise(p.id), { success: tp('cancelled') })
  }

  const addButton = (
    <Button onClick={() => setDialog({ open: true })}>
      <Plus /> {t('add')}
    </Button>
  )

  return (
    <div className="space-y-4 md:space-y-6">
      <PageHeader title={t('title')} description={t('description')} action={promises.length > 0 ? addButton : undefined} />

      {promises.length === 0 ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} action={addButton} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t('summary', { count: promises.length, total: formatCurrency(total, currency) })}
          </p>
          <Card className="gap-0 divide-y divide-border p-0">
            {promises.map((p) => {
              const due = dateOnlyToDate(p.dueDate)
              const late = p.dueDate < today
              return (
                <div key={p.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={p.studentId ? `/dashboard/students/${p.studentId}` : `/dashboard/crm/${p.leadId}`}
                        className="truncate font-medium hover:underline"
                      >
                        {p.name}
                      </Link>
                      {!p.studentId && <Badge variant="outline">{tp('leadBadge')}</Badge>}
                      {late && (
                        <Badge variant="outline" className="border-transparent bg-danger/10 text-danger">
                          {tp('overdue')}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <span className={cn('tabular-nums', late && 'font-medium text-danger')}>
                        {due && <FormattedDate value={due} />}
                      </span>
                      {' · '}
                      {p.packageName ?? tp('noPackage')}
                      {p.note && <> · {p.note}</>}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {p.amount != null ? formatCurrency(Number(p.amount), currency) : '—'}
                  </span>
                  <div className="flex gap-1">
                    {p.studentId ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          setCollect({
                            id: p.id,
                            name: p.name,
                            amount: p.amount,
                            packageId: p.packageId,
                            branchId: p.branchId,
                            onCredit: p.onCredit,
                          })
                        }
                      >
                        {tp('collect')}
                      </Button>
                    ) : (
                      // Not a student yet: collected while enrolling, on the lead's page
                      <Button size="sm" asChild>
                        <Link href={`/dashboard/crm/${p.leadId}`}>{t('openLead')}</Link>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setDialog({
                          open: true,
                          promise: { id: p.id, dueDate: p.dueDate, amount: p.amount, packageId: p.packageId, branchId: p.branchId, note: p.note },
                        })
                      }
                    >
                      {td('edit')}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => cancel(p)}>
                      {tp('cancel')}
                    </Button>
                  </div>
                </div>
              )
            })}
          </Card>
        </>
      )}

      <PaymentPromiseDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((s) => ({ ...s, open }))}
        options={options}
        students={students}
        promise={dialog.promise}
      />
      <CollectPromiseDialog promise={collect} onOpenChange={(o) => !o && setCollect(null)} options={options} />
    </div>
  )
}
