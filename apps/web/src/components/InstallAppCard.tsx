'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Download, Share, Smartphone, X } from 'lucide-react'
import { installState, promptInstall, subscribeInstall } from '@/lib/pwa'
import { BRAND_NAME } from '@/lib/brand'

const DISMISS_KEY = 'snova-install-dismissed'

/**
 * "Add Snova to your home screen". Shows only where installing is possible and the app
 * isn't installed yet; a student who closes it doesn't see it again on this device.
 */
export default function InstallAppCard() {
  const state = useSyncExternalStore(subscribeInstall, installState, () => 'unavailable' as const)
  const [dismissed, setDismissed] = useState(true)

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration; storage isn't available on the server
      setDismissed(localStorage.getItem(DISMISS_KEY) === '1')
    } catch {
      setDismissed(false)
    }
  }, [])

  if (dismissed || state === 'installed' || state === 'unavailable') return null

  const close = () => {
    setDismissed(true)
    try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* private mode: hide for this visit only */ }
  }

  return (
    <section aria-labelledby="install-app" className="relative bg-white rounded-2xl border border-indigo-200 p-5 mb-8 flex items-start gap-4">
      <span className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
        <Smartphone className="w-5 h-5" aria-hidden="true" />
      </span>
      <div className="flex-1 min-w-0 pr-6">
        <h2 id="install-app" className="font-semibold text-gray-900">Add {BRAND_NAME} to your home screen</h2>
        {state === 'prompt' ? (
          <>
            <p className="text-sm text-gray-600 mt-1">Open it in one tap, like an app, and get exam reminders on your phone.</p>
            <button
              onClick={() => { void promptInstall() }}
              className="mt-3 inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Install app
            </button>
          </>
        ) : (
          <p className="text-sm text-gray-600 mt-1">
            Tap <Share className="inline w-4 h-4 -mt-0.5" aria-label="Share" /> at the bottom of Safari, then choose
            <strong> Add to Home Screen</strong>. Once it&apos;s added, you can turn on exam reminders on your phone.
          </p>
        )}
      </div>
      <button onClick={close} aria-label="Hide this" className="absolute top-3 right-3 p-1.5 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100">
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </section>
  )
}
