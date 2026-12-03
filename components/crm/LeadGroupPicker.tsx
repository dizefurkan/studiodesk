'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Plus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Spinner } from '@/components/ui/spinner'
import { createLeadGroup, setLeadGroups } from '@/lib/actions/crm-groups.actions'

export type GroupOption = { id: string; name: string }

/** A lead's groups as badges, with a picker to toggle groups or create one by typing its name. */
export function LeadGroupPicker({
  leadId,
  groups: initialGroups,
  selectedIds: initialSelected,
}: {
  leadId: string
  groups: GroupOption[]
  selectedIds: string[]
}) {
  const t = useTranslations('crm.groups')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [groups, setGroups] = useState(initialGroups)
  const [selected, setSelected] = useState(initialSelected)
  const [pending, startTransition] = useTransition()

  const save = (next: string[]) => {
    const previous = selected
    setSelected(next)
    startTransition(async () => {
      const res = await setLeadGroups(leadId, next)
      if (res.error) {
        setSelected(previous)
        toast.error(res.error)
        return
      }
      router.refresh()
    })
  }

  const toggle = (id: string) => save(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  const name = query.replace(/\s+/g, ' ').trim()
  const exact = groups.some((g) => g.name.toLocaleLowerCase() === name.toLocaleLowerCase())

  const create = () => {
    if (!name) return
    startTransition(async () => {
      const res = await createLeadGroup(name)
      if (res.error || !res.data) {
        toast.error(res.error)
        return
      }
      const created = res.data
      setGroups((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)))
      setQuery('')
      save([...selected, created.id])
    })
  }

  const chosen = groups.filter((g) => selected.includes(g.id))

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chosen.map((g) => (
        <Badge key={g.id} variant="secondary">
          {g.name}
        </Badge>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs text-muted-foreground">
            {pending ? <Spinner /> : chosen.length > 0 ? <Users /> : <Plus />}
            {chosen.length > 0 ? t('edit') : t('add')}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-0" align="start">
          <Command>
            <CommandInput
              placeholder={t('searchOrCreate')}
              value={query}
              onValueChange={setQuery}
              onKeyDown={(e) => {
                const needle = name.toLocaleLowerCase()
                if (e.key === 'Enter' && name && !groups.some((g) => g.name.toLocaleLowerCase().includes(needle))) {
                  e.preventDefault()
                  create()
                }
              }}
            />
            <CommandList>
              <CommandEmpty>{name ? t('noMatch') : t('empty')}</CommandEmpty>
              {groups.length > 0 && (
                <CommandGroup>
                  {groups.map((g) => (
                    <CommandItem key={g.id} value={g.name} onSelect={() => toggle(g.id)} disabled={pending}>
                      <Check className={cn('size-4', selected.includes(g.id) ? 'opacity-100' : 'opacity-0')} />
                      {g.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {name && !exact && (
                <CommandGroup>
                  <CommandItem value={`__create__${name}`} onSelect={create} disabled={pending}>
                    <Plus className="size-4" /> {t('create', { name })}
                  </CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  )
}
