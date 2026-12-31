'use client'

import { FormEvent, useEffect, useState } from 'react'
import type { SavedLeague } from '../lib/types'
import { FeedbackInboxLink } from './FeedbackProvider'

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

type Layout = { theme: 'dark' | 'light'; density: 'compact' | 'comfortable' }
type Preset = Layout & { name: string }
const standard: Layout = { theme: 'dark', density: 'compact' }

function Appearance({ userId }: { userId: string }) {
  const [layout, setLayout] = useState<Layout>(standard)
  const [presets, setPresets] = useState<Preset[]>([])
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const key = 'shiva-layouts:' + userId
  useEffect(() => {
    const { theme, density } = document.documentElement.dataset
    setLayout({ theme: theme === 'light' ? theme : 'dark', density: density === 'comfortable' ? density : 'compact' })
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]')
      if (Array.isArray(list)) setPresets(list.filter(item => typeof item?.name === 'string' &&
        ['dark', 'light'].includes(item.theme) && ['compact', 'comfortable'].includes(item.density)))
    } catch { setMessage('Saved layouts could not be loaded on this device.') }
  }, [key])

  function apply({ theme, density }: Layout, status = '') {
    setLayout({ theme, density })
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.density = density
    document.querySelectorAll('meta[name="theme-color"]').forEach(meta =>
      meta.setAttribute('content', theme === 'light' ? '#f5f7fa' : '#0f1011'))
    try {
      localStorage.setItem('shiva-theme', theme)
      localStorage.setItem('shiva-density', density)
      setMessage(status)
    } catch { setMessage('This browser could not save the changes for your next visit.') }
  }

  function store(list: Preset[], status: string) {
    try {
      localStorage.setItem(key, JSON.stringify(list))
      setPresets(list)
      setName('')
      setMessage(status)
    } catch { setMessage('This browser could not save your layouts.') }
  }

  const title = name.trim()
  const duplicate = presets.some(item => item.name.toLowerCase() === title.toLowerCase())
  return <>
    <fieldset className="theme-picker"><legend>Appearance</legend>
      {(['dark', 'light'] as const).map(theme => <label key={theme}>
        <span className={'theme-swatch ' + theme} aria-hidden="true">Aa</span>
        <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
        <input type="radio" name="theme" checked={layout.theme === theme} onChange={() => apply({ ...layout, theme })} />
      </label>)}
    </fieldset>
    <fieldset className="theme-picker"><legend>Row spacing</legend>
      {(['compact', 'comfortable'] as const).map(density => <label key={density}>
        <span aria-hidden="true" className={'density-swatch ' + density} />
        <span>{density === 'compact' ? 'Compact' : 'Comfortable'}</span>
        <input type="radio" name="density" checked={layout.density === density} onChange={() => apply({ ...layout, density })} />
      </label>)}
    </fieldset>
    <section className="settings-subsection layout-presets">
      <h3>Saved layouts</h3>
      <p>Save a theme and spacing combination on this device.</p>
      {presets.map(item => <div className="layout-item" key={item.name}>
        <div><strong>{item.name}</strong><small>{item.theme} · {item.density}</small></div>
        <button type="button" className="settings-link" aria-label={'Apply ' + item.name} onClick={() => apply(item, item.name + ' applied.')}>Apply</button>
        <button type="button" className="settings-link" aria-label={'Delete ' + item.name} onClick={() => store(presets.filter(p => p !== item), 'Layout deleted.')}>Delete</button>
      </div>)}
      <form className="settings-form" onSubmit={event => {
        event.preventDefault()
        if (title && !duplicate) store([...presets, { ...layout, name: title }], title + ' saved.')
      }}>
        <label>Layout name<input value={name} onChange={event => setName(event.target.value)} maxLength={48} placeholder="Shiva Layout One" required /></label>
        {duplicate && <small>Choose another name for this layout.</small>}
        <button className="settings-primary" disabled={!title || duplicate}>Save layout</button>
      </form>
      <button type="button" className="settings-link" onClick={() => apply(standard, 'Default layout restored.')}>Restore default layout</button>
      {message && <p role="status">{message}</p>}
    </section>
  </>
}

type Props = {
  user: AccountUser; error: string; busy: boolean; leagues: SavedLeague[]
  openAccount: () => void; signOut: () => void; saved: (user: AccountUser) => void
}

export default function AccountSettings({ user, busy, error, leagues, openAccount, signOut, saved }: Props) {
  const [tab, setTab] = useState<Tab>('My Account')
  return <>
    <FeedbackInboxLink className="settings-feedback-entry" />
    <nav className="settings-tabs" aria-label="Settings sections">{tabs.map(item =>
      <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</nav>
    <section className="settings-panel" aria-label={tab}>
      {tab === 'App Settings' ? <Appearance key={user.id} userId={user.id} /> : tab === 'Leagues' ? <><h2>My Leagues</h2><ul className="settings-leagues">{leagues.map(league =>
          <li key={league.id}><strong>{league.nickname || league.league_name || league.league_id}</strong><small>{[league.team_name, (league.provider || 'espn').toUpperCase(), league.season].filter(Boolean).join(' · ')}</small></li>)}</ul>
          {!leagues.length && <p>No saved leagues yet.</p>}
          <button className="settings-primary" onClick={openAccount}>Manage leagues</button></>
        : <><h2>My Account</h2><Profile key={user.id} user={user} saved={saved} />
          <button className="settings-link" disabled={busy} onClick={signOut}>Sign out</button></>}
      {error && <p role="alert">{error}</p>}
    </section>
  </>
}
