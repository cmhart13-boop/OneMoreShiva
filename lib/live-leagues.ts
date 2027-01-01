'use client'

import { getSession } from './client-session'
import { useEffect, useRef, useState } from 'react'
import { activateLeague, clearActiveLeague, readActiveLeague, selectedLeagueTeamId } from './league-client'
import { homeLeagueRank, orderHomeLeagues } from './home-league-order'
import type { SavedLeague } from './types'

function openingLeague(rows: SavedLeague[]) {
  return orderHomeLeagues(rows).find(row => row.league_data) ?? orderHomeLeagues(rows)[0]
}

export function useLiveLeagues(initialLeagues?: SavedLeague[]) {
  const seed = useRef(initialLeagues)
  const [leagues, setLeagues] = useState<SavedLeague[]>(() => seed.current ?? [])
  const [activeId, setActiveId] = useState(() => openingLeague(seed.current ?? [])?.id ?? '')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(() => !!seed.current && (seed.current.length === 0 || seed.current.some(row => !!row.league_data)))

  useEffect(() => {
    let disposed = false
    let current: AbortController | undefined
    let lastRequest = 0
    let choseOpeningLeague = false

    const apply = (rows: SavedLeague[]) => {
      const selection = readActiveLeague()
      const opener = choseOpeningLeague ? undefined : rows.find(row => row.league_data && homeLeagueRank(row) === 0)
      if (rows.some(row => row.league_data)) choseOpeningLeague = true
      const selected = opener ?? rows.find(row => row.id === selection?.savedId && row.league_data)
        ?? rows.find(row => row.provider === selection?.league.league.provider
          && row.league_id === selection.league.league.id && row.season === selection.league.league.season)
        ?? openingLeague(rows)
      setLeagues(rows.map(row => {
        if (!row.league_data) return row
        const remembered = row.id === selected?.id && selection?.savedId === row.id
          ? selectedLeagueTeamId(row.league_data, selection.teamId) : null
        const teamId = remembered ?? selectedLeagueTeamId(row.league_data, row.team_id)
        return { ...row, team_id: teamId, team_name: teamId == null ? null
          : row.league_data.teams.find(team => String(team.id) === String(teamId))?.name ?? null }
      }))
      setActiveId(selected?.id ?? '')
      if (!rows.length || rows.some(row => row.league_data)) setReady(true)
      if (selected?.league_data) {
        const currentSelection = readActiveLeague()
        const preferredTeam = (selected.id === currentSelection?.savedId
          ? selectedLeagueTeamId(selected.league_data, currentSelection.teamId) : null)
          ?? selectedLeagueTeamId(selected.league_data, selected.team_id)
        if (selected.id !== currentSelection?.savedId
          || String(preferredTeam) !== String(currentSelection?.teamId)
          || JSON.stringify(selected.league_data) !== JSON.stringify(currentSelection?.league)) {
          try { activateLeague(selected.league_data, preferredTeam, selected.id) } catch { /* Storage may be unavailable. */ }
        }
      }
    }

    const refresh = async (force = false, initial = false, restored = false) => {
      if (!force && (current || document.hidden || Date.now() - lastRequest < 10000)) return
      current?.abort()
      const controller = new AbortController()
      current = controller
      lastRequest = Date.now()
      const options = { cache: 'no-store' as const, signal: controller.signal }
      const active = () => !disposed && !controller.signal.aborted
      try {
        if (initial) {
          const session = await getSession()
          if (!session.ok && session.status !== 401) throw new Error('Account service is unavailable. Your saved leagues will refresh when it reconnects.')
          if (!active()) return
          if (session.status === 401 || (session.ok && !(await session.json()).user)) {
            apply([])
            clearActiveLeague()
            return
          }
          const cached = await fetch('/api/leagues', options)
          if (cached.ok) {
            const data = await cached.json()
            if (active()) apply(data.leagues || [])
          } else if (cached.status === 401) {
            if (active()) {
              apply([])
              clearActiveLeague()
            }
            return
          }
        }
        const response = await fetch('/api/leagues?live=1', options)
        if (response.status === 401) {
          const session = await getSession()
          if (!session.ok) throw new Error('Unable to refresh your session.')
          const data = await session.json()
          if (!active()) return
          if (data.user && !restored) {
            current = undefined
            await refresh(true, false, true)
          } else if (!data.user) {
            apply([])
            clearActiveLeague()
          } else throw new Error('The league service could not verify your session.')
          return
        }
        if (!response.ok) throw new Error('Unable to refresh leagues. Showing the last loaded data.')
        const data = await response.json()
        if (active()) {
          apply(data.leagues || [])
          setError('')
        }
      } catch (error) {
        if (active()) setError(error instanceof Error ? error.message : 'Unable to refresh leagues.')
      } finally {
        if (active()) setReady(true)
        if (current === controller) current = undefined
      }
    }

    const changed = () => setActiveId(readActiveLeague()?.savedId ?? '')
    const check = () => { void refresh() }
    const reload = () => { void refresh(true, true) }
    const authChanged = (event: Event) => {
      if (!(event as CustomEvent).detail) {
        current?.abort()
        setLeagues([])
        setActiveId('')
        setError('')
      } else reload()
    }
    const importChanged = () => {
      changed()
      const id = readActiveLeague()?.savedId
      setLeagues(rows => {
        const context = readActiveLeague()
        return rows.map(row => {
          if (row.id !== id || !context) return row
          const teamId = selectedLeagueTeamId(context.league, context.teamId)
          return { ...row, league_data: context.league, team_id: teamId, team_name: teamId == null ? null
            : context.league.teams.find(team => String(team.id) === String(teamId))?.name ?? null }
        })
      })
    }
    // AccountGate already authenticated and fetched the saved snapshots. Avoid a second empty-list boot.
    if (seed.current) {
      apply(seed.current)
      void refresh(true, false)
    } else reload()
    window.addEventListener('shiva:league-changed', importChanged)
    window.addEventListener('shiva:refresh-leagues', reload)
    window.addEventListener('shiva:auth-changed', authChanged)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, 30_000)
    return () => {
      disposed = true
      current?.abort()
      window.clearInterval(timer)
      window.removeEventListener('shiva:league-changed', importChanged)
      window.removeEventListener('shiva:refresh-leagues', reload)
      window.removeEventListener('shiva:auth-changed', authChanged)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  return { leagues, activeId, error, ready }
}

export type LiveLeagues = ReturnType<typeof useLiveLeagues>
