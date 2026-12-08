import type { LeagueState } from './types'

export function matchupPeriodForWeek(league: LeagueState, week?: number | null) {
  const settings = league.league
  if (!week) return settings.matchupPeriod ?? settings.scoringPeriod
  const period = Object.entries(settings.matchupPeriods ?? {}).find(([, weeks]) => weeks.includes(week))
  if (period) return Number(period[0])
  return week === settings.scoringPeriod ? settings.matchupPeriod ?? week : week
}

export type HomePeriod = { week?: number; season?: number; recap: boolean }

export function homeScoringWeek(league: LeagueState | null | undefined, period: HomePeriod) {
  if (!league) return period.week
  const liveWeek = league.league.scoringPeriod
  if (period.week && period.season === league.league.season) return period.week
  if (!period.recap || period.season || !liveWeek || liveWeek <= 1) return liveWeek
  // A saved league can advance before the NFL calendar arrives on a cold start.
  const scored = (week: number) => league.matchups?.some(match => match.period === matchupPeriodForWeek(league, week)
    && (Boolean(match.homeScore) || Boolean(match.awayScore)))
  return !scored(liveWeek) && scored(liveWeek - 1) ? liveWeek - 1 : liveWeek
}
