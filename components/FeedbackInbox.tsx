'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { FEEDBACK_CATEGORIES, type FeedbackCategory, type FeedbackMessage, type FeedbackStatus, type FeedbackSummary } from '../lib/feedback'
import { FeedbackIcon, FeedbackTrigger, useFeedback } from './FeedbackProvider'

type Folder = 'inbox' | 'unread' | 'archived' | 'all'
const folders: { id: Folder; label: string }[] = [{ id: 'inbox', label: 'Inbox' }, { id: 'unread', label: 'Unread' }, { id: 'archived', label: 'Archived' }, { id: 'all', label: 'All feedback' }]
const statuses: { id: FeedbackStatus; label: string }[] = [{ id: 'open', label: 'Open' }, { id: 'in_review', label: 'In review' }, { id: 'resolved', label: 'Resolved' }, { id: 'archived', label: 'Archived' }]
const statusLabel = (status: FeedbackStatus) => statuses.find(item => item.id === status)?.label || status
const shortDate = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const fullDate = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export default function FeedbackInbox() {
  const feedback = useFeedback()
  return <main className="feedback-inbox-page">
    <header className="feedback-inbox-header"><Link href="/" className="feedback-icon-button" aria-label="Back to Shiva">‹</Link>
      <div><span className="feedback-eyebrow">Your private workspace</span><h1>Feedback Inbox</h1></div><FeedbackTrigger />
    </header>
    {!feedback || feedback.accessState === 'loading' ? <div className="feedback-empty" role="status">Checking your account…</div>
      : !feedback.access ? <div className="feedback-empty"><h2>{feedback.accessState === 'signed-out' ? 'Sign in to continue' : 'Your inbox could not load'}</h2>
        <p>{feedback.accessState === 'signed-out' ? 'This inbox is private to the Shiva app owner.' : 'Your feedback remains saved. Try loading your account again.'}</p>
        {feedback.accessState === 'signed-out' ? <Link className="feedback-primary" href="/">Go to sign in</Link> : <button className="feedback-primary" onClick={() => void feedback.refreshAccess()}>Try again</button>}
      </div>
      : !feedback.access.isOwner ? <div className="feedback-empty"><FeedbackIcon inbox /><h2>This inbox is private</h2><p>Only the app owner can open feedback submissions. Use Share Feedback at the top of the page to send your own feedback.</p><Link className="feedback-primary" href="/">Back to Shiva</Link></div>
      : <InboxContents key={feedback.access.user.id} />}
  </main>
}

function Categories({ categories }: { categories: FeedbackCategory[] }) {
  return <span className="feedback-tags">{categories.map(id => <span key={id}>{FEEDBACK_CATEGORIES.find(category => category.id === id)?.label || id}</span>)}</span>
}

function InboxContents() {
  const feedback = useFeedback()!
  const [folder, setFolder] = useState<Folder>('inbox')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [messages, setMessages] = useState<FeedbackSummary[]>([])
  const [total, setTotal] = useState(0)
  const [unreadCount, setUnreadCount] = useState(feedback.access?.unreadCount || 0)
  const [hasMore, setHasMore] = useState(false)
  const [offset, setOffset] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<FeedbackMessage | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [saving, setSaving] = useState(false)
  const detailRequest = useRef<AbortController | null>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const rowTrigger = useRef<HTMLButtonElement | null>(null)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; detailRequest.current?.abort() } }, [])
  useEffect(() => { setUnreadCount(feedback.access?.unreadCount || 0) }, [feedback.access?.unreadCount])
  useEffect(() => { const timer = window.setTimeout(() => { setQuery(search.trim()); setOffset(0) }, 250); return () => window.clearTimeout(timer) }, [search])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const params = new URLSearchParams({ folder, offset: String(offset), limit: '30' })
    if (category) params.set('category', category)
    if (query) params.set('q', query)
    void fetch('/api/feedback?' + params, { cache: 'no-store', signal: controller.signal }).then(async response => {
      const result = await response.json()
      if (!response.ok) {
        if ([401, 403].includes(response.status)) { setMessages([]); setDetail(null); feedback.invalidateAccess() }
        throw new Error(result.error || 'The inbox could not load.')
      }
      if (!Array.isArray(result.messages)) throw new Error('The inbox returned an incomplete response.')
      if (controller.signal.aborted) return
      setMessages(items => offset ? [...items.filter(item => !result.messages.some((next: FeedbackSummary) => next.id === item.id)), ...result.messages] : result.messages)
      setTotal(result.total)
      setUnreadCount(result.unreadCount)
      setHasMore(result.hasMore)
    }).catch(problem => { if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : 'The inbox could not load.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [folder, category, query, offset, refresh, feedback.refreshAccess, feedback.invalidateAccess])
  const applyMessage = useCallback((updated: FeedbackMessage) => {
    setDetail(current => current?.id === updated.id ? updated : current)
    setMessages(items => items.map(item => item.id === updated.id ? { ...item, ...updated } : item))
    void feedback.refreshAccess()
  }, [feedback.refreshAccess])
  async function openMessage(message: FeedbackSummary, button: HTMLButtonElement) {
    rowTrigger.current = button
    detailRequest.current?.abort()
    const controller = new AbortController()
    detailRequest.current = controller
    setSelectedId(message.id)
    setDetail(null)
    setDetailLoading(true)
    setDetailError('')
    try {
      const response = await fetch('/api/feedback/' + encodeURIComponent(message.id), { cache: 'no-store', signal: controller.signal })
      const result = await response.json()
      if ([401, 403].includes(response.status)) { setMessages([]); setDetail(null); feedback.invalidateAccess(); return }
      if (!response.ok || !result.message?.id) throw new Error(result.error || 'This submission could not load.')
      if (controller.signal.aborted) return
      const full: FeedbackMessage = result.message
      setDetail(full)
      setDetailLoading(false)
      requestAnimationFrame(() => detailHeading.current?.focus({ preventScroll: true }))
      if (!full.readAt) {
        const updated = await fetch('/api/feedback/' + encodeURIComponent(message.id), { method: 'PATCH', signal: controller.signal,
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isRead: true }) })
        const saved = await updated.json()
        if ([401, 403].includes(updated.status)) { setMessages([]); setDetail(null); feedback.invalidateAccess(); return }
        if (!updated.ok || !saved.message?.id) throw new Error(saved.error || 'The message opened, but it could not be marked as read. Try again.')
        if (!controller.signal.aborted) { applyMessage(saved.message); setUnreadCount(count => Math.max(0, count - 1)) }
      }
    } catch (problem) { if (!controller.signal.aborted) setDetailError(problem instanceof Error ? problem.message : 'This submission could not load.') }
    finally { if (!controller.signal.aborted) setDetailLoading(false) }
  }
  function closeDetail() {
    detailRequest.current?.abort()
    setSelectedId('')
    setDetail(null)
    setDetailError('')
    if (folder === 'unread' || detail?.status === 'archived') { setOffset(0); setRefresh(value => value + 1) }
    requestAnimationFrame(() => rowTrigger.current?.isConnected && rowTrigger.current.focus({ preventScroll: true }))
  }
  async function updateMessage(changes: { isRead?: boolean; status?: FeedbackStatus }) {
    if (!detail || saving) return
    setSaving(true)
    setDetailError('')
    try {
      const response = await fetch('/api/feedback/' + encodeURIComponent(detail.id), { method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes), signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if ([401, 403].includes(response.status)) { setMessages([]); setDetail(null); feedback.invalidateAccess(); return }
      if (!response.ok || !result.message?.id) throw new Error(result.error || 'Your change could not be saved.')
      if (!mounted.current) return
      applyMessage(result.message)
      if (changes.status) { setOffset(0); setRefresh(value => value + 1) }
      if (changes.isRead !== undefined && Boolean(detail.readAt) !== changes.isRead) setUnreadCount(count => Math.max(0, count + (changes.isRead ? -1 : 1)))
    } catch (problem) { if (mounted.current) setDetailError(problem instanceof Error ? problem.message : 'Your change could not be saved.') }
    finally { if (mounted.current) setSaving(false) }
  }
  return <>
    <div className="feedback-inbox-intro"><p>Every submission, in full. Visible only to you.</p><span><b>{unreadCount}</b> unread</span></div>
    <div className={`feedback-inbox-workspace${selectedId ? ' feedback-has-selection' : ''}`}>
      <section className="feedback-list-panel" aria-label="Feedback messages">
        <nav className="feedback-folders" aria-label="Feedback folders">{folders.map(item => <button key={item.id} type="button" aria-pressed={folder === item.id}
          onClick={() => { setFolder(item.id); setOffset(0) }}>{item.label}</button>)}</nav>
        <div className="feedback-inbox-filters"><label><span className="feedback-sr-only">Search feedback</span><input type="search" placeholder="Search messages, names, or emails" value={search} maxLength={200} onChange={event => setSearch(event.target.value)} /></label>
          <label><span className="feedback-sr-only">Filter by topic</span><select value={category} onChange={event => { setCategory(event.target.value); setOffset(0) }}><option value="">All topics</option>{FEEDBACK_CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        </div>
        <div className="feedback-list-toolbar"><span aria-live="polite">{loading && !messages.length ? 'Loading…' : `${total} ${total === 1 ? 'submission' : 'submissions'}`}</span><button type="button" onClick={() => { setOffset(0); setRefresh(value => value + 1) }} disabled={loading}>Refresh</button></div>
        {error && <p className="feedback-error" role="alert">{error}</p>}
        <div className="feedback-message-list" aria-busy={loading}>{messages.map(message => <button type="button" className={`feedback-message-row${!message.readAt ? ' is-unread' : ''}${selectedId === message.id ? ' is-active' : ''}`} key={message.id}
          aria-label={`Open ${message.readAt ? '' : 'unread '}feedback from ${message.senderName || message.senderEmail}: ${message.pageName}`} onClick={event => void openMessage(message, event.currentTarget)}>
          <span className="feedback-row-heading"><span className="feedback-read-dot" aria-hidden="true" /><strong>{message.senderName || message.senderEmail}</strong><time dateTime={message.createdAt}>{shortDate(message.createdAt)}</time></span>
          <span className="feedback-row-email">{message.senderEmail}</span><span className="feedback-row-preview">{message.preview}</span>
          <Categories categories={message.categories} /><span className="feedback-row-meta">{message.pageName}<span className={`feedback-status status-${message.status}`}>{statusLabel(message.status)}</span></span>
        </button>)}</div>
        {!loading && !error && messages.length === 0 && <div className="feedback-empty"><FeedbackIcon inbox /><h2>{query || category ? 'No matching feedback' : folder === 'unread' ? 'You’re all caught up' : 'No feedback here yet'}</h2><p>{query || category ? 'Try a different search or topic.' : 'New submissions will appear here as individual messages.'}</p></div>}
        {hasMore && <button type="button" className="feedback-load-more" disabled={loading} onClick={() => setOffset(messages.length)}>{loading ? 'Loading…' : 'Load more submissions'}</button>}
      </section>
      <section className="feedback-detail-panel" aria-label="Selected feedback">
        {selectedId ? <>
          <button type="button" className="feedback-detail-back" onClick={closeDetail}>‹ Back to messages</button>
          {detailLoading && <p className="feedback-empty" role="status">Opening submission…</p>}
          {detailError && <p className="feedback-error" role="alert">{detailError}</p>}
          {detail && <article className="feedback-full-message">
            <header><span className="feedback-eyebrow">Feedback from</span><h2 ref={detailHeading} tabIndex={-1}>{detail.senderName || detail.senderEmail}</h2><span className="feedback-detail-email">{detail.senderEmail}</span><time dateTime={detail.createdAt}>{fullDate(detail.createdAt)}</time></header>
            <Categories categories={detail.categories} />
            <div className="feedback-detail-context"><strong>{detail.pageName}</strong>{detail.leagueContext?.leagueName && <span>{detail.leagueContext.leagueName}{detail.leagueContext.provider ? ` · ${detail.leagueContext.provider.toUpperCase()}` : ''}</span>}<span>{detail.pagePath}</span></div>
            <div className="feedback-original-message">{detail.message}</div>
            <footer className="feedback-detail-actions"><label>Status<select aria-label="Submission status" value={detail.status} disabled={saving} onChange={event => void updateMessage({ status: event.target.value as FeedbackStatus })}>{statuses.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
              <button type="button" disabled={saving} onClick={() => void updateMessage({ isRead: !detail.readAt })}>{detail.readAt ? 'Mark unread' : 'Mark read'}</button>
              <button type="button" disabled={saving} onClick={() => void updateMessage({ status: detail.status === 'archived' ? 'open' : 'archived' })}>{detail.status === 'archived' ? 'Move to inbox' : 'Archive'}</button>
            </footer><small className="feedback-message-id">Submission {detail.id}</small>
          </article>}
        </> : <div className="feedback-empty feedback-detail-placeholder"><FeedbackIcon inbox /><h2>Open a submission</h2><p>Select a message to read the full feedback and manage its status.</p></div>}
      </section>
    </div>
  </>
}
