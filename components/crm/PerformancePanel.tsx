'use client'

import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { getCrmPerformance, type PerformanceRange } from '@/lib/actions/crm-performance.actions'
import type { ActionData } from '@/lib/types/actions'
import { cn } from '@/lib/utils'

type Performance = ActionData<typeof getCrmPerformance>
const RANGES: PerformanceRange[] = ['30d', '90d', '6m', '12m', 'all']
const ALL = 'all'

/**
 * How the CRM is doing: conversion, funnel, sources, lost reasons, interest and the monthly
 * trend. Every chart is one series in one hue with its value written next to the bar, so
 * nothing depends on telling colours apart.
 */
export function PerformancePanel({ branches }: { branches: { id: string; name: string }[] }) {
  const t = useTranslations('crm.performance')
  const [range, setRange] = useState<PerformanceRange>('90d')
  const [branch, setBranch] = useState(ALL)
  const [data, setData] = useState<Performance | null>(null)
  // The filters the shown numbers belong to; loading while they differ from the chosen ones
  const key = `${range}|${branch}`
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const loading = loadedKey !== key

  useEffect(() => {
    let cancelled = false
    getCrmPerformance({ range, branchId: branch === ALL ? null : branch }).then((res) => {
      if (cancelled) return
      setLoadedKey(`${range}|${branch}`)
      if (res.error || !res.data) return void toast.error(res.error)
      setData(res.data)
    })
    return () => {
      cancelled = true
    }
  }, [range, branch])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Select value={range} onValueChange={(v) => setRange(v as PerformanceRange)}>
          <SelectTrigger className="w-44" aria-label={t('range')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => (
              <SelectItem key={r} value={r}>
                {t(`ranges.${r}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {branches.length > 1 && (
          <Select value={branch} onValueChange={setBranch}>
            <SelectTrigger className="w-44" aria-label={t('branch')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('allBranches')}</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {loading && !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : data ? (
        <div className={cn('space-y-4 transition-opacity', loading && 'opacity-60')}>
          <Stats data={data} />
          {data.total === 0 ? (
            <p className="rounded-lg border px-4 py-8 text-center text-sm text-muted-foreground">{t('noData')}</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <Funnel data={data} />
              <Sources data={data} />
              <LostReasons data={data} />
              <Interest data={data} />
              <Trend data={data} />
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}

const pct = (v: number | null, locale: string) =>
  v == null ? '—' : new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(v)

function Stats({ data }: { data: Performance }) {
  const t = useTranslations('crm.performance')
  const locale = useLocale()
  const tiles = [
    { label: t('conversionRate'), value: pct(data.conversionRate, locale), hint: t('wonOf', { won: data.won, total: data.total }) },
    { label: t('openPipeline'), value: String(data.open), hint: t('openHint') },
    {
      label: t('avgClose'),
      value: data.avgCloseDays == null ? '—' : t('days', { count: Math.round(data.avgCloseDays) }),
      hint: t('avgCloseHint'),
    },
    { label: t('lostRate'), value: pct(data.lostRate, locale), hint: t('lostOf', { lost: data.lost }) },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((tile) => (
        <Card key={tile.label} className="gap-1 py-4">
          <CardHeader className="px-4">
            <CardDescription>{tile.label}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{tile.value}</CardTitle>
            <p className="text-xs text-muted-foreground">{tile.hint}</p>
          </CardHeader>
        </Card>
      ))}
    </div>
  )
}

/** One labelled horizontal bar per row; the value is always written, never colour-only. */
function BarRows({
  rows,
  max,
}: {
  rows: { key: string; label: string; value: number; display?: string; extra?: string }[]
  max: number
}) {
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm" title={`${r.label}: ${r.display ?? r.value}`}>
          <span className="truncate text-muted-foreground">{r.label}</span>
          <span className="h-2.5 rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${max > 0 ? Math.max(2, (r.value / max) * 100) : 0}%` }}
            />
          </span>
          <span className="min-w-12 text-right font-medium tabular-nums">
            {r.display ?? r.value}
            {r.extra && <span className="ml-1 font-normal text-muted-foreground">{r.extra}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Funnel({ data }: { data: Performance }) {
  const t = useTranslations('crm')
  const locale = useLocale()
  const top = data.funnel[0]?.count ?? 0
  return (
    <Section title={t('performance.funnel')} description={t('performance.funnelHint')}>
      <BarRows
        max={top}
        rows={data.funnel.map((f) => ({
          key: f.stage,
          label: t(`status.${f.stage}`),
          value: f.count,
          extra: top ? pct(f.count / top, locale) : undefined,
        }))}
      />
    </Section>
  )
}

function Sources({ data }: { data: Performance }) {
  const t = useTranslations('crm')
  const locale = useLocale()
  const max = Math.max(0, ...data.sources.map((s) => s.leads))
  return (
    <Section title={t('performance.sources')} description={t('performance.sourcesHint')}>
      <BarRows
        max={max}
        rows={data.sources.map((s) => ({
          key: s.source,
          label: t(`source.${s.source}`),
          value: s.leads,
          extra: t('performance.wonShort', { won: s.won, rate: pct(s.leads ? s.won / s.leads : null, locale) }),
        }))}
      />
    </Section>
  )
}

function LostReasons({ data }: { data: Performance }) {
  const t = useTranslations('crm')
  const max = Math.max(0, ...data.lostReasons.map((r) => r.count))
  return (
    <Section title={t('performance.lostReasons')}>
      {data.lostReasons.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('performance.noLost')}</p>
      ) : (
        <BarRows max={max} rows={data.lostReasons.map((r) => ({ key: r.reason, label: t(`lostReason.${r.reason}`), value: r.count }))} />
      )}
    </Section>
  )
}

function Interest({ data }: { data: Performance }) {
  const t = useTranslations('crm.performance')
  const max = Math.max(0, ...data.interest.map((r) => r.leads))
  return (
    <Section title={t('interest')} description={t('interestHint')}>
      {data.interest.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noInterest')}</p>
      ) : (
        <BarRows
          max={max}
          rows={data.interest.map((r, i) => ({ key: `${r.name}-${i}`, label: r.name, value: r.leads, extra: t('wonCount', { won: r.won }) }))}
        />
      )}
    </Section>
  )
}

function Trend({ data }: { data: Performance }) {
  const t = useTranslations('crm.performance')
  const locale = useLocale()
  const max = Math.max(0, ...data.months.map((m) => m.leads))
  const label = (key: string) => {
    const [y, m] = key.split('-').map(Number)
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
  }
  return (
    <Section title={t('trend')} description={t('trendHint')}>
      <BarRows
        max={max}
        rows={data.months.map((m) => ({ key: m.month, label: label(m.month), value: m.leads, extra: t('wonCount', { won: m.won }) }))}
      />
    </Section>
  )
}
