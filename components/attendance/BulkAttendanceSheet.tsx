'use client'

import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Check, X } from 'lucide-react'
import { useRouter } from '@/i18n/navigation'
import { recordBulkAttendance, type BulkLesson } from '@/lib/actions/bulk-attendance.actions'
import { formatDay, parseDateOnly } from '@/lib/i18n/dates'
import { formatTime } from '@/lib/utils/formatTime'
import { formatCurrency } from '@/lib/utils/format'
import { useOrganizationPrefs } from '@/lib/context/OrganizationPrefsContext'
import { cn } from '@/lib/utils'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { EmptyState } from '@/components/common/EmptyState'

/** An exception to "everyone came": the student was absent. */
type Absence = { deductCredit: boolean; cardScanned: boolean }

const absenceKey = (lessonKey: string, studentId: string) => `${lessonKey}|${studentId}`

/**
 * Attendance for many lessons at once: everybody starts as present and only the exceptions
 * (absent students, lessons that were not held) are marked before saving. Saving goes through
 * the normal attendance path, so credits, card visits and instructor pay work as on a single sheet.
 */
export function BulkAttendanceSheet({ lessons }: { lessons: BulkLesson[] }) {
  const t = useTranslations('bulkAttendance')
  const locale = useLocale()
  const router = useRouter()
  const confirm = useConfirm()
  const { currency } = useOrganizationPrefs()

  const [absences, setAbsences] = useState<Record<string, Absence>>({})
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [failures, setFailures] = useState<Array<{ key: string; error: string }>>([])

  const lessonsToSave = useMemo(() => lessons.filter((l) => !skipped.has(l.key)), [lessons, skipped])
  // Students who can't be recorded: no package of this class type and no card
  const markable = (l: BulkLesson) => l.students.filter((s) => s.packageId || s.card)
  const totals = useMemo(() => {
    let records = 0
    let absent = 0
    for (const l of lessonsToSave) {
      for (const s of markable(l)) {
        records += 1
        if (absences[absenceKey(l.key, s.id)]) absent += 1
      }
    }
    return { records, absent }
  }, [lessonsToSave, absences])

  const setAbsent = (lessonKey: string, studentId: string, absent: boolean) =>
    setAbsences((prev) => {
      const key = absenceKey(lessonKey, studentId)
      const next = { ...prev }
      if (absent) next[key] = { deductCredit: true, cardScanned: false }
      else delete next[key]
      return next
    })

  const patchAbsence = (lessonKey: string, studentId: string, patch: Partial<Absence>) =>
    setAbsences((prev) => {
      const key = absenceKey(lessonKey, studentId)
      return prev[key] ? { ...prev, [key]: { ...prev[key], ...patch } } : prev
    })

  const toggleSkip = (key: string) =>
    setSkipped((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const save = async () => {
    if (
      !(await confirm({
        title: t('confirmTitle', { lessons: lessonsToSave.length, records: totals.records }),
        description: t('confirmDescription'),
        confirmLabel: t('save'),
      }))
    )
      return
    setSaving(true)
    setFailures([])
    try {
      const res = await recordBulkAttendance({
        lessons: lessonsToSave.map((l) => ({
          courseId: l.courseId,
          date: l.date,
          records: markable(l).map((s) => {
            const absence = absences[absenceKey(l.key, s.id)]
            return {
              studentId: s.id,
              studentPackageId: s.packageId,
              status: absence ? ('gelmedi' as const) : ('geldi' as const),
              deductCredits: absence ? absence.deductCredit : true,
              cardScanned: absence?.cardScanned,
            }
          }),
        })),
      })
      if (res.error || !res.data) {
        toast.error(res.error ?? t('saveFailed'))
        return
      }
      const failed = res.data.failed.map((f) => ({ key: `${f.courseId}:${f.date}`, error: f.error }))
      setFailures(failed)
      if (res.data.saved > 0) toast.success(t('saved', { count: res.data.saved }))
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  if (lessons.length === 0) {
    return <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} />
  }

  const dayOf = (date: string) => formatDay(locale, parseDateOnly(date), 'long')
  const dates = [...new Set(lessons.map((l) => l.date))]

  return (
    <div className="space-y-6 pb-24">
      {failures.length > 0 && (
        <Card className="border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">{t('failedTitle', { count: failures.length })}</p>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {failures.map((f) => {
              const l = lessons.find((x) => x.key === f.key)
              return (
                <li key={f.key}>
                  {l ? `${l.courseName} • ${dayOf(l.date)}` : f.key}: {f.error}
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {dates.map((date) => (
        <section key={date} className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">{dayOf(date)}</h2>
          <Card className="gap-0 p-0">
            <Accordion type="multiple" defaultValue={[]}>
              {lessons
                .filter((l) => l.date === date)
                .map((l) => {
                  const isSkipped = skipped.has(l.key)
                  const students = markable(l)
                  const absentCount = students.filter((s) => absences[absenceKey(l.key, s.id)]).length
                  const unpayable = l.students.length - students.length
                  return (
                    <AccordionItem key={l.key} value={l.key} className={cn(isSkipped && 'opacity-60')}>
                      <AccordionTrigger className="px-4">
                        <div className="flex min-w-0 flex-1 items-center gap-3 text-left">
                          <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{formatTime(l.startTime)}</span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{l.courseName}</p>
                            <p className="truncate text-xs font-normal text-muted-foreground">
                              {[l.branchName, l.danceTypeName].filter(Boolean).join(' • ')}
                            </p>
                          </div>
                          {isSkipped ? (
                            <Badge variant="outline">{t('notHeld')}</Badge>
                          ) : (
                            <Badge variant="secondary" className="shrink-0">
                              {t('summary', { present: students.length - absentCount, absent: absentCount })}
                            </Badge>
                          )}
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="px-0">
                        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2">
                          <p className="text-xs text-muted-foreground">{t('exceptionsHint')}</p>
                          <Button variant="ghost" size="sm" onClick={() => toggleSkip(l.key)}>
                            {isSkipped ? t('lessonWasHeld') : t('lessonNotHeld')}
                          </Button>
                        </div>
                        {!isSkipped && (
                          <ul className="divide-y divide-border border-t border-border">
                            {l.students.map((s) => {
                              const absence = absences[absenceKey(l.key, s.id)]
                              const canMark = !!s.packageId || !!s.card
                              return (
                                <li
                                  key={s.id}
                                  className={cn('px-4 py-2.5', absence && 'bg-red-50/60 dark:bg-red-950/20')}
                                >
                                  <div className="flex items-center gap-2">
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-sm font-medium">
                                        {s.first_name} {s.last_name}
                                      </p>
                                      <p className="truncate text-xs text-muted-foreground">
                                        {s.card
                                          ? t('cardLine', { name: s.card.name, fee: formatCurrency(s.card.visitFee, currency) })
                                          : canMark
                                            ? s.credits < 0
                                              ? t('creditsOwed', { count: Math.abs(s.credits) })
                                              : t('creditsLeft', { count: s.credits })
                                            : t('noPackage')}
                                      </p>
                                    </div>
                                    {canMark && (
                                      <ToggleGroup
                                        type="single"
                                        variant="outline"
                                        spacing={0}
                                        value={absence ? 'absent' : 'present'}
                                        onValueChange={(v) => v && setAbsent(l.key, s.id, v === 'absent')}
                                        aria-label={`${s.first_name} ${s.last_name}`}
                                      >
                                        <ToggleGroupItem
                                          value="present"
                                          className="h-9 px-3 data-[state=on]:border-green-600 data-[state=on]:bg-green-600 data-[state=on]:text-white"
                                          aria-label={t('present')}
                                        >
                                          <Check />
                                        </ToggleGroupItem>
                                        <ToggleGroupItem
                                          value="absent"
                                          className="h-9 px-3 data-[state=on]:border-red-600 data-[state=on]:bg-red-600 data-[state=on]:text-white"
                                          aria-label={t('absent')}
                                        >
                                          <X />
                                        </ToggleGroupItem>
                                      </ToggleGroup>
                                    )}
                                  </div>
                                  {absence && !s.card && (
                                    <Label className="mt-2 flex items-center gap-2 text-sm font-normal">
                                      <Switch
                                        checked={absence.deductCredit}
                                        onCheckedChange={(v) => patchAbsence(l.key, s.id, { deductCredit: v })}
                                      />
                                      {t('takeCredit')}
                                    </Label>
                                  )}
                                  {absence && s.card?.countScannedAbsent && (
                                    <Label className="mt-2 flex items-center gap-2 text-sm font-normal">
                                      <Switch
                                        checked={absence.cardScanned}
                                        onCheckedChange={(v) => patchAbsence(l.key, s.id, { cardScanned: v })}
                                      />
                                      {t('cardScanned', { fee: formatCurrency(s.card.visitFee, currency) })}
                                    </Label>
                                  )}
                                </li>
                              )
                            })}
                          </ul>
                        )}
                        {!isSkipped && unpayable > 0 && (
                          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                            {t('unpayable', { count: unpayable })}
                          </p>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  )
                })}
            </Accordion>
          </Card>
        </section>
      ))}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:left-64">
        <div className="mx-auto flex max-w-4xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {t('totals', { lessons: lessonsToSave.length, records: totals.records, absent: totals.absent })}
          </p>
          <Button size="lg" onClick={save} disabled={saving || lessonsToSave.length === 0} className="w-full sm:w-auto">
            {saving && <Spinner />} {t('save')}
          </Button>
        </div>
      </div>
    </div>
  )
}
