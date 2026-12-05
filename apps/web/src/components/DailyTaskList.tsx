'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CheckCircle, Circle, Plus, Target, Trash2, Sparkles, Loader2, AlertCircle } from 'lucide-react'
import { planToday, type PlanState, type Step, type StepKind, type SyllabusTopic } from '@/lib/study-plan'

interface DailyTaskListProps {
  examId: string
  examTitle: string
  daysRemaining: number | null
}

type Loaded = {
  exam: { slug: string; name: string }
  topics: SyllabusTopic[]
  syllabusOfficial: boolean
  hasPapers: boolean
  today: string
  state: PlanState
}

type Action =
  | { action: 'toggle'; key: string }
  | { action: 'custom-add'; title: string }
  | { action: 'custom-toggle'; id: string }
  | { action: 'custom-remove'; id: string }
  | { action: 'subjects'; subjects: string[] | null }

const KIND: Record<StepKind, { label: string; tone: string }> = {
  learn: { label: 'Learn', tone: 'bg-blue-100 text-blue-800' },
  practice: { label: 'Practise', tone: 'bg-green-100 text-green-800' },
  review: { label: 'Revise', tone: 'bg-purple-100 text-purple-800' },
  revise: { label: 'Revise', tone: 'bg-purple-100 text-purple-800' },
  test: { label: 'Test', tone: 'bg-amber-100 text-amber-900' },
  mock: { label: 'Mock test', tone: 'bg-amber-100 text-amber-900' },
}

/** The same change the server makes, so a tick shows at once */
function apply(state: PlanState, a: Action, today: string): PlanState {
  const next: PlanState = { subjects: state.subjects, done: { ...state.done }, custom: [...state.custom] }
  if (a.action === 'toggle') {
    if (next.done[a.key]) delete next.done[a.key]
    else next.done[a.key] = today
  } else if (a.action === 'custom-add') {
    next.custom.push({ id: `tmp-${Date.now()}`, title: a.title, date: today, done: false })
  } else if (a.action === 'custom-toggle') {
    next.custom = next.custom.map((c) => (c.id === a.id ? { ...c, done: !c.done } : c))
  } else if (a.action === 'custom-remove') {
    next.custom = next.custom.filter((c) => c.id !== a.id)
  } else {
    next.subjects = a.subjects
  }
  return next
}

/**
 * Daily study plan for one exam: today's share of the syllabus, worked through step by
 * step. Ticked steps are saved; once today's target is done the next steps appear, and
 * the next day continues from where the student stopped.
 */
export default function DailyTaskList({ examId, examTitle, daysRemaining }: DailyTaskListProps) {
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/study-plan?examId=${encodeURIComponent(examId)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null)
        if (cancelled) return
        if (r.ok && d) setData(d as Loaded)
        else setError(d?.error ?? 'Could not load your study plan.')
      })
      .catch(() => { if (!cancelled) setError('Could not reach the server. Check your connection and try again.') })
    return () => { cancelled = true }
  }, [examId])

  const send = useCallback(async (a: Action) => {
    if (!data) return
    const before = data.state
    setSaveError(null)
    setData({ ...data, state: apply(before, a, data.today) })
    try {
      const res = await fetch('/api/study-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...a, examId }),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.state) throw new Error(d?.error ?? 'Could not save. Please try again.')
      setData((cur) => (cur ? { ...cur, state: d.state, today: d.today ?? cur.today } : cur))
    } catch (err) {
      setData((cur) => (cur ? { ...cur, state: before } : cur))
      setSaveError((err as Error).message)
    }
  }, [data, examId])

  const plan = useMemo(
    () => (data ? planToday(data.topics, data.state, data.today, daysRemaining) : null),
    [data, daysRemaining],
  )
  const subjects = useMemo(() => (data ? [...new Set(data.topics.map((t) => t.subject))] : []), [data])

  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-5 text-sm text-red-700 flex items-center gap-2" role="alert">
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" /> {error}
      </div>
    )
  }
  if (!data || !plan) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-6 text-sm text-gray-600 flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading your study plan…
      </div>
    )
  }

  const { state, today } = data
  const hasSyllabus = data.topics.length > 0
  const chosen = state.subjects
  const doneCount = plan.doneToday.length
  const goal = Math.max(plan.target, doneCount)
  const targetMet = hasSyllabus && plan.todo.length === 0
  // Own tasks: today's, plus unfinished ones from earlier days
  const ownTasks = state.custom.filter((c) => c.date === today || !c.done)
  const roundPct = plan.totalFirstRound ? Math.round((plan.doneFirstRound / plan.totalFirstRound) * 100) : 0

  const addTask = () => {
    const title = newTitle.trim()
    if (!title) return
    void send({ action: 'custom-add', title })
    setNewTitle('')
    setAdding(false)
  }

  const toggleSubject = (s: string) => {
    const current = chosen ?? subjects
    const next = current.includes(s) ? current.filter((x) => x !== s) : [...current, s]
    // Leaving none selected means "all"
    void send({ action: 'subjects', subjects: next.length === 0 || next.length === subjects.length ? null : next })
  }

  const stepRow = (s: Step, done: boolean) => (
    <li key={s.key} className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${done ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200 hover:border-indigo-300'}`}>
      <button
        onClick={() => void send({ action: 'toggle', key: s.key })}
        role="checkbox"
        aria-checked={done}
        aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${s.title}`}
        className="mt-0.5 shrink-0 text-gray-500 hover:text-indigo-700"
      >
        {done ? <CheckCircle className="w-6 h-6 text-green-700" aria-hidden="true" /> : <Circle className="w-6 h-6" aria-hidden="true" />}
      </button>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium ${done ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
          <span className={`mr-2 text-xs font-semibold px-2 py-0.5 rounded-full align-middle ${KIND[s.kind].tone}`}>{KIND[s.kind].label}</span>
          {s.title.replace(/^(Learn|Practise|Revise): /, '')}
          {s.weightage ? <span className="ml-2 text-xs text-gray-600">({s.weightage}% weightage)</span> : null}
        </p>
        {s.detail && <p className="text-xs text-gray-600 mt-1">{s.detail}{s.round > 1 ? ` · round ${s.round}` : ''}</p>}
      </div>
    </li>
  )

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
      {/* Header: today's progress */}
      <div className="bg-gradient-to-r from-indigo-600 to-purple-700 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-lg">
              <Target className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Daily Study Plan</h3>
              <p className="text-white/90 text-xs">
                {hasSyllabus
                  ? `Today's target: ${plan.target} tasks${daysRemaining !== null && daysRemaining > 0 ? `, to cover the syllabus before the exam` : ''}`
                  : 'Your own tasks for today'}
              </p>
            </div>
          </div>
          {hasSyllabus && (
            <div className="bg-white/20 px-3 py-1 rounded-full">
              <span className="text-white text-sm font-semibold tabular-nums">{doneCount}/{goal}</span>
            </div>
          )}
        </div>
        {hasSyllabus && (
          <div className="mt-3 bg-white/20 rounded-full h-2" role="progressbar" aria-label="Today's tasks done" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={doneCount}>
            <div className="bg-white h-2 rounded-full transition-all duration-300" style={{ width: `${goal ? Math.min(100, (doneCount / goal) * 100) : 0}%` }} />
          </div>
        )}
      </div>

      {hasSyllabus && (
        <div className="px-4 py-3 bg-indigo-50 border-b border-gray-100 text-xs text-indigo-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            Syllabus first round: <strong>{plan.doneFirstRound} of {plan.totalFirstRound}</strong> steps done ({roundPct}%)
          </span>
          {data.hasPapers && (
            <Link href={`/exams/${data.exam.slug}#papers`} className="font-medium text-indigo-700 hover:text-indigo-900 underline">
              Previous year papers
            </Link>
          )}
        </div>
      )}

      {/* Which subjects the student is preparing */}
      {subjects.length > 1 && (
        <div className="px-4 pt-4">
          <p className="text-xs font-semibold text-gray-700 mb-2">Your subjects <span className="font-normal text-gray-500">(tap to leave one out)</span></p>
          <div className="flex flex-wrap gap-2">
            {subjects.map((s) => {
              const on = !chosen || chosen.includes(s)
              return (
                <button
                  key={s}
                  onClick={() => toggleSubject(s)}
                  aria-pressed={on}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${on ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-300 text-gray-600 hover:border-indigo-400'}`}
                >
                  {s}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="p-4 space-y-4">
        {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}

        {!hasSyllabus ? (
          <p className="text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-xl p-3">
            We don&apos;t have the {examTitle} syllabus yet, so we can&apos;t plan topics for you. Add your own tasks below and tick them off as you go.
          </p>
        ) : (
          <>
            <ul className="space-y-2" aria-label="Today's tasks">
              {plan.doneToday.map((s) => stepRow(s, true))}
              {plan.todo.map((s) => stepRow(s, false))}
            </ul>

            {targetMet && (
              <div className="rounded-xl border border-green-200 bg-green-50 p-3" aria-live="polite">
                <p className="text-sm font-semibold text-green-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4" aria-hidden="true" /> Today&apos;s target is done. Great work!
                </p>
                <p className="text-xs text-green-800 mt-1">Have more time? Keep going with the next tasks. Tomorrow&apos;s list starts after them.</p>
                {plan.ahead.length > 0 && <ul className="space-y-2 mt-3" aria-label="Next tasks">{plan.ahead.map((s) => stepRow(s, false))}</ul>}
              </div>
            )}
          </>
        )}

        {/* The student's own tasks */}
        <div>
          {ownTasks.length > 0 && (
            <>
              <p className="text-xs font-semibold text-gray-700 mb-2">Your own tasks</p>
              <ul className="space-y-2 mb-3">
                {ownTasks.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 p-3 rounded-xl border bg-white border-gray-200">
                    <button
                      onClick={() => void send({ action: 'custom-toggle', id: c.id })}
                      role="checkbox"
                      aria-checked={c.done}
                      aria-label={`${c.done ? 'Mark not done' : 'Mark done'}: ${c.title}`}
                      className="shrink-0 text-gray-500 hover:text-indigo-700"
                    >
                      {c.done ? <CheckCircle className="w-6 h-6 text-green-700" aria-hidden="true" /> : <Circle className="w-6 h-6" aria-hidden="true" />}
                    </button>
                    <p className={`flex-1 text-sm ${c.done ? 'text-gray-500 line-through' : 'text-gray-900'}`}>
                      {c.title}
                      {c.date !== today && <span className="ml-2 text-xs text-amber-800">from an earlier day</span>}
                    </p>
                    <button onClick={() => void send({ action: 'custom-remove', id: c.id })} aria-label={`Remove: ${c.title}`} className="p-1 text-gray-500 hover:text-red-700">
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {adding ? (
            <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-200">
              <label htmlFor={`new-task-${examId}`} className="sr-only">Task</label>
              <input
                id={`new-task-${examId}`}
                type="text"
                value={newTitle}
                maxLength={200}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addTask()}
                placeholder="e.g. Solve 20 questions on Rotational Motion"
                className="w-full px-3 py-2 rounded-lg border border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                autoFocus
              />
              <div className="flex gap-2 mt-2">
                <button onClick={addTask} className="flex-1 bg-indigo-600 text-white px-3 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700">Add task</button>
                <button onClick={() => { setAdding(false); setNewTitle('') }} className="px-3 py-2 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-200">Cancel</button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setAdding(true)}
              className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-700 text-white px-4 py-3 rounded-xl font-semibold hover:shadow-lg transition-shadow"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Add your own task
            </button>
          )}
        </div>
      </div>

      {hasSyllabus && (
        <div className="px-4 py-3 bg-gray-50 border-t border-gray-100 text-xs text-gray-600">
          {data.syllabusOfficial
            ? 'Topics come from the official syllabus.'
            : 'Topics come from our syllabus list, which is not yet fully checked against the official syllabus.'}{' '}
          <Link href={`/exams/${data.exam.slug}`} className="text-indigo-700 hover:text-indigo-900 underline">See the exam page</Link>
        </div>
      )}
    </div>
  )
}
