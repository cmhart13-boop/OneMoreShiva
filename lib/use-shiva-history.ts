'use client'

import { useEffect, useState } from 'react'
import { seasons, type Season } from './history-records'

export function useShivaHistory() {
  const [data, setData] = useState(seasons)
  useEffect(() => {
    const controller = new AbortController()
    const refresh = async () => {
      if (document.hidden) return
      try {
        const res = await fetch('/api/shiva-history', { signal: controller.signal })
        if (!res.ok) return
        const { latest } = (await res.json()) as { latest: Season[] }
        if (!controller.signal.aborted && Array.isArray(latest))
          setData(seasons.map((s) => latest.find((r) => r.league === s.league && r.year === s.year) ?? s))
      } catch {
        /* The verified snapshot remains available offline. */
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 300000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return data
}
