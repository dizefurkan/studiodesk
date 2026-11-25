'use client'

import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export type CourseInstructor = { id: string; first_name: string; last_name: string }

/** Up to 3 instructor names; beyond that a "+N" button: tooltip on hover, the full list on click. */
const VISIBLE = 3

export function CourseInstructorsCell({ instructors }: { instructors: CourseInstructor[] }) {
  const t = useTranslations('courses')

  if (instructors.length === 0) return <span className="text-xs text-muted-foreground/70">-</span>

  const name = (i: CourseInstructor) => `${i.first_name} ${i.last_name}`
  const shown = instructors.slice(0, VISIBLE)
  const hidden = instructors.slice(VISIBLE)

  return (
    <div className="flex flex-col items-start gap-0.5">
      {shown.map((i) => (
        <Link
          key={i.id}
          href={`/dashboard/instructors/${i.id}`}
          className="text-xs text-muted-foreground hover:text-primary hover:underline"
        >
          {name(i)}
        </Link>
      ))}
      {hidden.length > 0 && (
        <Popover>
          <Tooltip>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-5 px-1.5 text-xs"
                  aria-label={t('moreInstructors', { count: hidden.length })}
                >
                  +{hidden.length}
                </Button>
              </PopoverTrigger>
            </TooltipTrigger>
            <TooltipContent>
              {hidden.map((i) => (
                <div key={i.id}>{name(i)}</div>
              ))}
            </TooltipContent>
          </Tooltip>
          <PopoverContent align="start" className="w-56 p-2">
            <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{t('instructors')}</p>
            <ul>
              {instructors.map((i) => (
                <li key={i.id}>
                  <Link
                    href={`/dashboard/instructors/${i.id}`}
                    className="block rounded-md px-2 py-1 text-sm hover:bg-muted"
                  >
                    {name(i)}
                  </Link>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
