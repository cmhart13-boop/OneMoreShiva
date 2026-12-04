'use client'

import { useEffect, useState } from 'react'
import { openAddLeague } from '../lib/league-client'
import { getSession } from '../lib/client-session'
import { sortStandings } from '../lib/standings'
import type { LeagueHistorySeason, SavedLeague } from '../lib/types'
import { formatPoints } from './MatchupScore'

export default function LeagueHistory({ saved }: { saved?: SavedLeague }) {
  const [year, setYear] = useState<number | null>(null)
  const [result, setResult] = useState<{ season: number; archive?: LeagueHistorySeason; error?: string }>()
  const latest = (saved?.season ?? 2000) - 1
  const season = year ?? latest
  const id = saved?.provider === 'espn' && latest >= 2000 ? saved.id : null

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    const params = new URLSearchParams({ id, history: String(season) })
    getSession().then(async session => {
      if (!session.ok || !(await session.json()).user) throw new Error('Sign in to view saved league history.')
      return fetch(`/api/leagues?${params}`, { cache: 'no-store', signal: controller.signal })
    })
      .then(async response => {
        const data = await response.json()
        if (!response.ok || !data.archive) throw new Error(data.error || 'ESPN history is unavailable.')
        setResult({ season, archive: data.archive })
      }).catch(error => {
        if (!controller.signal.aborted) setResult({ season, error: error.message || 'Could not load this season.' })
      })
    return () => controller.abort()
  }, [season, id])

  const archive = result?.season === season ? result.archive : undefined
  return <section className="shiva-surface shiva-history">
    <header><h1>League History</h1></header>
    {!saved ? <>
      <p className="shiva-note">Connect an ESPN league to view its past seasons.</p>
      <button className="shiva-primary" onClick={openAddLeague}>Connect League</button>
    </> : !id ? <p className="shiva-note">League History is available for saved ESPN leagues.</p> : <>
      <label className="shiva-history-season">Season
        <select aria-label="Season" value={season} onChange={event => setYear(Number(event.target.value))}>
          {Array.from({ length: latest - 1999 }, (_, index) => latest - index).map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      {archive ? <>
        <h2>{archive.name} · {archive.season}</h2>
        {archive.champion && <div className="shiva-history-champion"><small>Champion · {archive.source ?? 'ESPN'}</small><b>{archive.champion.name}</b>
          {archive.champion.owners.length > 0 && <span>{archive.champion.owners.join(', ')}</span>}
        </div>}
        <table className="shiva-standings-table">
          <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">Record</th><th scope="col"><abbr title="Points For">PF</abbr></th></tr></thead>
          <tbody>{sortStandings(archive.standings).map((team, index) => <tr key={team.id}>
            <td>{team.standingRank || index + 1}</td>
            <th scope="row"><b>{team.name}</b>{team.owners.length > 0 && <small>{team.owners.join(', ')}</small>}</th>
            <td>{team.wins ?? '—'}-{team.losses ?? '—'}{team.ties ? `-${team.ties}` : ''}</td>
            <td>{formatPoints(team.pointsFor)}</td>
          </tr>)}</tbody>
        </table>
      </> : <p className="shiva-note" role="status">{result?.season === season ? result.error : `Loading the ${season} ESPN archive…`}</p>}
    </>}
  </section>
}
