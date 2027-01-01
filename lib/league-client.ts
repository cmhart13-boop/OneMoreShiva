'use client'

import type { LeagueProvider, LeagueState, SavedLeague } from './types'

export const PENDING_LEAGUE_KEY = 'shiva-pending-league-import'
export const ADD_LEAGUE_EVENT = 'shiva:add-league'

export function openAddLeague() {
  window.dispatchEvent(new Event(ADD_LEAGUE_EVENT))
}

export const ACTIVE_LEAGUE_KEY = 'shiva-active-league'
export const ACTIVE_TEAM_KEY = 'shiva-active-team-id'
export const ACTIVE_SAVED_LEAGUE_KEY = 'shiva-active-saved-league-id'

export type LeagueImportRequest = { provider:LeagueProvider; leagueId:string; season:number; nickname?:string; swid?:string; espnS2?:string; connectionId?:string }

/** A connected league does not identify its manager's team until a valid choice exists. */
export function selectedLeagueTeamId(leagueData: LeagueState | null | undefined, teamId?: string | number | null) {
  if (teamId == null || String(teamId).trim() === '' || !Array.isArray(leagueData?.teams)) return null
  return leagueData.teams.find(team => String(team.id) === String(teamId))?.id ?? null
}

export async function importLeague(input: LeagueImportRequest): Promise<LeagueState> {
  const response = await fetch('/api/league-import', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(input) })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'League import failed.')
  return data
}

export async function saveLeague(input: LeagueImportRequest, leagueData: LeagueState, teamId?: string | number | null): Promise<SavedLeague> {
  const selected = selectedLeagueTeamId(leagueData, teamId)
  const team = selected == null ? null : leagueData.teams.find(item => String(item.id) === String(selected)) ?? null
  const response = await fetch('/api/leagues', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({
    provider:input.provider, leagueId:leagueData.league.id, season:leagueData.league.season || input.season, nickname:input.nickname, connectionId:input.connectionId,
    swid:input.swid, espnS2:input.espnS2, teamId:team?.id ?? null, leagueName:leagueData.league.name, teamName:team?.name || null, leagueData,
  }) })
  const data = await response.json()
  if (!response.ok || !data.league?.id) throw new Error(data.error || 'Unable to save league to your account.')
  return data.league
}

export function activateLeague(leagueData: LeagueState, teamId?: string | number | null, savedId?: string | null) {
  const selected = selectedLeagueTeamId(leagueData, teamId)
  const serialized = JSON.stringify(leagueData)
  sessionStorage.setItem('shiva-league', serialized)
  localStorage.setItem(ACTIVE_LEAGUE_KEY, serialized)
  if (selected !== null) {
    sessionStorage.setItem('shiva-team-id', String(selected))
    localStorage.setItem(ACTIVE_TEAM_KEY, String(selected))
  } else {
    sessionStorage.removeItem('shiva-team-id')
    localStorage.removeItem(ACTIVE_TEAM_KEY)
  }
  if (savedId) localStorage.setItem(ACTIVE_SAVED_LEAGUE_KEY, savedId)
  else localStorage.removeItem(ACTIVE_SAVED_LEAGUE_KEY)
  window.dispatchEvent(new CustomEvent('shiva:league-changed', { detail:{ league:leagueData, teamId:selected, savedId:savedId || '' } }))
}

export async function importSaveActivate(input: LeagueImportRequest) {
  const leagueData = await importLeague(input)
  const active = readActiveLeague()
  const sameLeague = active?.league.league.id === leagueData.league.id
    && active.league.league.provider === leagueData.league.provider && active.league.league.season === leagueData.league.season
  const account = await fetch('/api/leagues', { cache:'no-store' }).then(response => response.ok ? response.json() : null)
  const existing: SavedLeague | undefined = account?.leagues?.find((row: SavedLeague) =>
    row.provider === input.provider && row.league_id === leagueData.league.id && row.season === leagueData.league.season)
  const teamId = selectedLeagueTeamId(leagueData, existing?.team_id)
    ?? (sameLeague ? selectedLeagueTeamId(leagueData, active?.teamId) : null)
  const saved = await saveLeague(input, leagueData, teamId)
  activateLeague(leagueData, saved?.team_id ?? teamId, saved?.id)
  localStorage.removeItem(PENDING_LEAGUE_KEY)
  window.dispatchEvent(new CustomEvent('shiva:refresh-leagues'))
  return { leagueData, saved }
}


export function readActiveLeague(): { league: LeagueState; teamId: string | null; savedId: string | null } | null {
  try {
    const raw = sessionStorage.getItem('shiva-league') || localStorage.getItem(ACTIVE_LEAGUE_KEY)
    if (!raw) return null
    const league = JSON.parse(raw)
    const teamId = selectedLeagueTeamId(league, sessionStorage.getItem('shiva-team-id') || localStorage.getItem(ACTIVE_TEAM_KEY))
    return {
      league,
      teamId: teamId == null ? null : String(teamId),
      savedId: localStorage.getItem(ACTIVE_SAVED_LEAGUE_KEY),
    }
  } catch {
    return null
  }
}

export function clearActiveLeague() {
  sessionStorage.removeItem('shiva-league')
  sessionStorage.removeItem('shiva-team-id')
  localStorage.removeItem(ACTIVE_LEAGUE_KEY)
  localStorage.removeItem(ACTIVE_TEAM_KEY)
  localStorage.removeItem(ACTIVE_SAVED_LEAGUE_KEY)
  window.dispatchEvent(new CustomEvent('shiva:league-changed'))
}
