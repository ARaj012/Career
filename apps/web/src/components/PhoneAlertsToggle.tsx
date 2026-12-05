'use client'

import { useEffect, useState } from 'react'
import { Smartphone } from 'lucide-react'
import { startPwa } from '@/lib/pwa'

type Status = 'loading' | 'off-server' | 'unsupported' | 'ios-install' | 'blocked' | 'ready'

function toKey(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** The service worker, or an error if it can't start (some in-app browsers block it) */
const workerReady = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no service worker')), 8000)),
  ])

const isIOS = () => {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

/**
 * On/off switch for exam reminders as phone notifications, for this phone or browser.
 * The same reminders as in the app (what the student's plan includes), shown even when
 * Snova isn't open. On iPhone this works once Snova is added to the home screen.
 */
export default function PhoneAlertsToggle() {
  const [status, setStatus] = useState<Status>('loading')
  const [on, setOn] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
      if (!supported) {
        const standalone = window.matchMedia('(display-mode: standalone)').matches
        return setStatus(isIOS() && !standalone ? 'ios-install' : 'unsupported')
      }
      const res = await fetch('/api/push').then((r) => (r.ok ? r.json() : null)).catch(() => null)
      if (cancelled) return
      if (!res?.configured) return setStatus('off-server')
      if (Notification.permission === 'denied') return setStatus('blocked')
      startPwa()
      const reg = await workerReady()
      const sub = await reg.pushManager.getSubscription()
      if (cancelled) return
      setOn(!!sub && (res.endpoints as string[]).includes(sub.endpoint))
      setStatus('ready')
    }
    check().catch(() => { if (!cancelled) setStatus('unsupported') })
    return () => { cancelled = true }
  }, [])

  async function turnOn() {
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    if (!key) return setStatus('off-server')
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      if (permission === 'denied') setStatus('blocked')
      else setMessage('Notifications were not allowed. Try again and choose Allow.')
      return
    }
    const reg = await workerReady()
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) }))
    const res = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub.toJSON()) })
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(data?.error ?? 'Could not turn on phone reminders')
    setOn(true)
    setMessage(data?.test === 'sent' ? 'Done. You should see a test notification now.' : '')
  }

  async function turnOff() {
    const reg = await workerReady()
    const sub = await reg.pushManager.getSubscription()
    if (sub) {
      await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) })
      await sub.unsubscribe().catch(() => {})
    }
    setOn(false)
    setMessage('')
  }

  async function toggle() {
    setSaving(true)
    setMessage('')
    try {
      await (on ? turnOff() : turnOn())
    } catch (err) {
      setMessage((err as Error).message || 'Something went wrong. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  // Not set up on the server yet (no push keys): nothing to offer
  if (status === 'loading' || status === 'off-server') return null

  const note: Record<Exclude<Status, 'loading' | 'off-server' | 'ready'>, string> = {
    'ios-install': 'On iPhone, first add Snova to your home screen: tap Share in Safari, then Add to Home Screen. Open Snova from there and turn this on.',
    unsupported: "This browser can't show notifications. Try Chrome on Android, or Snova added to an iPhone home screen.",
    blocked: 'Notifications are blocked for this site. Allow them in your browser or phone settings, then come back here.',
  }

  return (
    <div className="mb-5 rounded-xl border border-gray-100 bg-gray-50 p-4">
      <div className="flex items-start gap-3">
        <Smartphone className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900">Phone notifications</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {status === 'ready'
              ? 'Your exam reminders as notifications on this phone or computer, even when Snova is closed.'
              : note[status]}
          </p>
          {message && <p role="status" className="text-xs text-gray-700 mt-1">{message}</p>}
        </div>
        {status === 'ready' && (
          <button type="button" role="switch" aria-checked={on} aria-label="Phone notifications" onClick={toggle} disabled={saving}
            className={`relative shrink-0 w-11 h-6 rounded-full transition ${on ? 'bg-indigo-600' : 'bg-gray-300'} disabled:opacity-60`}>
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
          </button>
        )}
      </div>
    </div>
  )
}
