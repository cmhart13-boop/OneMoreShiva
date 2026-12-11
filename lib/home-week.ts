'use client'

import { useEffect, useState } from 'react'

export type CalendarWeek = { week: number; start: number; end: number }
type Calendar = { season: number; weeks: CalendarWeek[] }
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', hourCycle: 'h23',
})

export function homeWeekAt(now: number, calendar?: Calendar) {
  const period = calendar?.weeks.find(row => row.start <= now && now < row.end)
  const parts = eastern.formatToParts(now)
  const day = parts.find(part => part.type === 'weekday')?.value
  const hour = Number(parts.find(part => part.type === 'hour')?.value)
  return {
    recap: day === 'Tue' || (day === 'Wed' && hour < 3),
    week: period?.week, season: period ? calendar?.season : undefined,
    waiverDay: day === 'Wed' && hour >= 3 || day === 'Thu',
  }
}

export function useHomeWeek() {
  const [calendar, setCalendar] = useState<Calendar>()
  const [now, setNow] = useState<number>(() => Date.now())
  useEffect(() => {
    const controller = new AbortController()
    try {
      const cached = JSON.parse(sessionStorage.getItem('shiva-nfl-calendar') || 'null')
      if (Array.isArray(cached?.weeks)) setCalendar(cached)
    } catch { /* Private browsing can disable storage. */ }
    let lastLoad = 0
    let pending = false
    let timer: number
    function update() {
      const time = Date.now()
      setNow(time)
      window.clearTimeout(timer)
      timer = window.setTimeout(update, 60000 - time % 60000)
      if (document.hidden || pending || time - lastLoad < 3600000) return
      pending = true
      fetch('/api/scoreboard', { signal: controller.signal }).then(async response => {
        if (!response.ok) return
        const data = await response.json()
        if (!controller.signal.aborted && data.weeks?.length) {
          const latest = { season: data.season, weeks: data.weeks }
          setCalendar(latest)
          try { sessionStorage.setItem('shiva-nfl-calendar', JSON.stringify(latest)) } catch {}
          lastLoad = time
        }
      }).catch(() => {}).finally(() => { pending = false })
    }
    update()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now === undefined ? { week: undefined, season: undefined, recap: false, waiverDay: false } : homeWeekAt(now, calendar)
}
