import type { MetadataRoute } from 'next'

/**
 * Web app manifest (/manifest.webmanifest). Makes StudioDesk installable from Chrome
 * ("Uygulamayı yükle" / "Ana ekrana ekle") on Android and desktop; iOS uses the
 * apple-web-app metadata in app/layout.tsx plus app/apple-icon.png.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/dashboard',
    name: 'StudioDesk',
    short_name: 'StudioDesk',
    description: 'Dans, Pilates, yoga ve müzik stüdyoları için yönetim paneli',
    lang: 'tr',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: '#1E2A14',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
