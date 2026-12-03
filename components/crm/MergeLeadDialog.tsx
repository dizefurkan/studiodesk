'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useRouter } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogDescription, ResponsiveDialogHeader, ResponsiveDialogTitle } from '@/components/common/ResponsiveDialog'
import { Input } from '@/components/ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import { mergeLeadWithStudent, searchStudentsForLead } from '@/lib/actions/crm.actions'
import { fullName } from './types'

type Found = { id: string; first_name: string; last_name: string; phone: string | null; email: string | null }

/** The person is already a student: link the lead to that record. */
export function MergeLeadDialog({
  leadId,
  initialQuery,
  open,
  onOpenChange,
}: {
  leadId: string
  initialQuery: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('crm.mergeDialog')
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{t('title')}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{t('description')}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        {open && <MergeSearch leadId={leadId} initialQuery={initialQuery} onClose={() => onOpenChange(false)} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}

function MergeSearch({ leadId, initialQuery, onClose }: { leadId: string; initialQuery: string; onClose: () => void }) {
  const t = useTranslations('crm.mergeDialog')
  const router = useRouter()
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState<Found[]>([])
  const [searching, setSearching] = useState(false)
  const [merging, setMerging] = useState<string | null>(null)

  useEffect(() => {
    const q = query.trim()
    const timer = setTimeout(async () => {
      if (q.length < 2) {
        setResults([])
        return
      }
      setSearching(true)
      const res = await searchStudentsForLead(q)
      setSearching(false)
      setResults(res.data ?? [])
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  const merge = async (studentId: string) => {
    setMerging(studentId)
    const res = await mergeLeadWithStudent(leadId, studentId)
    setMerging(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(t('merged'))
    onClose()
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('searchPlaceholder')}
        aria-label={t('searchPlaceholder')}
        autoFocus
      />
      <div className="max-h-72 overflow-y-auto">
        {searching ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : results.length === 0 ? (
          query.trim().length >= 2 && <p className="py-6 text-center text-sm text-muted-foreground">{t('noResults')}</p>
        ) : (
          <ItemGroup className="gap-2">
            {results.map((s) => (
              <Item key={s.id} variant="outline" size="sm">
                <ItemContent>
                  <ItemTitle>{fullName(s.first_name, s.last_name)}</ItemTitle>
                  <ItemDescription>{[s.phone, s.email].filter(Boolean).join(' · ')}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button size="sm" onClick={() => merge(s.id)} disabled={!!merging}>
                    {merging === s.id && <Spinner />} {t('select')}
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        )}
      </div>
    </div>
  )
}
