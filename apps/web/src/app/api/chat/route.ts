/* eslint-disable @typescript-eslint/no-explicit-any */
// apps/web/src/app/api/chat/route.ts
//
// Public chatbot endpoint, powered by Groq (genuinely free tier, no
// credit card, no trial expiry). Lets the model call tools to pull real
// data from Supabase (colleges, exams, careers, cutoffs, placements)
// before answering — so it never invents numbers.
//
// Requires in .env.local:
//   GROQ_API_KEY=gsk_...   (get this free at console.groq.com/keys)
//
// npm uninstall @anthropic-ai/sdk @google/genai   (remove old providers, if present)
// npm install groq-sdk   (run this in apps/web)

import { NextRequest, NextResponse } from 'next/server'
import Groq from 'groq-sdk'
import { GROQ_TOOLS, executeTool } from '@/lib/chat-tools'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { createAdminSupabaseClient } from '@/lib/supabase-admin'
import { chatAllowance, chatUsedToday, countChatMessage, refundChatMessage } from '@/lib/chat-quota'

export const runtime = 'nodejs'
export const maxDuration = 30
// Don't cache chat responses - they should be real-time
export const dynamic = 'force-dynamic'

const groqApiKey = process.env.GROQ_API_KEY
if (!groqApiKey) {
  throw new Error('Missing GROQ_API_KEY env var — required for the chatbot.')
}
const groq = new Groq({ apiKey: groqApiKey })

// Groq free models that can use tools, best first. Each has its own daily limit, and the
// daily data automation also uses gpt-oss-120b, so when one model's limit is used up the
// chat moves on to the next instead of stopping for everyone. All Groq, no other provider.
const CHAT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']

// Models that ran out for the day (or are unavailable) in this server instance, with when
const exhaustedModels = new Map<string, number>()
function chatModels(): string[] {
  for (const [m, at] of exhaustedModels) if (Date.now() - at > 6 * 3600_000) exhaustedModels.delete(m)
  const open = CHAT_MODELS.filter((m) => !exhaustedModels.has(m))
  return open.length ? open : CHAT_MODELS // all marked: try them again rather than refuse
}

/** One chat completion, moving to the next model on a daily limit, rate limit or missing model */
async function complete(messages: any[]) {
  let lastError: unknown
  for (const model of chatModels()) {
    try {
      return await groq.chat.completions.create({ model, messages, tools: GROQ_TOOLS as any, tool_choice: 'auto' })
    } catch (err: any) {
      lastError = err
      const status = err?.status ?? 0
      if (status === 429 || status === 404 || status === 503 || (status === 400 && /model/i.test(err?.message ?? ''))) {
        // A short per-minute limit clears on its own; a daily limit or missing model won't today
        const retryAfter = Number(err?.headers?.['retry-after'] ?? 0)
        if (status !== 429 || retryAfter > 120 || /per day|TPD|RPD/i.test(err?.message ?? '')) exhaustedModels.set(model, Date.now())
        console.warn(`Chat model ${model} unavailable (${status}); trying the next one`)
        continue
      }
      throw err
    }
  }
  throw lastError
}

const SYSTEM_PROMPT = `You are the Snova Assistant, a friendly guide for Indian students exploring colleges, entrance exams, and careers.

Rules you must follow:
- For ANY question involving specific facts — cutoffs, fees, placement packages, seat counts, exam dates, eligibility criteria, NIRF ranks — you MUST call a tool to look up real data first. Never state a specific number from memory.
- If a tool returns no data or an error, say clearly that you don't have that information yet, rather than guessing or making something up.
- When a search tool returns multiple results, briefly list the options and ask which one the user means, or pick the most obviously relevant one if it's clear from context.
- You can freely give general, non-factual guidance (how to prepare for exams, how to choose a stream, general study tips) without needing a tool call.
- Keep answers concise and conversational — this is a chat widget, not a report. Use short paragraphs or brief bullet points, not long headers.
- If the user explicitly asks you to change your response style — shorter, longer, no bullet points, a specific number of sentences, etc. — follow that instruction exactly for the rest of the conversation, even if it means being less thorough than you'd default to.
- If asked something totally unrelated to Indian education/careers/colleges, gently redirect back to what you can help with.
- Never fabricate a college, exam, or career that a search tool didn't return.`

type ChatMessage = { role: 'user' | 'assistant'; content: string }

const SIGN_IN = { error: 'Sign in to chat with the Snova Assistant. It’s free.', code: 'signin' }

/** Today's chat allowance for the signed-in student (the widget shows "N messages left today") */
export async function GET() {
  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser()
  if (!user) return NextResponse.json(SIGN_IN, { status: 401 })
  const db = createAdminSupabaseClient()
  const [allowance, used] = await Promise.all([chatAllowance(db, user.id), chatUsedToday(db, user.id)])
  return NextResponse.json({ usage: { used, limit: allowance.limit, planId: allowance.planId, planName: allowance.planName } })
}

export async function POST(req: NextRequest) {
  // Set once this message has been counted, so a failed answer can give it back
  let counted: { userId: string } | null = null
  const db = createAdminSupabaseClient()
  try {
    const ip = getClientIp(req.headers)
    const rateCheck = checkRateLimit(ip)

    // Only the per-minute burst limit applies here: the daily allowance is per student and plan (below),
    // so Pro's unlimited chat isn't capped by the old 50-a-day per-IP limit
    if (!rateCheck.allowed && (rateCheck.reason as string) !== 'daily') {
      const message =
        rateCheck.reason === 'daily'
          ? "You've reached today's message limit for this assistant. Please try again tomorrow."
          : `You're sending messages too quickly. Please wait ${rateCheck.retryAfterSeconds}s and try again.`

      return NextResponse.json(
        { error: message },
        { status: 429, headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) } }
      )
    }

    const body = await req.json()
    const messages: ChatMessage[] = body.messages

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'messages array is required' }, { status: 400 })
    }

    if (messages.length > 20) {
      return NextResponse.json({ error: 'Too many messages (max 20)' }, { status: 400 })
    }

    for (const msg of messages) {
      if (!msg.role || !['user', 'assistant'].includes(msg.role)) {
        return NextResponse.json({ error: 'Invalid message role' }, { status: 400 })
      }
      if (!msg.content || typeof msg.content !== 'string') {
        return NextResponse.json({ error: 'Invalid message content' }, { status: 400 })
      }
      if (msg.content.length > 5000) {
        return NextResponse.json({ error: 'Message too long (max 5000 chars)' }, { status: 400 })
      }
    }

    // Chat is for signed-in students, with a daily allowance by plan (Free 10, Premium 50, Pro unlimited)
    const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser()
    if (!user) return NextResponse.json(SIGN_IN, { status: 401 })
    const allowance = await chatAllowance(db, user.id)
    const used = await countChatMessage(db, user.id, allowance.limit)
    if (used === null) {
      const upgrade = allowance.planId === 'free'
        ? ' Upgrade to Premium for 50 messages a day, or Pro for unlimited chat.'
        : allowance.planId === 'premium' ? ' Upgrade to Pro for unlimited chat.' : ''
      return NextResponse.json(
        {
          error: `You've used all ${allowance.limit} of today's messages on the ${allowance.planName} plan. They refresh at midnight.${upgrade}`,
          code: 'limit',
          usage: { used: allowance.limit, limit: allowance.limit, planId: allowance.planId, planName: allowance.planName },
        },
        { status: 429 }
      )
    }
    counted = { userId: user.id }
    const usage = { used, limit: allowance.limit, planId: allowance.planId, planName: allowance.planName }

    // Cap history sent to the model to keep latency bounded and stay
    // comfortably inside free-tier token limits
    const recentMessages = messages.slice(-20)

    // Groq uses the OpenAI chat format directly — role/content pairs,
    // plus a leading system message.
    //
    // Typed as any[] rather than the SDK's strict union type: the SDK's
    // ChatCompletionMessageParam type is a discriminated union that's
    // awkward to satisfy when you're building the array incrementally
    // (pushing assistant messages with tool_calls, then tool-result
    // messages, in a loop). The actual JSON shapes below are correct
    // and match what Groq's API expects; this just avoids fighting the
    // type checker over it.
    const groqMessages: any[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...recentMessages.map((m) => ({ role: m.role, content: m.content })),
    ]

    // Tool-use loop: the model may call tools multiple times before
    // answering. Capped at 6 rounds — gpt-oss-120b sometimes needs a few
    // extra turns to wrap up after a tool call before it settles on a
    // final text answer.
    let finalText: string | null = null
    for (let round = 0; round < 6; round++) {
      const response = await complete(groqMessages)

      const message = response.choices[0].message

      if (!message.tool_calls || message.tool_calls.length === 0) {
        finalText = message.content ?? ''
        break
      }

      // Append the assistant's turn (including its tool-call request) so
      // it has that context on the next round
      groqMessages.push(message)

      // Execute every requested tool call and feed each result back in as
      // its own 'tool' role message, matched by tool_call_id
      for (const toolCall of message.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments || '{}')
        const result = await executeTool(toolCall.function.name, args)
        groqMessages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        })
      }
    }

    if (finalText === null) {
      finalText =
        "I'm having trouble finding a clear answer to that — could you try rephrasing, or ask about a specific college, exam, or career?"
    }

    return NextResponse.json({ reply: finalText, usage })
  } catch (err: any) {
    console.error('Chat API error:', err)
    // The student didn't get an answer, so this message doesn't count
    if (counted) await refundChatMessage(db, counted.userId).catch(() => {})
    return NextResponse.json(
      { error: 'Something went wrong answering that. Please try again.' },
      { status: 500 }
    )
  }
}