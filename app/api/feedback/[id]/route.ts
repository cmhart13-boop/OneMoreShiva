import type { NextRequest } from 'next/server'
import { checkFeedbackMutation, feedbackBody, feedbackDb, feedbackError, FeedbackError, feedbackJson, feedbackRecord, feedbackSelect, isFeedbackId, requireFeedbackOwner } from '../../../../lib/feedback-server'

type Context = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, context: Context) {
  try {
    const user = await requireFeedbackOwner(request)
    const { id } = await context.params
    if (!isFeedbackId(id)) throw new FeedbackError('Feedback message not found.', 404)
    const params = new URLSearchParams({ id: `eq.${id}`, select: feedbackSelect, limit: '1' })
    const response = await feedbackDb(`feedback_submissions?${params}`, user.access)
    if (!response.ok) throw new FeedbackError('This feedback message could not load. Please try again.')
    const [row] = await response.json()
    if (!row) throw new FeedbackError('Feedback message not found.', 404)
    return feedbackJson({ message: feedbackRecord(row) })
  } catch (error) { return feedbackError(error) }
}

export async function PATCH(request: NextRequest, context: Context) {
  try {
    checkFeedbackMutation(request)
    const user = await requireFeedbackOwner(request)
    const { id } = await context.params
    if (!isFeedbackId(id)) throw new FeedbackError('Feedback message not found.', 404)
    const body = await feedbackBody(request)
    if ((!('isRead' in body) && !('status' in body)) || ('isRead' in body && typeof body.isRead !== 'boolean') || ('status' in body && !['open', 'in_review', 'resolved', 'archived'].includes(String(body.status)))) {
      throw new FeedbackError('Choose a valid message action.', 400)
    }
    const update: Record<string, unknown> = {}
    if ('isRead' in body) update.read_at = body.isRead ? new Date().toISOString() : null
    if ('status' in body) update.status = body.status
    const params = new URLSearchParams({ id: `eq.${id}`, select: feedbackSelect })
    const response = await feedbackDb(`feedback_submissions?${params}`, user.access, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(update),
    })
    if (!response.ok) throw new FeedbackError('This message could not be updated. Please try again.')
    const [row] = await response.json()
    if (!row) throw new FeedbackError('Feedback message not found.', 404)
    return feedbackJson({ message: feedbackRecord(row) })
  } catch (error) { return feedbackError(error) }
}
