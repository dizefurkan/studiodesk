'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Edit2, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Input } from '@/components/ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import { useConfirm } from '@/components/common/ConfirmProvider'
import { createLeadGroup, deleteLeadGroup, getLeadGroups, renameLeadGroup } from '@/lib/actions/crm-groups.actions'

type Group = { id: string; name: string; leadCount: number }

/** Create, rename and delete the studio's lead groups. */
export function GroupsManagerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('crm.groups')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('manageTitle')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('manageDescription')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <GroupsManager />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function GroupsManager() {
  const t = useTranslations('crm.groups')
  const router = useRouter()
  const confirm = useConfirm()
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const res = await getLeadGroups()
    if (res.error) toast.error(res.error)
    setGroups(res.data)
  }
  useEffect(() => {
    let cancelled = false
    getLeadGroups().then((res) => {
      if (cancelled) return
      if (res.error) toast.error(res.error)
      setGroups(res.data)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const run = async (action: () => Promise<{ error?: string }>, success: string) => {
    setBusy(true)
    const res = await action()
    setBusy(false)
    if (res.error) return void toast.error(res.error)
    toast.success(success)
    await load()
    router.refresh()
  }

  const add = () => {
    if (!newName.trim()) return
    void run(() => createLeadGroup(newName), t('created')).then(() => setNewName(''))
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder={t('newPlaceholder')}
          aria-label={t('newPlaceholder')}
        />
        <Button onClick={add} disabled={busy || !newName.trim()}>
          <Plus /> {t('createButton')}
        </Button>
      </div>
      {groups === null ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : groups.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ItemGroup className="max-h-80 gap-2 overflow-y-auto">
          {groups.map((g) => (
            <Item key={g.id} variant="outline" size="sm">
              <ItemContent>
                {editing?.id === g.id ? (
                  <Input
                    value={editing.name}
                    onChange={(e) => setEditing({ id: g.id, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void run(() => renameLeadGroup(g.id, editing.name), t('renamed')).then(() => setEditing(null))
                      if (e.key === 'Escape') setEditing(null)
                    }}
                    aria-label={t('rename')}
                    autoFocus
                  />
                ) : (
                  <>
                    <ItemTitle>{g.name}</ItemTitle>
                    <ItemDescription>{t('leadCount', { count: g.leadCount })}</ItemDescription>
                  </>
                )}
              </ItemContent>
              <ItemActions>
                {editing?.id === g.id ? (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={busy}
                      aria-label={t('save')}
                      onClick={() => void run(() => renameLeadGroup(g.id, editing.name), t('renamed')).then(() => setEditing(null))}
                    >
                      <Check />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={t('cancel')} onClick={() => setEditing(null)}>
                      <X />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="icon" variant="ghost" aria-label={t('rename')} onClick={() => setEditing({ id: g.id, name: g.name })}>
                      <Edit2 />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-destructive hover:bg-destructive/10"
                      aria-label={t('delete')}
                      disabled={busy}
                      onClick={async () => {
                        if (!(await confirm({ title: t('deleteTitle', { name: g.name }), description: t('deleteDescription'), destructive: true }))) return
                        void run(() => deleteLeadGroup(g.id), t('deleted'))
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
    </div>
  )
}
