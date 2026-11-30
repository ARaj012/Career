'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { Check, X, Sparkles, Crown, Zap, Star, ArrowRight, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { PLAN_ROWS } from '@/lib/plan-display'
import type { PlanFeatures } from '@/lib/plans'

interface Plan {
  id: string
  name: string
  description: string
  price_monthly: number
  price_yearly: number
  currency: string
  features: Record<string, any>
  display_order: number
}

export default function PricingPage() {
  const [plans, setPlans] = useState<Plan[]>([])
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly')
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [currentPlan, setCurrentPlan] = useState<string | null>(null)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    async function loadData() {
      // Load subscription plans
      const { data: plansData, error: plansError } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('display_order')
      
      if (plansError) {
        console.error('Failed to load plans:', plansError)
        // Set default plans if database doesn't have them
        setPlans([
          {
            id: 'free',
            name: 'Free',
            description: 'Basic features to get started',
            price_monthly: 0,
            price_yearly: 0,
            currency: 'INR',
            features: { ai_chat_messages: 10, ai_chat_period: 'day', ai_advice: 3, ai_advice_period: 'month', saved_items: 10, tracked_exams: 2, reminder_events: ['exam_date'], reminder_days: [1], reminder_email: false, reminder_choice: false, study_roadmap: false, daily_planner: false, recommendation_history: false, priority_support: false },
            display_order: 1,
          },
          {
            id: 'premium',
            name: 'Premium',
            description: 'For serious students',
            price_monthly: 499,
            price_yearly: 3588,
            currency: 'INR',
            features: { ai_chat_messages: 50, ai_chat_period: 'day', ai_advice: 20, ai_advice_period: 'month', saved_items: 'unlimited', tracked_exams: 10, reminder_events: ['registration_end', 'exam_date'], reminder_days: [7, 1], reminder_email: true, reminder_choice: false, study_roadmap: true, daily_planner: false, recommendation_history: true, priority_support: false },
            display_order: 2,
          },
          {
            id: 'pro',
            name: 'Pro',
            description: 'For career-focused students',
            price_monthly: 899,
            price_yearly: 7788,
            currency: 'INR',
            features: { ai_chat_messages: 'unlimited', ai_chat_period: 'day', ai_advice: 'unlimited', ai_advice_period: 'month', saved_items: 'unlimited', tracked_exams: 'unlimited', reminder_events: ['registration_start', 'registration_end', 'exam_date', 'result'], reminder_days: [60, 30, 15, 7, 3, 1, 0], reminder_email: true, reminder_choice: true, study_roadmap: true, daily_planner: true, recommendation_history: true, priority_support: true },
            display_order: 3,
          },
        ])
      } else {
        setPlans(plansData || [])
      }

      // Load user data
      const { data: { user } } = await supabase.auth.getUser()
      setUser(user)

      if (user) {
        // Load user's current subscription
        const { data: subData, error: subError } = await supabase
          .from('user_subscriptions')
          .select('plan_id')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .single()

        if (subError && subError.code !== 'PGRST116') {
          console.error('Subscription load error:', subError)
        } else if (subError && subError.code === 'PGRST116') {
          // No subscription found - this is expected for new users
          console.log('No existing subscription found for user')
        }

        setCurrentPlan(subData?.plan_id || 'free')
      }

      setLoading(false)
    }
    loadData()
  }, [supabase, router])

  const getIcon = (planId: string) => {
    switch (planId) {
      case 'free': return Sparkles
      case 'premium': return Crown
      case 'pro': return Star
      default: return Sparkles
    }
  }

  const getIconColor = (planId: string) => {
    switch (planId) {
      case 'free': return 'text-gray-600 bg-gray-100'
      case 'premium': return 'text-indigo-600 bg-indigo-100'
      case 'pro': return 'text-amber-700 bg-amber-100'
      default: return 'text-gray-600 bg-gray-100'
    }
  }

  const getButtonColor = (planId: string) => {
    switch (planId) {
      case 'free': return 'bg-gray-100 text-gray-700 hover:bg-gray-200'
      case 'premium': return 'bg-indigo-600 text-white hover:bg-indigo-700'
      case 'pro': return 'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:from-amber-600 hover:to-orange-600'
      default: return 'bg-gray-100 text-gray-700 hover:bg-gray-200'
    }
  }

  const handleSubscribe = async (planId: string) => {
    if (!user) {
      window.location.href = '/login'
      return
    }

    if (planId === 'free') {
      // Downgrade to free
      const { error } = await supabase
        .from('user_subscriptions')
        .update({
          plan_id: 'free',
          status: 'active',
          cancel_at_period_end: true
        })
        .eq('user_id', user.id)

      if (!error) {
        setCurrentPlan('free')
        alert('Successfully downgraded to Free plan')
        // Refresh the page to update subscription status
        router.refresh()
      } else {
        alert('Failed to update subscription. Please try again.')
      }
      return
    }

    // Create payment order
    try {
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId,
          billingCycle
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        if (data.error === 'Authentication required') {
          alert('Please log in to subscribe to a plan.')
          window.location.href = '/login'
          return
        }
        alert(data.error || 'Failed to create payment order. Please try again.')
        return
      }

      // Check if using mock mode
      if (data.keyId === 'rzp_mock_test_key') {
        // Mock mode - simulate payment flow
        console.log('🧪 MOCK MODE: Simulating payment flow')

        // Simulate payment confirmation
        const confirmed = confirm(
          `🧪 MOCK PAYMENT MODE\n\n` +
          `You are about to subscribe to ${plans.find(p => p.id === planId)?.name} Plan (${billingCycle})\n` +
          `Amount: ₹${data.amount / 100}\n\n` +
          `This is a test - no real payment will be processed.\n\n` +
          `Click OK to simulate successful payment.`
        )

        if (confirmed) {
          // Simulate payment verification with plan info
          const verifyRes = await fetch('/api/payments/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              razorpayOrderId: data.orderId,
              razorpayPaymentId: `pay_mock_${Date.now()}`,
              razorpaySignature: 'mock_signature',
              planId: planId, // Pass planId directly
              billingCycle: billingCycle // Pass billingCycle directly
            }),
          })

          const verifyData = await verifyRes.json()

          console.log('🧪 Verification response:', verifyData)

          if (verifyData.success) {
            alert('✅ Mock payment successful! Your subscription is now active.')
            // Force reload the page to fetch updated subscription
            window.location.reload()
          } else {
            console.error('❌ Verification failed:', verifyData)
            alert(`❌ Mock payment verification failed: ${verifyData.error || 'Unknown error'}`)
          }
        }
        return
      }

      // Real Razorpay checkout
      const options = {
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        name: 'Snova',
        description: `${plans.find(p => p.id === planId)?.name} Plan - ${billingCycle}`,
        order_id: data.orderId,
        handler: async function (response: any) {
          // Verify payment on server
          const verifyRes = await fetch('/api/payments/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              razorpayOrderId: data.orderId,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            }),
          })

          const verifyData = await verifyRes.json()

          if (verifyData.success) {
            alert('Payment successful! Your subscription is now active.')
            // Force reload the page to fetch updated subscription
            window.location.reload()
          } else {
            alert('Payment verification failed. Please contact support.')
          }
        },
        prefill: {
          name: user.user_metadata?.full_name || '',
          email: user.email || '',
        },
        theme: {
          color: '#4F46E5',
        },
        modal: {
          ondismiss: function() {
            console.log('Checkout form closed')
          },
        },
      }

      const rzp = new (window as any).Razorpay(options)
      rzp.open()
    } catch (error) {
      console.error('Payment error:', error)
      alert('Payment processing failed. Please try again.')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    )
  }

  // What paying yearly saves against 12 monthly payments, from the real prices (rounded down)
  const savings = plans
    .filter((p) => Number(p.price_monthly) > 0 && Number(p.price_yearly) > 0)
    .map((p) => Math.floor((1 - Number(p.price_yearly) / (Number(p.price_monthly) * 12)) * 100))
  const yearlySaving = Math.max(0, ...savings)
  const savingLabel = new Set(savings).size > 1 ? `Save up to ${yearlySaving}%` : `Save ${yearlySaving}%`

  // Plans rank Free < Premium < Pro: a member is never offered a plan below their own
  const RANK: Record<string, number> = { free: 0, premium: 1, pro: 2 }
  const currentRank = RANK[currentPlan ?? 'free'] ?? 0
  const currentPlanName = plans.find((p) => p.id === currentPlan)?.name ?? 'your plan'
  const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Link href="/" className="text-sm text-gray-500 hover:text-indigo-600 mb-4 inline-block">
            ← Back to Home
          </Link>
          <h1 className="text-4xl font-bold text-gray-900 mb-2">Choose your plan</h1>
          <p className="text-gray-600">Unlock everything Snova has for your future</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Billing Toggle */}
        <div className="flex justify-center mb-12">
          <div className="bg-white rounded-full p-1 border border-gray-200 inline-flex">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-6 py-2 rounded-full text-sm font-medium transition-colors ${
                billingCycle === 'monthly' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setBillingCycle('yearly')}
              className={`px-6 py-2 rounded-full text-sm font-medium transition-colors ${
                billingCycle === 'yearly' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Yearly {yearlySaving > 0 && <span className="text-xs bg-green-100 text-green-800 px-2 py-0.5 rounded-full ml-1">{savingLabel}</span>}
            </button>
          </div>
        </div>

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {plans.map((plan) => {
            const Icon = getIcon(plan.id)
            const iconColor = getIconColor(plan.id)
            const buttonColor = getButtonColor(plan.id)
            const monthly = Number(plan.price_monthly)
            const yearly = Number(plan.price_yearly)
            // Yearly plans are shown as what they work out to per month, with the amount billed below
            const perMonth = billingCycle === 'monthly' ? monthly : yearly / 12
            const yearSaving = monthly * 12 - yearly
            const isCurrentPlan = currentPlan === plan.id
            // A lower plan than the member's own is already included in theirs
            const isIncludedInCurrent = !!user && !isCurrentPlan && (RANK[plan.id] ?? 0) < currentRank

            return (
              <div
                key={plan.id}
                className={`bg-white rounded-2xl border-2 p-8 relative ${
                  plan.id === 'premium' ? 'border-indigo-500 shadow-xl' : 'border-gray-200'
                }`}
              >
                {plan.id === 'premium' && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="bg-indigo-600 text-white text-xs font-semibold px-3 py-1 rounded-full">
                      Most Popular
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-3 mb-4">
                  <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${iconColor}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-gray-900">{plan.name}</h2>
                    <p className="text-sm text-gray-500">{plan.description}</p>
                  </div>
                </div>

                <div className="mb-6">
                  <span className="text-4xl font-bold text-gray-900">{perMonth > 0 ? rupees(perMonth) : 'Free'}</span>
                  {perMonth > 0 && <span className="text-gray-500">/month</span>}
                  {perMonth > 0 && billingCycle === 'yearly' && (
                    <p className="text-sm text-gray-500 mt-1">
                      {rupees(yearly)} billed once a year
                      {yearSaving > 0 && <span className="text-green-700 font-medium"> · you save {rupees(yearSaving)}</span>}
                    </p>
                  )}
                </div>

                <div className="space-y-3 mb-8">
                  {/* Free for everyone, then what this plan adds */}
                  <div className="flex items-start gap-3">
                    <Check className="w-5 h-5 text-green-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-sm text-gray-700">All careers, colleges, exams, scholarships and comparison tools</p>
                  </div>
                  {PLAN_ROWS.filter((row) => !row.everyone).map((row) => {
                    const value = row.value(plan.features as PlanFeatures)
                    return (
                      <div key={row.label} className="flex items-start gap-3">
                        {value === false ? (
                          <X className="w-5 h-5 text-gray-300 flex-shrink-0 mt-0.5" aria-label="Not included" />
                        ) : (
                          <Check className="w-5 h-5 text-green-700 flex-shrink-0 mt-0.5" aria-hidden="true" />
                        )}
                        <div>
                          <p className={`text-sm ${value === false ? 'text-gray-500' : 'text-gray-700'}`}>{row.label}</p>
                          {typeof value === 'string' && <p className="text-xs text-gray-500">{value}</p>}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {isCurrentPlan || isIncludedInCurrent ? (
                  <p className="w-full py-3 rounded-xl font-medium text-center bg-gray-100 text-gray-600">
                    {isCurrentPlan ? 'Current plan' : `Included in ${currentPlanName}`}
                  </p>
                ) : (
                  <button
                    onClick={() => handleSubscribe(plan.id)}
                    className={`w-full py-3 rounded-xl font-medium transition-colors ${buttonColor}`}
                  >
                    {plan.id === 'free' ? 'Get started free' : user ? `Upgrade to ${plan.name}` : `Get ${plan.name}`}
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {/* Feature Comparison */}
        <div className="mt-16 bg-white rounded-2xl border border-gray-200 p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">Feature Comparison</h2>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-900">Feature</th>
                  {plans.map(plan => (
                    <th key={plan.id} className="text-center py-3 px-4 text-sm font-semibold text-gray-900">
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PLAN_ROWS.map((row) => (
                  <tr key={row.label} className="border-b border-gray-100">
                    <td className="py-3 px-4 text-sm text-gray-700">{row.label}</td>
                    {plans.map((plan) => {
                      const value = row.value(plan.features as PlanFeatures)
                      return (
                        <td key={plan.id} className="text-center py-3 px-4 text-sm text-gray-700">
                          {value === true ? (
                            <Check className="w-5 h-5 text-green-700 mx-auto" aria-label="Included" />
                          ) : value === false ? (
                            <X className="w-5 h-5 text-gray-300 mx-auto" aria-label="Not included" />
                          ) : (
                            value
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* FAQ Section */}
        <div className="mt-16">
          <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center">Frequently Asked Questions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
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
                a: "The Free plan is free for as long as you like, so you can try Snova before paying. Paid plans don't have a separate trial. Refund terms will be published before real payments start."
              },
              {
                q: "Can I cancel my subscription?",
                a: "Yes, any time, on the Subscription page. You keep your plan until the end of the period you paid for, then your account moves to Free. Nothing you saved is deleted."
              }
            ].map((faq, i) => (
              <div key={i} className="bg-white rounded-xl border border-gray-200 p-6">
                <h3 className="font-semibold text-gray-900 mb-2">{faq.q}</h3>
                <p className="text-sm text-gray-600">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
