import type { Metadata } from 'next'
import { PRICING_FAQS } from '@/lib/plan-display'
import { JsonLd, faqPage } from '@/lib/structured-data'

export const metadata: Metadata = {
  title: 'Pricing | Snova',
  description: 'Snova plans for students.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd data={faqPage(PRICING_FAQS.map((f) => ({ question: f.q, answer: f.a })))} />
      {children}
    </>
  )
}
