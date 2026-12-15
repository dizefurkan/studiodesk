'use client'

import { useRouter } from '@/i18n/navigation'
import { useTransition } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

/** Runs a server action, toasts its error/success and refreshes server data (pages and cached lists). */
export function useServerAction() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [pending, startTransition] = useTransition()

  function run(
    action: () => Promise<{ error?: string } | undefined>,
    { success, onSuccess }: { success?: string; onSuccess?: () => void } = {}
  ) {
    startTransition(async () => {
      const res = await action()
      if (res?.error) {
        toast.error(res.error)
        return
      }
      if (success) toast.success(success)
      onSuccess?.()
      router.refresh()
      void queryClient.invalidateQueries()
    })
  }

  return { pending, run }
}
