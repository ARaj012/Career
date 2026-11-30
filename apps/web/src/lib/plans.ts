import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Plan rules live in subscription_plans.features (see supabase/plan-features-2026-11-30.sql).
 * These helpers read them the same way the database does: a paid plan past its end date counts as Free.
 */

export type PlanFeatures = {
  ai_chat_messages?: number | 'unlimited'
  ai_chat_period?: 'day' | 'month'
  ai_advice?: number | 'unlimited'
  ai_advice_period?: 'day' | 'month'
  saved_items?: number | 'unlimited'
  tracked_exams?: number | 'unlimited'
  reminder_events?: string[]
  reminder_days?: number[]
  reminder_email?: boolean
  reminder_choice?: boolean
  study_roadmap?: boolean
  daily_planner?: boolean
  recommendation_history?: boolean
  priority_support?: boolean
}

export type Plan = { planId: string; planName: string; features: PlanFeatures }

/** The student's plan right now */
export async function getPlan(db: SupabaseClient, userId: string): Promise<Plan> {
  const { data: planId } = await db.rpc('effective_plan', { p_user_id: userId })
  const id = typeof planId === 'string' ? planId : 'free'
  const { data: plan } = await db.from('subscription_plans').select('name, features').eq('id', id).maybeSingle()
  return { planId: id, planName: plan?.name ?? id, features: (plan?.features ?? {}) as PlanFeatures }
}

/** A numeric limit from the plan; null = unlimited */
export function limitOf(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

/** Counts one use if under the limit. Returns the new count, or null at the limit (nothing counted). */
export async function consumeAllowance(db: SupabaseClient, userId: string, feature: string, limit: number | null, period: 'day' | 'month') {
  const { data, error } = await db.rpc('use_feature', { p_user_id: userId, p_feature: feature, p_limit: limit, p_period: period })
  if (error) throw new Error(`Could not count ${feature}: ${error.message}`)
  return typeof data === 'number' && data >= 0 ? data : null
}

export async function refundAllowance(db: SupabaseClient, userId: string, feature: string, period: 'day' | 'month') {
  await db.rpc('refund_feature', { p_user_id: userId, p_feature: feature, p_period: period })
}

/** "plan_limit:saved_items:10" from a database error → { key, limit } */
export function planLimitFromError(message: string | undefined | null): { key: string; limit: number } | null {
  const m = message?.match(/plan_limit:([a-z_]+):(\d+)/)
  return m ? { key: m[1], limit: Number(m[2]) } : null
}

/** A friendly message for a database plan-limit error, or null if it's another error */
export function planLimitMessage(message: string | undefined | null): string | null {
  const hit = planLimitFromError(message)
  if (!hit) return null
  if (hit.key === 'saved_items') return `Your plan lets you save up to ${hit.limit} careers and colleges. Upgrade to Premium for unlimited saves, or remove one you no longer need.`
  if (hit.key === 'tracked_exams') return `Your plan lets you track up to ${hit.limit} exams. Upgrade for more, or stop tracking one you no longer need.`
  return 'You have reached a limit on your plan. See plans to upgrade.'
}
