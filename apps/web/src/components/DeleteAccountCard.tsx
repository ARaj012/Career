'use client'

import { useState } from 'react'
import { AlertTriangle, Trash2 } from 'lucide-react'

/** "Delete my account": removes the student's login and everything linked to it, after typing DELETE */
export default function DeleteAccountCard() {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: typed.trim() }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setError(data?.error ?? 'Could not delete your account. Please try again.')
        setBusy(false)
        return
      }
      // A full reload clears everything the browser still holds for the deleted account
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/?account=deleted'
    } catch {
      setError('Could not reach the server. Please try again.')
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="delete-account" className="bg-white rounded-2xl border border-red-200 p-5 shadow-sm">
      <h2 id="delete-account" className="font-semibold text-gray-900 flex items-center gap-2">
        <Trash2 className="w-4 h-4 text-red-700" aria-hidden="true" /> Delete my account
      </h2>
      <p className="text-sm text-gray-600 mt-1">
        Permanently removes your profile, saved careers, colleges and exams, reminders, notifications, career-match history,
        reviews and subscription. This can&apos;t be undone.
      </p>

      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="mt-3 text-sm font-medium text-red-700 border border-red-300 hover:bg-red-50 rounded-lg px-4 py-2 transition-colors"
        >
          Delete my account…
        </button>
      ) : (
        <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-4">
          <p className="text-sm text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            Everything listed above will be deleted straight away. Type <strong>DELETE</strong> to confirm.
          </p>
          <label htmlFor="confirm-delete" className="sr-only">Type DELETE to confirm</label>
          <input
            id="confirm-delete"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            className="mt-3 w-full sm:w-64 px-3 py-2 border border-red-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            placeholder="DELETE"
          />
          {error && <p role="alert" className="text-sm text-red-700 mt-2">{error}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={remove}
              disabled={busy || typed.trim() !== 'DELETE'}
              className="text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg px-4 py-2 transition-colors"
            >
              {busy ? 'Deleting…' : 'Permanently delete my account'}
            </button>
            <button
              onClick={() => { setOpen(false); setTyped(''); setError(null) }}
              disabled={busy}
              className="text-sm font-medium text-gray-700 border border-gray-300 hover:bg-white rounded-lg px-4 py-2"
            >
              Keep my account
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
