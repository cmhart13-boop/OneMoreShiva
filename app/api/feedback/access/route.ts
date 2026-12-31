import type { NextRequest } from 'next/server'
import { feedbackError, feedbackJson, feedbackOwner, feedbackUser, unreadFeedbackCount } from '../../../../lib/feedback-server'

export async function GET(request: NextRequest) {
  try {
    const user = await feedbackUser(request)
    const isOwner = await feedbackOwner(user.access, user.id)
    const unreadCount = isOwner ? await unreadFeedbackCount(user.access) : 0
    return feedbackJson({ isOwner, unreadCount, user: { id: user.id, name: user.name, email: user.email } })
  } catch (error) { return feedbackError(error) }
}
