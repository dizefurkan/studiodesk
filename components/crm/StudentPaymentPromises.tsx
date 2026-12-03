'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FormattedDate } from '@/components/common/FormattedDate'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { useServerAction } from '@/hooks/useServerAction'
import { cancelPaymentPromise } from '@/lib/actions/crm.actions'
import type { getStudentPaymentPromises } from '@/lib/actions/crm.actions'
import type { ActionData } from '@/lib/types/actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { PaymentPromiseDialog, type PromiseFormValue } from './PaymentPromiseDialog'
import { CollectPromiseDialog, type CollectTarget } from './CollectPromiseDialog'
import { dateOnlyToDate } from './types'

type Promises = ActionData<typeof getStudentPaymentPromises>

/** "Enrolled but hasn't paid yet": the student's payment promises on the student page. */
export function StudentPaymentPromises({
  studentId,
  studentName,
  promises,
  options,
}: {
  studentId: string
  studentName: string
  promises: Promises
  options: { branches: { id: string; name: string }[]; packages: { id: string; name: string; price: number }[] }
}) {
  const t = useTranslations('crm.studentPromises')
  const tp = useTranslations('crm.promises')
  const td = useTranslations('crm.detail')
  const { currency } = useOrganizationPrefs()
  const confirm = useConfirm()
  const { run } = useServerAction()
  const [dialog, setDialog] = useState<{ open: boolean; promise?: PromiseFormValue }>({ open: false })
  const [collect, setCollect] = useState<CollectTarget | null>(null)
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const pending = promises.filter((p) => p.status === 'pending')
  const recentPaid = promises.filter((p) => p.status === 'paid').slice(0, 3)

  const cancel = async (id: string) => {
    if (!(await confirm({ title: tp('cancelTitleShort'), description: tp('cancelDescription'), destructive: true }))) return
    run(() => cancelPaymentPromise(id), { success: tp('cancelled') })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
        <CardAction>
          <Button size="sm" variant="outline" onClick={() => setDialog({ open: true })}>
            <Plus /> {t('add')}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        {pending.length === 0 && recentPaid.length === 0 && <p className="text-sm text-muted-foreground">{t('empty')}</p>}
        {[...pending, ...recentPaid].map((p) => {
          const due = dateOnlyToDate(p.dueDate)
          const late = p.status === 'pending' && !!due && due < today
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border p-3 text-sm">
              <span className={cn('font-medium tabular-nums', late && 'text-danger')}>{due && <FormattedDate value={due} />}</span>
              <span className="text-muted-foreground">
                {[p.packageName, p.amount != null ? formatCurrency(Number(p.amount), currency) : null].filter(Boolean).join(' · ') ||
                  tp('noPackage')}
              </span>
              {p.note && <span className="text-muted-foreground">· {p.note}</span>}
              <span className="ml-auto flex items-center gap-1">
                {p.status === 'paid' ? (
                  <Badge variant="outline" className="border-transparent bg-success/15 text-success">
                    {td('promisePaid')}
                  </Badge>
                ) : (
                  <>
                    {late && (
                      <Badge variant="outline" className="border-transparent bg-danger/10 text-danger">
                        {tp('overdue')}
                      </Badge>
                    )}
                    <Button
                      size="sm"
                      onClick={() =>
                        setCollect({ id: p.id, name: studentName, amount: p.amount, packageId: p.packageId, branchId: p.branchId, onCredit: p.onCredit })
                      }
                    >
                      {tp('collect')}
                    </Button>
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
                    <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10" onClick={() => cancel(p.id)}>
                      {tp('cancel')}
                    </Button>
                  </>
                )}
              </span>
            </div>
          )
        })}
      </CardContent>
      <PaymentPromiseDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((s) => ({ ...s, open }))}
        options={options}
        studentId={studentId}
        promise={dialog.promise}
      />
      <CollectPromiseDialog promise={collect} onOpenChange={(o) => !o && setCollect(null)} options={options} />
    </Card>
  )
}
