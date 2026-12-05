import type { Metadata } from 'next'
import Link from 'next/link'
import LegalPage, { Contact, type LegalSection } from '@/components/legal/LegalPage'
import { BRAND_NAME } from '@/lib/brand'

export const metadata: Metadata = {
  title: `Refund and Cancellation Policy | ${BRAND_NAME}`,
  description: `How ${BRAND_NAME}'s paid plans are charged, how to cancel, and when you get your money back.`,
  alternates: { canonical: '/refund' },
}

/** Days after paying in which a student can ask for a full refund */
const REFUND_DAYS = 7

const sections: LegalSection[] = [
  {
    id: 'how-plans-work',
    label: 'How plans are charged',
    title: 'How paid plans are charged',
    body: (
      <ul>
        <li>Premium and Pro are paid <strong>once</strong>, for one month or one year, at the price shown on the <Link href="/pricing">Pricing</Link> page before you pay.</li>
        <li><strong>Plans never renew on their own.</strong> We do not save your card or UPI details and never charge you again without you paying again yourself.</li>
        <li>Payments are handled by Razorpay. Card, UPI and bank details go straight to Razorpay; we never see them.</li>
        <li>The Free plan is free for as long as you like.</li>
      </ul>
    ),
  },
  {
    id: 'cancel',
    label: 'Cancelling',
    title: 'Cancelling',
    body: (
      <>
        <p>You can cancel any time on the <Link href="/subscription">Subscription</Link> page. Because nothing renews automatically, cancelling simply means your plan ends at the end of the period you paid for. Until then you keep everything in your plan.</p>
        <p>When a paid plan ends, your account moves to Free. Nothing you saved is deleted, though Free limits apply again.</p>
      </>
    ),
  },
  {
    id: 'refunds',
    label: 'Refunds',
    title: 'When you get your money back',
    body: (
      <ul>
        <li><strong>Within {REFUND_DAYS} days of paying:</strong> if you change your mind, ask for a full refund within {REFUND_DAYS} days of the payment and we will refund the whole amount. Your account then moves to Free.</li>
        <li><strong>Charged twice, or charged but the plan did not start:</strong> always refunded in full, whenever you tell us.</li>
        <li><strong>After {REFUND_DAYS} days:</strong> we don&apos;t refund the rest of the period, but your plan keeps working until it ends.</li>
        <li><strong>Upgrading:</strong> the new plan starts straight away for a full month or year from that day. The earlier payment is not refunded in part.</li>
      </ul>
    ),
  },
  {
    id: 'how-to-ask',
    label: 'How to ask',
    title: 'How to ask for a refund',
    body: (
      <>
        <p>Write to <Contact /> from the email you sign in with. Include the payment ID from your Razorpay receipt (it starts with &ldquo;pay_&rdquo;), or the date and amount.</p>
        <p>We reply within 2 working days. An approved refund goes back to the card, UPI or bank account you paid with, and usually reaches you within 5 to 7 working days, depending on your bank.</p>
      </>
    ),
  },
  {
    id: 'test-mode',
    label: 'Test mode',
    title: 'While payments are in test mode',
    body: (
      <p>While {BRAND_NAME} is being tested, payments run in Razorpay&apos;s test mode and no real money is taken, so there is nothing to refund. This page applies once real payments start.</p>
    ),
  },
]

export default function RefundPage() {
  return (
    <LegalPage
      title="Refund and Cancellation Policy"
      updated="5 December 2026"
      intro={<p>This page explains, in plain words, how {BRAND_NAME}&apos;s paid plans are charged, how to cancel, and when you get your money back. It is part of our <Link href="/terms">Terms of Use</Link>.</p>}
      sections={sections}
      other={{ href: '/terms', label: 'Terms of Use' }}
    />
  )
}
