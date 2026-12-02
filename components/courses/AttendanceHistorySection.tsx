"use client";

import { Link } from '@/i18n/navigation'
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { ChevronDown, BookOpen, Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { isToday, isYesterday } from "date-fns";
import { useLocale, useTranslations } from "next-intl";
import { formatDay, parseDateOnly } from "@/lib/i18n/dates";
import { formatCurrency } from "@/lib/utils/format";
import { useOrganizationPrefs } from "@/lib/context/OrganizationPrefsContext";
import type { getCourseAttendanceHistory } from '@/lib/actions/course-attendance.actions'
import type { ActionData } from '@/lib/types/actions'

interface AttendanceHistorySectionProps {
  attendanceHistory: ActionData<typeof getCourseAttendanceHistory>;
}

export function AttendanceHistorySection({
  attendanceHistory,
}: AttendanceHistorySectionProps) {
  const t = useTranslations();
  const tHist = useTranslations("attendanceHistory");
  const locale = useLocale();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const { currency } = useOrganizationPrefs();
  const percent = new Intl.NumberFormat(locale, { style: "percent" });

  if (attendanceHistory.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-foreground">
          {t("courses.attendanceHistory")}
        </h2>
        <Card className="border-border p-12 text-center">
          <div className="text-muted-foreground">
            <BookOpen size={48} className="mx-auto mb-4 opacity-50" />
            <p className="text-lg">{t("courses.noAttendanceRecords")}</p>
            <p className="text-sm mt-1">
              {t("courses.startMarkingAttendance")}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <h2 className="text-2xl font-bold text-foreground">
        {t("courses.attendanceHistory")}
      </h2>

      <div className="space-y-2">
        {attendanceHistory.map((record) => {
          const isExpanded = expandedId === record.id;

          return (
            <Card
              key={record.id}
              className="border-border overflow-hidden hover:shadow-md transition-all duration-200 py-0"
            >
              {/* Summary - Single Line */}
              <div
                role="button"
                tabIndex={0}
                aria-expanded={isExpanded}
                onClick={() => setExpandedId(isExpanded ? null : record.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setExpandedId(isExpanded ? null : record.id)
                  }
                }}
                className="flex items-center justify-between gap-1.5 p-2.5 sm:p-3 hover:bg-muted/50 transition-colors cursor-pointer"
              >
                <div className="flex-1 flex items-center justify-between gap-1.5 text-left">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                      <p className="font-semibold text-foreground">
                        {(() => {
                          const date = parseDateOnly(record.session_date);
                          const label = formatDay(locale, date, "short");
                          if (isToday(date)) return tHist('today', { date: label });
                          if (isYesterday(date)) return tHist('yesterday', { date: label });
                          return label;
                        })()}
                      </p>
                      {record.attendances?.length > 0 &&
                        record.attendances[0]?.studios?.name && (
                          <>
                            <span className="text-muted-foreground/70">•</span>
                            <span className="text-muted-foreground truncate">
                              {record.attendances[0].studios.name}
                            </span>
                          </>
                        )}
                    </div>
                  </div>

                  {/* Present / absent / rate / instructor pay, then the expand icon */}
                  <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs tabular-nums">
                    <span className="whitespace-nowrap text-success">
                      {tHist('present', { count: record.attendance_count })}
                    </span>
                    <span className={record.absent_count > 0 ? 'whitespace-nowrap text-danger' : 'whitespace-nowrap text-muted-foreground'}>
                      {tHist('absent', { count: record.absent_count })}
                    </span>
                    {record.total_attendance > 0 && (
                      <span className="whitespace-nowrap text-muted-foreground">
                        {percent.format(record.attendance_count / record.total_attendance)}
                      </span>
                    )}
                    {record.earnings !== null && (
                      <span className="whitespace-nowrap font-medium text-foreground" title={tHist('earnings')}>
                        {formatCurrency(record.earnings, currency)}
                      </span>
                    )}
                    <ChevronDown
                      size={18}
                      className={`text-muted-foreground/70 transition-transform ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </div>
                </div>

                {/* View Details Button */}
                <Link
                  href={`/dashboard/attendance/${record.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="flex-shrink-0 px-2 py-1 text-xs font-medium text-primary hover:text-primary/90 hover:bg-primary/10 rounded-md transition-colors"
                >
                  {t("common.viewDetails")}
                </Link>
              </div>

              {isExpanded && <SessionDetails record={record} currency={currency} />}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

type HistoryRecord = ActionData<typeof getCourseAttendanceHistory>[number]

/** Value of one lesson for a student: package price / credits, when a credit was taken. */
function lessonPrice(att: HistoryRecord['attendances'][number]): number | null {
  // A billable card visit is worth the card's fee that day
  if (att.payment_card_id) return att.deduct_credits ? Number(att.visit_fee ?? 0) : null
  const pkg = att.student_package?.packages
  if (!att.is_present || !att.deduct_credits || !pkg?.total_credits) return null
  return Number(pkg.price) / pkg.total_credits
}

/** The opened part of a lesson: instructors, room, lesson revenue and pay, then every student with their lesson price. */
function SessionDetails({ record, currency }: { record: HistoryRecord; currency: string }) {
  const t = useTranslations('attendanceHistory')
  const rows = [...(record.attendances ?? [])].sort(
    (a, b) =>
      Number(b.is_present) - Number(a.is_present) ||
      `${a.student.first_name} ${a.student.last_name}`.localeCompare(`${b.student.first_name} ${b.student.last_name}`)
  )
  const revenue = rows.reduce((sum, a) => sum + (lessonPrice(a) ?? 0), 0)
  const studio = rows[0]?.studios?.name

  const stats: Array<{ label: string; value: string; wide?: boolean }> = [
    ...(record.instructors?.length
      ? [{ label: t('instructors'), value: record.instructors.map((i) => `${i.first_name} ${i.last_name}`).join(', '), wide: true }]
      : []),
    ...(studio ? [{ label: t('studio'), value: studio }] : []),
    { label: t('lessonRevenue'), value: formatCurrency(revenue, currency) },
    ...(record.earnings !== null ? [{ label: t('earnings'), value: formatCurrency(record.earnings, currency) }] : []),
  ]

  return (
    <div className="space-y-3 border-t border-border bg-muted/30 p-3 animate-in fade-in duration-200 sm:p-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className={cn('min-w-0', s.wide && 'col-span-2')}>
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="text-sm font-medium tabular-nums text-foreground">{s.value}</dd>
          </div>
        ))}
      </dl>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noRecords')}</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-background">
          {rows.map((att) => {
            const price = lessonPrice(att)
            return (
              <div key={att.id} className="flex items-center gap-3 px-3 py-2">
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full',
                    att.is_present ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
                  )}
                  aria-label={att.is_present ? t('cameLabel') : t('missedLabel')}
                >
                  {att.is_present ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/dashboard/students/${att.student.id}`}
                    className={cn(
                      'block truncate text-sm font-medium hover:text-primary hover:underline',
                      att.is_present ? 'text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {att.student.first_name} {att.student.last_name}
                  </Link>
                  {att.notes && <p className="truncate text-xs text-muted-foreground">{att.notes}</p>}
                </div>
                <div className="shrink-0 text-right text-xs tabular-nums">
                  {!att.is_present ? (
                    <span className="text-muted-foreground">{t('missedLabel')}</span>
                  ) : !att.deduct_credits ? (
                    <Badge variant="secondary">{t('noCreditTaken')}</Badge>
                  ) : price !== null ? (
                    <span className="font-medium text-foreground">{t('perLesson', { price: formatCurrency(price, currency) })}</span>
                  ) : (
                    <span className="text-muted-foreground">{t('noPackage')}</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
