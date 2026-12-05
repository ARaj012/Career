/**
 * Phone notifications (Web Push), sent by the server. Used by /api/push (the "it's on"
 * message) and by the daily reminder job (scripts/exam-alerts.ts).
 *
 * Env: NEXT_PUBLIC_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY (create once with
 * `npx web-push generate-vapid-keys`). Without them nothing is sent ("mock"), like email.
 * VAPID_SUBJECT is optional: a mailto: or https: address push services can contact;
 * by default the Contact email, or the site address.
 */
import webpush from 'web-push'

export type PushStatus = 'sent' | 'gone' | 'failed' | 'mock'
export type StoredSubscription = { endpoint: string; p256dh: string; auth: string }
export type PushMessage = { title: string; body: string; url?: string; tag?: string }

let ready: boolean | null = null
export function pushConfigured(): boolean {
  if (ready !== null) return ready
  // Read when first used, not when the file loads: the daily script loads .env.local after its imports
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim()
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim()
  if (!publicKey || !privateKey) return (ready = false)
  const contact = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || '').trim()
  const site = (process.env.NEXT_PUBLIC_APP_URL || '').trim()
  const subject = (process.env.VAPID_SUBJECT || '').trim()
    || (contact ? `mailto:${contact}` : site.startsWith('https://') ? site : 'mailto:noreply@localhost')
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey)
    return (ready = true)
  } catch (err) {
    console.error('Push keys are not valid:', (err as Error).message)
    return (ready = false)
  }
}

/** "gone" means the phone unsubscribed or the browser dropped it: delete that row */
export async function sendPush(sub: StoredSubscription, msg: PushMessage): Promise<{ status: PushStatus; error?: string }> {
  if (!pushConfigured()) return { status: 'mock' }
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(msg),
      { TTL: 24 * 3600, urgency: 'normal' },
    )
    return { status: 'sent' }
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode
    if (code === 404 || code === 410) return { status: 'gone' }
    return { status: 'failed', error: `${code ?? ''} ${(err as Error).message}`.trim() }
  }
}

/** Only push-service addresses are accepted, so the server never posts to a page someone made up */
const PUSH_HOSTS = [
  /(^|\.)googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet
  /(^|\.)mozilla\.com$/, /(^|\.)mozaws\.net$/, // Firefox
  /(^|\.)push\.apple\.com$/, // Safari and iPhone home-screen apps
  /(^|\.)notify\.windows\.com$/, // Edge on Windows
]
export function validEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint)
    return u.protocol === 'https:' && PUSH_HOSTS.some((h) => h.test(u.hostname))
  } catch {
    return false
  }
}
