import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { createAdminSupabaseClient } from '@/lib/supabase-admin'
import { BRAND_NAME } from '@/lib/brand'
import { pushConfigured, sendPush, validEndpoint } from '@/lib/push'

/**
 * Phone notifications for exam reminders.
 * GET: is it set up, and how many phones the student has on. POST: turn on for this phone
 * (and send a "they're on" notification). DELETE: turn off for this phone.
 */
export async function GET() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  const { data } = await supabase.from('push_subscriptions').select('endpoint').eq('user_id', user.id)
  return NextResponse.json({ configured: pushConfigured(), endpoints: (data ?? []).map((r) => r.endpoint) })
}

const Subscription = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
})

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Please sign in to turn on phone reminders.' }, { status: 401 })

  const parsed = Subscription.safeParse(await req.json().catch(() => null))
  if (!parsed.success || !validEndpoint(parsed.data.endpoint)) {
    return NextResponse.json({ error: 'This browser sent a subscription we could not use.' }, { status: 400 })
  }
  const { endpoint, keys } = parsed.data

  // One phone, one owner: if someone else signed in on this phone before, it moves to this student
  const db = createAdminSupabaseClient()
  const { error } = await db.from('push_subscriptions').upsert(
    { user_id: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, user_agent: req.headers.get('user-agent')?.slice(0, 300) ?? null },
    { onConflict: 'endpoint' },
  )
  if (error) {
    console.error('Saving push subscription failed:', error.message)
    return NextResponse.json({ error: 'Could not turn on phone reminders. Please try again.' }, { status: 500 })
  }

  const hello = await sendPush(
    { endpoint, p256dh: keys.p256dh, auth: keys.auth },
    { title: `${BRAND_NAME} reminders are on`, body: 'You will get a notification here when a date for an exam you track is close.', url: '/my-exams', tag: 'push-on' },
  )
  if (hello.status === 'gone') {
    await db.from('push_subscriptions').delete().eq('endpoint', endpoint)
    return NextResponse.json({ error: 'Your browser turned the subscription down. Please try again.' }, { status: 400 })
  }
  return NextResponse.json({ ok: true, test: hello.status })
}

export async function DELETE(req: NextRequest) {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : null
  if (!endpoint) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const { error } = await supabase.from('push_subscriptions').delete().eq('user_id', user.id).eq('endpoint', endpoint)
  if (error) return NextResponse.json({ error: 'Could not turn off phone reminders' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
