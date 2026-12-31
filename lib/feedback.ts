export const FEEDBACK_CATEGORIES = [
  { id: 'tools', label: 'Tools', description: 'Ask Shiva, Start / Sit, and other tools' },
  { id: 'features', label: 'Features', description: 'Injuries, weather, waiver suggestions, and more' },
  { id: 'layout', label: 'Format / Layout', description: 'How pages and information are arranged' },
  { id: 'colors', label: 'Color Scheme', description: 'Colors, contrast, and appearance' },
  { id: 'flow', label: 'App Flow', description: 'Moving between pages and finding things' },
  { id: 'bugs', label: 'Issues / Bugs', description: 'Something is broken or not working smoothly' },
  { id: 'leagues', label: 'Connecting Leagues', description: 'ESPN, Yahoo, or Sleeper connections' },
  { id: 'other', label: 'Other', description: 'Anything else you would like to share' },
] as const

export const MAX_FEEDBACK_LENGTH = 20_000
export type FeedbackCategory = typeof FEEDBACK_CATEGORIES[number]['id']
export type FeedbackStatus = 'open' | 'in_review' | 'resolved' | 'archived'
export type FeedbackLeagueContext = { provider?: string; leagueId?: string; leagueName?: string }
export type FeedbackSummary = {
  id: string
  senderName: string
  senderEmail: string
  categories: FeedbackCategory[]
  preview: string
  pageName: string
  pagePath: string
  createdAt: string
  readAt: string | null
  status: FeedbackStatus
}
export type FeedbackMessage = FeedbackSummary & {
  message: string
  leagueContext: FeedbackLeagueContext
}
export type FeedbackSubmission = {
  clientRequestId: string
  categories: FeedbackCategory[]
  message: string
  pageName: string
  pagePath: string
  leagueContext?: FeedbackLeagueContext
}

export function isFeedbackCategory(value: unknown): value is FeedbackCategory {
  return typeof value === 'string' && FEEDBACK_CATEGORIES.some(category => category.id === value)
}
