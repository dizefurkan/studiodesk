'use client'

import { useRouter } from '@/i18n/navigation'
import { useState } from 'react'
import { CircleAlert, ShoppingCart } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldLabel, FieldSet, FieldLegend, FieldTitle } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { formatCurrency } from '@/lib/utils/format'
import { givePackage } from '@/lib/actions/balance.actions'
import { PAYMENT_METHODS, SALE_MODES, type PaymentMethod, type SaleMode } from '@/lib/students/balanceConstants'
import { PurchaseBranchField } from '@/components/packages/PurchaseBranchField'
import { useTranslations } from 'next-intl'

interface StudentPurchaseDialogProps {
  studentId: string
  packages: Array<{
    id: string
    name: string
    total_credits: number
    price: number
    dance_types?: { name: string } | null
  }>
  currency?: string
  /** The student's balance; packages can be bought from it */
  balance?: number
  /** Open on load (e.g. /students/:id?purchase=1 from the attendance sheet) */
  defaultOpen?: boolean
}

/**
 * Give a package: take the money now (cash register + balance), pay it from the balance (and
 * start on debt when the balance is short — "borçlu başlat"), or give it as a gift.
 */
export function StudentPurchaseDialog({ studentId, packages, currency = 'TRY', balance = 0, defaultOpen = false }: StudentPurchaseDialogProps) {
  const tx = useTranslations('purchaseDialog')
  const tf = useTranslations('forms')
  const router = useRouter()
  const [open, setOpen] = useState(defaultOpen)
  const [mode, setMode] = useState<SaleMode>(balance > 0 ? 'balance' : 'pay')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [selectedPackageId, setSelectedPackageId] = useState('')
  const [customPrice, setCustomPrice] = useState('')
  const [branchId, setBranchId] = useState('')
  const [allowDebt, setAllowDebt] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const selected = packages.find((p) => p.id === selectedPackageId)
  const parsed = customPrice ? Number.parseFloat(customPrice.replace(',', '.')) : NaN
  const price = mode === 'gift' ? 0 : Number.isFinite(parsed) ? parsed : (selected?.price ?? 0)
  const short = mode === 'balance' && !!selected && balance < price
  const after = mode === 'balance' ? balance - price : balance

  const reset = () => {
    setMode(balance > 0 ? 'balance' : 'pay')
    setSelectedPackageId('')
    setCustomPrice('')
    setAllowDebt(false)
    setError('')
  }

  const handlePurchase = async () => {
    if (!selectedPackageId) {
      setError(tx('selectRequired'))
      return
    }
    if (short && !allowDebt) {
      setError(tx('debtRequired'))
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await givePackage({
        studentId,
        packageId: selectedPackageId,
        mode,
        price: mode === 'gift' ? 0 : Number.isFinite(parsed) ? parsed : null,
        branchId: branchId || null,
        allowDebt,
        method,
      })
      if (result.error) {
        setError(result.error)
      } else if ('needsDebt' in result && result.needsDebt) {
        setError(tx('debtRequired'))
      } else {
        toast.success(tx(`done.${mode}`))
        setOpen(false)
        reset()
        router.refresh()
      }
    } catch {
      setError(tx('failed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) reset()
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <ShoppingCart /> {tx('title')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx('title')}</DialogTitle>
          <DialogDescription>{tx('description')}</DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Field>
          <FieldLabel>{tx('howLabel')}</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            value={mode}
            onValueChange={(v) => {
              if (!v) return
              setMode(v as SaleMode)
              setAllowDebt(false)
              setError('')
            }}
            className="w-full *:flex-1"
            aria-label={tx('howLabel')}
          >
            {SALE_MODES.map((m) => (
              <ToggleGroupItem key={m} value={m}>
                {tx(`modes.${m}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <FieldDescription>
            {tx(`modeHints.${mode}`, { balance: formatCurrency(balance, currency) })}
          </FieldDescription>
        </Field>

        <FieldSet>
          <FieldLegend variant="label">{tx('selectPackage')}</FieldLegend>
          <RadioGroup
            value={selectedPackageId}
            onValueChange={(v) => {
              setSelectedPackageId(v)
              setCustomPrice('')
              setAllowDebt(false)
            }}
            className="max-h-64 overflow-y-auto"
          >
            {packages.map((pkg) => (
              <FieldLabel key={pkg.id} htmlFor={`pkg-${pkg.id}`}>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>{pkg.name}</FieldTitle>
                    <FieldDescription>
                      {tx('creditsCount', { count: pkg.total_credits })}{pkg.dance_types?.name ? ` • ${pkg.dance_types.name}` : ''} •{' '}
                      {formatCurrency(pkg.price, currency)}
                    </FieldDescription>
                  </FieldContent>
                  <RadioGroupItem value={pkg.id} id={`pkg-${pkg.id}`} />
                </Field>
              </FieldLabel>
            ))}
          </RadioGroup>
        </FieldSet>

        {selected && (
          <>
            {mode !== 'gift' && (
              <Field>
                <FieldLabel htmlFor="custom-price">{tx('priceOverride')}</FieldLabel>
                <Input
                  id="custom-price"
                  type="number"
                  min={0}
                  placeholder={String(selected.price)}
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                />
                <FieldDescription>{tx('priceHint')}</FieldDescription>
              </Field>
            )}
            {mode === 'pay' && (
              <>
                <Field>
                  <FieldLabel>{tx('method')}</FieldLabel>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    value={method}
                    onValueChange={(v) => v && setMethod(v as PaymentMethod)}
                    className="w-full *:flex-1"
                    aria-label={tx('method')}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <ToggleGroupItem key={m} value={m}>
                        {tx(`methods.${m}`)}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Field>
                <PurchaseBranchField value={branchId} onChange={setBranchId} disabled={loading} />
              </>
            )}
            {short && (
              <Alert>
                <CircleAlert />
                <AlertTitle>{tx('shortTitle', { amount: formatCurrency(price - balance, currency) })}</AlertTitle>
                <AlertDescription>
                  <label className="mt-1 flex items-center gap-2">
                    <Checkbox checked={allowDebt} onCheckedChange={(c) => setAllowDebt(!!c)} />
                    {tx('startOnDebt')}
                  </label>
                </AlertDescription>
              </Alert>
            )}
            <div className="space-y-2 rounded-lg bg-muted/50 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{tx('package')}</span>
                <span className="font-medium">{selected.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{tx('credits')}</span>
                <span className="font-medium">{selected.total_credits}</span>
              </div>
              {mode === 'balance' && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{tx('balanceAfter')}</span>
                  <span className={after < 0 ? 'font-medium text-danger' : 'font-medium'}>{formatCurrency(after, currency)}</span>
                </div>
              )}
              <Separator />
              <div className="flex justify-between">
                <span className="font-semibold">{mode === 'pay' ? tx('total') : tx('charged')}</span>
                <span className="text-lg font-bold text-primary">{formatCurrency(price, currency)}</span>
              </div>
            </div>
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {tf('cancel')}
          </Button>
          <Button onClick={handlePurchase} disabled={!selectedPackageId || loading || (short && !allowDebt)}>
            {loading && <Spinner />}
            {loading ? tx('processing') : tx(`confirmModes.${mode}`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
