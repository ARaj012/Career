import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { createAdminSupabaseClient } from '@/lib/supabase-admin'
import { getPlan } from '@/lib/plans'
import { cleanState, EMPTY_STATE, todayIST, type PlanState } from '@/lib/study-plan'

/**
 * The daily study planner for one exam (Pro). GET: the exam's syllabus topics and the
 * student's progress. POST: tick or untick a step, add/tick/remove an own task, or choose
 * subjects. The plan itself is worked out from the syllabus (lib/study-plan.ts).
 */

async function student() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Please sign in again.' }, { status: 401 }) }
  const db = createAdminSupabaseClient()
  const plan = await getPlan(db, user.id)
  if (plan.features.daily_planner !== true) {
    return { error: NextResponse.json({ error: 'The daily study planner is part of Pro.' }, { status: 403 }) }
  }
  return { user, db }
}

const ExamId = z.string().uuid()

export async function GET(req: NextRequest) {
  const s = await student()
  if ('error' in s) return s.error
  const examId = ExamId.safeParse(req.nextUrl.searchParams.get('examId'))
  if (!examId.success) return NextResponse.json({ error: 'Invalid exam' }, { status: 400 })

  const [{ data: exam }, { data: topics }, { data: row }, { count: papers }] = await Promise.all([
    s.db.from('exams').select('slug, name').eq('id', examId.data).maybeSingle(),
    s.db.from('exam_syllabus').select('id, subject, topic, weightage, sort_order, source_type').eq('exam_id', examId.data).order('sort_order', { ascending: true }),
    s.db.from('user_study_plans').select('subjects, done, custom').eq('user_id', s.user.id).eq('exam_id', examId.data).maybeSingle(),
    s.db.from('exam_papers').select('id', { count: 'exact', head: true }).eq('exam_id', examId.data),
  ])
  if (!exam) return NextResponse.json({ error: 'Exam not found' }, { status: 404 })
  const list = topics ?? []
  return NextResponse.json({
    exam: { slug: exam.slug, name: exam.name },
    topics: list.map((t) => ({ id: t.id, subject: t.subject, topic: t.topic, weightage: t.weightage, sort_order: t.sort_order })),
    // Some topic lists were typed in by us and not yet checked against the official syllabus
    syllabusOfficial: list.length > 0 && list.every((t) => t.source_type === 'official'),
    hasPapers: (papers ?? 0) > 0,
    today: todayIST(),
    state: row ? cleanState(row) : EMPTY_STATE,
  })
}

const Action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('toggle'), examId: z.string().uuid(), key: z.string().regex(/^r\d+:[a-z]+:[\w-]{1,64}$/) }),
  z.object({ action: z.literal('custom-add'), examId: z.string().uuid(), title: z.string().trim().min(1).max(200) }),
  z.object({ action: z.literal('custom-toggle'), examId: z.string().uuid(), id: z.string().max(40) }),
  z.object({ action: z.literal('custom-remove'), examId: z.string().uuid(), id: z.string().max(40) }),
  z.object({ action: z.literal('subjects'), examId: z.string().uuid(), subjects: z.array(z.string().max(120)).max(50).nullable() }),
])

export async function POST(req: NextRequest) {
  const s = await student()
  if ('error' in s) return s.error
  const parsed = Action.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const a = parsed.data
  const today = todayIST()

  const { data: row } = await s.db.from('user_study_plans').select('subjects, done, custom').eq('user_id', s.user.id).eq('exam_id', a.examId).maybeSingle()
  const state: PlanState = row ? cleanState(row) : { ...EMPTY_STATE, done: {}, custom: [] }

  if (a.action === 'toggle') {
    if (state.done[a.key]) delete state.done[a.key]
    else state.done[a.key] = today
  } else if (a.action === 'custom-add') {
    state.custom.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, title: a.title, date: today, done: false })
  } else if (a.action === 'custom-toggle') {
    state.custom = state.custom.map((c) => (c.id === a.id ? { ...c, done: !c.done } : c))
  } else if (a.action === 'custom-remove') {
    state.custom = state.custom.filter((c) => c.id !== a.id)
  } else {
    state.subjects = a.subjects && a.subjects.length ? a.subjects : null
  }

  const clean = cleanState(state)
  const { error } = await s.db.from('user_study_plans').upsert(
    { user_id: s.user.id, exam_id: a.examId, subjects: clean.subjects, done: clean.done, custom: clean.custom, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,exam_id' },
  )
  if (error) {
    console.error('Saving study plan failed:', error.message)
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ today, state: clean })
}
