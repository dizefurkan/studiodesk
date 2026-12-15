'use client'

import { useRouter } from '@/i18n/navigation'
import { useState } from 'react'
import { ArrowLeft, ChevronRight, CircleAlert, Gift, Plus, ShoppingCart, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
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
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { formatCurrency } from '@/lib/utils/format'
import { givePackage, topUpBalance } from '@/lib/actions/balance.actions'
import { PAYMENT_METHODS, type PaymentMethod } from '@/lib/students/balanceConstants'
import { PurchaseBranchField } from '@/components/packages/PurchaseBranchField'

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
  /** The student's balance; packages are paid from it */
  balance?: number
  /** Open on load (e.g. /students/:id?purchase=1 from the attendance sheet) */
  defaultOpen?: boolean
}

type Step = 'package' | 'confirm' | 'topup'
type Kind = 'buy' | 'gift'

/**
 * Give a package in steps: pick the package, then confirm. A bought package is paid from the
 * student's balance; when the balance is short, money can be added right here ("Bakiye ekle")
 * and the sale continues where it was, or the package can start on debt. A gift costs nothing.
 */
export function StudentPurchaseDialog({ studentId, packages, currency = 'TRY', balance: initialBalance = 0, defaultOpen = false }: StudentPurchaseDialogProps) {
  const tx = useTranslations('purchaseDialog')
  const tf = useTranslations('forms')
  const router = useRouter()
  const [open, setOpen] = useState(defaultOpen)
  const [step, setStep] = useState<Step>('package')
  const [kind, setKind] = useState<Kind>('buy')
  const [balance, setBalance] = useState(initialBalance)
  const [selectedPackageId, setSelectedPackageId] = useState('')
  const [editPrice, setEditPrice] = useState(false)
  const [customPrice, setCustomPrice] = useState('')
  const [customCredits, setCustomCredits] = useState('')
  const [allowDebt, setAllowDebt] = useState(false)
  // Top-up step
  const [topUpAmount, setTopUpAmount] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [branchId, setBranchId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const selected = packages.find((p) => p.id === selectedPackageId)
  const parsedPrice = customPrice ? Number.parseFloat(customPrice.replace(',', '.')) : NaN
  const price = kind === 'gift' ? 0 : Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : (selected?.price ?? 0)
  const parsedCredits = customCredits ? Number.parseInt(customCredits, 10) : NaN
  // Only a gift can give a different number of lessons than the package has
  const credits =
    kind === 'gift' && Number.isInteger(parsedCredits) && parsedCredits > 0 ? parsedCredits : (selected?.total_credits ?? 0)
  const shortBy = kind === 'buy' ? Math.max(0, price - balance) : 0
  const after = balance - price

  const reset = () => {
    setStep('package')
    setKind('buy')
    setBalance(initialBalance)
    setSelectedPackageId('')
    setEditPrice(false)
    setCustomPrice('')
    setCustomCredits('')
    setAllowDebt(false)
    setTopUpAmount('')
    setError('')
  }

  const pickPackage = (id: string) => {
    setSelectedPackageId(id)
    setCustomPrice('')
    setEditPrice(false)
    setCustomCredits('')
    setAllowDebt(false)
    setError('')
    setStep('confirm')
  }

  const openTopUp = () => {
    setTopUpAmount(String(shortBy || ''))
    setError('')
    setStep('topup')
  }

  const addBalance = async () => {
    const amount = Number.parseFloat(topUpAmount.replace(',', '.'))
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(tx('amountRequired'))
      return
    }
    setLoading(true)
    setError('')
    const res = await topUpBalance({ studentId, amount, method, branchId: branchId || null })
    setLoading(false)
    if (res.error || !res.data) {
      setError(res.error ?? tx('failed'))
      return
    }
    setBalance(res.data.balance)
    setAllowDebt(false)
    toast.success(tx('topUpDone', { amount: formatCurrency(amount, currency) }))
    setStep('confirm')
  }

  const confirm = async () => {
    if (!selected) return
    if (shortBy > 0 && !allowDebt) {
      setError(tx('debtRequired'))
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await givePackage({
        studentId,
        packageId: selected.id,
        mode: kind === 'gift' ? 'gift' : 'balance',
        price: kind === 'gift' ? 0 : Number.isFinite(parsedPrice) ? parsedPrice : null,
        credits: kind === 'gift' && credits !== selected.total_credits ? credits : null,
        allowDebt,
      })
      if (result.error) {
        setError(result.error)
      } else if ('needsDebt' in result && result.needsDebt) {
        setError(tx('debtRequired'))
      } else {
        toast.success(tx(kind === 'gift' ? 'done.gift' : 'done.balance'))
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

  const back = () => {
    setError('')
    setStep(step === 'topup' ? 'confirm' : 'package')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setBalance(initialBalance)
        else reset()
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <ShoppingCart /> {tx('title')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{step === 'topup' ? tx('topUpTitle') : selected && step === 'confirm' ? selected.name : tx('title')}</DialogTitle>
          <DialogDescription>
            {step === 'package'
              ? tx('balanceNow', { balance: formatCurrency(balance, currency) })
              : step === 'confirm'
                ? tx('confirmDescription')
                : tx('topUpDescription')}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Step 1: the package */}
        {step === 'package' && (
          <ul className="space-y-2">
            {packages.map((pkg) => (
              <li key={pkg.id}>
                <Button
                  variant="outline"
                  onClick={() => pickPackage(pkg.id)}
                  className="h-auto w-full justify-between gap-3 p-3 text-left font-normal whitespace-normal"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{pkg.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {tx('creditsCount', { count: pkg.total_credits })}
                      {pkg.dance_types?.name ? ` · ${pkg.dance_types.name}` : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 font-semibold tabular-nums">
                    {formatCurrency(pkg.price, currency)}
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}

        {/* Step 2: buy from the balance, or give as a gift */}
        {step === 'confirm' && selected && (
          <div className="space-y-4">
            <ToggleGroup
              type="single"
              variant="outline"
              value={kind}
              onValueChange={(v) => {
                if (!v) return
                setKind(v as Kind)
                setAllowDebt(false)
                setError('')
              }}
              className="w-full *:flex-1"
              aria-label={tx('howLabel')}
            >
              <ToggleGroupItem value="buy">
                <Wallet /> {tx('kinds.buy')}
              </ToggleGroupItem>
              <ToggleGroupItem value="gift">
                <Gift /> {tx('kinds.gift')}
              </ToggleGroupItem>
            </ToggleGroup>

            <div className="space-y-2 rounded-lg bg-muted/50 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">{tx('credits')}</span>
                <span className="font-medium tabular-nums">{credits}</span>
              </div>
              {kind === 'buy' ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{tx('charged')}</span>
                    {editPrice ? (
                      <Input
                        type="number"
                        min={0}
                        inputMode="decimal"
                        className="h-8 w-28 text-right"
                        placeholder={String(selected.price)}
                        value={customPrice}
                        onChange={(e) => setCustomPrice(e.target.value)}
                        aria-label={tx('priceOverride')}
                        autoFocus
                      />
                    ) : (
                      <span className="flex items-center gap-2">
                        <span className="font-medium tabular-nums">{formatCurrency(price, currency)}</span>
                        <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setEditPrice(true)}>
                          {tx('changePrice')}
                        </Button>
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{tx('balance')}</span>
                    <span className="font-medium tabular-nums">{formatCurrency(balance, currency)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between gap-3">
                    <span className="font-semibold">{tx('balanceAfter')}</span>
                    <span className={cn('font-semibold tabular-nums', after < 0 && 'text-danger')}>
                      {formatCurrency(after, currency)}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{tx('charged')}</span>
                  <span className="font-medium">{formatCurrency(0, currency)}</span>
                </div>
              )}
            </div>

            {kind === 'gift' && (
              <Field>
                <FieldLabel htmlFor="custom-credits">{tx('creditsOverride')}</FieldLabel>
                <Input
                  id="custom-credits"
                  type="number"
                  min={1}
                  max={999}
                  step={1}
                  placeholder={String(selected.total_credits)}
                  value={customCredits}
                  onChange={(e) => setCustomCredits(e.target.value)}
                />
                <FieldDescription>{tx('creditsHint')}</FieldDescription>
              </Field>
            )}

            {shortBy > 0 && (
              <Alert>
                <CircleAlert />
                <AlertTitle>{tx('shortTitle', { amount: formatCurrency(shortBy, currency) })}</AlertTitle>
                <AlertDescription className="space-y-3">
                  <p>{tx('shortHint')}</p>
                  <Button size="sm" onClick={openTopUp}>
                    <Plus /> {tx('addBalance')}
                  </Button>
                  <Field orientation="horizontal">
                    <Checkbox id="start-on-debt" checked={allowDebt} onCheckedChange={(c) => setAllowDebt(!!c)} />
                    <FieldLabel htmlFor="start-on-debt" className="font-normal">
                      {tx('startOnDebt')}
                    </FieldLabel>
                  </Field>
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}

        {/* Side step: money in, then back to the sale */}
        {step === 'topup' && (
          <div className="space-y-4">
            <Field>
              <FieldLabel htmlFor="topup-amount">{tx('amount')}</FieldLabel>
              <Input
                id="topup-amount"
                type="number"
                min={0}
                inputMode="decimal"
                value={topUpAmount}
                onChange={(e) => setTopUpAmount(e.target.value)}
                autoFocus
              />
              <FieldDescription>{tx('amountHint', { price: formatCurrency(price, currency) })}</FieldDescription>
            </Field>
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
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {step === 'package' ? (
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tf('cancel')}
            </Button>
          ) : (
            <Button variant="ghost" onClick={back} disabled={loading}>
              <ArrowLeft /> {tx('back')}
            </Button>
          )}
          {step === 'confirm' && (
            <Button onClick={confirm} disabled={loading || (shortBy > 0 && !allowDebt)}>
              {loading && <Spinner />}
              {kind === 'gift' ? tx('confirmModes.gift') : tx('confirmModes.balance')}
            </Button>
          )}
          {step === 'topup' && (
            <Button onClick={addBalance} disabled={loading}>
              {loading && <Spinner />}
              {tx('addToBalance')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
