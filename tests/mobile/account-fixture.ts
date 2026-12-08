import type { Page } from '@playwright/test'

export const savedLeague = {
  id: 'test-league', provider: 'espn', league_id: '123', team_id: '1', season: 2026,
  league_name: 'Test League', team_name: 'Test Team',
  league_data: {
    league: { id: '123', provider: 'espn', name: 'Test League', season: 2026, scoringPeriod: 1, matchupPeriod: 1, scoringSettings: {}, rosterSlots: [] },
    teams: [{ id: '1', name: 'Test Team', owners: [], wins: 0, losses: 0 }],
    roster: [], freeAgents: [], matchups: [],
  },
}

export async function signedInAccount(page: Page) {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { user: { id: 'manager', email: 'manager@example.test' } } }))
  await page.route('**/api/leagues*', route => route.fulfill({ json: { leagues: [savedLeague] } }))
}
