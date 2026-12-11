'use client'

import { useEffect, useState } from 'react'
import type { Player } from './types'

export function useLivePlayers(season?: number, week?: number | null, enabled = true) {
  const [players, setPlayers] = useState<Player[]>([])
  const [playerError, setPlayerError] = useState('')
  const [playerWeek, setPlayerWeek] = useState<number | null>(null)
  const [settledQuery, setSettledQuery] = useState<string | null>(null)
  const requestKey = `${season ?? ''}:${week ?? ''}`

  useEffect(() => {
    let stopped = false
    let current: AbortController | undefined
    let lastRequest = 0
    setPlayers([])
    setPlayerError('')
    setPlayerWeek(null)
    if (!enabled) return
    const params = new URLSearchParams()
    if (season) params.set('season', String(season))
    if (week) params.set('week', String(week))
    const query = params.size ? `?${params}` : ''
    async function load() {
      if (document.hidden || current || Date.now() - lastRequest < 15000) return
      const controller = new AbortController()
      current = controller
      lastRequest = Date.now()
      try {
        const response = await fetch(`/api/rankings${query}`, { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('ESPN player data is temporarily unavailable.')
        const data = await response.json()
        if (!stopped) {
          setPlayers(data.players || [])
          setPlayerWeek(data.week ?? null)
          setPlayerError('')
          setSettledQuery(requestKey)
        }
      } catch {
        if (!stopped) {
          setPlayerError('ESPN player data could not refresh.')
          setSettledQuery(requestKey)
        }
      } finally {
        current = undefined
      }
    }
    void load()
    const timer = window.setInterval(load, 120000)
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', load)
    return () => {
      stopped = true
      current?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [season, week, enabled])

  return { players, playerError, playerWeek, playerReady: !enabled || settledQuery === requestKey }
}
