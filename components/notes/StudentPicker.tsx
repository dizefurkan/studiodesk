'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, ChevronsUpDown, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Spinner } from '@/components/ui/spinner'
import { IconTooltip } from '@/components/common/IconTooltip'
import { getNoteStudents } from '@/lib/actions/notes.actions'

export type PickedStudent = { id: string; name: string }

/** Optional student of a note; the list is loaded the first time it is opened. */
export function StudentPicker({
  value,
  onChange,
}: {
  value: PickedStudent | null
  onChange: (student: PickedStudent | null) => void
}) {
  const t = useTranslations('notes')
  const [open, setOpen] = useState(false)
  const [students, setStudents] = useState<PickedStudent[] | null>(null)

  const handleOpen = (next: boolean) => {
    setOpen(next)
    if (next && students === null) void getNoteStudents().then(setStudents)
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Popover open={open} onOpenChange={handleOpen} modal>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn('min-w-0 flex-1 justify-between bg-background font-normal', !value && 'text-muted-foreground')}
          >
            <span className="truncate">{value?.name ?? t('studentPlaceholder')}</span>
            <ChevronsUpDown className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-0" align="start">
          <Command>
            <CommandInput placeholder={t('searchStudent')} />
            <CommandList>
              {students === null ? (
                <div className="flex justify-center p-4">
                  <Spinner />
                </div>
              ) : (
                <>
                  <CommandEmpty>{t('noStudent')}</CommandEmpty>
                  <CommandGroup>
                    {students.map((s) => (
                      <CommandItem
                        key={s.id}
                        // Two students may share a name: the id keeps their entries apart
                        value={`${s.name} ${s.id}`}
                        onSelect={() => {
                          onChange(s)
                          setOpen(false)
                        }}
                      >
                        <Check className={cn(value?.id !== s.id && 'opacity-0')} />
                        {s.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value && (
        <IconTooltip label={t('removeStudent')}>
          <Button type="button" variant="ghost" size="icon-sm" onClick={() => onChange(null)} aria-label={t('removeStudent')}>
            <X />
          </Button>
        </IconTooltip>
      )}
    </div>
  )
}
