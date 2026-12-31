'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { getSession } from '../../lib/client-session'
import RecoveryRequest from '../../components/RecoveryRequest'
import { FeedbackTrigger } from '../../components/FeedbackProvider'

export default function ResetPassword() {
  const [stage, setStage] = useState<'loading' | 'request' | 'change' | 'authenticated' | 'done'>('loading')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const token = useRef('')
  const initialized = useRef(false)
  useEffect(() => {
    if (initialized.current) return
    initialized.current = true
    const params = new URLSearchParams(window.location.hash.slice(1))
    if (window.location.hash) history.replaceState(history.state, '', '/reset-password')
    token.current = params.get('type') === 'recovery' ? params.get('access_token') || '' : ''
    if (!token.current && params.size) setMessage('This reset link is invalid or expired. Request a new email below.')
    if (params.size) {
      setStage(token.current ? 'change' : 'request')
    } else {
      getSession().then(async response => {
        const account = response.ok && (await response.json()).user
        setSignedIn(!!account)
        setStage(account ? 'authenticated' : 'request')
      }).catch(() => setStage('request'))
    }
  }, [])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    if (data.get('password') !== data.get('confirm')) { setMessage('The passwords must match.'); return }
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch(signedIn ? '/api/auth/change-password' : '/api/auth/reset-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token.current ? { Authorization: 'Bearer ' + token.current } : {}) },
        body: JSON.stringify({ password: data.get('password'), ...(signedIn ? { email: data.get('email') } : {}) }),
      })
      if (!response.ok) {
        if ([401, 403].includes(response.status)) { token.current = ''; setSignedIn(false); setStage('request') }
        throw new Error((await response.json()).error || 'Could not update your password.')
      }
      token.current = ''
      setStage('done')
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Could not update your password.') }
    finally { setBusy(false) }
  }
  return <main className="preferences-page"><header className="preferences-header"><a href={signedIn ? '/settings' : '/?signin=1'} aria-label={signedIn ? 'Back to Settings' : 'Back to sign in'}><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 5-7 7 7 7" /></svg></a><h1>Password reset</h1><FeedbackTrigger /></header>
    <section className="settings-panel"><h2>{stage === 'done' ? 'Password updated' : (stage === 'authenticated' || stage === 'change') ? 'Choose a new password' : 'Forgot password?'}</h2>
      {message && <p role="alert">{message}</p>}
      {stage === 'loading' ? <p role="status">Opening password recovery…</p> : stage === 'done' ? <>
        <p>Your new password is ready to use.</p><a className="settings-primary" href={signedIn ? '/settings' : '/?signin=1'}>{signedIn ? 'Back to My Account' : 'Sign in'}</a>
      </> : stage === 'request' ? <RecoveryRequest /> : <form className="settings-form" onSubmit={save}>
        {signedIn && <label>Registered email<input type="email" name="email" autoComplete="email" required /></label>}
        <label>New password<input type="password" name="password" autoComplete="new-password" minLength={8} required /></label>
        <label>Confirm new password<input type="password" name="confirm" autoComplete="new-password" minLength={8} required /></label>
        <small>Use at least eight characters.</small><button className="settings-primary" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
      </form>}
    </section>
  </main>
}
