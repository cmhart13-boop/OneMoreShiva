'use client'

import { FormEvent, useEffect, useState } from 'react'
import type { SavedLeague } from '../lib/types'

export type AccountUser = { id: string; email: string; firstName?: string; lastName?: string; username?: string }
const tabs = ['My Account', 'Leagues', 'App Settings'] as const
type Tab = typeof tabs[number]

function Profile({ user, saved }: { user: AccountUser; saved: (user: AccountUser) => void }) {
  const [name, setName] = useState([user.firstName, user.lastName].filter(Boolean).join(' '))
  const [username, setUsername] = useState(user.username || '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function update(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/auth/profile', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, username }),
      })
      const data = await response.json()
      if (!response.ok || !data.user) throw new Error(data.error || 'Could not save changes.')
      saved(data.user)
      setMessage('Account details saved.')
    } catch (err) { setMessage(err instanceof Error ? err.message : 'Could not save changes.') }
    finally { setBusy(false) }
  }
  return <>
    <form className="settings-form" onSubmit={update}>
      <label>Name<input autoComplete="name" required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Email<input type="email" readOnly value={user.email} /></label>
      <label>Username<input autoCapitalize="none" autoCorrect="off" maxLength={40} value={username} placeholder="Choose a display username" onChange={e => setUsername(e.target.value)} /></label>
      <small>Use your registered email to sign in.</small>
      <button className="settings-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      {message && <p role="status">{message}</p>}
    </form>
    <section className="settings-subsection"><h3>Password</h3><span aria-label="Password hidden">••••••••</span>
      <a className="settings-link" href="/reset-password">Reset my password</a>
    </section>
  </>
}

function Appearance() {
  const [theme, setTheme] = useState('dark')
  useEffect(() => { setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark') }, [])
  function select(next: string) {
    setTheme(next)
    document.documentElement.dataset.theme = next
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'light' ? '#f5f7fa' : '#0f1011')
    try { localStorage.setItem('shiva-theme', next) } catch {}
  }
  return <fieldset className="theme-picker"><legend>Appearance</legend>
    {(['dark', 'light'] as const).map(option => <label key={option}>
      <span className={'theme-swatch ' + option} aria-hidden="true">Aa</span>
      <span>{option === 'dark' ? 'Dark' : 'Light'}</span>
      <input type="radio" name="theme" value={option} checked={theme === option} onChange={() => select(option)} />
    </label>)}
  </fieldset>
}

type Props = {
  user: AccountUser; error: string; busy: boolean; leagues: SavedLeague[]
  openAccount: () => void; signOut: () => void; saved: (user: AccountUser) => void
}

export default function AccountSettings({ user, busy, error, leagues, openAccount, signOut, saved }: Props) {
  const [tab, setTab] = useState<Tab>('My Account')
  return <>
    <nav className="settings-tabs" aria-label="Settings sections">{tabs.map(item =>
      <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</nav>
    <section className="settings-panel" aria-label={tab}>
      {tab === 'App Settings' ? <Appearance /> : tab === 'Leagues' ? <><h2>My Leagues</h2><ul className="settings-leagues">{leagues.map(league =>
          <li key={league.id}><strong>{league.nickname || league.league_name || league.league_id}</strong><small>{league.team_name}</small></li>)}</ul>
          {!leagues.length && <p>No saved leagues yet.</p>}
          <button className="settings-primary" onClick={openAccount}>Manage leagues</button></>
        : <><h2>My Account</h2><Profile key={user.id} user={user} saved={saved} />
          <button className="settings-link" disabled={busy} onClick={signOut}>Sign out</button></>}
      {error && <p role="alert">{error}</p>}
    </section>
  </>
}
