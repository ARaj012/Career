/**
 * Daily study planner: turns an exam's syllabus (exam_syllabus) into an endless, ordered
 * list of study steps, and picks today's share of it.
 *
 * Round 1 goes through every topic: learn it, then practise it, with a revision of the
 * last few topics every 4 topics and a mixed test every 8. Round 2 onwards revises each
 * topic with timed practice and adds a full mock test every 5 topics, and repeats until the
 * exam. So a student who finishes early always gets the next tasks.
 *
 * No AI: the order comes from the syllabus itself (its own order, subjects taken in turn).
 */

export type SyllabusTopic = { id: string; subject: string; topic: string; weightage: number | null; sort_order: number | null }

export type StepKind = 'learn' | 'practice' | 'review' | 'test' | 'revise' | 'mock'
export type Step = { key: string; kind: StepKind; title: string; detail: string | null; subject: string | null; weightage: number | null; round: number }

export type CustomTask = { id: string; title: string; date: string; done: boolean }
export type PlanState = { subjects: string[] | null; done: Record<string, string>; custom: CustomTask[] }

export const EMPTY_STATE: PlanState = { subjects: null, done: {}, custom: [] }

/** Today's date in India (YYYY-MM-DD), so the day turns over at Indian midnight */
export const todayIST = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)

/** Topics of the chosen subjects, subjects taken in turn (Physics, Chemistry, Maths, Physics, …) */
export function orderTopics(topics: SyllabusTopic[], subjects: string[] | null): SyllabusTopic[] {
  const chosen = topics.filter((t) => !subjects || subjects.length === 0 || subjects.includes(t.subject))
  const bySubject = new Map<string, SyllabusTopic[]>()
  for (const t of [...chosen].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    if (!bySubject.has(t.subject)) bySubject.set(t.subject, [])
    bySubject.get(t.subject)!.push(t)
  }
  const lists = [...bySubject.values()]
  const out: SyllabusTopic[] = []
  for (let i = 0; out.length < chosen.length; i++) {
    for (const list of lists) if (list[i]) out.push(list[i])
  }
  return out
}

const short = (t: SyllabusTopic) => t.topic.replace(/\s+/g, ' ').trim()

/** Round 1: learn and practise every topic, with regular reviews and mixed tests */
function firstRound(topics: SyllabusTopic[]): Step[] {
  const steps: Step[] = []
  topics.forEach((t, i) => {
    const base = { subject: t.subject, weightage: t.weightage, round: 1 }
    steps.push({ ...base, key: `r1:learn:${t.id}`, kind: 'learn', title: `Learn: ${short(t)}`, detail: `${t.subject} · read the theory and make short notes` })
    steps.push({ ...base, key: `r1:practice:${t.id}`, kind: 'practice', title: `Practise: ${short(t)}`, detail: `${t.subject} · solve questions, including previous-year ones` })
    const n = i + 1
    if (n % 4 === 0) {
      const last = topics.slice(n - 4, n).map(short)
      steps.push({ key: `r1:review:${n}`, kind: 'review', title: 'Revise the last 4 topics', detail: last.join(', '), subject: null, weightage: null, round: 1 })
    }
    if (n % 8 === 0) {
      steps.push({ key: `r1:test:${n}`, kind: 'test', title: 'Mixed test on everything so far', detail: 'Timed, then check every mistake', subject: null, weightage: null, round: 1 })
    }
  })
  return steps
}

/** Round 2 and later: revise each topic with timed practice, and a full mock every 5 topics */
function laterRound(topics: SyllabusTopic[], round: number): Step[] {
  const steps: Step[] = []
  topics.forEach((t, i) => {
    steps.push({ key: `r${round}:revise:${t.id}`, kind: 'revise', title: `Revise: ${short(t)}`, detail: `${t.subject} · notes, formulas and timed questions`, subject: t.subject, weightage: t.weightage, round })
    if ((i + 1) % 5 === 0 || i === topics.length - 1) {
      steps.push({ key: `r${round}:mock:${i + 1}`, kind: 'mock', title: 'Full mock test', detail: 'Exam conditions, then analyse the paper', subject: null, weightage: null, round })
    }
  })
  return steps
}

/** The steps not done yet, in order, as many as asked for (rounds repeat until there are enough) */
export function nextSteps(topics: SyllabusTopic[], done: Record<string, string>, count: number, maxRounds = 20): Step[] {
  const out: Step[] = []
  if (!topics.length || count <= 0) return out
  for (let round = 1; round <= maxRounds && out.length < count; round++) {
    for (const s of round === 1 ? firstRound(topics) : laterRound(topics, round)) {
      if (!done[s.key]) out.push(s)
      if (out.length >= count) break
    }
  }
  return out
}

/** Every step key in the plan, for looking up the title of a step done earlier */
export function stepByKey(topics: SyllabusTopic[], key: string): Step | null {
  const round = Number(/^r(\d+):/.exec(key)?.[1] ?? 0)
  if (!round) return null
  return (round === 1 ? firstRound(topics) : laterRound(topics, round)).find((s) => s.key === key) ?? null
}

/**
 * How many steps a day: what is left of round 1 spread over the days to the exam,
 * at least 3 and at most 8. After round 1, or with no exam date, 4 a day.
 */
export function dailyTarget(topics: SyllabusTopic[], done: Record<string, string>, daysLeft: number | null): number {
  const left = firstRound(topics).filter((s) => !done[s.key]).length
  if (!left || daysLeft === null || daysLeft <= 0) return 4
  return Math.min(8, Math.max(3, Math.ceil(left / daysLeft)))
}

export type Today = {
  target: number
  /** Steps ticked today, in the order they were done */
  doneToday: Step[]
  /** Today's remaining steps (what is left of the target) */
  todo: Step[]
  /** The next steps, shown once today's target is reached, so a student who is ahead keeps going */
  ahead: Step[]
  totalFirstRound: number
  doneFirstRound: number
}

export function planToday(topics: SyllabusTopic[], state: PlanState, today: string, daysLeft: number | null): Today {
  const chosen = orderTopics(topics, state.subjects)
  // The target is set from where the student stood at the start of the day
  const before = Object.fromEntries(Object.entries(state.done).filter(([, d]) => d < today))
  const target = dailyTarget(chosen, before, daysLeft)
  const doneToday = Object.entries(state.done)
    .filter(([, d]) => d === today)
    .map(([key]) => stepByKey(chosen, key))
    .filter((s): s is Step => !!s)
  const remaining = Math.max(0, target - doneToday.length)
  const upcoming = nextSteps(chosen, state.done, remaining + 3)
  const r1 = firstRound(chosen)
  return {
    target,
    doneToday,
    todo: upcoming.slice(0, remaining),
    ahead: remaining === 0 ? upcoming.slice(0, 3) : [],
    totalFirstRound: r1.length,
    doneFirstRound: r1.filter((s) => state.done[s.key]).length,
  }
}

/** Keeps the saved state small and well-formed, whatever the browser sends */
export function cleanState(raw: unknown): PlanState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const date = /^\d{4}-\d{2}-\d{2}$/
  const done: Record<string, string> = {}
  if (r.done && typeof r.done === 'object') {
    for (const [k, v] of Object.entries(r.done as Record<string, unknown>).slice(0, 5000)) {
      if (/^r\d+:[a-z]+:[\w-]{1,64}$/.test(k) && typeof v === 'string' && date.test(v)) done[k] = v
    }
  }
  const custom: CustomTask[] = Array.isArray(r.custom)
    ? (r.custom as Record<string, unknown>[])
        .filter((c) => c && typeof c.title === 'string' && typeof c.id === 'string' && typeof c.date === 'string' && date.test(c.date))
        .slice(-200)
        .map((c) => ({ id: String(c.id).slice(0, 40), title: String(c.title).trim().slice(0, 200), date: String(c.date), done: c.done === true }))
        .filter((c) => c.title)
    : []
  const subjects = Array.isArray(r.subjects) ? (r.subjects as unknown[]).filter((s): s is string => typeof s === 'string').slice(0, 50).map((s) => s.slice(0, 120)) : null
  return { subjects: subjects && subjects.length ? subjects : null, done, custom }
}
