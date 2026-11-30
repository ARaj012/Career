'use client'

// apps/web/src/components/ChatWidget.tsx
//
// Floating chat bubble, available site-wide. Add <ChatWidget /> once in
// your root layout (apps/web/src/app/layout.tsx), inside <body>, after
// {children}.

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MessageCircle, X, Send, Loader2, Sparkles } from 'lucide-react'

type Message = { role: 'user' | 'assistant'; content: string }

// Lightweight markdown rendering — just bold (**text**) and bullet lines
// (- text). Avoids pulling in a full markdown library for a chat bubble
// that only ever needs these two things.
function renderContent(text: string) {
  const lines = text.split('\n')
  return lines.map((line, i) => {
    const trimmed = line.trimStart()
    const isBullet = trimmed.startsWith('- ')
    const lineText = isBullet ? trimmed.slice(2) : line

    // Split on **bold** segments, keeping the delimiters via capture group
    const parts = lineText.split(/(\*\*[^*]+\*\*)/g).map((part, j) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={j}>{part.slice(2, -2)}</strong>
      }
      return part
    })

    return (
      <span key={i} className="block">
        {isBullet && <span className="mr-1.5">•</span>}
        {parts}
      </span>
    )
  })
}

const WELCOME_MESSAGE: Message = {
  role: 'assistant',
  content:
    "Hi! I'm the Snova Assistant. Ask me about any college, entrance exam, or career path — cutoffs, placements, fees, eligibility, anything on the site.",
}

type Usage = { used: number; limit: number | null; planId: string; planName: string }

export default function ChatWidget() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([WELCOME_MESSAGE])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Daily allowance by plan: Free 10, Premium 50, Pro unlimited (null = not known yet)
  const [usage, setUsage] = useState<Usage | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const limitReached = !!usage && usage.limit !== null && usage.used >= usage.limit

  // Each time the chat opens, find out whether the student is signed in and what's left today
  useEffect(() => {
    if (!open) return
    let cancelled = false
    fetch('/api/chat')
      .then(async (res) => {
        if (cancelled) return
        if (res.status === 401) { setSignedOut(true); return }
        const data = await res.json().catch(() => null)
        if (res.ok && data?.usage) { setSignedOut(false); setUsage(data.usage) }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [open])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  // On phones the button would sit on top of what you're reading, so it slides away while
  // you scroll down and comes back when you scroll up or reach the end of the page.
  const [tucked, setTucked] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const phone = window.matchMedia('(max-width: 639px)')
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 40
      if (!phone.matches || open || atEnd || y < 200 || document.activeElement === buttonRef.current) setTucked(false)
      else if (y > last + 8) setTucked(true)
      else if (y < last - 8) setTucked(false)
      if (Math.abs(y - last) > 8) last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [open])

  async function sendMessage() {
    const text = input.trim()
    if (!text || loading || signedOut || limitReached) return

    const nextMessages: Message[] = [...messages, { role: 'user', content: text }]
    setMessages(nextMessages)
    setInput('')
    setError(null)
    setLoading(true)

    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 25_000)

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextMessages }),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      const data = await res.json().catch(() => null)

      if (res.status === 401) {
        setSignedOut(true)
        setInput(text) // keep what they typed for after signing in
        setMessages((prev) => prev.slice(0, -1))
        return
      }
      if (data?.usage) setUsage(data.usage)
      if (!res.ok) {
        if (data?.code === 'limit') {
          setInput(text)
          setMessages((prev) => prev.slice(0, -1))
          return
        }
        setError(data?.error ?? "Couldn't get a response — please try again.")
        return
      }

      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }])
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setError("That's taking longer than expected — please try again in a moment.")
      } else {
        console.error('Chat widget error:', err)
        setError("Couldn't get a response — please try again.")
      }
    } finally {
      setLoading(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  return (
    <>
      {/* Floating toggle button */}
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close chat' : 'Open chat'}
        tabIndex={tucked ? -1 : undefined}
        className={`fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50 flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-lg hover:shadow-xl active:scale-95 transition-all duration-300 motion-reduce:transition-none ${
          tucked ? 'translate-y-24 opacity-0 pointer-events-none' : 'hover:scale-105'
        }`}
      >
        {open ? <X className="w-5 h-5 sm:w-6 sm:h-6" /> : <MessageCircle className="w-5 h-5 sm:w-6 sm:h-6" />}
      </button>

      {/* Chat panel */}
      {open && (
        <div className="fixed bottom-20 right-3 sm:bottom-24 sm:right-5 z-50 w-[calc(100vw-1.5rem)] sm:w-[92vw] max-w-sm h-[70vh] max-h-[560px] bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-br from-indigo-600 to-purple-600 text-white px-4 py-3.5 flex items-center gap-2 flex-shrink-0">
            <Sparkles className="w-5 h-5" />
            <div>
              <p className="text-sm font-semibold leading-tight">Snova Assistant</p>
              <p className="text-xs text-indigo-100 leading-tight" aria-live="polite">
                {usage
                  ? usage.limit === null
                    ? `Unlimited chat · ${usage.planName}`
                    : `${Math.max(0, usage.limit - usage.used)} of ${usage.limit} messages left today`
                  : 'Ask about colleges, exams, careers'}
              </p>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-gray-50">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed space-y-1 ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-sm'
                      : 'bg-white text-gray-800 border border-gray-200 rounded-bl-sm'
                  }`}
                >
                  {renderContent(m.content)}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white text-gray-500 border border-gray-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-sm flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Looking that up...
                </div>
              </div>
            )}
            {error && <p role="alert" className="text-xs text-red-700 text-center">{error}</p>}
          </div>

          {signedOut ? (
            <div className="border-t border-gray-100 p-4 flex-shrink-0 bg-white text-center">
              <p className="text-sm text-gray-700">Sign in to chat with the Snova Assistant. It&apos;s free, with 10 messages a day.</p>
              <Link
                href={`/login?next=${encodeURIComponent(pathname || '/')}`}
                className="mt-3 inline-flex items-center justify-center w-full rounded-xl bg-indigo-600 text-white text-sm font-semibold py-2.5 hover:bg-indigo-700 transition-colors"
              >
                Sign in to chat
              </Link>
            </div>
          ) : limitReached && usage ? (
            <div className="border-t border-gray-100 p-4 flex-shrink-0 bg-white text-center">
              <p className="text-sm text-gray-700">
                You&apos;ve used all {usage.limit} of today&apos;s messages on the {usage.planName} plan. They refresh at midnight.
              </p>
              <p className="text-xs text-gray-500 mt-1">
                {usage.planId === 'free' ? 'Premium gives you 50 messages a day, and Pro unlimited chat.' : 'Pro gives you unlimited chat.'}
              </p>
              <Link
                href="/pricing"
                className="mt-3 inline-flex items-center justify-center w-full rounded-xl bg-indigo-600 text-white text-sm font-semibold py-2.5 hover:bg-indigo-700 transition-colors"
              >
                See plans
              </Link>
            </div>
          ) : (
          <div className="border-t border-gray-100 p-3 flex items-end gap-2 flex-shrink-0 bg-white">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about a college, exam, or career..."
              rows={1}
              className="flex-1 resize-none text-sm border border-gray-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400 max-h-24"
            />
            <button
              onClick={sendMessage}
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="flex-shrink-0 w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center disabled:opacity-40 hover:bg-indigo-700 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          )}
        </div>
      )}
    </>
  )
}
