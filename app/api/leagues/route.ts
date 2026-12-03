import { NextRequest, NextResponse } from 'next/server'
import { importEspnLeague } from '../../../lib/league-adapters/espn'
import { importSleeperLeague } from '../../../lib/league-adapters/sleeper'
import { espnCookieName, espnCookieOptions, espnCredentials, readEspnCredentials } from '../../../lib/espn-league-cookies'
import type { SavedLeague } from '../../../lib/types'
import { supabaseConfig } from '../../../lib/supabase-config'

const accessCookie = 'shiva-access-token'

async function sessionUser(request: NextRequest) {
  const access = request.cookies.get(accessCookie)?.value
  if (!access) return null
  const { url, key } = supabaseConfig()
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${access}` },
    cache: 'no-store',
  })
  if (!response.ok) return null
  const user = await response.json()
  return user?.id ? { id: String(user.id), access } : null
}

async function db(path: string, access: string, init: RequestInit = {}) {
  const { url, key } = supabaseConfig()
  return fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${access}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    cache: 'no-store',
  })
}

async function apiError(response: Response) {
  const data = await response.json().catch(() => ({}))
  return NextResponse.json({ error: data?.message || data?.hint || 'League account request failed.' }, { status: response.status || 400 })
}

export async function GET(request: NextRequest) {
  try {
    const user = await sessionUser(request)
    if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
    const response = await db('user_leagues?select=id,provider,league_id,season,nickname,team_id,league_name,team_name,league_data,created_at&order=created_at.asc', user.access)
    if (!response.ok) return apiError(response)
    const saved: SavedLeague[] = await response.json()
    if (request.nextUrl.searchParams.get('live') !== '1') return NextResponse.json({ leagues: saved })

    const leagues = await Promise.all(saved.map(async (row) => {
      const syncedAt = Date.parse(row.league_data?.syncedAt || '')
      if (Date.now() - syncedAt < 55000 && row.league_data?.playerPoolAvailable !== false) return row
      try {
        const cookie = row.provider === 'espn'
          ? readEspnCredentials(request.cookies.get(espnCookieName(user.id, row.league_id, row.season))?.value)
          : null
        const fresh = row.provider === 'espn'
          ? await importEspnLeague(row.league_id, row.season, cookie?.swid, cookie?.espnS2)
          : await importSleeperLeague(row.league_id)
        const leagueData = {
          ...fresh,
          syncedAt: new Date().toISOString(),
          freeAgents: fresh.playerPoolAvailable === false ? row.league_data?.freeAgents ?? [] : fresh.freeAgents,
        }
        await db(`user_leagues?id=eq.${encodeURIComponent(row.id)}`, user.access, {
            method: 'PATCH',
            body: JSON.stringify({ league_data: leagueData }),
        }).catch(() => null)
        return { ...row, league_data: leagueData }
      } catch (error) {
        return { ...row, syncError: error instanceof Error ? error.message : 'League refresh unavailable.' }
      }
    }))
    return NextResponse.json({ leagues })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'League account service unavailable.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await sessionUser(request)
    if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
    const body = await request.json().catch(() => ({}))
    const leagueId = String(body?.leagueId || '').trim()
    const provider = String(body?.provider || 'espn').toLowerCase()
    const season = Number(body?.season || 2026)
    const nickname = String(body?.nickname || '').trim() || null
    const teamId = body?.teamId === null || body?.teamId === undefined ? null : String(body.teamId)
    const leagueName = String(body?.leagueName || '').trim() || null
    const teamName = String(body?.teamName || '').trim() || null
    const leagueData = body?.leagueData && typeof body.leagueData === 'object' ? body.leagueData : null
    if (!leagueId || !Number.isInteger(season) || !['espn','sleeper'].includes(provider)) return NextResponse.json({ error: 'Provider, league ID and season are required.' }, { status: 400 })

    const response = await db('user_leagues?on_conflict=user_id,provider,league_id,season', user.access, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ user_id: user.id, provider, league_id: leagueId, season, nickname, team_id: teamId, league_name: leagueName, team_name: teamName, league_data:leagueData, updated_at: new Date().toISOString() }),
    })
    if (!response.ok) return apiError(response)
    const rows = await response.json()
    const result = NextResponse.json({ league: rows?.[0] ?? null })
    const credentials = espnCredentials(body.swid, body.espnS2)
    if (provider === 'espn' && credentials) {
      result.cookies.set(espnCookieName(user.id, leagueId, season), JSON.stringify(credentials), espnCookieOptions)
    }
    return result
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'League account service unavailable.' }, { status: 503 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await sessionUser(request)
    if (!user) return NextResponse.json({ error:'Sign in required.' }, { status:401 })
    const body = await request.json().catch(() => ({}))
    const id = String(body?.id || '')
    if (!id) return NextResponse.json({ error:'League record ID is required.' }, { status:400 })
    const response = await db(`user_leagues?id=eq.${encodeURIComponent(id)}`, user.access, {
      method:'PATCH', headers:{ Prefer:'return=representation' },
      body:JSON.stringify({ team_id:body.teamId == null ? null : String(body.teamId), team_name:String(body.teamName || '') || null, updated_at:new Date().toISOString() }),
    })
    if (!response.ok) return apiError(response)
    const rows = await response.json()
    return NextResponse.json({ league:rows?.[0] ?? null })
  } catch (error) {
    return NextResponse.json({ error:error instanceof Error ? error.message : 'League account service unavailable.' }, { status:503 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await sessionUser(request)
    if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'League record ID is required.' }, { status: 400 })
    const response = await db(`user_leagues?id=eq.${encodeURIComponent(id)}`, user.access, { method: 'DELETE' })
    if (!response.ok) return apiError(response)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'League account service unavailable.' }, { status: 503 })
  }
}
