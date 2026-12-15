'use client'

import { useState } from 'react'
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner'

/**
 * TanStack Query for data the browser loads itself (dialogs, lists inside pages). Data already
 * seen is shown at once when a list or dialog opens again and refreshed in the background.
 */
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        // A list that fails to load says why (the message is already translated by the action)
        queryCache: new QueryCache({ onError: (error) => toast.error(error.message) }),
        defaultOptions: {
          queries: {
            // Shown from the cache at once and refreshed in the background whenever a list or
            // dialog opens again (a few seconds' grace avoids double loads in a row)
            staleTime: 5_000,
            gcTime: 10 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  )
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
