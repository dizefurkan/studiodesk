'use client'

import { useEffect } from 'react'

/** Registers public/sw.js (production only) so the app can be installed from the browser. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => console.error('SW registration failed', err))
  }, [])
  return null
}
