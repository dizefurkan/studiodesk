'use client'

import { useMemo } from 'react'
import { useProgress } from '@bprogress/next'
import { createNavigation } from 'next-intl/navigation'
import { routing } from './routing'

const { useRouter: useIntlRouter } = createNavigation(routing)

const DELAY = 150

/** Path + query of a locale-less href, for "is this where we already are?" */
function samePlace(href: unknown) {
  if (typeof href !== 'string') return false
  const target = new URL(href, location.href)
  const current = new URL(location.href)
  const path = current.pathname.replace(new RegExp(`^/(${routing.locales.join('|')})(?=/|$)`), '') || '/'
  return target.pathname === path && target.search === current.search
}

/**
 * next-intl's router that also shows the top progress bar on push/replace (the bar stops when
 * the URL changes). refresh/prefetch stay quiet: refreshing data isn't a page change.
 */
export function useRouter(): ReturnType<typeof useIntlRouter> {
  const router = useIntlRouter()
  const { start } = useProgress()
  return useMemo(
    () => ({
      ...router,
      push: ((href, options) => {
        if (!samePlace(href)) start(0, DELAY)
        router.push(href, options)
      }) as typeof router.push,
      replace: ((href, options) => {
        if (!samePlace(href)) start(0, DELAY)
        router.replace(href, options)
      }) as typeof router.replace,
    }),
    [router, start]
  )
}
