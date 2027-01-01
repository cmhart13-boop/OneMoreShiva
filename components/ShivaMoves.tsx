'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Move } from '../lib/matchup-facts'
import type { SavedLeague } from '../lib/types'
import styles from './ShivaMoves.module.css'

type LeagueMoves = { id: string; leagueName: string; moves: Move[] }

/** Moves Shiva found without being asked. Shows nothing while checking, on errors, or when there is nothing worth saying. */
export default function ShivaMoves({ leagues, openLeague }: { leagues: SavedLeague[]; openLeague: (league: SavedLeague, target: string) => void }) {
  const [found, setFound] = useState<LeagueMoves[]>([])
  const ids = useMemo(() => leagues.filter(row => row.league_data && row.team_id != null && !row.syncError).map(row => row.id).slice(0, 8).join(','), [leagues])
  useEffect(() => {
    if (!ids) { setFound([]); return }
    const controller = new AbortController()
    let last = 0
    async function check() {
      if (document.hidden || Date.now() - last < 10 * 60_000) return
      last = Date.now()
      const results = await Promise.all(ids.split(',').map(async id => {
        try {
          const response = await fetch(`/api/moves?id=${encodeURIComponent(id)}`, { cache: 'no-store', signal: controller.signal })
          const data = response.ok ? await response.json() : null
          return Array.isArray(data?.moves) && data.moves.length ? { id, leagueName: String(data.leagueName || ''), moves: data.moves as Move[] } : null
        } catch { return null }
      }))
      if (!controller.signal.aborted) setFound(results.filter((row): row is LeagueMoves => !!row))
    }
    // The leagues refresh first, so Shiva reads today's rosters and not yesterday's.
    const first = window.setTimeout(check, 4000)
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      controller.abort()
      window.clearTimeout(first)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [ids])

  const moves = found.flatMap(row => row.moves.map(move => ({ ...move, row }))).slice(0, 4)
  if (!moves.length) return null
  return <section className={styles.card} aria-labelledby="shiva-says">
    <h2 id="shiva-says">Shiva Says</h2>
    {moves.map(move => {
      const saved = leagues.find(league => league.id === move.row.id)
      return <article className={styles.move} key={move.row.id + move.type + move.player}>
        <p className={styles.league}>{move.row.leagueName}</p>
        <div role="heading" aria-level={3} className={styles.title}>{move.title}</div>
        <p className={styles.why}>{move.why}</p>
        {saved && <button type="button" className={styles.open} onClick={() => openLeague(saved, move.type === 'add' ? 'Players' : 'Lineup')}>{move.type === 'add' ? 'Open waivers' : 'Open lineup'}</button>}
      </article>
    })}
  </section>
}
