'use client'

import { getSession } from './client-session'
import { useEffect, useState } from 'react'
import { activateLeague, clearActiveLeague, readActiveLeague } from './league-client'
import { homeLeagueRank } from './home-league-order'
import type { SavedLeague } from './types'

export function useLiveLeagues() {
  const [leagues, setLeagues] = useState<SavedLeague[]>([])
  const [activeId, setActiveId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let disposed = false
    let current: AbortController | undefined
    let lastRequest = 0
    let choseOpeningLeague = false

    const apply = (rows: SavedLeague[]) => {
      const selection = readActiveLeague()
      const opener = choseOpeningLeague ? undefined : rows.find(row => row.league_data && homeLeagueRank(row) === 0)
      if (rows.some(row => row.league_data)) choseOpeningLeague = true
      const selected = opener ?? rows.find(row => row.id === selection?.savedId)
        ?? rows.find(row => row.provider === selection?.league.league.provider
          && row.league_id === selection.league.league.id && row.season === selection.league.league.season)
        ?? rows[0]
      setLeagues(selected ? rows.map(row => row.id === selected.id && selection?.savedId === selected.id
        ? { ...row, team_id: selection.teamId ?? row.team_id } : row) : rows)
      setActiveId(selected?.id ?? '')
      if (selected?.league_data) {
        const currentSelection = readActiveLeague()
        const preferredTeam = selected.id === currentSelection?.savedId
          ? currentSelection.teamId ?? selected.team_id : selected.team_id
        if (selected.id !== currentSelection?.savedId
          || JSON.stringify(selected.league_data) !== JSON.stringify(currentSelection.league)) {
          activateLeague(selected.league_data, preferredTeam, selected.id)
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
          if (session.ok && !(await session.json()).user) {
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
        return rows.map(row => row.id === id && context
          ? { ...row, team_id: context.teamId, league_data: context.league } : row)
      })
    }
    reload()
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

  return { leagues, activeId, error }
}

export type LiveLeagues = ReturnType<typeof useLiveLeagues>
