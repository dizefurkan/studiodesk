'use client'

import { useTranslations } from 'next-intl'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useServerAction } from '@/hooks/useServerAction'
import { setStudentGender } from '@/lib/actions/whatsapp.actions'
import type { Gender } from '@/lib/whatsapp/polls'

/** Set a student's gender in place (used for couple balance) */
export function GenderToggle({
  studentId,
  value,
  onSaved,
}: {
  studentId: string
  value: Gender | null
  onSaved?: (gender: Gender | null) => void
}) {
  const t = useTranslations('whatsapp.gender')
  const { pending, run } = useServerAction()

  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value ?? ''}
      disabled={pending}
      aria-label={t('label')}
      onValueChange={(v) => {
        const next = (v || null) as Gender | null
        run(() => setStudentGender(studentId, next), { onSuccess: () => onSaved?.(next) })
      }}
    >
      <ToggleGroupItem value="female" aria-label={t('female')} className="min-w-8 data-[state=on]:border-highlight data-[state=on]:bg-highlight data-[state=on]:text-highlight-foreground">
        {t('femaleShort')}
      </ToggleGroupItem>
      <ToggleGroupItem value="male" aria-label={t('male')} className="min-w-8 data-[state=on]:border-highlight data-[state=on]:bg-highlight data-[state=on]:text-highlight-foreground">
        {t('maleShort')}
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
