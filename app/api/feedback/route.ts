import type { NextRequest } from 'next/server'
import { isFeedbackCategory } from '../../../lib/feedback'
import { checkFeedbackMutation, feedbackBody, feedbackDb, feedbackError, FeedbackError, feedbackJson, feedbackSelect, feedbackSummary, feedbackUser, parseFeedback, requireFeedbackOwner, unreadFeedbackCount } from '../../../lib/feedback-server'

export async function POST(request: NextRequest) {
  try {
    checkFeedbackMutation(request)
    const user = await feedbackUser(request)
    const body = await feedbackBody(request)
    // This optional guard only prevents a draft crossing accounts when cookies change in another tab.
    // The authenticated session and database still supply all sender identity and authorization.
    if ('expectedUserId' in body && body.expectedUserId !== user.id) {
      throw new FeedbackError('Your signed-in account changed. Sign back in to the account that wrote this draft before sending it.', 409)
    }
    const submission = parseFeedback(body)
    const response = await feedbackDb('rpc/submit_feedback', user.access, {
      method: 'POST', body: JSON.stringify({
        p_client_request_id: submission.clientRequestId, p_categories: submission.categories,
        p_message: submission.message, p_page_name: submission.pageName, p_page_path: submission.pagePath,
        p_league_context: submission.leagueContext,
      }),
    })
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}))
      if (failure.code === '23505') throw new FeedbackError('This submission was already sent with different text. Close and reopen the form to send another message.', 409)
      if (failure.code === 'P0429') throw new FeedbackError('You have sent several messages recently. Please wait a few minutes and try again; your draft is still here.', 429)
      if (failure.code === '22023') throw new FeedbackError('Please check your categories and message, then try again.', 400)
      if (failure.code === 'P0400') throw new FeedbackError('Add your name to your Shiva account before sending feedback.', 400)
      if (failure.code === '42501' || [401, 403].includes(response.status)) throw new FeedbackError('Sign in again to send this feedback. Your draft is still here.', 401)
      throw new FeedbackError('Your feedback could not be confirmed as saved. Keep this draft and try Submit again.')
    }
    const receipt = await response.json()
    if (!receipt?.id || !receipt?.createdAt) throw new FeedbackError('Your feedback could not be confirmed as saved. Keep this draft and try Submit again.')
    return feedbackJson({ id: receipt.id, createdAt: receipt.createdAt }, 201)
  } catch (error) { return feedbackError(error) }
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireFeedbackOwner(request)
    const search = request.nextUrl.searchParams
    const folder = search.get('folder') || 'inbox'
    const category = search.get('category') || ''
    const q = (search.get('q') || '').trim()
    const offset = Number(search.get('offset') || 0)
    const limit = Number(search.get('limit') || 30)
    if (!['inbox', 'unread', 'archived', 'all'].includes(folder) || (category && !isFeedbackCategory(category)) || !Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100 || q.length > 200) {
      throw new FeedbackError('Choose a valid inbox filter.', 400)
    }
    const params = new URLSearchParams({ select: feedbackSelect, order: 'created_at.desc,id.desc', offset: String(offset), limit: String(limit) })
    if (folder === 'archived') params.set('status', 'eq.archived')
    else if (folder !== 'all') params.set('status', 'neq.archived')
    if (folder === 'unread') params.set('read_at', 'is.null')
    if (category) params.set('categories', `cs.{${category}}`)
    if (q) {
      // A quoted PostgREST operand keeps commas/parentheses in a user's search as text.
      const literal = q.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[%_*]/g, '\\$&')
      params.set('or', `(sender_name.ilike."*${literal}*",sender_email.ilike."*${literal}*",message.ilike."*${literal}*")`)
    }
    const [response, unreadCount] = await Promise.all([
      feedbackDb(`feedback_submissions?${params}`, user.access, { headers: { Prefer: 'count=exact' } }),
      unreadFeedbackCount(user.access),
    ])
    if (!response.ok) throw new FeedbackError('Your feedback inbox could not load. Please try again.')
    const rows = await response.json()
    const total = Number(response.headers.get('content-range')?.split('/')[1] || rows.length)
    return feedbackJson({ messages: rows.map(feedbackSummary), total, unreadCount, hasMore: offset + rows.length < total })
  } catch (error) { return feedbackError(error) }
}
