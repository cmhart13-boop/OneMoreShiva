'use client'

import { FormEvent, useState } from 'react'

export default function RecoveryRequest({ registeredEmail, initialEmail = '' }: { registeredEmail?: string; initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  async function requestLink(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auth/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registeredEmail ? { registered: true } : { email }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Could not request the reset email.')
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request the reset email.')
    } finally { setBusy(false) }
  }
  if (sent) return <p role="status" className="settings-status">{registeredEmail
    ? 'Check your registered email for the password reset link.'
    : 'If that email is registered, check your inbox for a password reset link.'}</p>
  return <form className="settings-form" onSubmit={requestLink}>
    {registeredEmail ? <p>Send a password reset link to <strong>{registeredEmail}</strong>.</p>
      : <label>Registered email<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>}
    <button className="settings-primary" disabled={busy}>{busy ? 'Requesting email…' : 'Send reset email'}</button>
    {error && <p role="alert">{error}</p>}
  </form>
}
