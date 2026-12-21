'use client'

import { ProgressProvider as BProgressProvider } from '@bprogress/next/app'

/**
 * Thin bar on top of the page while a route loads (links and our useRouter's push/replace).
 * Skipped when the page is there within 150 ms, so cached pages don't flash it.
 */
export function ProgressProvider({ children }: { children: React.ReactNode }) {
  return (
    <BProgressProvider
      height="3px"
      color="var(--primary)"
      delay={150}
      options={{ showSpinner: false }}
      shallowRouting
    >
      {children}
    </BProgressProvider>
  )
}
