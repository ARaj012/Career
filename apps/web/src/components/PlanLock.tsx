'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Lock } from 'lucide-react'
import type { Plan, PlanFeatures } from '@/lib/plans'

/** The signed-in student's plan (null while loading or when signed out) */
export function usePlan(): Plan | null {
  const [plan, setPlan] = useState<Plan | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch('/api/plan')
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => { if (!cancelled && p?.planId) setPlan(p) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  return plan
}

/**
 * Shows children when the plan includes `feature`, otherwise a short upgrade card.
 * Nothing is shown while the plan is loading, so locked content never flashes.
 */
export default function PlanLock({ feature, title, description, needs, plan, children }: {
  feature: keyof PlanFeatures
  title: string
  description: string
  needs: 'Premium' | 'Pro'
  plan: Plan | null
  children: React.ReactNode
}) {
  if (!plan) return null
  if (plan.features[feature] === true) return <>{children}</>
  return (
    <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/50 p-5">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-lg bg-white border border-indigo-100 flex items-center justify-center shrink-0">
          <Lock className="w-4 h-4 text-indigo-600" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-gray-900">{title}</p>
          <p className="text-sm text-gray-600 mt-0.5">{description}</p>
          <Link href="/pricing" className="inline-flex mt-3 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg px-4 py-2 transition-colors">
            {needs === 'Pro' ? 'Get Pro' : 'Upgrade to Premium'}
          </Link>
        </div>
      </div>
    </div>
  )
}
