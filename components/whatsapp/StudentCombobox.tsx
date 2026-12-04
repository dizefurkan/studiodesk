'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, ChevronsUpDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export type StudentOption = { id: string; name: string }

/** Pick a student from a list already loaded (used to match a WhatsApp contact) */
export function StudentCombobox({
  students,
  value,
  onChange,
  disabled,
}: {
  students: StudentOption[]
  value: string | null
  onChange: (studentId: string | null) => void
  disabled?: boolean
}) {
  const t = useTranslations('whatsapp.members')
  const [open, setOpen] = useState(false)
  const selected = value ? students.find((s) => s.id === value) : null

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          className={cn('w-full min-w-0 justify-between bg-background font-normal sm:w-56', !selected && 'text-muted-foreground')}
        >
          <span className="truncate">{selected?.name ?? t('pickStudent')}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder={t('searchStudent')} />
          <CommandList>
            <CommandEmpty>{t('noStudent')}</CommandEmpty>
            <CommandGroup>
              {selected && (
                <CommandItem
                  value="__clear"
                  onSelect={() => {
                    onChange(null)
                    setOpen(false)
                  }}
                >
                  <span className="text-muted-foreground">{t('unlink')}</span>
                </CommandItem>
              )}
              {students.map((s) => (
                <CommandItem
                  key={s.id}
                  value={`${s.name} ${s.id}`}
                  onSelect={() => {
                    onChange(s.id)
                    setOpen(false)
                  }}
                >
                  <Check className={cn(value !== s.id && 'opacity-0')} />
                  {s.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
