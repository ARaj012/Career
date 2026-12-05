import { describe, expect, it } from 'vitest'
import { alertKey, alertLine, dueAlerts, planReminders, pushDigest, renderDigest, todayIST, type ScheduleIn } from './exam-alerts'

const sched = (over: Partial<ScheduleIn> = {}): ScheduleIn => ({
  exam_id: 'e1', year: 2027, session: 'Default', registration_start: null, registration_end: '2026-11-24',
  exam_date_start: '2027-01-21', result_date: null, data_status: 'verified', ...over,
})

describe('dueAlerts', () => {
  it('fires at the countdown steps and on the day', () => {
    // The exam is 61 days away: past the furthest (60-day) step, so only registration fires
    expect(dueAlerts([sched()], null, '2026-11-21', new Set())).toEqual([
      expect.objectContaining({ event: 'registration_end', daysLeft: 3, threshold: 3, tentative: false }),
    ])
    expect(dueAlerts([sched()], null, '2026-11-24', new Set())[0]).toMatchObject({ daysLeft: 0, threshold: 0 })
  })

  it('sends each step once, and a missed step late', () => {
    const reg = (today: string, sent: Set<string>) => dueAlerts([sched()], null, today, sent).filter((a) => a.event === 'registration_end')
    const sent = new Set(reg('2026-11-21', new Set()).map(alertKey))
    expect(reg('2026-11-22', sent)).toHaveLength(0) // 2 days left: still the 3-day step
    expect(reg('2026-11-23', sent)[0]).toMatchObject({ threshold: 1 })
  })

  it('respects the student’s settings', () => {
    const pref = {
      notify_registration_start: true, notify_registration_end: false, notify_exam_date: true, notify_result: true,
      countdown_reminders: false, countdown_days: null, is_tracking_enabled: true,
    }
    expect(dueAlerts([sched()], pref, '2026-11-24', new Set())).toHaveLength(0)
    expect(dueAlerts([sched()], { ...pref, is_tracking_enabled: false }, '2027-01-21', new Set())).toHaveLength(0)
    expect(dueAlerts([sched()], pref, '2027-01-21', new Set())[0]).toMatchObject({ event: 'exam_date', daysLeft: 0 })
  })

  it('ignores past dates', () => {
    expect(dueAlerts([sched()], null, '2027-02-01', new Set())).toHaveLength(0)
  })
})

describe('reminders by plan', () => {
  const free = planReminders({ reminder_events: ['exam_date'], reminder_days: [1], reminder_email: false, reminder_choice: false })
  const premium = planReminders({ reminder_events: ['registration_end', 'exam_date'], reminder_days: [7, 1], reminder_email: true, reminder_choice: false })
  const pro = planReminders({ reminder_events: ['registration_start', 'registration_end', 'exam_date', 'result'], reminder_days: [60, 30, 15, 7, 3, 1, 0], reminder_email: true, reminder_choice: true })
  const all = sched({ registration_start: '2026-11-10', result_date: '2027-02-20' })
  const events = (plan: ReturnType<typeof planReminders>, today: string) => dueAlerts([all], null, today, new Set(), plan).map((a) => `${a.event}@${a.threshold}`)

  it('Free: exam day only, the day before, no email', () => {
    expect(free.email).toBe(false)
    expect(events(free, '2026-11-23')).toEqual([]) // registration closes tomorrow: not on Free
    expect(events(free, '2027-01-14')).toEqual([]) // exam in 7 days: too early for Free
    expect(events(free, '2027-01-20')).toEqual(['exam_date@1'])
  })

  it('Premium: registration closing and exam day, 7 and 1 days before, by email', () => {
    expect(premium.email).toBe(true)
    expect(events(premium, '2026-11-17')).toEqual(['registration_end@7'])
    expect(events(premium, '2026-11-20')).toEqual(['registration_end@7']) // 4 days left: still the 7-day step (sent once in practice)
    expect(events(premium, '2027-01-20')).toEqual(['exam_date@1'])
    expect(events(premium, '2027-02-19')).toEqual([]) // results: Pro only
  })

  it('Pro: every date on the full countdown, and the student can choose', () => {
    expect(events(pro, '2027-02-19')).toEqual(['result@1'])
    expect(events(pro, '2026-12-22')).toEqual(['exam_date@30', 'result@60']) // result is exactly 60 days away
    expect(events(pro, '2027-01-21')).toEqual(['exam_date@0', 'result@30']) // result is exactly 30 days later
    const onlyExam = {
      notify_registration_start: false, notify_registration_end: false, notify_exam_date: true, notify_result: false,
      countdown_reminders: true, countdown_days: [3], is_tracking_enabled: true,
    }
    expect(dueAlerts([all], onlyExam, '2027-01-18', new Set(), pro).map((a) => a.event)).toEqual(['exam_date'])
  })

  it('Free and Premium ignore per-exam settings (choosing is a Pro feature)', () => {
    const turnedOff = {
      notify_registration_start: false, notify_registration_end: false, notify_exam_date: false, notify_result: false,
      countdown_reminders: false, countdown_days: null, is_tracking_enabled: true,
    }
    expect(dueAlerts([all], turnedOff, '2027-01-20', new Set(), free).map((a) => a.event)).toEqual(['exam_date'])
  })

  it('Pro: admit card and answer key, only the day before and on the day', () => {
    const pro6 = planReminders({ reminder_events: ['registration_start', 'registration_end', 'admit_card', 'exam_date', 'answer_key', 'result'], reminder_days: [60, 30, 15, 7, 3, 1, 0], reminder_email: true, reminder_choice: true })
    const withKeys = sched({ admit_card_date: '2027-01-10', answer_key_date: '2027-01-28' })
    const ev = (plan: ReturnType<typeof planReminders>, today: string) => dueAlerts([withKeys], null, today, new Set(), plan).filter((a) => a.event === 'admit_card' || a.event === 'answer_key').map((a) => `${a.event}@${a.threshold}`)
    expect(ev(pro6, '2027-01-03')).toEqual([]) // admit card in 7 days: no long countdown
    expect(ev(pro6, '2027-01-09')).toEqual(['admit_card@1'])
    expect(ev(pro6, '2027-01-10')).toEqual(['admit_card@0'])
    expect(ev(pro6, '2027-01-28')).toEqual(['answer_key@0'])
    expect(ev(premium, '2027-01-09')).toEqual([]) // not on Premium
    const a = dueAlerts([withKeys], null, '2027-01-09', new Set(), pro6).find((x) => x.event === 'admit_card')!
    expect(alertLine(a)).toBe('Admit cards release tomorrow — 10 January 2027')
    // A student who turned admit card reminders off for this exam
    const off = { notify_registration_start: true, notify_registration_end: true, notify_exam_date: true, notify_result: true, notify_admit_card: false, notify_answer_key: true, countdown_reminders: true, countdown_days: [1], is_tracking_enabled: true }
    expect(dueAlerts([withKeys], off, '2027-01-09', new Set(), pro6).map((x) => x.event)).not.toContain('admit_card')
  })
})

describe('messages', () => {
  it('says what happens and when, and flags unconfirmed dates', () => {
    const [a] = dueAlerts([sched({ data_status: 'tentative' })], null, '2026-11-21', new Set())
    expect(alertLine(a)).toBe('Registration closes in 3 days — 24 November 2026 (expected date — not yet confirmed by the board)')
    expect(alertLine({ ...a, event: 'exam_date', daysLeft: 1, tentative: false })).toBe('Exam is tomorrow — 24 November 2026')
  })

  it('builds a digest with an unsubscribe link and escaped names', () => {
    const [a] = dueAlerts([sched()], null, '2026-11-21', new Set())
    const d = renderDigest({
      name: 'Asha Kumari', appUrl: 'https://x.in', unsubscribeUrl: 'https://x.in/alerts/unsubscribe?token=t',
      items: [{ ...a, examName: 'JEE <Main>', examUrl: 'https://x.in/exams/jee-main' }],
    })
    expect(d.subject).toBe('JEE <Main>: Registration closes in 3 days')
    expect(d.html).toContain('JEE &lt;Main&gt;')
    expect(d.html).toContain('alerts/unsubscribe?token=t')
    expect(d.text).toContain('Hi Asha,')
  })

  it('builds one phone notification: a single reminder as it is, several as a list', () => {
    const [a] = dueAlerts([sched()], null, '2026-11-21', new Set())
    const path = (id: string) => `/exams/${id}`
    const one = pushDigest([{ ...a, examName: 'JEE Main', examUrl: '' }], path)
    expect(one).toEqual({ title: 'JEE Main', body: 'Registration closes in 3 days', url: `/exams/${a.examId}`, tag: `exam-${a.examId}` })

    const many = pushDigest([
      { ...a, examName: 'JEE Main', examUrl: '' },
      { ...a, examId: 'e2', event: 'exam_date', daysLeft: 1, tentative: true, examName: 'NEET', examUrl: '' },
    ], path)
    expect(many.title).toBe('2 exam dates coming up')
    expect(many.body).toBe('NEET: exam is tomorrow (date not yet confirmed)\nJEE Main: registration closes in 3 days')
    expect(many.url).toBe('/my-exams')
  })

  it('uses the Indian date', () => {
    expect(todayIST(new Date('2026-11-20T20:00:00Z'))).toBe('2026-11-21')
  })
})
