import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Daily AI chat allowance by plan. The numbers live in subscription_plans.features
 * (ai_chat_messages: a number, or "unlimited"), so the Pricing page and the chat agree.
 * Counting happens in the database (use_chat_message), one row per student per India day.
 */

export type ChatAllowance = {
  planId: string
  planName: string
  /** null = no limit */
  limit: number | null
}

export type ChatUsage = { used: number; limit: number | null; planId: string; planName: string }

const FALLBACK_LIMIT: Record<string, number | null> = { free: 10, premium: 50, pro: null }

/** The student's active plan (a paid plan past its end date counts as Free) and its daily limit */
export async function chatAllowance(db: SupabaseClient, userId: string): Promise<ChatAllowance> {
  const { data: sub } = await db
    .from('user_subscriptions')
    .select('plan_id, status, current_period_end')
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle()

  const expired = sub?.current_period_end && new Date(sub.current_period_end).getTime() < Date.now()
  const planId = !sub || (expired && sub.plan_id !== 'free') ? 'free' : sub.plan_id

  const { data: plan } = await db.from('subscription_plans').select('name, features').eq('id', planId).maybeSingle()
  const raw = (plan?.features as Record<string, unknown> | undefined)?.ai_chat_messages
  const limit =
    raw === 'unlimited' || raw === -1 ? null
    : typeof raw === 'number' && raw >= 0 ? raw
    : FALLBACK_LIMIT[planId] ?? FALLBACK_LIMIT.free

  return { planId, planName: plan?.name ?? planId.charAt(0).toUpperCase() + planId.slice(1), limit }
}

/** Counts one message. Returns the new total for today, or null when the limit is reached (nothing counted). */
export async function countChatMessage(db: SupabaseClient, userId: string, limit: number | null): Promise<number | null> {
  const { data, error } = await db.rpc('use_chat_message', { p_user_id: userId, p_limit: limit })
  if (error) throw new Error(`Could not count chat message: ${error.message}`)
  return typeof data === 'number' && data >= 0 ? data : null
}

/** Gives back a message the assistant failed to answer */
export async function refundChatMessage(db: SupabaseClient, userId: string): Promise<void> {
  await db.rpc('refund_chat_message', { p_user_id: userId })
}

/** Messages used so far today (India time) */
export async function chatUsedToday(db: SupabaseClient, userId: string): Promise<number> {
  const { data: day } = await db.rpc('chat_day_start')
  const { data } = await db
    .from('user_usage')
    .select('usage_count')
    .eq('user_id', userId)
    .eq('feature_type', 'ai_chat_day')
    .eq('period_start', day)
    .maybeSingle()
  return data?.usage_count ?? 0
}
