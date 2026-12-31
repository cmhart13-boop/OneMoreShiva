import { NextRequest, NextResponse } from 'next/server'
import { sessionUser } from './server-session'
import { supabaseConfig } from './supabase-config'
import { isFeedbackCategory, MAX_FEEDBACK_LENGTH, type FeedbackMessage, type FeedbackSummary, type FeedbackSubmission } from './feedback'

export class FeedbackError extends Error {
  constructor(message: string, public status = 503) { super(message) }
}

export function feedbackJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } })
}

export function feedbackError(error: unknown) {
  return error instanceof FeedbackError
    ? feedbackJson({ error: error.message }, error.status)
    : feedbackJson({ error: 'Feedback could not be reached. Your message has not been cleared. Please try again.' }, 503)
}

export async function feedbackUser(request: NextRequest) {
  const user = await sessionUser(request)
  if (!user || !user.email || user.isAnonymous) throw new FeedbackError('Sign in to your Shiva account to continue.', 401)
  return user
}

export async function feedbackDb(path: string, access: string, init: RequestInit = {}) {
  const { url, key } = supabaseConfig()
  return fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${access}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    cache: 'no-store', signal: AbortSignal.timeout(12_000),
  })
}

export async function feedbackOwner(access: string, userId: string) {
  const params = new URLSearchParams({ select: 'user_id', user_id: `eq.${userId}`, limit: '1' })
  const response = await feedbackDb(`feedback_owners?${params}`, access)
  if (!response.ok) throw new FeedbackError('The feedback inbox could not be reached. Please try again.')
  const rows = await response.json()
  return Array.isArray(rows) && rows.some(row => row.user_id === userId)
}

export async function requireFeedbackOwner(request: NextRequest) {
  const user = await feedbackUser(request)
  if (!await feedbackOwner(user.access, user.id)) throw new FeedbackError('This inbox is available only to the app owner.', 403)
  return user
}

export async function unreadFeedbackCount(access: string) {
  const params = new URLSearchParams({ select: 'id', read_at: 'is.null', status: 'neq.archived' })
  const response = await feedbackDb(`feedback_submissions?${params}`, access, { method: 'HEAD', headers: { Prefer: 'count=exact' } })
  if (!response.ok) throw new FeedbackError('The feedback inbox could not be reached. Please try again.')
  return Number(response.headers.get('content-range')?.split('/')[1] || 0)
}

export function checkFeedbackMutation(request: NextRequest) {
  const origin = request.headers.get('origin')
  if ((origin && origin !== request.nextUrl.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new FeedbackError('Please send feedback from the Shiva app.', 403)
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new FeedbackError('JSON is required.', 415)
}

export async function feedbackBody(request: NextRequest): Promise<Record<string, unknown>> {
  const maxBytes = 128_000
  if (Number(request.headers.get('content-length') || 0) > maxBytes) throw new FeedbackError('This feedback message is too large.', 413)
  const reader = request.body?.getReader()
  if (!reader) throw new FeedbackError('Enter your feedback before submitting.', 400)
  let size = 0
  let text = ''
  const decoder = new TextDecoder()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) { await reader.cancel(); throw new FeedbackError('This feedback message is too large.', 413) }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally { reader.releaseLock() }
  let body: unknown
  try { body = JSON.parse(text) } catch { throw new FeedbackError('Your feedback could not be read. Please try again.', 400) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new FeedbackError('Your feedback could not be read. Please try again.', 400)
  return body as Record<string, unknown>
}

export function isFeedbackId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function parseFeedback(body: Record<string, unknown>): FeedbackSubmission {
  if (!isFeedbackId(body.clientRequestId)) throw new FeedbackError('Please reopen the feedback form and try again.', 400)
  if (!Array.isArray(body.categories) || !body.categories.length || body.categories.length > 8 || body.categories.some(value => !isFeedbackCategory(value))) {
    throw new FeedbackError('Choose at least one feedback category.', 400)
  }
  if (typeof body.message !== 'string' || !body.message.trim()) throw new FeedbackError('Write your feedback before submitting.', 400)
  if (body.message.length > MAX_FEEDBACK_LENGTH) throw new FeedbackError(`Please keep your message within ${MAX_FEEDBACK_LENGTH.toLocaleString('en-US')} characters.`, 400)
  if (body.message.includes('\0')) throw new FeedbackError('Your message contains an unsupported character.', 400)
  const pageName = typeof body.pageName === 'string' ? body.pageName.trim() : ''
  const pagePath = typeof body.pagePath === 'string' ? body.pagePath.split(/[?#]/, 1)[0] : '/'
  if (pageName.length > 120 || pageName.includes('\0') || !pagePath.startsWith('/') || pagePath.startsWith('//') || pagePath.length > 300 || /[\u0000-\u001f\\]/.test(pagePath)) {
    throw new FeedbackError('The page information could not be read. Please reopen the form.', 400)
  }
  const context = body.leagueContext && typeof body.leagueContext === 'object' && !Array.isArray(body.leagueContext)
    ? body.leagueContext as Record<string, unknown> : {}
  const leagueContext: FeedbackSubmission['leagueContext'] = {}
  for (const key of ['provider', 'leagueId', 'leagueName'] as const) {
    if (typeof context[key] === 'string' && context[key]) {
      if (context[key].length > 200 || context[key].includes('\0')) throw new FeedbackError('The league information is too long. Please reopen the form.', 400)
      leagueContext[key] = context[key]
    }
  }
  return { clientRequestId: body.clientRequestId, categories: [...new Set(body.categories)] as FeedbackSubmission['categories'], message: body.message, pageName: pageName || 'Shiva', pagePath, leagueContext }
}

export const feedbackSelect = 'id,sender_name,sender_email,categories,message,page_name,page_path,league_context,created_at,read_at,status'

export function feedbackRecord(row: any): FeedbackMessage {
  return {
    id: row.id, senderName: row.sender_name, senderEmail: row.sender_email, categories: row.categories,
    preview: String(row.message || '').replace(/\s+/g, ' ').slice(0, 180), message: row.message,
    pageName: row.page_name, pagePath: row.page_path, leagueContext: row.league_context || {},
    createdAt: row.created_at, readAt: row.read_at, status: row.status,
  }
}

export function feedbackSummary(row: any): FeedbackSummary {
  const { message, leagueContext, ...summary } = feedbackRecord(row)
  return summary
}
