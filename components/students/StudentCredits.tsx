'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Minus, Pencil, Plus } from 'lucide-react'
import { useRouter } from '@/i18n/navigation'
import { updateStudentPackageCredits } from '@/lib/actions/students.actions'
import { formatDay, parseDateOnly, toDateString } from '@/lib/i18n/dates'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

interface StudentCreditsProps {
  packages: Array<{
    id: string
    remaining_credits: number
    expire_date?: string | null
    purchase_date?: string | null
    packages?: {
      name: string
      total_credits: number
      dance_type_id?: string | null
      dance_types?: { name: string } | null
    } | null
  }>
  /** Shown in the empty state */
  sellAction?: React.ReactNode
}

const SOON_DAYS = 7

type Pkg = StudentCreditsProps['packages'][number]
type Group = { key: string; name: string; packages: Pkg[]; left: number; total: number; earliestExpiry: string | null }

/**
 * Sidebar card: credits left in total and per dance type (packages of the same type are summed),
 * with expiry and a quick ±1 correction of the total per dance type. Used-up and expired packages are left out
 * here (they stay listed under "Purchases"), except a negative balance, which is kept until a
 * new package settles it.
 */
export function StudentCredits({ packages, sellAction }: StudentCreditsProps) {
  const tx = useTranslations('studentCredits')
  const locale = useLocale()
  const router = useRouter()
  const [updating, setUpdating] = useState<string | null>(null) // dance type key being saved
  const [editing, setEditing] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({}) // typed, not yet saved totals

  const today = toDateString()
  const active = packages.filter(
    (p) => p.remaining_credits < 0 || (p.remaining_credits > 0 && (!p.expire_date || p.expire_date.slice(0, 10) >= today))
  )
  const total = active.reduce((s, p) => s + p.remaining_credits, 0)

  // One row per dance type
  const groups: Group[] = []
  for (const p of active) {
    const name = p.packages?.dance_types?.name ?? tx('unknownDanceType')
    const key = p.packages?.dance_type_id ?? name
    let g = groups.find((x) => x.key === key)
    if (!g) {
      g = { key, name, packages: [], left: 0, total: 0, earliestExpiry: null }
      groups.push(g)
    }
    g.packages.push(p)
    g.left += p.remaining_credits
    if (p.remaining_credits > 0) {
      g.total += p.packages?.total_credits ?? 0
      const exp = p.expire_date?.slice(0, 10) ?? null
      if (exp && (!g.earliestExpiry || exp < g.earliestExpiry)) g.earliestExpiry = exp
    }
  }

  // A correction is made on the dance type's total; the code spreads it over the packages.
  // Taking credits: from the package that expires (or was bought) first; when nothing is
  // left, the newest package takes the rest and goes below zero. Giving credits back:
  // negative packages first (settling the debt), then the package that expires first and
  // has room, and whatever is left goes on the newest package (a manual correction may go
  // above what was bought, e.g. extra lessons given).
  const byExpiry = (a: Pkg, b: Pkg) =>
    (a.expire_date ?? '9999').localeCompare(b.expire_date ?? '9999') ||
    (a.purchase_date ?? '').localeCompare(b.purchase_date ?? '')
  const planChange = (g: Group, delta: number): Array<{ pkg: Pkg; value: number }> | null => {
    const changes: Array<{ pkg: Pkg; value: number }> = []
    let rest = Math.abs(delta)
    if (delta > 0) {
      const value = new Map(g.packages.map((p) => [p.id, p.remaining_credits]))
      const give = (pkg: Pkg, add: number) => {
        if (add <= 0) return
        value.set(pkg.id, (value.get(pkg.id) ?? 0) + add)
        rest -= add
      }
      // Settle debts first, then fill packages up to what they hold, then the newest takes the rest
      for (const pkg of g.packages.filter((p) => p.remaining_credits < 0)) give(pkg, Math.min(rest, -pkg.remaining_credits))
      for (const pkg of [...g.packages].sort(byExpiry)) {
        give(pkg, Math.min(rest, Math.max(0, (pkg.packages?.total_credits ?? 0) - (value.get(pkg.id) ?? 0))))
      }
      if (rest > 0) {
        const newest = [...g.packages].sort((a, b) => (b.purchase_date ?? '').localeCompare(a.purchase_date ?? ''))[0]
        give(newest, rest)
      }
      for (const pkg of g.packages) {
        if (value.get(pkg.id) !== pkg.remaining_credits) changes.push({ pkg, value: value.get(pkg.id)! })
      }
      return changes
    }
    if (delta < 0) {
      for (const pkg of g.packages.filter((p) => p.remaining_credits > 0).sort(byExpiry)) {
        if (rest === 0) break
        const take = Math.min(rest, pkg.remaining_credits)
        changes.push({ pkg, value: pkg.remaining_credits - take })
        rest -= take
      }
      if (rest > 0) {
        const newest = [...g.packages].sort((a, b) => (b.purchase_date ?? '').localeCompare(a.purchase_date ?? ''))[0]
        const done = changes.find((c) => c.pkg.id === newest.id)
        if (done) done.value -= rest
        else changes.push({ pkg: newest, value: newest.remaining_credits - rest })
      }
    }
    return changes
  }

  const setTotal = async (g: Group, value: number) => {
    setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== g.key)))
    if (!Number.isInteger(value) || value === g.left) return
    const changes = planChange(g, value - g.left)
    if (!changes) {
      toast.error(tx('exceedsTotal'))
      return
    }
    setUpdating(g.key)
    for (const c of changes) {
      const res = await updateStudentPackageCredits(c.pkg.id, c.value)
      if (res.error) {
        toast.error(res.error)
        break
      }
    }
    setUpdating(null)
    router.refresh()
  }

  return (
    <Card className="gap-0 p-0">
      <div className="flex items-end justify-between gap-3 p-5">
        <div>
          <p className="text-sm text-muted-foreground">{tx('title')}</p>
          <p className="mt-1 font-display text-4xl font-medium tabular-nums leading-none">{total}</p>
        </div>
        <span
          className={cn(
            'rounded-full px-2.5 py-1 text-xs font-medium',
            total <= 0
              ? 'bg-danger/10 text-danger'
              : total <= 1
                ? 'bg-warning/10 text-warning'
                : 'bg-highlight text-highlight-foreground'
          )}
        >
          {total < 0 ? tx('negative') : total === 0 ? tx('none') : total <= 1 ? tx('low') : tx('ok')}
        </span>
      </div>

      {groups.length === 0 ? (
        <div className="border-t border-border p-5">
          <p className="text-sm text-muted-foreground">{tx('empty')}</p>
          {sellAction && <div className="mt-3">{sellAction}</div>}
        </div>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {groups.map((g) => {
            const pct = g.total > 0 ? (Math.max(0, g.left) / g.total) * 100 : 0
            const expires = g.earliestExpiry ? parseDateOnly(g.earliestExpiry) : null
            const soon =
              !!expires && (expires.getTime() - parseDateOnly(today).getTime()) / 86400000 <= SOON_DAYS
            const isEditing = editing === g.key
            return (
              <li key={g.key} className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{g.name}</p>
                  </div>
                  <p className="shrink-0 text-sm tabular-nums">
                    <span className={cn('font-semibold', g.left < 0 && 'text-danger')}>{g.left}</span>
                    {g.total > 0 && <span className="text-muted-foreground">/{g.total}</span>}
                  </p>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn('h-full rounded-full', g.left <= 1 ? 'bg-warning' : 'bg-primary')}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className={cn('min-w-0 truncate text-xs', soon ? 'font-medium text-warning' : 'text-muted-foreground')}>
                    {expires ? tx('expires', { date: formatDay(locale, expires, 'medium') }) : tx('noExpiry')}
                  </p>
                  {isEditing ? (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon-sm"
                        variant="outline"
                        onClick={() => setTotal(g, g.left - 1)}
                        disabled={updating === g.key}
                        aria-label={tx('decrease')}
                      >
                        <Minus />
                      </Button>
                      <Input
                        type="number"
                        inputMode="numeric"
                        step={1}
                        className="h-7 w-14 px-1 text-center tabular-nums"
                        value={drafts[g.key] ?? String(g.left)}
                        disabled={updating === g.key}
                        aria-label={tx('creditsInput')}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [g.key]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                        }}
                        onBlur={(e) => {
                          const raw = e.target.value.trim()
                          if (raw === '') setDrafts((prev) => ({ ...prev, [g.key]: String(g.left) }))
                          else void setTotal(g, Number(raw))
                        }}
                      />
                      <Button
                        size="icon-sm"
                        variant="outline"
                        onClick={() => setTotal(g, g.left + 1)}
                        disabled={updating === g.key || !planChange(g, 1)}
                        aria-label={tx('increase')}
                      >
                        <Plus />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        {tx('done')}
                      </Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-xs" onClick={() => setEditing(g.key)}>
                      <Pencil /> {tx('edit')}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
