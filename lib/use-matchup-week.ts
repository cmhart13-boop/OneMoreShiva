'use client'

import { useEffect, useState } from 'react'
import type { LeagueState } from './types'

export function useMatchupWeek(savedId?: string, week?: number | null) {
  const key = savedId && week ? `/api/leagues?id=${encodeURIComponent(savedId)}&week=${week}` : ''
  const [result, setResult] = useState<{ key: string; data?: LeagueState; error?: string }>()
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    fetch(key, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error()
      const { league } = await response.json()
      if (!controller.signal.aborted) setResult({ key, data: league })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, error: 'The weekly matchup could not be loaded.' })
    })
    return () => controller.abort()
  }, [key])
  return key && result?.key === key ? result : undefined
}
