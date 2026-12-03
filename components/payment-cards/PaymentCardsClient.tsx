'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ColumnDef } from '@tanstack/react-table'
import { Edit2, Plus, Trash2, Wallet } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { DataTable } from '@/components/table/data-table'
import { ColumnHeader } from '@/components/table/column-header'
import { PaymentCardDialog } from '@/components/payment-cards/PaymentCardDialog'
import { useServerAction } from '@/hooks/useServerAction'
import { deletePaymentCard, type PaymentCard } from '@/lib/actions/payment-cards.actions'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { formatCurrency } from '@/lib/utils/format'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState } from '@/components/common/EmptyState'

export function PaymentCardsClient({ cards }: { cards: PaymentCard[] }) {
  const t = useTranslations('paymentCards')
  const te = useTranslations('emptyStates.paymentCards')
  const { currency } = useOrganizationPrefs()
  const confirm = useConfirm()
  const { run } = useServerAction()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<PaymentCard | undefined>()

  const openDialog = (card?: PaymentCard) => {
    setEditing(card)
    setDialogOpen(true)
  }

  const remove = async (card: PaymentCard) => {
    if (!(await confirm({ title: t('deleteTitle', { name: card.name }), description: t('deleteDescription'), destructive: true }))) return
    run(() => deletePaymentCard(card.id), { success: t('deleted') })
  }

  const columns = useMemo<ColumnDef<PaymentCard>[]>(
    () => [
      {
        accessorKey: 'name',
        header: () => <ColumnHeader k="name" />,
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>,
      },
      {
        accessorKey: 'visit_fee',
        header: () => <ColumnHeader k="visitFee" />,
        cell: ({ row }) => <span className="tabular-nums">{formatCurrency(Number(row.original.visit_fee), currency)}</span>,
      },
      {
        id: 'terms',
        header: () => <ColumnHeader k="terms" />,
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <Badge variant="secondary">{t(row.original.settlement_mode === 'periodic' ? 'settlementPeriodic' : 'settlementInstant')}</Badge>
            <Badge variant="secondary">{t(row.original.earnings_timing === 'collection' ? 'earningsBadgeCollection' : 'earningsBadgeVisit')}</Badge>
            {row.original.count_scanned_absent && <Badge variant="outline">{t('countsScannedAbsent')}</Badge>}
          </div>
        ),
      },
      {
        id: 'actions',
        header: () => <ColumnHeader k="actions" />,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="sm" onClick={() => openDialog(row.original)} aria-label={t('editTitle')}>
              <Edit2 size={16} />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive/10"
              onClick={() => remove(row.original)}
              aria-label={t('deleteAria', { name: row.original.name })}
            >
              <Trash2 size={16} />
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currency, t]
  )

  const createAction = (
    <Button onClick={() => openDialog()}>
      <Plus /> {t('addNew')}
    </Button>
  )
  const headerAction = (
    <div className="flex flex-wrap gap-2">
      {cards.some((c) => c.settlement_mode === 'periodic') && (
        <Button variant="outline" asChild>
          <Link href="/dashboard/payment-cards/receivables">
            <Wallet /> {t('receivables')}
          </Link>
        </Button>
      )}
      {createAction}
    </div>
  )

  return (
    <div className="space-y-4 md:space-y-6">
      <PageHeader title={t('title')} description={t('description')} action={cards.length > 0 ? headerAction : undefined} />
      {cards.length > 0 ? (
        <DataTable<PaymentCard, unknown>
          columns={columns}
          data={cards}
          enablePagination={false}
          enableSearch={false}
          enableFilters={false}
          emptyMessage={t('empty')}
        />
      ) : (
        <EmptyState title={te('title')} description={te('description')} action={createAction} />
      )}
      <PaymentCardDialog open={dialogOpen} onOpenChange={setDialogOpen} card={editing} />
    </div>
  )
}
