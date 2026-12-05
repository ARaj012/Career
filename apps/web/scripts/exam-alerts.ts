/**
 * Daily exam reminders: for every student, the dates of the exams they track
 * that are coming up (registration opening/closing, admit card, exam day, answer key, result), sent as
 * one email a day, one phone notification a day and in-app notifications. Each reminder is sent once.
 *
 *   npx tsx scripts/exam-alerts.ts             # send today's reminders
 *   npx tsx scripts/exam-alerts.ts --dry-run   # show what would be sent
 *   npx tsx scripts/exam-alerts.ts --today=2026-12-01 --dry-run
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_APP_URL
 * Email (optional — mock mode without them): BREVO_API_KEY, ALERTS_FROM_EMAIL, ALERTS_FROM_NAME
 * Phone (optional — mock mode without them): NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import {
  alertKey, alertLine, dueAlerts, emailConfigured, planReminders, pushDigest, renderDigest, sendEmail, todayIST,
  type DigestItem, type PrefIn, type ScheduleIn,
} from '../src/lib/exam-alerts'
import { pushConfigured, sendPush } from '../src/lib/push'

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (!hit) return undefined
  return hit.includes('=') ? hit.split('=').slice(1).join('=') : 'true'
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '')
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error('❌ NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required')
    process.exit(1)
  }
  const db = createClient(url, key, { auth: { persistSession: false } })
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '')
  const dryRun = arg('dry-run') === 'true'
  const today = arg('today') ?? todayIST()
  console.log(`🔔 Exam alerts for ${today}${dryRun ? ' (dry run)' : ''} — email ${emailConfigured() ? 'via Brevo' : 'in MOCK mode (set BREVO_API_KEY and ALERTS_FROM_EMAIL to send)'}, phone ${pushConfigured() ? 'via Web Push' : 'in MOCK mode (set the VAPID keys to send)'}`)

  // Who tracks what: saved exams, plus exams with tracking settings
  const [{ data: saved }, { data: prefs }] = await Promise.all([
    db.from('user_saved_exams').select('user_id, exam_id'),
    db.from('user_exam_tracking_preferences').select('user_id, exam_id, notify_registration_start, notify_registration_end, notify_admit_card, notify_exam_date, notify_answer_key, notify_result, countdown_reminders, countdown_days, is_tracking_enabled'),
  ])
  const prefOf = new Map<string, PrefIn>((prefs ?? []).map((p) => [`${p.user_id}|${p.exam_id}`, p as PrefIn]))
  const tracked = new Map<string, Set<string>>() // user → exams
  for (const r of [...(saved ?? []), ...(prefs ?? [])]) {
    if (!tracked.has(r.user_id)) tracked.set(r.user_id, new Set())
    tracked.get(r.user_id)!.add(r.exam_id)
  }
  const examIds = [...new Set([...tracked.values()].flatMap((s) => [...s]))]
  const userIds = [...tracked.keys()]
  if (!examIds.length) {
    console.log('Summary: nobody tracks an exam yet — nothing to send')
    return
  }

  const [{ data: schedules }, { data: exams }, { data: log }, { data: settings }, { data: accounts }, { data: subs }, { data: plans }, { data: phones }] = await Promise.all([
    db.from('exam_schedules').select('exam_id, year, session, registration_start, registration_end, admit_card_date, exam_date_start, answer_key_date, result_date, data_status').in('exam_id', examIds),
    db.from('exams').select('id, name, slug').in('id', examIds),
    db.from('exam_alert_log').select('user_id, exam_id, event, event_date, threshold').in('user_id', userIds).gte('event_date', today),
    db.from('user_alert_settings').select('user_id, email_alerts, unsubscribe_token').in('user_id', userIds),
    db.from('user_accounts').select('user_id, email, full_name, is_active').in('user_id', userIds),
    db.from('user_subscriptions').select('user_id, plan_id, status, current_period_end').in('user_id', userIds).eq('status', 'active'),
    db.from('subscription_plans').select('id, features'),
    db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').in('user_id', userIds),
  ])
  // Each student's reminder rules come from their plan (a paid plan that has run out counts as Free)
  const featuresOf = new Map((plans ?? []).map((p) => [p.id as string, p.features as Record<string, unknown>]))
  const planIdOf = new Map((subs ?? []).map((s) => {
    const expired = s.plan_id !== 'free' && s.current_period_end && Date.parse(s.current_period_end) < Date.now()
    return [s.user_id as string, expired ? 'free' : (s.plan_id as string)]
  }))
  const remindersFor = (userId: string) => planReminders(featuresOf.get(planIdOf.get(userId) ?? 'free'))
  const byExam = new Map<string, ScheduleIn[]>()
  for (const s of (schedules ?? []) as ScheduleIn[]) {
    if (!byExam.has(s.exam_id)) byExam.set(s.exam_id, [])
    byExam.get(s.exam_id)!.push(s)
  }
  const examOf = new Map((exams ?? []).map((e) => [e.id as string, e]))
  const sentFor = new Map<string, Set<string>>()
  for (const l of log ?? []) {
    if (!sentFor.has(l.user_id)) sentFor.set(l.user_id, new Set())
    sentFor.get(l.user_id)!.add(alertKey({ examId: l.exam_id, event: l.event, date: l.event_date, threshold: l.threshold }))
  }
  const settingOf = new Map((settings ?? []).map((s) => [s.user_id as string, s]))
  const accountOf = new Map((accounts ?? []).map((a) => [a.user_id as string, a]))
  const phonesOf = new Map<string, NonNullable<typeof phones>>()
  for (const ph of phones ?? []) {
    if (!phonesOf.has(ph.user_id)) phonesOf.set(ph.user_id, [])
    phonesOf.get(ph.user_id)!.push(ph)
  }

  let users = 0, emails = 0, mocked = 0, failed = 0, notices = 0, pushes = 0, pushMocked = 0, pushFailed = 0, pushGone = 0
  for (const userId of userIds) {
    const account = accountOf.get(userId)
    if (account && account.is_active === false) continue
    const items: DigestItem[] = []
    const plan = remindersFor(userId)
    for (const examId of tracked.get(userId)!) {
      const exam = examOf.get(examId)
      if (!exam) continue
      for (const a of dueAlerts(byExam.get(examId) ?? [], prefOf.get(`${userId}|${examId}`) ?? null, today, sentFor.get(userId) ?? new Set(), plan)) {
        items.push({ ...a, examName: exam.name, examUrl: `${appUrl}/exams/${exam.slug}` })
      }
    }
    if (!items.length) continue
    users++

    // Make sure the student has an unsubscribe token (email alerts are on unless they turned them off)
    let setting = settingOf.get(userId)
    if (!setting && !dryRun) {
      const { data } = await db.from('user_alert_settings').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: false }).select('user_id, email_alerts, unsubscribe_token').single()
      setting = data ?? undefined
    }
    // Email reminders are part of Premium and Pro; Free gets the in-app notification only
    const wantsEmail = plan.email && setting?.email_alerts !== false && !!account?.email
    const unsubscribeUrl = `${appUrl}/alerts/unsubscribe?token=${setting?.unsubscribe_token ?? ''}`
    const digest = renderDigest({ name: account?.full_name, items, appUrl, unsubscribeUrl })

    const userPhones = phonesOf.get(userId) ?? []
    console.log(`  👤 ${userId.slice(0, 8)}… ${items.length} reminder(s)${wantsEmail ? '' : ' (email off)'}${userPhones.length ? `, ${userPhones.length} phone(s)` : ''}`)
    for (const i of items) console.log(`     • ${i.examName}: ${alertLine(i)}`)
    if (dryRun) continue

    let status: 'sent' | 'mock' | 'failed' | 'off' = 'off'
    if (wantsEmail) {
      const r = await sendEmail({ to: account!.email!, subject: digest.subject, html: digest.html, text: digest.text, unsubscribeUrl })
      status = r.status
      if (r.status === 'sent') emails++
      else if (r.status === 'mock') mocked++
      else { failed++; console.log(`     ❌ ${r.error}`) }
      if (r.status === 'sent') await db.from('user_alert_settings').update({ last_email_at: new Date().toISOString() }).eq('user_id', userId)
    }
    // A failed email is not logged, so tomorrow's run tries again
    if (status === 'failed') continue

    // Phone notifications: the same reminders, one notification per phone, on every plan
    let pushStatus: 'sent' | 'mock' | 'failed' | 'none' = 'none'
    if (userPhones.length) {
      const note = pushDigest(items, (examId) => `/exams/${examOf.get(examId)!.slug}`)
      for (const ph of userPhones) {
        const r = await sendPush(ph, note)
        if (r.status === 'sent') { pushes++; pushStatus = 'sent'; await db.from('push_subscriptions').update({ last_sent_at: new Date().toISOString() }).eq('id', ph.id) }
        else if (r.status === 'mock') { pushMocked++; if (pushStatus === 'none') pushStatus = 'mock' }
        else if (r.status === 'gone') { pushGone++; await db.from('push_subscriptions').delete().eq('id', ph.id) }
        else { pushFailed++; if (pushStatus === 'none') pushStatus = 'failed'; console.log(`     ❌ phone: ${r.error}`) }
      }
    }

    await db.from('exam_alert_log').upsert(
      items.map((i) => ({ user_id: userId, exam_id: i.examId, event: i.event, event_date: i.date, threshold: i.threshold, email_status: status, push_status: pushStatus })),
      { onConflict: 'user_id,exam_id,event,event_date,threshold', ignoreDuplicates: true },
    )
    const { error } = await db.from('user_notifications').insert(items.map((i) => ({
      user_id: userId,
      type: 'exam_reminder',
      title: `${i.examName}: ${alertLine(i).replace(/ — .*$/, '').replace(/ \(expected.*$/, '')}`,
      message: alertLine(i),
      link: `/exams/${examOf.get(i.examId)!.slug}`,
      metadata: { exam_id: i.examId, event: i.event, event_date: i.date, tentative: i.tentative },
    })))
    if (error) console.log(`     ⚠️ in-app notification: ${error.message}`)
    else notices += items.length
  }

  console.log(`Summary: ${users} students with reminders; ${emails} emails sent, ${mocked} mock, ${failed} failed; ${pushes} phone notifications sent, ${pushMocked} mock, ${pushFailed} failed, ${pushGone} expired phones removed; ${notices} in-app notifications`)
  if (failed) process.exitCode = 1
}

main().catch((err) => {
  console.error('❌ Exam alerts crashed:', err)
  process.exit(1)
})
