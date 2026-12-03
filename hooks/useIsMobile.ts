'use client'

import { useSyncExternalStore } from 'react'

/** Below Tailwind's `md` breakpoint (768px): phones and small tablets in portrait. */
const QUERY = '(max-width: 767px)'

const subscribe = (onChange: () => void) => {
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** True on phone-sized screens. Always false during server rendering. */
export function useIsMobile() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false)
}
