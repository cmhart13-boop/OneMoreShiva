'use client'

import { createContext, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { getSession } from '../lib/client-session'
import { FEEDBACK_CATEGORIES, MAX_FEEDBACK_LENGTH, type FeedbackCategory } from '../lib/feedback'

type FeedbackUser = { id: string; name: string; email: string }
type Access = { isOwner: boolean; unreadCount: number; user: FeedbackUser }
type PageContext = { pageName: string; pagePath: string; leagueContext?: { provider: string; leagueId: string; leagueName: string } }
type ComposerControls = { open: (trigger?: HTMLElement) => void }
type FeedbackContextValue = {
  access: Access | null
  accessState: 'loading' | 'ready' | 'signed-out' | 'error'
  refreshAccess: () => Promise<void>
  invalidateAccess: () => void
  openFeedback: (trigger?: HTMLElement) => void
  setPage: (context: PageContext) => void
}
const FeedbackContext = createContext<FeedbackContextValue | null>(null)
const REFRESH_EVENT = 'shiva:feedback-updated'

export function useFeedback() { return useContext(FeedbackContext) }

export function FeedbackTrigger({ className = '' }: { className?: string }) {
  const context = useFeedback()
  if (!context?.access) return null
  return <button type="button" className={`feedback-header-trigger ${className}`.trim()}
    aria-label="Share Feedback" aria-haspopup="dialog" title="Share Feedback"
    onClick={event => context.openFeedback(event.currentTarget)}>
    <svg aria-hidden="true" viewBox="0 0 26 26" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15.5 3H5a1.5 1.5 0 0 0-1.5 1.5v17A1.5 1.5 0 0 0 5 23h14a1.5 1.5 0 0 0 1.5-1.5V18" />
      <path d="M7 7.5c1.1-1 1.6 1 2.8 0s1.8.7 3.2 0M7 11c.9-.8 1.5.8 2.4 0s1.5.7 2.6 0M7 14.5c.8-.7 1.2.7 2 0s1.1.5 1.5 0M7 18c.9-.8 1.5.8 2.4 0s1.5.6 2.6 0" />
      <path d="m15 17 1-4 6.7-7.6a1.6 1.6 0 0 1 2.4 2.1L18.4 15 15 17Z" />
      <path d="m21 7.3 2.4 2.1" />
    </svg>
    <span>Share Feedback</span>
  </button>
}

export function FeedbackPageContext({ pageName, provider, leagueId, leagueName }: {
  pageName: string; provider?: string; leagueId?: string; leagueName?: string
}) {
  const context = useFeedback()
  const pathname = usePathname()
  const setPage = context?.setPage
  useEffect(() => {
    setPage?.({ pageName, pagePath: pathname, ...(provider && leagueId ? { leagueContext: { provider, leagueId, leagueName: leagueName || leagueId } } : {}) })
  }, [setPage, pathname, pageName, provider, leagueId, leagueName])
  return null
}

export function FeedbackInboxLink({ className = '' }: { className?: string }) {
  const context = useFeedback()
  if (!context?.access?.isOwner) return null
  return <Link className={`feedback-inbox-link ${className}`} href="/feedback-inbox" title="Feedback Inbox" aria-label={`Feedback Inbox${context.access.unreadCount ? `, ${context.access.unreadCount} unread` : ''}`}>
    <FeedbackIcon inbox /><span>Feedback Inbox</span>
    {context.access.unreadCount > 0 && <b className="feedback-count" aria-label={`${context.access.unreadCount} unread submissions`}>{context.access.unreadCount > 99 ? '99+' : context.access.unreadCount}</b>}
  </Link>
}

export function FeedbackIcon({ inbox = false }: { inbox?: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {inbox ? <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></> : <><path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-1 1V11.5a8.5 8.5 0 0 1 17 0Z" /><path d="M7 9h9M7 13h6" /></>}
  </svg>
}

export default function FeedbackProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [access, setAccess] = useState<Access | null>(null)
  const [accessState, setAccessState] = useState<FeedbackContextValue['accessState']>('loading')
  const [page, setPage] = useState<PageContext | null>(null)
  const sequence = useRef(0)
  const content = useRef<HTMLDivElement>(null)
  const composer = useRef<ComposerControls | null>(null)
  const openFeedback = useCallback((trigger?: HTMLElement) => composer.current?.open(trigger), [])
  const refreshAccess = useCallback(async () => {
    const revision = ++sequence.current
    try {
      let response = await fetch('/api/feedback/access', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
      if (response.status === 401) {
        if (revision === sequence.current) setAccess(null)
        const renewed = await getSession()
        if (renewed.ok && (await renewed.json()).user) response = await fetch('/api/feedback/access', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
      }
      if (revision !== sequence.current) return
      if (response.status === 401) { setAccess(null); setAccessState('signed-out'); return }
      if (response.status === 403) { setAccess(null); setAccessState('error'); return }
      const result = await response.json()
      if (!response.ok || !result.user?.id) throw new Error('Feedback could not be loaded.')
      if (revision !== sequence.current) return
      setAccess(result)
      setAccessState('ready')
    } catch { if (revision === sequence.current) setAccessState('error') }
  }, [])
  const invalidateAccess = useCallback(() => { sequence.current++; setAccess(null); setAccessState('loading'); void refreshAccess() }, [refreshAccess])
  useEffect(() => {
    void refreshAccess()
    const refresh = () => { if (document.visibilityState === 'visible') void refreshAccess() }
    const authChanged = () => {
      sequence.current++
      setAccess(null)
      setAccessState('loading')
      void refreshAccess()
    }
    const storage = (event: StorageEvent) => { if (event.key === 'shiva-signed-out-at') authChanged() }
    window.addEventListener('shiva:auth-changed', authChanged)
    window.addEventListener(REFRESH_EVENT, refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', storage)
    document.addEventListener('visibilitychange', refresh)
    const interval = window.setInterval(refresh, 60000)
    return () => {
      sequence.current++
      window.clearInterval(interval)
      window.removeEventListener('shiva:auth-changed', authChanged)
      window.removeEventListener(REFRESH_EVENT, refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', storage)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refreshAccess])
  const currentPage = page?.pagePath === pathname ? page : {
    pagePath: pathname,
    pageName: pathname === '/settings' ? 'Settings' : pathname === '/feedback-inbox' ? 'Feedback Inbox' : pathname === '/reset-password' ? 'Account recovery' : 'Home',
  }
  return <FeedbackContext.Provider value={{ access, accessState, refreshAccess, invalidateAccess, openFeedback, setPage }}>
    <div ref={content} id="shiva-page-content">{children}</div>
    {access && <FeedbackComposer key={access.user.id} user={access.user} page={currentPage} content={content} controls={composer} onSent={refreshAccess} />}
  </FeedbackContext.Provider>
}

type Draft = { clientRequestId: string; categories: FeedbackCategory[]; message: string; source: PageContext; senderName?: string; deliveryPending?: boolean }
const newDraft = (source: PageContext): Draft => ({ clientRequestId: crypto.randomUUID(), categories: [], message: '', source })

function FeedbackComposer({ user, page, content, controls, onSent }: {
  user: FeedbackUser; page: PageContext; content: { current: HTMLDivElement | null }; controls: { current: ComposerControls | null }; onSent: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<{ id: string; createdAt: string } | null>(null)
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null)
  const dialog = useRef<HTMLElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const sending = useRef(false)
  const alive = useRef(true)
  const lifetime = useRef<AbortController | null>(null)
  const confirmed = useRef(false)
  const key = 'shiva-feedback-draft:' + user.id
  const needsName = !user.name?.trim() || user.name === user.email
  const locked = busy || draft?.deliveryPending === true
  useEffect(() => {
    alive.current = true
    lifetime.current = new AbortController()
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) || 'null')
      if (stored && typeof stored.message === 'string' && stored.message.length <= MAX_FEEDBACK_LENGTH &&
          typeof stored.clientRequestId === 'string' && Array.isArray(stored.categories) &&
          stored.categories.every((id: string) => FEEDBACK_CATEGORIES.some(category => category.id === id)) &&
          typeof stored.source?.pageName === 'string' && typeof stored.source?.pagePath === 'string') setDraft(stored)
    } catch { /* An unavailable browser store does not prevent an in-memory draft. */ }
    return () => { alive.current = false; lifetime.current?.abort() }
  }, [key])
  useEffect(() => {
    if (confirmed.current) {
      try { sessionStorage.removeItem(key) } catch { /* Confirmed delivery is retained in the receipt. */ }
      return
    }
    if (!draft) return
    try { sessionStorage.setItem(key, JSON.stringify(draft)) } catch { /* Keep the current draft in memory. */ }
  }, [draft, key])
  useEffect(() => {
    if (!open) return
    const view = window.visualViewport
    const update = () => setViewport({ height: view?.height || window.innerHeight, top: view?.offsetTop || 0 })
    update()
    view?.addEventListener('resize', update)
    view?.addEventListener('scroll', update)
    return () => { view?.removeEventListener('resize', update); view?.removeEventListener('scroll', update) }
  }, [open])
  useEffect(() => {
    if (!open) return
    const priorOverflow = document.body.style.overflow
    const shell = content.current
    const otherDialogs = [...document.querySelectorAll<HTMLElement>('.account-overlay, .shiva-welcome')].map(element => ({ element, wasInert: element.inert }))
    if (shell) shell.inert = true
    otherDialogs.forEach(({ element }) => { element.inert = true })
    document.body.style.overflow = 'hidden'
    dialog.current?.focus({ preventScroll: true })
    return () => {
      if (shell) shell.inert = false
      otherDialogs.forEach(({ element, wasInert }) => { element.inert = wasInert })
      document.body.style.overflow = priorOverflow
      const restore = lastFocus.current?.isConnected ? lastFocus.current : document.querySelector<HTMLButtonElement>('.feedback-header-trigger')
      restore?.focus({ preventScroll: true })
    }
  }, [open, content])

  function begin(trigger?: HTMLElement) {
    lastFocus.current = trigger || (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    if (receipt) { setOpen(true); return }
    const connecting = document.querySelector('.account-overlay .account-league-form')
    const source = connecting?.getClientRects().length ? { pageName: 'Connecting Leagues', pagePath: page.pagePath } : page
    if (!draft || (!draft.message && !draft.categories.length)) { confirmed.current = false; setDraft(newDraft(source)) }
    setOpen(true)
  }
  useImperativeHandle(controls, () => ({ open: begin }))
  function edit(changes: Partial<Draft>) {
    if (sending.current || draft?.deliveryPending) return
    setError('')
    setDraft(value => ({ ...(value || newDraft(page)), ...changes, clientRequestId: crypto.randomUUID() }))
  }
  function toggle(category: FeedbackCategory) {
    const selected = draft?.categories || []
    edit({ categories: selected.includes(category) ? selected.filter(id => id !== category) : [...selected, category] })
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!draft || sending.current) return
    if (!draft.categories.length) { setError('Choose at least one topic. You can select several.'); return }
    if (!draft.message.trim()) { setError('Add a message with your feedback.'); return }
    if (needsName && !draft.senderName?.trim()) { setError('Add your name so Chris knows who sent the feedback.'); return }
    sending.current = true
    setBusy(true)
    setError('')
    try {
      // Refresh an expired login before posting, and never send a previous user's draft as a new account.
      const session = await getSession()
      const account = session.ok ? (await session.json()).user : null
      if (!alive.current) return
      if (!account || account.id !== user.id) throw new Error('Please sign in to this account again. Your feedback draft is saved.')
      if (needsName) {
        const profile = await fetch('/api/auth/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: draft.senderName?.trim(), username: account.username || '', expectedUserId: user.id }),
          signal: AbortSignal.any([AbortSignal.timeout(12000), lifetime.current!.signal]) })
        const savedProfile = await profile.json()
        if (!alive.current) return
        if (!profile.ok || !savedProfile.user?.id) throw new Error(savedProfile.error || 'Your name could not be saved. Please try again.')
        await onSent()
        if (!alive.current) return
      }
      // Preserve the exact payload while delivery is uncertain. Retrying confirms the same submission.
      const pendingDraft = { ...draft, deliveryPending: true }
      setDraft(pendingDraft)
      try { sessionStorage.setItem(key, JSON.stringify(pendingDraft)) } catch { /* Keep the payload in memory. */ }
      const response = await fetch('/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.any([AbortSignal.timeout(25000), lifetime.current!.signal]),
        body: JSON.stringify({ clientRequestId: draft.clientRequestId, expectedUserId: user.id, categories: draft.categories, message: draft.message, ...draft.source }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.id || !result.createdAt) {
        if (!draft.deliveryPending && response.status >= 400 && response.status < 500) setDraft({ ...draft, deliveryPending: false })
        throw new Error(result.error || 'We could not confirm delivery. Your draft is saved; please try submitting again.')
      }
      if (!alive.current) return
      confirmed.current = true
      try { sessionStorage.removeItem(key) } catch { /* Receipt still confirms successful storage. */ }
      setDraft(null)
      setReceipt(result)
      void onSent()
    } catch (problem) {
      if (alive.current) setError(problem instanceof Error && problem.name !== 'TimeoutError' && problem.name !== 'TypeError'
        ? problem.message : 'We could not confirm delivery. Your draft is saved; try submitting again. A retry will not send a duplicate.')
    } finally {
      sending.current = false
      if (alive.current) setBusy(false)
    }
  }
  return <>
    {open && <div className="feedback-overlay" style={viewport ? { height: viewport.height, top: viewport.top, bottom: 'auto' } : undefined}
      onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false) }}>
      <section ref={dialog} tabIndex={-1} className={`feedback-dialog${viewport && viewport.height < 500 ? ' feedback-short-viewport' : ''}`} role="dialog" aria-modal="true" aria-labelledby="feedback-title"
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); setOpen(false) }
          if (event.key !== 'Tab') return
          const controls = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]') || [])].filter(element => element.getClientRects().length)
          const first = controls[0], last = controls[controls.length - 1]
          if (!first) { event.preventDefault(); return }
          if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus() }
          else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus() }
        }}>
        <header className="feedback-dialog-header"><div><span className="feedback-eyebrow">Help shape Shiva</span><h2 id="feedback-title">{receipt ? 'Feedback received' : 'Share your feedback'}</h2></div>
          <button className="feedback-icon-button" type="button" aria-label={receipt ? 'Close feedback' : 'Minimize feedback and keep draft'} title={receipt ? 'Close' : 'Minimize and keep draft'} onClick={() => setOpen(false)}>{receipt ? '×' : '−'}</button>
        </header>
        {receipt ? <div className="feedback-receipt" role="status">
          <span className="feedback-receipt-check" aria-hidden="true">✓</span><h3>Thank you, {user.name.split(' ')[0] || 'Shiva manager'}.</h3>
          <p>Your full message is saved in Chris’s private Feedback Inbox, with your name and email.</p>
          <small>Submission {receipt.id.slice(0, 8)}</small>
          <button className="feedback-primary" type="button" onClick={() => { setOpen(false); setReceipt(null) }}>Done</button>
          <button className="feedback-text-button" type="button" onClick={() => { confirmed.current = false; setReceipt(null); setDraft(newDraft(page)) }}>Send more feedback</button>
        </div> : <form className="feedback-form" onSubmit={submit}>
          <div className="feedback-form-scroll">
            <p className="feedback-intro">Please share your honest feedback on how we can improve Shiva IQ. Your feedback on app changes, ideas, tools/features, etc. is greatly appreciated. Tell us what you want out of this app, and we will find a way to build it for you!</p>
            <div className="feedback-source"><span>About</span><strong>{draft?.source.pageName || page.pageName}</strong></div>
            <fieldset className="feedback-topics" disabled={locked}><legend>What is it about? <span>Select all that apply.</span></legend>
              <div>{FEEDBACK_CATEGORIES.map(category => <label key={category.id} className={draft?.categories.includes(category.id) ? 'is-selected' : ''} title={category.description}>
                <input type="checkbox" checked={!!draft?.categories.includes(category.id)} onChange={() => toggle(category.id)} />
                <span>{category.label}</span>
              </label>)}</div>
            </fieldset>
            <label className="feedback-message-label" htmlFor="feedback-message">Your feedback</label>
            <textarea id="feedback-message" value={draft?.message || ''} onChange={event => edit({ message: event.target.value })} disabled={locked} maxLength={MAX_FEEDBACK_LENGTH} rows={5}
              placeholder="Tell us what happened, what you expected, or what you’d like to see. Include as much detail as you need." aria-describedby="feedback-message-help" />
            <div className="feedback-message-help" id="feedback-message-help"><span>Minimize to check the page. Your draft stays here.</span><span>{(draft?.message.length || 0).toLocaleString()} / {MAX_FEEDBACK_LENGTH.toLocaleString()}</span></div>
            <div className="feedback-sender"><span>Sending as</span>{needsName ? <label className="feedback-name-label">Your full name<input autoComplete="name" maxLength={120} value={draft?.senderName || ''} onChange={event => edit({ senderName: event.target.value })} disabled={locked} placeholder="First and last name" /></label> : <strong>{user.name}</strong>}<small>{user.email}</small></div>
          </div>
          {draft?.deliveryPending && !busy && !error && <p className="feedback-pending feedback-form-notice" role="status">Delivery is not confirmed yet. Confirm delivery to safely retry your original message.</p>}
          {error && <p className="feedback-error feedback-form-notice" role="alert">{error}</p>}
          <footer className="feedback-form-footer"><small>Only Chris can read your feedback.</small><button className="feedback-primary" type="submit" disabled={busy}>{busy ? 'Sending…' : draft?.deliveryPending ? 'Confirm delivery' : 'Submit feedback'}<span aria-hidden="true"> →</span></button></footer>
        </form>}
      </section>
    </div>}
  </>
}
