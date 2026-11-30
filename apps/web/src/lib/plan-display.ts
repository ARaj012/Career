import type { PlanFeatures } from '@/lib/plans'

/**
 * How each plan feature is described on the Pricing page. Values come from
 * subscription_plans.features, the same rules the site enforces, so Pricing can't drift from reality.
 * A row's value is true/false (included or not) or a short text such as "50 a day".
 */
export type PlanRow = { label: string; value: (f: PlanFeatures) => string | boolean; everyone?: boolean }

const amount = (v: unknown, unit: string) => (typeof v === 'number' ? `${v} ${unit}` : 'Unlimited')
const upTo = (v: unknown) => (typeof v === 'number' ? `Up to ${v}` : 'Unlimited')

const EVENT_SHORT: Record<string, string> = {
  registration_start: 'registration opening',
  registration_end: 'registration closing',
  exam_date: 'exam day',
  result: 'result',
}

function reminders(f: PlanFeatures): string {
  const events = f.reminder_events ?? []
  const what = events.length >= 4 ? 'All exam dates' : events.map((e) => EVENT_SHORT[e] ?? e).join(' + ')
  const days = [...(f.reminder_days ?? [])].sort((a, b) => b - a)
  const when = days.length >= 5 ? 'full countdown (60 days to the day)' : `${days.map((d) => (d === 0 ? 'on the day' : `${d}`)).join(' and ')} day${days.length === 1 && days[0] === 1 ? '' : 's'} before`
  const how = f.reminder_email ? 'email + in-app' : 'in-app'
  return `${what.charAt(0).toUpperCase()}${what.slice(1)}, ${when}, ${how}`
}

export const PLAN_ROWS: PlanRow[] = [
  { label: 'Careers, colleges, exams and scholarships', value: () => true, everyone: true },
  { label: 'Cutoffs, placements and fees vs placements', value: () => true, everyone: true },
  { label: 'Compare colleges and careers', value: () => true, everyone: true },
  { label: 'Scholarship matcher', value: () => true, everyone: true },
  { label: 'Previous year papers', value: () => true, everyone: true },
  { label: 'AI chat assistant', value: (f) => amount(f.ai_chat_messages, 'messages a day') },
  { label: 'AI career advice', value: (f) => amount(f.ai_advice, 'a month') },
  { label: 'Saved careers and colleges', value: (f) => upTo(f.saved_items) },
  { label: 'Exams you can track', value: (f) => upTo(f.tracked_exams) },
  { label: 'Exam reminders', value: reminders },
  { label: 'Choose reminders for each exam', value: (f) => f.reminder_choice === true },
  { label: 'Study roadmap for your exams', value: (f) => f.study_roadmap === true },
  { label: 'Daily study planner', value: (f) => f.daily_planner === true },
  { label: 'Past career matches', value: (f) => f.recommendation_history === true },
  { label: 'Priority email support', value: (f) => f.priority_support === true },
]
