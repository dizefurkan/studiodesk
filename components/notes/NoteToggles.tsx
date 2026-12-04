'use client'

import { useTranslations } from 'next-intl'
import { Lock, Pin, PinOff, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { IconTooltip } from '@/components/common/IconTooltip'

/** Who sees the note: the icon, the label and the fill all change, so the state is unmistakable. */
export function VisibilityToggle({ isPrivate, onChange }: { isPrivate: boolean; onChange: (isPrivate: boolean) => void }) {
  const t = useTranslations('notes')
  return (
    <IconTooltip label={isPrivate ? t('privateHint') : t('teamHint')}>
      <Button
        type="button"
        size="sm"
        variant={isPrivate ? 'default' : 'outline'}
        aria-pressed={isPrivate}
        onClick={() => onChange(!isPrivate)}
        className="shrink-0"
      >
        {isPrivate ? <Lock className="animate-in zoom-in-50" /> : <Users className="animate-in zoom-in-50" />}
        {isPrivate ? t('onlyMe') : t('team')}
      </Button>
    </IconTooltip>
  )
}

export function PinToggle({ pinned, onChange }: { pinned: boolean; onChange: (pinned: boolean) => void }) {
  const t = useTranslations('notes')
  const label = pinned ? t('unpin') : t('pin')
  return (
    <IconTooltip label={label}>
      <Button
        type="button"
        size="icon-sm"
        variant={pinned ? 'default' : 'outline'}
        aria-pressed={pinned}
        aria-label={label}
        onClick={() => onChange(!pinned)}
      >
        {pinned ? <PinOff className="animate-in zoom-in-50" /> : <Pin className="animate-in zoom-in-50" />}
      </Button>
    </IconTooltip>
  )
}
