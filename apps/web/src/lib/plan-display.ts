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
  admit_card: 'admit card',
  exam_date: 'exam day',
  answer_key: 'answer key',
  result: 'result',
}

function reminders(f: PlanFeatures): string {
  const events = f.reminder_events ?? []
  const what = events.length >= 4 ? (events.includes('admit_card') ? 'All exam dates, incl. admit card and answer key' : 'All exam dates') : events.map((e) => EVENT_SHORT[e] ?? e).join(' + ')
  const days = [...(f.reminder_days ?? [])].sort((a, b) => b - a)
  const when = days.length >= 5 ? 'full countdown (60 days to the day)' : `${days.map((d) => (d === 0 ? 'on the day' : `${d}`)).join(' and ')} day${days.length === 1 && days[0] === 1 ? '' : 's'} before`
  const how = f.reminder_email ? 'email, phone + in-app' : 'phone + in-app'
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

/** Questions on the Pricing page; also sent to Google as FAQ structured data (see app/pricing/layout.tsx) */
export const PRICING_FAQS = [
  {
    q: "Can I change my plan later?",
    a: "Yes. You can upgrade at any time, and the new plan starts straight away for a full month or year from that day. To move to a lower plan, cancel on the Subscription page: you keep your current plan until the end of the period you paid for, then you can choose another."
  },
  {
    q: "How do I pay?",
    a: "Payments go through Razorpay: cards, UPI and net banking. While Snova is being tested, payments run in test mode and no money is taken."
  },
  {
    q: "Is there a free trial?",
    a: "The Free plan is free for as long as you like, so you can try Snova before paying. Paid plans don't have a separate trial, but if you change your mind within 7 days of paying, you get a full refund (see the Refund policy)."
  },
  {
    q: "Can I cancel my subscription?",
    a: "Yes, any time, on the Subscription page. You keep your plan until the end of the period you paid for, then your account moves to Free. Nothing you saved is deleted."
  }
]
