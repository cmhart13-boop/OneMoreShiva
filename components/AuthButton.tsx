'use client'

import ShivaLogo from './ShivaLogo'
import Loading from '../app/loading'
import AccountSettings, { type AccountUser as SessionUser } from './AccountSettings'
import { FeedbackTrigger } from './FeedbackProvider'
import { getSession } from '../lib/client-session'
import { FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ADD_LEAGUE_EVENT, activateLeague, clearActiveLeague, importLeague, importSaveActivate, openAddLeague, PENDING_LEAGUE_KEY, readActiveLeague, saveLeague } from '../lib/league-client'
import type { LeagueProvider, LeagueState, SavedLeague } from '../lib/types'
import type { LeagueImportRequest } from '../lib/league-client'

type Mode = 'signin' | 'signup'

const REMEMBERED_EMAIL_KEY = 'shiva-remembered-email'
const SIGNOUT_EVENT = 'shiva-signed-out-at'

export default function AccountGate({ settingsPage = false, children }: { settingsPage?: boolean; children?: ReactNode | ((leagues: SavedLeague[], launching: boolean) => ReactNode) }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [launching, setLaunching] = useState(!settingsPage)
  const [open, setOpen] = useState(false)
  const [addRequested, setAddRequested] = useState(false)
  const [checkingSession, setCheckingSession] = useState(false)
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false)
  const leagueInput = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<Mode>('signin')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [leagues, setLeagues] = useState<SavedLeague[]>([])
  const [leagueId, setLeagueId] = useState('')
  const [provider, setProvider] = useState<LeagueProvider>('espn')
  const [sleeperUsername, setSleeperUsername] = useState('')
  const [providerUserId, setProviderUserId] = useState('')
  const [discovered, setDiscovered] = useState<Array<{ id:string; name:string; season:number }>>([])
  const [discovering, setDiscovering] = useState(false)
  const [discoveryDone, setDiscoveryDone] = useState(false)
  const [connectionId, setConnectionId] = useState('')
  const [yahoo, setYahoo] = useState<{ configured:boolean; connected:boolean; accounts:Array<{ id:string; name:string }> } | null>(null)
  const [yahooStatusError, setYahooStatusError] = useState('')
  const [season, setSeason] = useState(() => new Date().getMonth() < 2 ? new Date().getFullYear() - 1 : new Date().getFullYear())
  const [nickname, setNickname] = useState('')
  const [swid, setSwid] = useState('')
  const [espnS2, setEspnS2] = useState('')
  const [preview, setPreview] = useState<{ state: LeagueState; input: LeagueImportRequest } | null>(null)
  const [teamId, setTeamId] = useState('')
  const overlay = useRef<HTMLDivElement>(null)

  const [leagueListReady, setLeagueListReady] = useState(false)
  const showSplash = loading || launching
  const welcome = !showSplash && !user && !open
  const needsLeague = !!user && leagueListReady && leagues.length === 0
  const showForm = !showSplash && (open || needsLeague)
  // Mount the authenticated dashboard under its own splash gate as soon as its saved leagues arrive.
  const canPreloadHome = !settingsPage && !loading && !!user && leagueListReady && !needsLeague && typeof children === 'function'
  const sequence = useRef(0)

  useEffect(() => {
    if (settingsPage) return
    const timer = window.setTimeout(() => setLaunching(false), 2500)
    return () => window.clearTimeout(timer)
  }, [settingsPage])

  async function loadLeagues() {
    const revision = ++sequence.current
    const response = await fetch('/api/leagues', { cache: 'no-store' })
    if (!response.ok) throw new Error('Your leagues could not load. Try again.')
    const data = await response.json()
    if (!Array.isArray(data.leagues)) throw new Error('Your leagues could not load. Try again.')
    if (revision === sequence.current) {
      setLeagues(data.leagues)
      setLeagueListReady(true)
    }
  }

  useEffect(() => {
    try {
      const remembered = window.localStorage.getItem(REMEMBERED_EMAIL_KEY) || ''
      if (remembered) {
        setEmail(remembered)
      }
    } catch {}

    let cancelled = false
    getSession()
      .then(async response => {
        if (response.ok) return response.json()
        if (response.status === 401) return null
        throw new Error('Your account could not load. Refresh to try again.')
      })
      .then(async (data) => {
        if (cancelled) return
        const nextUser = data?.user ?? null
        setUser(nextUser)
        if (nextUser) {
          await loadLeagues()
          const query = new URLSearchParams(window.location.search)
          if (query.get('connect') === 'yahoo' || query.has('yahoo_error')) {
            setProvider('yahoo'); setAddRequested(true); setOpen(true)
            const message = query.get('yahoo_error')
            if (message) setError(message === 'expired' ? 'Your Yahoo sign-in request expired. Connect Yahoo again.'
              : message === 'declined' ? 'Yahoo connection was cancelled. You can try again.'
              : 'Yahoo could not authorize fantasy league access. Please try again or share feedback about connecting your leagues.')
            query.delete('connect'); query.delete('yahoo_error')
            window.history.replaceState({}, '', window.location.pathname + (query.size ? `?${query}` : ''))
          }
        }
        else {
          clearActiveLeague()
          if (new URLSearchParams(window.location.search).has('signin')) setOpen(true)
        }
      })
      .catch(() => { if (!cancelled) setError('Your account could not load. Refresh to try again.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    const sync = (event: Event) => {
      cancelled = true
      setLoading(false)
      const nextUser = (event as CustomEvent<SessionUser | null>).detail
      setUser(nextUser)
      if (!nextUser) {
        sequence.current++
        setLeagues([])
        setLeagueListReady(false)
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === SIGNOUT_EVENT) { clearActiveLeague(); window.location.replace('/') }
    }
    function onPageShow(event: PageTransitionEvent) {
      // Back/forward cache restores the mounted dashboard; don't force another splash and reload.
      if (event.persisted) {
        void getSession().then(async response => {
          if (response.status === 401 || (response.ok && !(await response.json()).user)) {
            clearActiveLeague(); window.location.replace('/')
          } else if (response.ok) {
            window.dispatchEvent(new Event('shiva:refresh-leagues'))
          }
        }).catch(() => {})
      }
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('shiva:auth-changed', sync)
    return () => {
      cancelled = true
      sequence.current++
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('shiva:auth-changed', sync)
    }
  }, [])

  useEffect(() => {
    if (provider !== 'yahoo' || !user || !showForm) return
    let active = true
    setYahoo(null); setYahooStatusError('')
    fetch('/api/providers/yahoo/status', { cache:'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Yahoo connection status is temporarily unavailable. Try again.')
      return response.json()
    }).then(data => {
      if (!active) return
      setYahoo(data)
      setConnectionId(current => data.accounts?.some((account: { id:string }) => account.id === current) ? current : data.accounts?.[0]?.id || '')
    }).catch(error => { if (active) setYahooStatusError(error.message) })
    return () => { active = false }
  }, [provider, user?.id, showForm])

  async function discoverLeagues() {
    if (discovering) return
    setDiscovering(true); setError(''); setDiscovered([]); setDiscoveryDone(false)
    try {
      const query = new URLSearchParams({ provider, season:String(season) })
      if (provider === 'sleeper') query.set('username', sleeperUsername.trim())
      if (provider === 'yahoo') query.set('connectionId', connectionId)
      const response = await fetch(`/api/league-discovery?${query}`, { cache:'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Your leagues could not be found.')
      setDiscovered(data.leagues || []); setDiscoveryDone(true); setProviderUserId(data.userId || '')
      if (data.connectionId) setConnectionId(data.connectionId)
    } catch (error) { setError(error instanceof Error ? error.message : 'Your leagues could not be found.') }
    finally { setDiscovering(false) }
  }

  function changeProvider(next: LeagueProvider) {
    setProvider(next); setLeagueId(''); setSwid(''); setEspnS2(''); setDiscovered([]); setDiscoveryDone(false); setProviderUserId(''); setPreview(null); setError('')
  }

  useEffect(() => {
    let active = true
    const beginAddLeague = async () => {
      setAddRequested(true)
      setPreview(null)
      setTeamId('')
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
  }, [])

  useEffect(() => {
    if (open && addRequested && !preview && !checkingSession && !sessionCheckFailed && user) leagueInput.current?.focus()
  }, [open, addRequested, preview, checkingSession, sessionCheckFailed, user])

  useEffect(() => {
    if (!(welcome || showForm)) return
    const shell = overlay.current?.parentElement?.querySelector('main')
    const previous = document.body.style.overflow
    const previousFocus = document.activeElement
    if (shell) shell.inert = true
    document.body.style.overflow = 'hidden'
    overlay.current?.focus()
    return () => {
      if (shell) shell.inert = false
      document.body.style.overflow = previous
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [welcome, showForm])

  function beginAuth(nextMode: Mode) {
    setMode(nextMode)
    setOpen(true)
  }

  function closeAccount() {
    setPreview(null)
    setTeamId('')
    setSwid('')
    setEspnS2('')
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
          window.localStorage.setItem(REMEMBERED_EMAIL_KEY, String(data.user.email || email).trim().toLowerCase())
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
        try { window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim().toLowerCase()) } catch {}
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
      try {
        localStorage.removeItem(PENDING_LEAGUE_KEY)
        localStorage.setItem(SIGNOUT_EVENT, String(Date.now()))
      } catch {}
      clearActiveLeague()
      window.dispatchEvent(new CustomEvent('shiva:auth-changed', { detail: null }))
      window.location.replace('/')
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
      const input = { provider, leagueId: leagueId.trim(), season, nickname, swid, espnS2, connectionId:provider === 'yahoo' ? connectionId : undefined }
      if (!preview) {
        const league = await importLeague(input)
        if (!league.teams.length) throw new Error('This league has no teams to choose from yet.')
        setPreview({ state: league, input })
        const ownerId = provider === 'yahoo' ? connectionId : providerUserId
        setTeamId(ownerId ? String(league.teams.find(team => team.providerOwnerIds?.includes(ownerId))?.id || '') : '')
        return
      }
      if (!preview.state.teams.some(team => String(team.id) === teamId)) {
        throw new Error('Choose your team to save this league.')
      }
      const selected = readActiveLeague()
      const saved = await saveLeague(preview.input, preview.state, teamId)
      if (!selected?.savedId || selected.savedId === saved.id) activateLeague(preview.state, teamId, saved.id)
      window.dispatchEvent(new CustomEvent('shiva:refresh-leagues'))
      setLeagueId('')
      setNickname('')
      setSwid('')
      setEspnS2('')
      setLeagues(rows => [...rows.filter(row => row.id !== saved.id), saved])
      setLeagueListReady(true)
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
      else await importSaveActivate({ provider:league.provider || 'espn', leagueId:league.league_id, season:league.season, connectionId:league.provider_account_id || undefined })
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

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ')

  function openAccount() {
    setAddRequested(false)
    setMode('signin')
    setError('')
    setOpen(true)
  }

  const closeControl = !needsLeague && <button type="button" className="account-close" aria-label={!user ? 'Back' : 'Close'} disabled={busy} onClick={closeAccount}>
    {user ? '×' : <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 5-7 7 7 7" /></svg>}
  </button>

  if (showSplash && !canPreloadHome) return <Loading />
  if (error && !showForm && (!user || !leagueListReady)) return <main className="preferences-page">
    <p role="alert">{error}</p><button className="settings-primary" onClick={() => window.location.reload()}>Try again</button>
  </main>

  return <>
    {user && leagueListReady && !needsLeague && (settingsPage ? <AccountSettings user={user} busy={busy} leagues={leagues} error={!open ? error : ''}
      openAccount={openAccount} signOut={signOut} saved={setUser} /> : typeof children === 'function' ? children(leagues, launching) : children)}
    {welcome && typeof document !== 'undefined' ? createPortal(
      <div ref={overlay} tabIndex={-1} className="shiva-welcome" role="dialog" aria-modal="true" aria-label="Welcome to Shiva">
        <div className="shiva-welcome-brand">
          <h1 className="shiva-auth-wordmark"><ShivaLogo wordmarkOnly /></h1>
          <p>All your fantasy teams, one home.</p>
        </div>
        <div className="shiva-welcome-actions">
          <button type="button" className="account-submit" onClick={() => beginAuth('signup')}>Sign Up</button>
          <button type="button" className="shiva-welcome-login" onClick={() => beginAuth('signin')}>Log In</button>
        </div>
      </div>, document.body) : null}

    {showForm && typeof document !== 'undefined' ? createPortal(<div ref={overlay} tabIndex={-1} className={`account-overlay shiva-account-flow${!user || addRequested || needsLeague ? ' shiva-account-full' : ''}`} role="presentation" onKeyDown={event => { if (event.key === 'Escape' && !busy) closeAccount() }} onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) closeAccount() }}>
      <section className={`account-modal${user ? ' account-modal-with-feedback' : ''}`} role="dialog" aria-modal="true" aria-label="Shiva account">
        {user ? <div className="account-utility-row">
          {closeControl}
          <FeedbackTrigger className="account-feedback-trigger" />
        </div> : closeControl}
        <div className="account-brand">
          <span className="shiva-auth-wordmark"><ShivaLogo wordmarkOnly /></span>
          <h2>{needsLeague && user ? "Connect your first league" : addRequested && user ? "Add a League" : user ? "Your Account" : mode === "signin" ? "Log In to Shiva" : "Create Your Account"}</h2>
          {needsLeague && user && <p className="account-connect-purpose">Bring your matchups, lineup checks, and league insights into one home. Choose a provider to connect your first team.</p>}
        </div>

        {checkingSession ? <p role="status">Checking your account…</p> : addRequested && sessionCheckFailed ? <>
          <p className="account-error" role="status">{error}</p>
          <button type="button" className="account-submit" onClick={openAddLeague}>Try again</button>
        </> : user ? <div className="account-signed-in">
          <div className="account-identity"><span>Signed in as</span><strong>{fullName || user.email}</strong>{fullName ? <small>{user.email}</small> : null}</div>
          {!addRequested && !needsLeague && <><div className="account-leagues-head"><strong>My Leagues</strong><span>{leagues.length}</span></div>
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
            {preview ? <>
              <div className="shiva-league-found"><strong>{preview.state.league.name}</strong><small>{preview.state.teams.length} {preview.state.teams.length === 1 ? 'team' : 'teams'} · {preview.state.league.season}</small></div>
              <label>Choose your team<select autoFocus disabled={busy} value={teamId} onChange={event => setTeamId(event.target.value)} required>
                <option value="" disabled>Select a team</option>
                {preview.state.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select></label>
              <button type="button" className="shiva-welcome-skip" disabled={busy} onClick={() => { setPreview(null); setTeamId(''); setError('') }}>Change League ID</button>
            </> : <>
              {!addRequested && !needsLeague && <div className="account-form-title">Add Your League</div>}
              <label>Provider<select aria-label="League provider" disabled={busy || discovering} value={provider} onChange={event => changeProvider(event.target.value as LeagueProvider)}>
                <option value="espn">ESPN</option>
                <option value="sleeper">Sleeper</option>
                <option value="yahoo">Yahoo</option>
              </select></label>
              {provider === 'sleeper' && <details className="account-private">
                <summary>Find all my Sleeper leagues</summary>
                <label>Sleeper username<input autoComplete="off" value={sleeperUsername} onChange={event => { setSleeperUsername(event.target.value); setDiscoveryDone(false) }} placeholder="Your Sleeper username" /></label>
                <label>League season<input type="number" min="2017" max={new Date().getFullYear()+1} value={season} onChange={event => { setSeason(Number(event.target.value)); setDiscovered([]); setDiscoveryDone(false) }} /></label>
                <button type="button" className="account-submit" disabled={discovering || !sleeperUsername.trim()} onClick={discoverLeagues}>{discovering ? 'Finding leagues…' : 'Find my Sleeper leagues'}</button>
                <p>Use your username to find your teams, then add each league to Shiva.</p>
              </details>}
              {provider === 'yahoo' && <div className="yahoo-connection-panel">
                {!yahoo && !yahooStatusError && <p role="status">Checking Yahoo connection…</p>}
                {yahooStatusError && <p role="status">{yahooStatusError}</p>}
                {yahoo && !yahoo.configured && <p role="status">Yahoo connection is not available yet. You can connect ESPN and Sleeper leagues now.</p>}
                {yahoo?.configured && <>
                  {!yahoo.connected ? <a className="account-submit" href="/api/providers/yahoo/connect">Connect Yahoo securely</a> : <>
                    <label>Yahoo account<select value={connectionId} onChange={event => { setConnectionId(event.target.value); setLeagueId(''); setDiscovered([]); setDiscoveryDone(false) }}>
                      {yahoo.accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select></label>
                    <label>League season<input type="number" min="2000" max={new Date().getFullYear()+1} value={season} onChange={event => { setSeason(Number(event.target.value)); setLeagueId(''); setDiscovered([]); setDiscoveryDone(false) }} /></label>
                    <button type="button" className="account-submit" disabled={discovering} onClick={discoverLeagues}>{discovering ? 'Finding leagues…' : 'Find my Yahoo leagues'}</button>
                    <a className="settings-link" href="/api/providers/yahoo/connect">Connect another Yahoo account</a>
                    <button type="button" className="shiva-welcome-skip" disabled={busy} onClick={async () => {
                      setBusy(true); setError('')
                      try {
                        const response = await fetch('/api/providers/yahoo/disconnect', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ connectionId }) })
                        if (!response.ok) throw new Error('Could not disconnect Yahoo. Try again.')
                        const accounts = yahoo.accounts.filter(account => account.id !== connectionId)
                        setYahoo({ ...yahoo, accounts, connected:accounts.length > 0 }); setConnectionId(accounts[0]?.id || ''); setDiscovered([]); setLeagueId('')
                      } catch (error) { setError(error instanceof Error ? error.message : 'Could not disconnect Yahoo.') }
                      finally { setBusy(false) }
                    }}>Disconnect this Yahoo account</button>
                  </>}
                  <p>Your leagues stay saved in Shiva. Connect Yahoo again on a new browser or after signing out to resume live refresh.</p>
                </>}
              </div>}
              {discovered.length > 0 && <label>Choose a league<select value={leagueId} onChange={event => { setLeagueId(event.target.value); setSeason(discovered.find(item => item.id === event.target.value)?.season || season) }}>
                <option value="">Select a league</option>{discovered.map(item => <option key={item.id} value={item.id}>{item.name} · {item.season}</option>)}
              </select></label>}
              {discoveryDone && discovered.length === 0 && <p role="status">No {provider === 'yahoo' ? 'Yahoo' : 'Sleeper'} leagues were found for {season}. Check the account and season.</p>}
              {provider !== 'yahoo' && <label>League ID<input ref={leagueInput} inputMode="numeric" required value={leagueId}
                onChange={event => setLeagueId(event.target.value)} placeholder={provider === 'sleeper' ? 'Sleeper league ID' : 'ESPN league ID'} /></label>}
              <details className="account-private">
                <summary>League options</summary>
                {provider === 'espn' && <label>Season<input type="number" inputMode="numeric" required min="2000" value={season}
                  onChange={event => setSeason(Number(event.target.value))} /></label>}
                <label>Nickname <span className="optional">optional</span>
                  <input value={nickname} onChange={event => setNickname(event.target.value)} placeholder="Shiva 2.0" /></label>
              </details>
              {provider === 'espn' && <details className="account-private">
                <summary>Private ESPN league</summary>
                <label>SWID<input type="password" value={swid} onChange={event => setSwid(event.target.value)} /></label>
                <label>espn_s2<input type="password" value={espnS2} onChange={event => setEspnS2(event.target.value)} /></label>
                <p>Saved in this browser for automatic ESPN refresh. Reconnect on a new device.</p>
              </details>}
            </>}
            {error && <p className="account-error" role="status">{error}</p>}
            {(provider !== 'yahoo' || preview || (yahoo?.configured && yahoo.connected && leagueId)) && <button type="submit" className="account-submit" disabled={busy || discovering || Boolean(preview && !teamId)}>{busy ? (preview ? 'Saving Team…' : 'Finding League…') : preview ? 'Save Team' : 'Find League'}</button>}
          </form>
          {(!addRequested || needsLeague) && <button type="button" className="account-signout" disabled={busy} onClick={signOut}>Sign Out</button>}
        </div> : <>
          {addRequested && <p className="account-returning">Sign in to save leagues to your Shiva account.</p>}
          <form className="account-form" onSubmit={submit}>
            {mode === 'signup' ? <div className="account-name-grid"><label>First name<input type="text" autoComplete="given-name" required value={firstName} onChange={(event) => setFirstName(event.target.value)} /></label><label>Last name<input type="text" autoComplete="family-name" required value={lastName} onChange={(event) => setLastName(event.target.value)} /></label></div> : null}
            <label>Email<input name="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label>Password<input key={mode} name="password" type="password" minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required /></label>
            {mode === 'signup' && <small>Use at least eight characters.</small>}
            {mode === 'signin' && <a className="settings-link" href="/reset-password">Forgot password?</a>}
            {error && <p className="account-error" role="status">{error}</p>}
            <button type="submit" className="account-submit" disabled={busy}>{busy ? 'Working…' : mode === 'signin' ? 'Sign In' : 'Create Account'}</button>
          </form>
          <button type="button" className="shiva-welcome-skip" disabled={busy} onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError('') }}>
            {mode === 'signin' ? 'Create an account' : 'Already have an account? Log in'}
          </button>
        </>}
      </section>
    </div>, document.body) : null}
  </>
}
