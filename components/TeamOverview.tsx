'use client'

import { useEffect, useMemo, useState } from 'react'
import { openAddLeague } from '../lib/league-client'
import { homeScoringWeek, type HomePeriod } from '../lib/matchup-week'
import { useMatchupWeek } from '../lib/use-matchup-week'
import { homeMatchupContext, starterInjuryIssues, type HomeScoreboard } from '../lib/home-overview'
import type { SavedLeague } from '../lib/types'
import { formatPoints } from './MatchupScore'

type OpenLeague = (league: SavedLeague, target: string) => void

function useHomeScoreboards(leagues: SavedLeague[], period: HomePeriod) {
  const requests = [...new Set(leagues.flatMap(saved => {
    const week = homeScoringWeek(saved.league_data, period)
    const season = saved.league_data?.league.season
    return season && week ? [`${season}:${week}`] : []
  }))].sort().join(',')
  const [boards, setBoards] = useState<Record<string, HomeScoreboard>>({})
  useEffect(() => {
    if (!requests) return
    let disposed = false
    let pending = false
    const controller = new AbortController()
    const keys = requests.split(',')
    async function refresh() {
      if (pending || document.hidden) return
      pending = true
      await Promise.all(keys.map(async key => {
        const [season, week] = key.split(':').map(Number)
        try {
          const response = await fetch(`/api/scoreboard?week=${week}&season=${season}`, { cache: 'no-store', signal: controller.signal })
          if (!response.ok) throw new Error('Game status unavailable')
          const data = await response.json()
          if (!disposed) setBoards(previous => ({ ...previous, [key]: {
            season: data.season, week: data.week, games: Array.isArray(data.games) ? data.games : [],
            byeTeams: data.byeTeams, loading: false,
          } }))
        } catch {
          if (!disposed) setBoards(previous => ({ ...previous, [key]: {
            ...previous[key], games: previous[key]?.games ?? [], loading: false, error: 'Game status unavailable',
          } }))
        }
      }))
      pending = false
    }
    void refresh()
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      disposed = true
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [requests])
  return boards
}

function TeamBadge({ name, logo }: { name: string; logo?: string }) {
  const [failed, setFailed] = useState('')
  return <span className="home-team-badge" aria-hidden="true">
    {logo && failed !== logo ? <img src={logo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(logo)} />
      : name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('')}
  </span>
}

function TeamSummary({ saved, active, period, board, openLeague }: {
  saved: SavedLeague; active: boolean; period: HomePeriod; board?: HomeScoreboard; openLeague: OpenLeague
}) {
  const week = homeScoringWeek(saved.league_data, period)
  const needsSnapshot = !!saved.league_data && ['sleeper', 'yahoo'].includes(saved.provider)
    && week != null && week !== saved.league_data.league.scoringPeriod
  const snapshot = useMatchupWeek(needsSnapshot ? saved.id : undefined, week)
  const displayed = needsSnapshot ? { ...saved, league_data: snapshot?.data ?? null, syncError: snapshot?.error || saved.syncError } : saved
  const context = homeMatchupContext(displayed, period, board)
  const leagueName = saved.nickname || saved.league_name || saved.league_data?.league.name || 'Connected league'
  const source = { espn: 'ESPN', sleeper: 'Sleeper', yahoo: 'Yahoo' }[saved.provider]
  const mine = context.sides?.[0]
  const opponent = context.sides?.[1]
  const multiweek = context.weeks.length > 1
  const team = context.team
  const record = team?.wins != null && team.losses != null ? `${team.wins}–${team.losses}${team.ties ? `–${team.ties}` : ''}` : ''
  const stale = !!saved.syncError || context.dataState.state === 'stale'
  return <article className="home-team-card" aria-label={`${leagueName} matchup`} data-league-id={saved.id} data-selected={active}>
    <header className="home-team-card-heading">
      <h3>{leagueName}</h3>
      {context.sides && <span className="home-game-state" data-state={stale ? 'unknown' : context.status}>
        {stale ? 'Saved scores' : context.statusLabel}
      </span>}
    </header>
    <p className="home-match-period">{source} · {context.periodLabel}</p>
    {mine && opponent ? <div className="home-score-pair">
      {[mine, opponent].map((side, index) => <div key={String(side.id)} className="home-team-score" data-own={index === 0}>
        <TeamBadge name={side.name} logo={side.logo} />
        <div className="home-team-identity"><b>{side.name}</b><small>{index === 0 ? 'Your team' : 'Opponent'}{index === 0 && record ? ` · ${record}` : ''}</small></div>
        <strong aria-label={`${side.name}, ${formatPoints(side.score)} points`}>{formatPoints(side.score)}</strong>
      </div>)}
    </div> : <p className="home-card-message" role="status">
      {context.needsTeamSelection ? 'Choose your team to personalize this league.'
        : !context.league ? displayed.syncError || (needsSnapshot ? `Loading Week ${week} scores…` : 'League data is not available yet.')
          : `${team?.name ? `${team.name} · ` : ''}No scheduled matchup for this period.`}
    </p>}
    <div className="home-team-actions">
      {saved.league_data ? <button type="button" onClick={() => openLeague(saved, context.needsTeamSelection ? 'League' : 'Lineup')}>{context.needsTeamSelection ? 'Choose team' : 'My Team'}</button>
        : <button type="button" onClick={() => openLeague(saved, 'Refresh')}>Retry sync</button>}
      {mine && opponent && <button type="button" onClick={() => openLeague(saved, 'Matchup')}>Matchup <span aria-hidden="true">↗</span></button>}
      {mine && opponent && <details className="home-score-details">
        <summary>Details <span aria-hidden="true">⌄</span></summary>
        <div>
          <p><span>{multiweek ? 'Projected round total' : 'Projected final'}</span><b>You {formatPoints(mine.projection)} · Opp. {formatPoints(opponent.projection)}</b></p>
          {context.estimate ? <div className="home-win-estimate">
            <p><span>{context.estimate.label}</span><b>You {context.estimate.percent}% · Opp. {100 - context.estimate.percent}%</b></p>
            <div className="home-win-track" role="img" aria-label={`Projection-based win estimate: your team ${context.estimate.percent} percent, opponent ${100 - context.estimate.percent} percent`}>
              <i style={{ width: `${context.estimate.percent}%` }} />
            </div>
            <small>Based on provider projections; this is an estimate, not a live win model.</small>
          </div> : <p className="home-detail-note">{context.status === 'final' ? 'Final score shown above.' : 'Win estimate unavailable until current projections are confirmed.'}</p>}
          {context.remaining.you != null && context.remaining.opponent != null && <p><span>{context.remainingLabel}</span><b>You {context.remaining.you} · Opp. {context.remaining.opponent}</b></p>}
          <p className="home-detail-note">{context.dataState.label}{context.dataState.updatedAt && <> · <time dateTime={context.dataState.updatedAt}>{new Date(context.dataState.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time></>}</p>
        </div>
      </details>}
    </div>
  </article>
}

export default function TeamOverview({ leagues, activeId, period, openLeague, open, error }: {
  leagues: SavedLeague[]; activeId: string; period: HomePeriod; openLeague: OpenLeague; open: (target: string) => void; error?: string
}) {
  const boards = useHomeScoreboards(leagues, period)
  const issues = useMemo(() => starterInjuryIssues(leagues, period), [leagues, period])
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? issues : issues.slice(0, 2)
  if (!leagues.length) return <section className="home-connect" aria-labelledby="connect-heading">
    <span className="home-eyebrow">YOUR FANTASY HOME</span>
    <h2 id="connect-heading">Bring your teams together.</h2>
    <p>Connect your leagues to see every matchup, check your starters, and get advice for the teams you actually manage.</p>
    <button type="button" onClick={openAddLeague}>Connect your leagues <span aria-hidden="true">→</span></button>
    <small>ESPN · Sleeper · Yahoo</small>
    {error && <p role="status">{error}</p>}
  </section>
  return <div className="home-overview">
    <header className="home-overview-heading">
      <div><h2>Your teams</h2><p>Across {leagues.length === 1 ? 'your connected league' : `all ${leagues.length} connected leagues`}</p></div>
      <button type="button" onClick={() => open('League')}>Manage <span aria-hidden="true">↗</span></button>
    </header>
    {error && <p className="home-sync-note" role="status">{error}</p>}
    {issues.length > 0 && <section className="home-attention" aria-labelledby="attention-heading">
      <header><h3 id="attention-heading">Needs attention</h3><span>{issues.length} starter {issues.length === 1 ? 'flag' : 'flags'}</span></header>
      <ul>{visible.map(issue => <li key={issue.id}>
        <button type="button" onClick={() => {
          const saved = leagues.find(row => row.id === issue.savedId)
          if (saved) openLeague(saved, 'Lineup')
        }}>
          <span className="home-injury-flag" data-severity={issue.severity}>{issue.status}</span>
          <span className="home-attention-copy"><b>{issue.player}</b><small>{issue.statusLabel} · {issue.leagueName}</small>{issue.dataState.state !== 'fresh' && <small>{issue.dataState.label}</small>}</span>
          <span className="home-attention-action">Review<span aria-hidden="true"> →</span></span>
        </button>
      </li>)}</ul>
      {issues.length > 2 && <button className="home-attention-more" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer' : `Show all ${issues.length} starter flags`}</button>}
    </section>}
    <div className="home-team-list" aria-label="All connected teams">
      {leagues.map(saved => {
        const week = homeScoringWeek(saved.league_data, period)
        return <TeamSummary key={saved.id} saved={saved} active={saved.id === activeId} period={period}
          board={boards[`${saved.league_data?.league.season}:${week}`]} openLeague={openLeague} />
      })}
    </div>
  </div>
}
