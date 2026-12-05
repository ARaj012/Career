import type { MetadataRoute } from 'next'
import { BRAND_NAME, BRAND_TAGLINE } from '@/lib/brand'

/** Lets phones install Snova to the home screen and open it like an app */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: `${BRAND_NAME} — ${BRAND_TAGLINE}`,
    short_name: BRAND_NAME,
    description: `${BRAND_NAME} helps Indian students choose careers, colleges, entrance exams and scholarships, with reminders for the exams they track.`,
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    categories: ['education'],
    lang: 'en-IN',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'My exams', url: '/my-exams', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Explore careers', url: '/careers', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Find colleges', url: '/colleges', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  }
}
