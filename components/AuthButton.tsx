'use client'

import { getSession } from '../lib/client-session'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ADD_LEAGUE_EVENT, activateLeague, clearActiveLeague, importSaveActivate, openAddLeague, PENDING_LEAGUE_KEY } from '../lib/league-client'
import type { LeagueProvider, SavedLeague } from '../lib/types'

type SessionUser = { id: string; email: string; firstName?: string; lastName?: string }
type Mode = 'signin' | 'signup'

const REMEMBERED_EMAIL_KEY = 'shiva-remembered-email'

export default function AuthButton({ respondToAuthRequests = true }: { respondToAuthRequests?: boolean }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [open, setOpen] = useState(false)
  const [addRequested, setAddRequested] = useState(false)
  const [checkingSession, setCheckingSession] = useState(false)
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false)
  const leagueInput = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<Mode>('signin')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [rememberEmail, setRememberEmail] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [leagues, setLeagues] = useState<SavedLeague[]>([])
  const [leagueId, setLeagueId] = useState('')
  const [provider, setProvider] = useState<LeagueProvider>('espn')
  const [season, setSeason] = useState(2026)
  const [nickname, setNickname] = useState('')
  const [swid, setSwid] = useState('')
  const [espnS2, setEspnS2] = useState('')

  async function loadLeagues() {
    const response = await fetch('/api/leagues', { cache: 'no-store' })
    if (!response.ok) {
      setError('Your league list could not load. Try again.')
      return
    }
    const data = await response.json()
    setLeagues(data.leagues || [])
  }

  useEffect(() => {
    try {
      const remembered = window.localStorage.getItem(REMEMBERED_EMAIL_KEY) || ''
      if (remembered) {
        setEmail(remembered)
        setRememberEmail(true)
      }
    } catch {}

    let cancelled = false
    getSession()
      .then(async (response) => response.ok ? response.json() : null)
      .then((data) => {
        if (cancelled) return
        const nextUser = data?.user ?? null
        setUser(nextUser)
        if (nextUser) loadLeagues().catch(() => {})
      })
      .catch(() => {})
    const sync = (event: Event) => {
      cancelled = true
      const nextUser = (event as CustomEvent<SessionUser | null>).detail
      setUser(nextUser)
      if (!nextUser) setLeagues([])
    }
    window.addEventListener('shiva:auth-changed', sync)
    return () => {
      cancelled = true
      window.removeEventListener('shiva:auth-changed', sync)
    }
  }, [])

  useEffect(() => {
    if (!respondToAuthRequests) return
    let active = true
    const beginAddLeague = async () => {
      setAddRequested(true)
      setMode('signin')
      setError('')
      setCheckingSession(true)
      setSessionCheckFailed(false)
      setOpen(true)
      try {
        const response = await getSession()
        if (!response.ok && response.status !== 401) throw new Error('Could not check your account. Try Add League again.')
        const nextUser = response.ok ? (await response.json()).user : null
        if (active) setUser(nextUser ?? null)
      } catch (error) {
        if (active) {
          setSessionCheckFailed(true)
          setError(error instanceof Error ? error.message : 'Could not check your account. Try again.')
        }
      } finally {
        if (active) setCheckingSession(false)
      }
    }
    window.addEventListener(ADD_LEAGUE_EVENT, beginAddLeague)
    return () => {
      active = false
      window.removeEventListener(ADD_LEAGUE_EVENT, beginAddLeague)
    }
  }, [respondToAuthRequests])

  useEffect(() => {
    if (open && addRequested && !checkingSession && !sessionCheckFailed && user) leagueInput.current?.focus()
  }, [open, addRequested, checkingSession, sessionCheckFailed, user])

  function closeAccount() {
    setOpen(false)
    setAddRequested(false)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const submittedEmail = String(fields.get('email') || email)
    const password = String(fields.get('password') || '')
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: submittedEmail, password, firstName, lastName }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to sign in.')
      if (data.user) {
        setUser(data.user)
        window.dispatchEvent(new CustomEvent('shiva:auth-changed', { detail: data.user }))
        form.reset()
        try {
          if (rememberEmail) window.localStorage.setItem(REMEMBERED_EMAIL_KEY, String(data.user.email || email).trim().toLowerCase())
          else window.localStorage.removeItem(REMEMBERED_EMAIL_KEY)
        } catch {}
        const pendingRaw = localStorage.getItem(PENDING_LEAGUE_KEY)
        if (pendingRaw && !addRequested) {
          setError('Importing your league…')
          await importSaveActivate(JSON.parse(pendingRaw))
        }
        if (addRequested) localStorage.removeItem(PENDING_LEAGUE_KEY)
        await loadLeagues()
        if (!addRequested) closeAccount()
      } else if (mode === 'signup' && data.confirmationRequired) {
        setMode('signin')
        form.reset()
        if (rememberEmail) {
          try { window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim().toLowerCase()) } catch {}
        }
        setError('Account created. Check your email to confirm it, then sign in.')
      } else if (mode === 'signup') {
        setMode('signin')
        form.reset()
        setError('Account created. You can sign in now.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    try {
      const response = await fetch('/api/auth/signout', { method: 'POST' })
      if (!response.ok) throw new Error('Unable to sign out. Try again.')
      setUser(null)
      setLeagues([])
      setOpen(false)
      localStorage.removeItem(PENDING_LEAGUE_KEY)
      clearActiveLeague()
      window.dispatchEvent(new CustomEvent('shiva:auth-changed', { detail: null }))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign out.')
    } finally {
      setBusy(false)
    }
  }

  async function addLeague(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !leagueId.trim()) return
    setBusy(true)
    setError('')
    try {
      const session = await getSession()
      if (!session.ok && session.status !== 401) throw new Error('Could not check your account. Try again.')
      if (!session.ok || !(await session.json()).user) {
        setAddRequested(true)
        setMode('signin')
        setError('Sign in again to save this league.')
        window.dispatchEvent(new CustomEvent('shiva:auth-changed', { detail: null }))
        return
      }
      await importSaveActivate({ provider, leagueId:leagueId.trim(), season, nickname, swid, espnS2 })
      setLeagueId('')
      setNickname('')
      setSwid('')
      setEspnS2('')
      closeAccount()
      await loadLeagues()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add league.')
    } finally {
      setBusy(false)
    }
  }

  async function useLeague(league: SavedLeague) {
    setBusy(true)
    setError('')
    try {
      if (league.league_data) activateLeague(league.league_data, league.team_id, league.id)
      else await importSaveActivate({ provider:league.provider || 'espn', leagueId:league.league_id, season:league.season })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load league.')
    } finally {
      setBusy(false)
    }
  }

  async function removeLeague(id: string) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/leagues?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to remove league.')
      if (localStorage.getItem('shiva-active-saved-league-id') === id) clearActiveLeague()
      window.dispatchEvent(new CustomEvent('shiva:refresh-leagues'))
      await loadLeagues()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove league.')
    } finally {
      setBusy(false)
    }
  }

  const greeting = user?.firstName ? `Hey ${user.firstName}` : user ? 'My Account' : 'Sign In / Sign Up'
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ')

  return <div className="account-control">
    <button type="button" className={`account-button${user ? ' signed-in' : ''}`} aria-label={user ? `Open Shiva account${user.firstName ? ` for ${user.firstName}` : ''}` : 'Login or sign up'} onClick={() => { setAddRequested(false); setError(''); setOpen(true) }}>
      <span className="account-icon-circle" aria-hidden="true">
        <span className="account-silhouette">
          <svg viewBox="0 0 24 24" role="img">
            <circle cx="12" cy="7.5" r="3.5" fill="currentColor" />
            <path d="M5 20c.45-4.35 2.9-6.65 7-6.65s6.55 2.3 7 6.65H5Z" fill="currentColor" />
          </svg>
        </span>
      </span>
      <span className="account-button-label">{greeting}</span>
    </button>

    {open && typeof document !== 'undefined' ? createPortal(<div className="account-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeAccount() }}>
      <section className="account-modal" role="dialog" aria-modal="true" aria-label="Shiva account">
        <button type="button" className="account-close" aria-label="Close" onClick={closeAccount}>×</button>
        <div className="account-brand">
          <img src="/shiva-logo-trophy.webp" alt="" />
          <div><strong>Shiva</strong><span>Your leagues. Your teams. Your account.</span></div>
        </div>

        {checkingSession ? <p role="status">Checking your account…</p> : addRequested && sessionCheckFailed ? <>
          <p className="account-error" role="status">{error}</p>
          <button type="button" className="account-submit" onClick={openAddLeague}>Try again</button>
        </> : user ? <div className="account-signed-in">
          <div className="account-identity"><span>Signed in as</span><strong>{fullName || user.email}</strong>{fullName ? <small>{user.email}</small> : null}</div>
          {!addRequested && <><div className="account-leagues-head"><strong>My Leagues</strong><span>{leagues.length}</span></div>
          <div className="account-league-list">
            {leagues.length ? leagues.map((league) => <div className="account-league-row" key={league.id}>
              <button type="button" className="account-league-main" disabled={busy} onClick={() => useLeague(league)}>
                <b>{league.nickname || league.league_name || `League ${league.league_id}`}</b>
                <small>{league.team_name || `${(league.provider || 'espn').toUpperCase()} · ${league.season}`}</small>
              </button>
              <button type="button" className="account-league-remove" aria-label="Remove league" disabled={busy} onClick={() => removeLeague(league.id)}>×</button>
            </div>) : <p className="account-empty">No saved leagues yet.</p>}
          </div>
          </>}
          <form className="account-form account-league-form" onSubmit={addLeague}>
            <div className="account-form-title">Add Your League</div>
            <label>Provider<select aria-label="League provider" value={provider} onChange={(event) => setProvider(event.target.value as LeagueProvider)}><option value="espn">ESPN</option><option value="sleeper">Sleeper</option></select></label>
            <div className="account-form-grid"><label>League ID<input ref={leagueInput} inputMode="numeric" required value={leagueId} onChange={(event) => setLeagueId(event.target.value)} placeholder={provider === 'sleeper' ? 'Sleeper league ID' : 'ESPN league ID'} /></label><label>Season<input inputMode="numeric" required value={season} onChange={(event) => setSeason(Number(event.target.value))} /></label></div>
            <label>Nickname <span className="optional">optional</span><input value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="Shiva 2.0" /></label>
            {provider === 'espn' && <details className="account-private"><summary>Private ESPN league</summary><label>SWID<input type="password" value={swid} onChange={(event) => setSwid(event.target.value)} /></label><label>espn_s2<input type="password" value={espnS2} onChange={(event) => setEspnS2(event.target.value)} /></label><p>Saved in this browser for automatic ESPN refresh. Reconnect on a new device.</p></details>}
            {error && <p className="account-error" role="status">{error}</p>}
            <button type="submit" className="account-submit" disabled={busy}>{busy ? 'Working…' : 'Add League'}</button>
          </form>
          {!addRequested && <button type="button" className="account-signout" disabled={busy} onClick={signOut}>Sign Out</button>}
        </div> : <>
          {addRequested && <p className="account-returning">Sign in to save leagues to your Shiva account.</p>}
          <div className="account-tabs">
            <button type="button" className={mode === 'signin' ? 'active' : ''} onClick={() => { setMode('signin'); setError('') }}>Sign In</button>
            <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError('') }}>Create Account</button>
          </div>
          <form className="account-form" onSubmit={submit}>
            {mode === 'signup' ? <div className="account-name-grid"><label>First name<input type="text" autoComplete="given-name" required value={firstName} onChange={(event) => setFirstName(event.target.value)} /></label><label>Last name<input type="text" autoComplete="family-name" required value={lastName} onChange={(event) => setLastName(event.target.value)} /></label></div> : null}
            <label>Email<input name="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="account-remember"><input type="checkbox" checked={rememberEmail} onChange={(event) => setRememberEmail(event.target.checked)} />Remember my email on this device</label>
            <label>Password<input key={mode} name="password" type="password" minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required /></label>
            {error && <p className="account-error" role="status">{error}</p>}
            <button type="submit" className="account-submit" disabled={busy}>{busy ? 'Working…' : mode === 'signin' ? 'Sign In' : 'Create Account'}</button>
          </form>
        </>}
      </section>
    </div>, document.body) : null}
  </div>
}
