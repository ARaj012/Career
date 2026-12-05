'use client'

/**
 * Installing Snova as a phone app. Chrome on Android (and desktop) announces that the site
 * can be installed with a "beforeinstallprompt" event, often before any card that offers it
 * has appeared, so the event is kept here until a card asks for it.
 */

type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

let started = false
/** Registers the service worker and starts listening for install events; safe to call more than once */
export function startPwa() {
  if (started || typeof window === 'undefined') return
  started = true
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch((err) => {
      console.warn('Service worker registration failed:', err)
    })
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    notify()
  })
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export type InstallState = 'installed' | 'prompt' | 'ios' | 'unavailable'

/** What the install card can offer on this device right now */
export function installState(): InstallState {
  if (typeof window === 'undefined') return 'unavailable'
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (installed || standalone) return 'installed'
  if (deferred) return 'prompt'
  // iPhone and iPad Safari have no install prompt: students add it from the Share menu
  const ua = navigator.userAgent
  const iOS = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  if (iOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) return 'ios'
  return 'unavailable'
}

/** Opens the browser's own "Install app" dialog; true if the student accepted */
export async function promptInstall() {
  if (!deferred) return false
  const event = deferred
  deferred = null
  await event.prompt()
  const { outcome } = await event.userChoice
  notify()
  return outcome === 'accepted'
}
