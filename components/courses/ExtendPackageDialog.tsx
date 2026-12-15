'use client'

import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/query/action'
import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldTitle } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PurchaseBranchField } from '@/components/packages/PurchaseBranchField'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { extendStudentPackage, purchasePackage } from '@/lib/actions/students.actions'
import { getPackages } from '@/lib/actions/packages.actions'
import { formatCurrency } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

/** One of the student's packages for this class's dance type */
export type ExtendablePackage = {
  id: string
  name: string
  remaining: number
  expireDate: string | null
  purchaseDate?: string | null
}

type CatalogPackage = { id: string; name: string; total_credits: number; price: number }

/**
 * Give a student more of this class's dance type. Their packages of the type are shown as one
 * total (what matters is the credits per dance type, not how many packages they came in):
 *  - "Extra lessons": add credits (a cancelled week, a make-up lesson).
 *  - "New package": sell another package of this type, with an optional price override
 *    and, when there are several branches, the branch whose cash register gets the sale.
 * The code picks which package added lessons land on.
 */
export function ExtendPackageDialog({
  studentName,
  studentId,
  danceTypeId,
  branchId: courseBranchId,
  packages,
  open,
  onOpenChange,
  onDone,
}: {
  studentName: string
  studentId: string
  danceTypeId: string
  /** The class's branch: preselected for the sale */
  branchId?: string
  packages: ExtendablePackage[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const t = useTranslations('courseStudents.extend')
  const { currency } = useOrganizationPrefs()
  const today = format(new Date(), 'yyyy-MM-dd')

  // What counts as the student's credits: unexpired packages plus any debt
  const active = packages.filter(
    (p) => p.remaining < 0 || (p.remaining > 0 && (!p.expireDate || p.expireDate >= today))
  )
  const balance = active.reduce((sum, p) => sum + p.remaining, 0)
  // Added lessons settle a debt first, otherwise go to the package that ends first (else the newest)
  const creditTarget =
    [...active].filter((p) => p.remaining < 0).sort((a, b) => a.remaining - b.remaining)[0] ??
    [...active].filter((p) => p.remaining > 0).sort((a, b) => (a.expireDate ?? '9999').localeCompare(b.expireDate ?? '9999'))[0] ??
    [...packages].sort((a, b) => (b.purchaseDate ?? '').localeCompare(a.purchaseDate ?? ''))[0]

  const [tab, setTab] = useState(packages.length === 0 ? 'new' : 'extend')
  const [saving, startSaving] = useTransition()

  // --- extra lessons ---
  const [addCredits, setAddCredits] = useState('1')
  const credits = Math.max(0, Math.trunc(Number(addCredits) || 0))

  const addLessons = () =>
    startSaving(async () => {
      if (!creditTarget) return
      const res = await extendStudentPackage({ studentPackageId: creditTarget.id, addCredits: credits })
      if (res.error) return void toast.error(res.error)
      toast.success(t('saved', { name: studentName }))
      onOpenChange(false)
      onDone()
    })

  // --- new package ---
  const [catalogPackageId, setCatalogPackageId] = useState('')
  const [price, setPrice] = useState('')
  const [branchId, setBranchId] = useState('')
  // The studio's packages, cached for every class page; this class's dance type only
  const packagesQuery = useQuery({
    queryKey: ['packages'],
    queryFn: () => unwrap(getPackages(undefined, 1, 200)),
    staleTime: 5 * 60_000,
  })
  const catalog: CatalogPackage[] | null = packagesQuery.data
    ? packagesQuery.data
        .filter((p) => p.dance_type_id === danceTypeId)
        .map((p) => ({ id: p.id, name: p.name, total_credits: p.total_credits, price: Number(p.price) }))
    : null
  const chosen = catalog?.find((p) => p.id === catalogPackageId)
  const total = price ? Number(price) : chosen?.price

  const buy = () =>
    startSaving(async () => {
      const res = await purchasePackage({
        studentId,
        packageId: catalogPackageId,
        price: price ? Number(price) : undefined,
        branchId: branchId || undefined,
      })
      if (res.error) return void toast.error(res.error)
      toast.success(t('bought', { name: studentName }))
      onOpenChange(false)
      onDone()
    })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description', { name: studentName })}</DialogDescription>
        </DialogHeader>

        {/* One total for the dance type, however many packages it is made of */}
        <div className="flex items-center justify-between rounded-lg bg-muted/50 px-4 py-3 text-sm">
          <p className="text-muted-foreground">{t('balance')}</p>
          <p className={cn('font-display text-3xl font-medium tabular-nums', balance <= 0 && 'text-danger')}>{balance}</p>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full">
            <TabsTrigger value="extend">{t('tabExtend')}</TabsTrigger>
            <TabsTrigger value="new">{t('tabNew')}</TabsTrigger>
          </TabsList>

          <TabsContent value="extend" className="pt-3">
            <Field>
              <FieldLabel htmlFor="extend-credits">{t('addCredits')}</FieldLabel>
              <Input
                id="extend-credits"
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                value={addCredits}
                onChange={(e) => setAddCredits(e.target.value)}
                className="w-28"
                disabled={!creditTarget}
              />
              <FieldDescription>{creditTarget ? t('addCreditsHint') : t('noPackageHint')}</FieldDescription>
            </Field>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <Button onClick={addLessons} disabled={credits < 1 || !creditTarget || saving}>
                {saving && <Spinner />} {t('save')}
              </Button>
            </DialogFooter>
          </TabsContent>

          <TabsContent value="new" className="pt-3">
            {catalog === null ? (
              <div className="flex justify-center py-6">
                <Spinner />
              </div>
            ) : catalog.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">{t('noCatalog')}</p>
            ) : (
              <FieldGroup>
                <RadioGroup
                  value={catalogPackageId}
                  onValueChange={(v) => {
                    setCatalogPackageId(v)
                    setPrice('')
                  }}
                  className="max-h-56 gap-2 overflow-y-auto"
                >
                  {catalog.map((p) => (
                    <FieldLabel key={p.id} htmlFor={`new-pkg-${p.id}`}>
                      <Field orientation="horizontal">
                        <FieldContent>
                          <FieldTitle>{p.name}</FieldTitle>
                          <FieldDescription>
                            {t('creditsCount', { count: p.total_credits })} • {formatCurrency(p.price, currency)}
                          </FieldDescription>
                        </FieldContent>
                        <RadioGroupItem value={p.id} id={`new-pkg-${p.id}`} />
                      </Field>
                    </FieldLabel>
                  ))}
                </RadioGroup>

                {chosen && (
                  <>
                    <Field>
                      <FieldLabel htmlFor="new-pkg-price">{t('price')}</FieldLabel>
                      <Input
                        id="new-pkg-price"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        placeholder={String(chosen.price)}
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className="w-40"
                      />
                      <FieldDescription>{t('priceHint')}</FieldDescription>
                    </Field>
                    <PurchaseBranchField
                      value={branchId}
                      onChange={setBranchId}
                      defaultBranchId={courseBranchId}
                      disabled={saving}
                    />
                    <Separator />
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold">{t('total')}</span>
                      <span className="text-lg font-bold text-primary">{formatCurrency(total ?? 0, currency)}</span>
                    </div>
                  </>
                )}
              </FieldGroup>
            )}
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <Button onClick={buy} disabled={!catalogPackageId || saving}>
                {saving && <Spinner />} {t('buy')}
              </Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
