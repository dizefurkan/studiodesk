'use client'

import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowUpDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export type PromiseStudent = {
  id: string
  name: string
  phone: string | null
  createdAt: string
  cardName: string | null
  credits: number
  courseIds: string[]
}

export type PromiseCourse = { id: string; name: string }

const ALL = 'all'
const FILTERS = ['all', 'debt', 'noCredits', 'hasCredits', 'card'] as const
type Filter = (typeof FILTERS)[number]
const SORTS = ['name', 'creditsAsc', 'creditsDesc', 'newest'] as const
type Sort = (typeof SORTS)[number]

/** Credits left, or the card a pay-per-visit student uses */
export function StudentCreditBadge({ student }: { student: PromiseStudent }) {
  const t = useTranslations('crm.promiseDialog.picker')
  if (student.cardName) return <Badge variant="outline">{student.cardName}</Badge>
  return (
    <Badge
      variant="outline"
      className={cn(
        'tabular-nums',
        student.credits < 0 && 'border-transparent bg-danger/10 text-danger',
        student.credits === 0 && 'text-muted-foreground',
        student.credits > 0 && 'border-transparent bg-success/10 text-success'
      )}
    >
      {t('credits', { count: student.credits })}
    </Badge>
  )
}

/** First step of a new promise: find the student by name or phone, narrow by class or credits. */
export function PromiseStudentPicker({
  students,
  courses,
  onPick,
}: {
  students: PromiseStudent[]
  courses: PromiseCourse[]
  onPick: (id: string) => void
}) {
  const t = useTranslations('crm.promiseDialog.picker')
  const locale = useLocale()
  const [query, setQuery] = useState('')
  const [courseId, setCourseId] = useState(ALL)
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('name')

  // Only classes that have students are worth offering
  const courseOptions = useMemo(() => {
    const used = new Set(students.flatMap((s) => s.courseIds))
    return courses.filter((c) => used.has(c.id))
  }, [students, courses])

  const rows = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale)
    const digits = q.replace(/\D/g, '')
    const list = students.filter((s) => {
      if (q) {
        const nameHit = s.name.toLocaleLowerCase(locale).includes(q)
        const phoneHit = digits.length >= 3 && (s.phone ?? '').replace(/\D/g, '').includes(digits)
        if (!nameHit && !phoneHit) return false
      }
      if (courseId !== ALL && !s.courseIds.includes(courseId)) return false
      if (filter === 'card') return !!s.cardName
      if (filter === 'debt') return !s.cardName && s.credits < 0
      if (filter === 'noCredits') return !s.cardName && s.credits <= 0
      if (filter === 'hasCredits') return !s.cardName && s.credits > 0
      return true
    })
    const byName = (a: PromiseStudent, b: PromiseStudent) => a.name.localeCompare(b.name, locale)
    return list.sort((a, b) =>
      sort === 'creditsAsc'
        ? a.credits - b.credits || byName(a, b)
        : sort === 'creditsDesc'
          ? b.credits - a.credits || byName(a, b)
          : sort === 'newest'
            ? b.createdAt.localeCompare(a.createdAt)
            : byName(a, b)
    )
  }, [students, query, courseId, filter, sort, locale])

  return (
    <div className="min-w-0 space-y-2">
      <Command shouldFilter={false} className="h-auto min-w-0 rounded-md! border bg-background">
        <CommandInput value={query} onValueChange={setQuery} placeholder={t('search')} autoFocus />
        <div className="flex items-center gap-2 border-b p-2">
          <Select value={courseId} onValueChange={setCourseId}>
            <SelectTrigger size="sm" className="w-0 min-w-0 flex-1" aria-label={t('course')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('allCourses')}</SelectItem>
              {courseOptions.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
            <SelectTrigger size="sm" className="w-0 min-w-0 flex-1" aria-label={t('filter')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILTERS.map((f) => (
                <SelectItem key={f} value={f}>
                  {t(`filters.${f}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="icon-sm" aria-label={t('sort')}>
                <ArrowUpDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t('sort')}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as Sort)}>
                {SORTS.map((o) => (
                  <DropdownMenuRadioItem key={o} value={o}>
                    {t(`sorts.${o}`)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <CommandList className="max-h-80">
          <CommandEmpty>{t('empty')}</CommandEmpty>
          <CommandGroup>
            {rows.map((s) => (
              <CommandItem key={s.id} value={s.id} onSelect={() => onPick(s.id)}>
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <StudentCreditBadge student={s} />
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
      <p className="text-xs text-muted-foreground">{t('count', { count: rows.length })}</p>
    </div>
  )
}
