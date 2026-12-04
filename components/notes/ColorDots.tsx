'use client'

import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { IconTooltip } from '@/components/common/IconTooltip'
import { NOTE_COLORS, NOTE_PAPER, type NoteColor } from '@/lib/notes/options'

/** Paper colour of a note */
export function ColorDots({ value, onChange }: { value: NoteColor; onChange: (color: NoteColor) => void }) {
  const t = useTranslations('notes')
  return (
    <div role="group" aria-label={t('color')} className="flex gap-1.5">
      {NOTE_COLORS.map((c) => (
        <IconTooltip key={c} label={t(`colors.${c}`)}>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t(`colors.${c}`)}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className={cn(
              'rounded-full border border-foreground/20 transition-transform hover:scale-110',
              NOTE_PAPER[c],
              // Ghost buttons repaint on hover: keep the paper colour
              c === 'yellow' && 'hover:bg-note-yellow dark:hover:bg-note-yellow',
              c === 'green' && 'hover:bg-note-green dark:hover:bg-note-green',
              c === 'blue' && 'hover:bg-note-blue dark:hover:bg-note-blue',
              c === 'pink' && 'hover:bg-note-pink dark:hover:bg-note-pink',
              value === c && 'scale-110 ring-2 ring-ring'
            )}
          >
            {value === c && <Check />}
          </Button>
        </IconTooltip>
      ))}
    </div>
  )
}
