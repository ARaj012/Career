import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { rateLimit } from '@/lib/rate-limit'
import { AiQuotaError } from '@/lib/automation/engine/llm'
import { AdviceInput, adviseCareers } from '@/lib/career-advice'
import { createAdminSupabaseClient } from '@/lib/supabase-admin'
import { getPlan, limitOf, refundAllowance, consumeAllowance } from '@/lib/plans'

/** AI advice on top of the formula's career matches (see lib/career-advice.ts). */
export async function POST(req: NextRequest) {
  // Set once this request has been counted, so a failure can give it back
  let counted = false
  let userId: string | null = null
  try {
    const supabase = await createServerSupabaseClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    userId = user.id

    const limit = rateLimit('career-advice', user.id, 6, 60_000)
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Too many requests. Please wait a minute.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } })
    }

    const parsed = AdviceInput.safeParse(await req.json())
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

    // Monthly allowance by plan: Free 3, Premium 20, Pro unlimited
    const db = createAdminSupabaseClient()
    const plan = await getPlan(db, user.id)
    const allowed = limitOf(plan.features.ai_advice ?? 3)
    const used = await consumeAllowance(db, user.id, 'ai_advice', allowed, 'month')
    if (used === null) {
      const next = plan.planId === 'free' ? ' Premium gives you 20 a month, and Pro unlimited.' : plan.planId === 'premium' ? ' Pro gives you unlimited AI advice.' : ''
      return NextResponse.json({
        error: `You've used all ${allowed} AI career advice checks for this month on the ${plan.planName} plan. Your match scores are still shown.${next}`,
        code: 'limit',
      }, { status: 429 })
    }
    counted = true

    const advice = await adviseCareers(supabase, parsed.data)
    if (advice === 'no-careers' || !advice) await refundAllowance(db, user.id, 'ai_advice', 'month') // no advice given, so it doesn't count
    if (advice === 'no-careers') return NextResponse.json({ error: 'No careers to advise on' }, { status: 400 })
    if (!advice) return NextResponse.json({ error: 'The AI advisor is busy right now. Your match scores are still shown.' }, { status: 503 })
    return NextResponse.json({ ...advice, usage: { used, limit: allowed, planName: plan.planName } })
  } catch (error) {
    if (counted && userId) await refundAllowance(createAdminSupabaseClient(), userId, 'ai_advice', 'month').catch(() => {})
    if (error instanceof AiQuotaError) {
      return NextResponse.json({ error: 'The AI advisor has reached its daily limit. Your match scores are still shown.' }, { status: 503 })
    }
    console.error('Career advice error:', error)
    return NextResponse.json({ error: 'Could not get AI advice right now.' }, { status: 500 })
  }
}
