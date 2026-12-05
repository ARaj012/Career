import { describe, expect, it } from 'vitest'
import { cleanState, dailyTarget, nextSteps, orderTopics, planToday, todayIST, type PlanState, type SyllabusTopic } from './study-plan'

const t = (id: string, subject: string, sort: number): SyllabusTopic => ({ id, subject, topic: `Topic ${id}`, weightage: null, sort_order: sort })
const topics = [t('p1', 'Physics', 0), t('p2', 'Physics', 1), t('c1', 'Chemistry', 2), t('c2', 'Chemistry', 3), t('m1', 'Maths', 4), t('m2', 'Maths', 5), t('m3', 'Maths', 6), t('p3', 'Physics', 7)]
const state = (done: Record<string, string> = {}, subjects: string[] | null = null): PlanState => ({ subjects, done, custom: [] })

describe('study plan', () => {
  it('takes subjects in turn and can leave subjects out', () => {
    expect(orderTopics(topics, null).map((x) => x.id)).toEqual(['p1', 'c1', 'm1', 'p2', 'c2', 'm2', 'p3', 'm3'])
    expect(orderTopics(topics, ['Maths']).map((x) => x.id)).toEqual(['m1', 'm2', 'm3'])
  })

  it('learns, then practises, with a review every 4 topics and a test every 8', () => {
    const steps = nextSteps(orderTopics(topics, null), {}, 30).map((s) => s.key)
    expect(steps.slice(0, 4)).toEqual(['r1:learn:p1', 'r1:practice:p1', 'r1:learn:c1', 'r1:practice:c1'])
    expect(steps[8]).toBe('r1:review:4')
    expect(steps).toContain('r1:test:8')
    // Round 1 has 8×2 + 2 reviews + 1 test = 19 steps; then round 2 starts
    expect(steps[19]).toBe('r2:revise:p1')
  })

  it('never runs out of tasks', () => {
    const ordered = orderTopics(topics, null)
    const all = nextSteps(ordered, {}, 200)
    const done = Object.fromEntries(all.slice(0, 150).map((s) => [s.key, '2026-12-01']))
    expect(nextSteps(ordered, done, 5)).toHaveLength(5)
  })

  it('spreads round 1 over the days left, 3 to 8 a day', () => {
    const ordered = orderTopics(topics, null)
    expect(dailyTarget(ordered, {}, 2)).toBe(8) // 19 steps in 2 days: capped at 8
    expect(dailyTarget(ordered, {}, 5)).toBe(4) // 19 / 5 → 4
    expect(dailyTarget(ordered, {}, 100)).toBe(3) // plenty of time: at least 3
    expect(dailyTarget(ordered, {}, null)).toBe(4) // no exam date
  })

  it("shows today's tasks, moves on as they are ticked, and offers more once the target is met", () => {
    const today = '2026-12-03'
    const fresh = planToday(topics, state(), today, 5)
    expect(fresh.target).toBe(4)
    expect(fresh.todo.map((s) => s.key)).toEqual(['r1:learn:p1', 'r1:practice:p1', 'r1:learn:c1', 'r1:practice:c1'])
    expect(fresh.ahead).toEqual([])

    const twoDone = planToday(topics, state({ 'r1:learn:p1': today, 'r1:practice:p1': today }), today, 5)
    expect(twoDone.doneToday.map((s) => s.key)).toEqual(['r1:learn:p1', 'r1:practice:p1'])
    expect(twoDone.todo.map((s) => s.key)).toEqual(['r1:learn:c1', 'r1:practice:c1'])

    const allDone = planToday(topics, state(Object.fromEntries(fresh.todo.map((s) => [s.key, today]))), today, 5)
    expect(allDone.todo).toEqual([])
    expect(allDone.ahead.map((s) => s.key)).toEqual(['r1:learn:m1', 'r1:practice:m1', 'r1:learn:p2'])
  })

  it('starts a new list the next day, after what was done', () => {
    const yesterday = Object.fromEntries(['r1:learn:p1', 'r1:practice:p1', 'r1:learn:c1', 'r1:practice:c1'].map((k) => [k, '2026-12-03']))
    const next = planToday(topics, state(yesterday), '2026-12-04', 4)
    expect(next.doneToday).toEqual([])
    expect(next.todo[0].key).toBe('r1:learn:m1')
    expect(next.doneFirstRound).toBe(4)
  })

  it('cleans what the browser sends', () => {
    const s = cleanState({ done: { 'r1:learn:abc': '2026-12-03', 'bad key': '2026-12-03', 'r1:learn:x': 'yesterday' }, custom: [{ id: '1', title: '  Read notes ', date: '2026-12-03', done: true }, { title: 'no id' }], subjects: [] })
    expect(s).toEqual({ subjects: null, done: { 'r1:learn:abc': '2026-12-03' }, custom: [{ id: '1', title: 'Read notes', date: '2026-12-03', done: true }] })
  })

  it('turns the day over at Indian midnight', () => {
    expect(todayIST(new Date('2026-12-03T19:00:00Z'))).toBe('2026-12-04')
  })
})
