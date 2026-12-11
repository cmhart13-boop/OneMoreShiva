'use client'

import { useEffect, useState } from 'react'
import type { LeagueState } from './types'

export function useMatchupWeek(savedId?: string, week?: number | null) {
  const key = savedId && week ? `/api/leagues?id=${encodeURIComponent(savedId)}&week=${week}` : ''
  const [result, setResult] = useState<{ key: string; data?: LeagueState; error?: string }>()
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    let fetching = false
    const refresh = async () => {
      if (fetching || document.hidden) return
      fetching = true
      try {
        const response = await fetch(key, { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error()
        const { league } = await response.json()
        if (!league) throw new Error()
        if (!controller.signal.aborted) setResult({ key, data: league })
      } catch {
        if (!controller.signal.aborted) setResult(previous => ({
          key, data: previous?.key === key ? previous.data : undefined,
          error: 'The weekly matchup could not be refreshed.',
        }))
      } finally { fetching = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [key])
  return key && result?.key === key ? result : undefined
}
