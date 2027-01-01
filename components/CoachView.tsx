'use client'

import { createPortal } from 'react-dom'
import { useEffect, useMemo, useState } from 'react'
import { PlayerDetailOverlay, type PlayerDetailData } from './PlayerMedia'
import type { Evidence, LeagueState, NewsArticle, Player, SavedLeague } from '../lib/types'
import { orderHomeLeagues } from '../lib/home-league-order'
import { availablePool } from '../lib/lineup-context'
import { sortStandings } from '../lib/standings'
import type { LiveLeagues } from '../lib/live-leagues'
import { analyzeDraft } from '../lib/draft-grade'
import { ACTIVE_LEAGUE_KEY, ACTIVE_SAVED_LEAGUE_KEY, ACTIVE_TEAM_KEY, activateLeague, openAddLeague, selectedLeagueTeamId } from '../lib/league-client'
import { useMatchupWeek } from '../lib/use-matchup-week'
import { homeScoringWeek, matchupPeriodForWeek, type HomePeriod } from '../lib/matchup-week'
import MatchupDetail from './MatchupDetail'
import { currentMatchup } from './MatchupScore'
import FootballPortrait, { clubStyle } from './FootballPortrait'
import StartSit from './StartSit'
import TeamRoster, { type RosterGame } from './TeamRoster'

export type CoachTab = 'Overview' | 'League' | 'Draft Grade' | 'Start / Sit' | 'Waivers' | 'Lineup' | 'Matchup' | 'Player Watch' | 'Ask Shiva' | 'Players'
type SelectedPlayer = PlayerDetailData & { slot?: string; percentStarted?: number | null }
type CoachViewProps = {
  showTabs?: boolean
  activeTab?: CoachTab
  onTabChange?: (tab: CoachTab) => void
  account?: LiveLeagues
  currentPlayers?: Player[]
  playerError?: string
  playerWeek?: number | null
  homeMatchup?: HomePeriod
  teamHeader?: HTMLElement | null
  playerScope?: 'all' | 'waivers'
  openingTeamLeague?: string
  openScreen?: (target: string) => void
}

const PRO_TEAM: Record<number, string> = {
  1:'ATL',2:'BUF',3:'CHI',4:'CIN',5:'CLE',6:'DAL',7:'DEN',8:'DET',9:'GB',10:'TEN',11:'IND',12:'KC',13:'LV',14:'LAR',15:'MIA',16:'MIN',17:'NE',18:'NO',19:'NYG',20:'NYJ',21:'PHI',22:'ARI',23:'PIT',24:'LAC',25:'SF',26:'SEA',27:'TB',28:'WAS',29:'CAR',30:'JAX',33:'BAL',34:'HOU'
}

function num(value: number | null | undefined, digits = 1, suffix = '') {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${value.toFixed(digits)}${suffix}`
}

export default function CoachView({ showTabs = true, activeTab, onTabChange, account, currentPlayers, playerError, playerWeek, openScreen, openingTeamLeague, teamHeader, homeMatchup, playerScope = 'waivers' }: CoachViewProps) {
  const [internalTab, setInternalTab] = useState<CoachTab>(activeTab || 'Overview')
  const selectedTab = activeTab ?? internalTab
  const tab = selectedTab === 'Waivers' ? 'Players' : selectedTab
  const setTab = (next: CoachTab) => {
    setInternalTab(next)
    onTabChange?.(next)
  }
  const [standalonePlayers, setPlayers] = useState<Player[]>([])
  const players = currentPlayers ?? standalonePlayers
  const managed = account !== undefined
  const managedPlayers = currentPlayers !== undefined
  const [playerSearch, setPlayerSearch] = useState('')
  const [playerTeam, setPlayerTeam] = useState('')
  const [playerManager, setPlayerManager] = useState('')
  const [playerFilter, setPlayerFilter] = useState('ALL')
  const [activeLeague, setLeague] = useState<LeagueState | null>(null)
  const [activeTeamId, setTeamId] = useState<string | number | null>(null)
  const [standaloneLeagues, setSavedLeagues] = useState<SavedLeague[]>([])
  const savedLeagues = account?.leagues ?? standaloneLeagues
  const [globalSavedId, setActiveSavedId] = useState('')
  const [browsedTeam, setBrowsedTeam] = useState<{ leagueId: string; teamId?: string }>()
  const teamView = openingTeamLeague !== undefined
  const connectedLeagues = teamView ? orderHomeLeagues(savedLeagues.filter(row => row.league_data)) : []
  const requestedLeagueId = browsedTeam?.leagueId ?? openingTeamLeague
  const teamLeague = requestedLeagueId ? savedLeagues.find(row => row.id === requestedLeagueId)
    : connectedLeagues.find(row => row.id === account?.activeId) ?? connectedLeagues[0]
  const currentSaved = account?.leagues.find(row=>row.id===account.activeId)
  const liveLeague = teamView ? teamLeague?.league_data ?? null : managed ? currentSaved?.league_data ?? null : activeLeague
  const requestedWeek = tab === 'Matchup' && homeMatchup ? homeScoringWeek(liveLeague, homeMatchup) : undefined
  const needsSnapshot = liveLeague && requestedWeek && (requestedWeek !== liveLeague.league.scoringPeriod
    || matchupPeriodForWeek(liveLeague, requestedWeek) !== liveLeague.league.matchupPeriod)
  const snapshot = useMatchupWeek(needsSnapshot ? teamLeague?.id : undefined, requestedWeek)
  const league = needsSnapshot ? snapshot?.data ?? null : liveLeague
  const activeSavedId = teamView ? teamLeague?.id ?? ''
    : currentSaved?.id || globalSavedId || savedLeagues.find(row => row.league_data?.league.id === league?.league.id)?.id || ''
  const preferredTeamId = browsedTeam?.leagueId === teamLeague?.id ? browsedTeam?.teamId ?? teamLeague?.team_id : teamLeague?.team_id
  const teamId = selectedLeagueTeamId(league, teamView ? preferredTeamId : managed ? currentSaved?.team_id : activeTeamId)
  const ownMatchup = league && teamId != null ? currentMatchup(league, teamId) : null
  const [connectStatus, setConnectStatus] = useState('')
  const [watchPlayer, setWatchPlayer] = useState('')
  const [watchedPlayers, setWatchedPlayers] = useState<string[]>([])
  const [watchNews, setWatchNews] = useState<NewsArticle[]>([])
  const [games, setGames] = useState<RosterGame[]>([])
  const [scoreboardError, setScoreboardError] = useState(false)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [askStatus, setAskStatus] = useState('')
  const [selectedPlayer, setSelectedPlayer] = useState<SelectedPlayer | null>(null)

  useEffect(() => {
    if (!managedPlayers) fetch('/api/rankings').then((response) => response.json()).then((data) => {
      const loaded = data.players || []
      setPlayers(loaded)
      if (loaded.length) {
        setWatchPlayer((value) => value || loaded[0].name)
      }
    }).catch(() => setPlayers([]))
    try {
      const stored = window.sessionStorage.getItem('shiva-league') || window.localStorage.getItem(ACTIVE_LEAGUE_KEY)
      const storedTeam = window.sessionStorage.getItem('shiva-team-id') || window.localStorage.getItem(ACTIVE_TEAM_KEY)
      const storedSavedId = window.localStorage.getItem(ACTIVE_SAVED_LEAGUE_KEY)
      const storedWatch = window.localStorage.getItem('shiva-player-watch')
      if (stored) setLeague(JSON.parse(stored))
      if (storedTeam) setTeamId(storedTeam)
      if (storedSavedId) setActiveSavedId(storedSavedId)
      if (storedWatch) {
        const parsed = JSON.parse(storedWatch)
        if (Array.isArray(parsed)) setWatchedPlayers(parsed.filter((name): name is string => typeof name === 'string'))
      }
    } catch {}
    if (!managed) fetch('/api/leagues', { cache:'no-store' }).then(async (response) => response.ok ? response.json() : null).then((data) => {
      const saved: SavedLeague[] = data?.leagues || []
      setSavedLeagues(saved)
      if (!saved.length) return
      const storedId = window.localStorage.getItem(ACTIVE_SAVED_LEAGUE_KEY)
      const storedLeague = window.sessionStorage.getItem('shiva-league') || window.localStorage.getItem(ACTIVE_LEAGUE_KEY)
      let storedLeagueId = ''
      try { storedLeagueId = storedLeague ? JSON.parse(storedLeague)?.league?.id || '' : '' } catch {}
      const preferred = saved.find(item => item.id === storedId) || saved.find(item => item.league_data?.league.id === storedLeagueId) || saved[0]
      if (preferred?.league_data) {
        setActiveSavedId(preferred.id)
        activateLeague(preferred.league_data, (preferred.id === storedId ? window.localStorage.getItem(ACTIVE_TEAM_KEY) : null) || preferred.team_id, preferred.id)
      }
    }).catch(() => {})
  }, [managed, managedPlayers])

  useEffect(() => {
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ league:LeagueState; teamId:string | number | null; savedId?:string }>).detail
      if (detail?.league) {
        setLeague(detail.league)
        setTeamId(detail.teamId)
        setActiveSavedId(detail.savedId || '')
        if (!managed) fetch('/api/leagues', { cache:'no-store' }).then(r => r.ok ? r.json() : null)
          .then(data => setSavedLeagues(data?.leagues || [])).catch(() => {})
      } else {
        setLeague(null)
        setTeamId(null)
        setActiveSavedId('')
      }
    }
    window.addEventListener('shiva:league-changed', changed)
    return () => window.removeEventListener('shiva:league-changed', changed)
  }, [managed])

  const scoringWeek = league?.league.scoringPeriod
  const scoringSeason = league?.league.season
  useEffect(() => {
    const controller = new AbortController()
    const query = scoringWeek ? `?week=${scoringWeek}&season=${scoringSeason}` : ''
    setGames([])
    setScoreboardError(false)
    let fetching = false
    const refresh = async () => {
      if (document.hidden || fetching) return
      fetching = true
      try {
        const response = await fetch(`/api/scoreboard${query}`, { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('Scoreboard unavailable')
        const data = await response.json()
        if (!controller.signal.aborted) { setGames(data.games || []); setScoreboardError(false) }
      } catch { if (!controller.signal.aborted) setScoreboardError(true) }
      finally { fetching = false }
    }
    void refresh()
    const timer = tab === 'Matchup' || tab === 'Lineup' ? window.setInterval(refresh, 15_000) : undefined
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [scoringWeek, scoringSeason, tab])


  const roster = useMemo(() => league && teamId !== null ? league.roster.filter((row) => String(row.teamId) === String(teamId)) : [], [league, teamId])
  const starters = useMemo(() => roster.filter((row) => row.slot !== 'BE' && row.slot !== 'IR'), [roster])
  const standings = useMemo(() => sortStandings(league?.teams || []), [league])
  const activeSaved = savedLeagues.find(item => item.id === activeSavedId)
  const eligibleSlots = useMemo(() => Array.from(new Set((league?.league.rosterSlots || starters.map((row) => row.slot)).filter((slot) => !['BE','BN','IR'].includes(slot)))), [league, starters])
  const pool = useMemo(() => availablePool(league,players), [league,players])
  const availability = useMemo(() => new Map(pool.map(p=>[String(p.playerId),p])),[pool])
  const playerDirectory = useMemo(() => {
    if (playerScope === 'all' || !league) return players
    const ranked = new Map(players.map(p => [String(p.espnId || p.id),p]))
    return pool.map((agent):Player => {
      const id=String(agent.playerId)
      const data=ranked.get(id)
      return {
        id, espnId:id, name:agent.player, team:PRO_TEAM[agent.proTeamId || 0] || '', pos:agent.position || '',
        posRank:null, bye:null, adp:null, consensusAdp:null, rank:0, ...data,
        projectedPoints:agent.projectedPoints ?? data?.projectedPoints,
        injuryStatus:agent.injuryStatus || data?.injuryStatus,
        percentOwned:agent.percentOwned ?? data?.percentOwned,
        percentStarted:agent.percentStarted ?? data?.percentStarted,
      }
    }).sort((a,b) => (b.projectedPoints ?? -1) - (a.projectedPoints ?? -1)
      || (a.rank || Infinity) - (b.rank || Infinity) || (b.percentOwned || 0) - (a.percentOwned || 0))
  }, [league,players,pool,playerScope])
  const playerRows = useMemo(() => {
    const owners = new Map(league?.teams.map(team => [String(team.id), team.owners]))
    const managers = new Map(league?.roster.map(row => [
      league.league.provider === 'espn' ? String(row.playerId) : row.player.toLowerCase(),
      owners.get(String(row.teamId)),
    ]))
    const term = playerSearch.trim().toLowerCase()
    return playerDirectory.filter(player => {
      const matchPosition = playerFilter === 'ALL' || (playerFilter === 'FLEX'
        ? ['RB','WR','TE'].includes(player.pos) : player.pos === playerFilter)
      const playerKey = league?.league.provider === 'espn' ? String(player.espnId || player.id) : player.name.toLowerCase()
      return matchPosition && (!term || player.name.toLowerCase().includes(term))
        && (!playerTeam || player.team === playerTeam) && (!playerManager || managers.get(playerKey)?.includes(playerManager))
    }).slice(0, 150)
  }, [league, playerDirectory, playerFilter, playerSearch, playerTeam, playerManager])
  const draftAnalysis = useMemo(() => league && teamId != null ? analyzeDraft(league, players, teamId) : null, [league, players, teamId])

  useEffect(() => {
    if (watchedPlayers.length && !watchedPlayers.includes(watchPlayer)) {
      setWatchPlayer(watchedPlayers[0])
      setWatchNews([])
    }
  }, [watchedPlayers, watchPlayer])

  const rankedByName = (name: string) => players.find((player) => player.name.toLowerCase() === name.toLowerCase())
  const openRanked = (name: string, extra: Partial<SelectedPlayer> = {}) => {
    const ranked = rankedByName(name)
    const id = extra.espnId || ranked?.espnId || ranked?.id || extra.id || ''
    setSelectedPlayer({ ...ranked, ...extra, id, espnId: id, name, team: extra.team || ranked?.team || '', pos: extra.pos || ranked?.pos || '' })
  }

  const openRosterPlayer = (row: LeagueState['roster'][number]) => {
    const ranked = rankedByName(row.player)
    setSelectedPlayer({
      ...ranked,
      id: row.playerId,
      espnId: row.playerId,
      name: row.player,
      team: row.proTeam || PRO_TEAM[row.proTeamId || 0] || ranked?.team || '',
      slot: row.slot,
      injuryStatus: row.injuryStatus,
      percentOwned: row.percentOwned,
      percentStarted: row.percentStarted,
      rank: ranked?.rank,
      posRank: ranked?.posRank,
      pos: ranked?.pos,
    })
  }

  const toggleWatchedPlayer = (name: string) => {
    setWatchedPlayers((current) => {
      const adding = !current.includes(name)
      const next = adding ? [...current, name] : current.filter((item) => item !== name)
      try { window.localStorage.setItem('shiva-player-watch', JSON.stringify(next)) } catch {}
      if (adding) {
        setWatchPlayer(name)
        setWatchNews([])
      }
      return next
    })
  }

  const switchLeague = (id: string) => {
    const saved = savedLeagues.find((item) => item.id === id)
    if (!saved?.league_data) return
    if (teamView) {
      setBrowsedTeam({ leagueId: id })
      activateLeague(saved.league_data, saved.team_id, saved.id)
      return
    }
    setActiveSavedId(id)
    activateLeague(saved.league_data, saved.team_id, saved.id)
  }

  const switchTeam = async (nextId: string) => {
    if (selectedLeagueTeamId(league, nextId) == null) return
    if (teamView) {
      setBrowsedTeam({ leagueId: activeSavedId, teamId: nextId })
      return
    }
    const saved = savedLeagues.find((item) => item.id === activeSavedId) || savedLeagues.find((item) => item.league_data?.league.id === league?.league.id)
    const team = league?.teams.find((item) => String(item.id) === nextId)
    setTeamId(nextId)
    if (league) activateLeague(league, nextId, saved?.id)
    if (saved) {
      try {
        const response = await fetch('/api/leagues', { method:'PATCH', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ id:saved.id, teamId:nextId, teamName:team?.name || '' }) })
        if (!response.ok) throw new Error('Team selection could not be saved to your account.')
        window.dispatchEvent(new CustomEvent('shiva:refresh-leagues'))
      } catch {
        setConnectStatus('Team selection could not be saved to your account.')
      }
    }
  }

  const lineupWarnings = useMemo(() => {
    if (!roster.length) return []
    return roster.filter((row) => row.slot === 'FLEX').map((row) => {
      const abbr = row.proTeamId ? PRO_TEAM[row.proTeamId] : ''
      const game = games.find((item) => item.teams?.some((team: any) => team.abbreviation === abbr))
      if (!game?.date) return null
      const day = new Date(game.date).toLocaleDateString('en-US', { weekday:'long' })
      return { row, day, danger: day === 'Thursday' }
    }).filter(Boolean) as { row: any; day: string; danger: boolean }[]
  }, [roster, games])

  const loadWatch = async () => {
    if (!watchPlayer) return
    const data = await fetch(`/api/news?player=${encodeURIComponent(watchPlayer)}`).then((response) => response.json()).catch(() => ({ articles:[] }))
    setWatchNews(data.articles || [])
  }

  const askShiva = async () => {
    if (!question.trim()) return
    setAskStatus('Thinking…'); setAnswer('')
    const context = [league ? `League: ${league.league.name}` : '', roster.length ? `My roster: ${roster.map((row) => `${row.slot} ${row.player} ${row.proTeam || ''} ${row.injuryStatus || ''} ${row.projectedPoints ?? ''}`).join(', ')}` : ''].filter(Boolean).join('\n')
    try {
      const response = await fetch('/api/ask', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ question, context, season:league?.league.season, week:league?.league.scoringPeriod }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Shiva Intelligence unavailable.')
      setAnswer(data.answer || ''); setAskStatus('')
    } catch (error) { setAskStatus(error instanceof Error ? error.message : 'Shiva Intelligence unavailable.') }
  }

  const watchCurrent = rankedByName(watchPlayer)

  return <>
    {showTabs && <div className="coach-tabs">{(['Overview','League','Draft Grade','Start / Sit','Waivers','Lineup','Player Watch','Ask Shiva','Players'] as CoachTab[]).map((item) => <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{item}</button>)}</div>}

    {activeSaved?.syncError && <p className="shiva-note" role="status">Showing saved league data. {activeSaved.syncError}</p>}
    {account?.error && <p className="shiva-note" role="status">{account.error}</p>}
    {teamView && teamHeader && createPortal(league ? <label className="header-team-picker">
      {league.teams.find(team => team.id === teamId)?.name || 'Choose team'} <span aria-hidden="true">▾</span>
      <select aria-label="Active team" value={teamId ?? ''} onChange={event => switchTeam(event.target.value)}>
        {teamId == null && <option value="" disabled>Choose your team</option>}
        {league.teams.map(team => <option value={String(team.id)} key={team.id}>{team.name}</option>)}
      </select>
    </label> : 'My Team', teamHeader)}
    {league && tab !== 'Lineup' && (!teamView || connectedLeagues.length > 1) && <div
      className={'league-context si-context' + (teamView ? ' si-one' : '')}
      aria-label="Active league and team">
      <label className="si-choice"><small>League</small>
        <b>{activeSaved?.nickname || activeSaved?.league_name || league.league.name}</b>
        <select aria-label="Active league" value={activeSavedId} onChange={event => switchLeague(event.target.value)}>
          {!activeSavedId && <option value="">{league.league.name}</option>}
          {(teamView ? connectedLeagues : savedLeagues).map(item => <option disabled={!item.league_data} key={item.id} value={item.id}>
            {item.nickname || item.league_name || item.league_data?.league.name || `League ${item.league_id}`}
          </option>)}
        </select>
      </label>
      {!teamView && <label className="si-choice"><small>Team</small>
        <b>{league.teams.find(t => String(t.id)===String(teamId))?.name || 'Choose team'}</b>
        <select aria-label="Active team" value={teamId ?? ''} onChange={event => switchTeam(event.target.value)}>
          {teamId == null && <option value="" disabled>Choose a team</option>}
          {league.teams.map(team => <option value={String(team.id)} key={team.id}>{team.name}</option>)}
        </select>
      </label>}
    </div>}
    {league && teamId == null && ['Lineup', 'Matchup', 'Start / Sit', 'Draft Grade'].includes(tab) && <div className="empty-state">
      <p>Choose your team to see its roster, matchup, and advice.</p>
      <label>Choose your team <select aria-label="Choose your team" value="" onChange={event => switchTeam(event.target.value)}>
        <option value="" disabled>Choose a team</option>
        {league.teams.map(team => <option value={String(team.id)} key={team.id}>{team.name}</option>)}
      </select></label>
    </div>}
    {tab === 'Overview' && <div className="coach-hero overview-connect-card">
      <h2>{league ? league.league.name : 'Connect a League'}</h2>
      {league && lineupWarnings.some(item => item.danger) && <p>Thursday FLEX issue found</p>}
      {league
        ? <button type="button" className="shiva-link" onClick={() => setTab('League')}>View standings</button>
        : <button type="button" className="primary-button" onClick={openAddLeague}>Add League</button>}
    </div>}

    {tab === 'League' && (league ? <section className="shiva-surface standings-panel">
      <header className="shiva-standings-header">
        <div>
          <h2 aria-label="League Standings">Week {league.league.scoringPeriod ?? '—'}</h2>
          {league.syncedAt && !activeSaved?.syncError && <p className="shiva-note">Synced {new Date(league.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}
        </div>
        <div>
          <button type="button" className="shiva-link" onClick={openAddLeague}>Add League</button>
          {' · '}
          <button type="button" className="shiva-link" onClick={() => window.dispatchEvent(new CustomEvent('shiva:refresh-leagues'))} aria-label="Refresh standings">Refresh</button>
        </div>
      </header>
      <table className="shiva-standings-table">
        <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">Record</th><th scope="col"><abbr title="Points For">PF</abbr></th></tr></thead>
        <tbody>{standings.map((team, index) => <tr key={team.id} className={`shiva-standing-row${String(team.id) === String(teamId) ? ' mine' : ''}`}>
          <td>{index + 1}</td>
          <th scope="row"><b>{team.name}</b>{team.owners.length > 0 && <small>{team.owners.join(', ')}</small>}</th>
          <td>{team.wins ?? '—'}-{team.losses ?? '—'}{team.ties ? `-${team.ties}` : ''}</td>
          <td>{num(team.pointsFor)}</td>
        </tr>)}</tbody>
      </table>
    </section> : <div className="empty-state"><p>Add an ESPN or Sleeper league to view its standings and rosters.</p>
      <button type="button" className="primary-button" onClick={openAddLeague}>Add League</button></div>)}

    {tab === 'Draft Grade' && (!league || teamId != null) && <>{!league || !draftAnalysis?.selected ? <div className="empty-state"><p>Add a league first. Shiva grades the real roster for every team in that league.</p><button type="button" className="primary-button" onClick={openAddLeague}>Add League</button></div> : <div className="draft-analyzer" aria-label="Draft Analyzer"><div className="draft-analyzer-hero"><h2>Draft Analyzer</h2><p>Current roster • Week {league.league.scoringPeriod}</p></div><section className="draft-grade-card"><small>DRAFT GRADE</small><strong>{draftAnalysis.selected.grade}</strong><b>{draftAnalysis.selected.score}/100</b><p>#{draftAnalysis.selected.overallRank} of {draftAnalysis.teams.length} teams</p></section><section className="draft-grade-summary"><div><span>Starter Strength</span><b>{draftAnalysis.selected.starterRank} of {draftAnalysis.teams.length}</b></div><div><span>Bench Strength</span><b>{draftAnalysis.selected.benchRank} of {draftAnalysis.teams.length}</b></div><div><span>Projected Pts/Week</span><b>{draftAnalysis.selected.projected.toFixed(1)}</b></div><div><span>League Average</span><b>{draftAnalysis.leagueAverage.toFixed(1)}</b></div></section><section className="draft-position-section"><h3>POSITION GRADES</h3><div className="draft-position-grades">{draftAnalysis.selected.positionGrades.map(item => <div key={item.position}><span>{item.position}</span><b>{item.grade}</b></div>)}</div></section><section className="draft-league-table"><h3>LEAGUE DRAFT GRADES</h3>{draftAnalysis.teams.map(team => <button type="button" className={String(team.teamId) === String(teamId) ? 'active' : ''} key={team.teamId} onClick={() => switchTeam(String(team.teamId))}><span>{team.overallRank}</span><b>{team.teamName}</b><em>{team.projected.toFixed(1)} Proj.</em><strong>{team.grade}</strong></button>)}</section><section className="draft-team-notes"><h3>YOUR TEAM NOTES</h3>{draftAnalysis.selected.notes.map(note => <p key={note}>{note}</p>)}</section></div>}</>}

    {tab === 'Start / Sit' && (!league || teamId != null) && (league ? <StartSit provider={league.league.provider} key={JSON.stringify([league.league.id, teamId, league.league.season, league.league.scoringPeriod])} roster={roster} players={playerWeek===league.league.scoringPeriod?players:[]} slots={eligibleSlots} season={league.league.season} week={league.league.scoringPeriod ?? 0} scope={[league.league.name, league.teams.find(t=>String(t.id)===String(teamId))?.name].filter(Boolean).join(' · ')}/> : <p className="empty-state">Connect a league to compare your roster.</p>)}

    {tab === 'Matchup' && needsSnapshot && !league && <p className="shiva-note">{snapshot?.error || 'Loading weekly matchup…'}</p>}
    {tab === 'Matchup' && league && teamId != null && !ownMatchup && <p className="empty-state">No matchup is scheduled for your team in this period.</p>}
    {tab === 'Matchup' && (!needsSnapshot || league) && (!league || (teamId != null && ownMatchup)) && <MatchupDetail key={`${league?.league.id}:${league?.league.season}:${league?.league.matchupPeriod ?? league?.league.scoringPeriod}:${teamId}`} league={league} teamId={teamId} games={scoreboardError ? games.map(game => ({ ...game, possession: null, redZone: false })) : games} onPlayerOpen={openRosterPlayer} />}

    {tab === 'Matchup' && (scoreboardError || snapshot?.error) && league && <p className="shiva-note" role="status">Live feed temporarily unavailable. Showing the last received scores.</p>}

    {tab === 'Lineup' && (!league || teamId != null) && (league ? <TeamRoster league={league} roster={roster} teamId={teamId}
      savedLeagues={savedLeagues} activeSavedId={activeSavedId} games={scoreboardError ? games.map(game => ({ ...game, possession: null, redZone: false })) : games} proTeams={PRO_TEAM}
      onLeagueChange={switchLeague} onTeamChange={switchTeam} onPlayerOpen={openRosterPlayer} showSelectors={!teamView}
      onOpen={openScreen} />
      : <div className="empty-state"><p>Add a league to see its roster.</p>
        <button type="button" className="primary-button" onClick={openAddLeague}>Add League</button></div>)}

    {tab === 'Player Watch' && <><h2 className="si-subhead">Watchlist</h2>{watchedPlayers.length ? <div className="watched-player-pills">{watchedPlayers.map((name) => <button type="button" key={name} className={watchPlayer === name ? 'active' : ''} onClick={() => { setWatchPlayer(name); setWatchNews([]) }}>{name}</button>)}</div> : <div className="empty-state watch-empty">Flag a player from Players to add him to Player Watch.</div>}<div className="watch-controls"><button type="button" className="player-inline clickable-name" aria-label={`View ${watchPlayer || 'player'}`} onClick={() => watchCurrent && openRanked(watchCurrent.name)}><FootballPortrait className="player-avatar" id={watchCurrent?.espnId || watchCurrent?.id} name={watchPlayer || 'Player'} team={watchCurrent?.team} pos={watchCurrent?.pos} provider="espn" /></button><select value={watchPlayer} onChange={(event) => { setWatchPlayer(event.target.value); setWatchNews([]) }}>{players.slice(0, 400).map((player) => <option key={player.id}>{player.name}</option>)}</select><button className="primary-button" onClick={loadWatch}>Check ESPN</button></div>{watchNews.length ? <div className="watch-list">{watchNews.map((article) => <a className="watch-card" href={article.url || '#'} target="_blank" rel="noreferrer" key={article.headline}><span>ESPN</span><b>{article.headline}</b><p>{article.description}</p><em>Open story →</em></a>)}</div> : <div className="empty-state">Choose a player and check the current ESPN feed.</div>}</>}

    {tab === 'Ask Shiva' && <><div className="coach-hero"><span>SHIVA INTELLIGENCE</span><h2>Ask Shiva</h2><p>Ask a roster, draft, lineup, waiver or player-comparison question. Connected league context is included automatically.</p></div><textarea className="ask-box" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Example: Should I start Zay Flowers or DeVonta Smith this week?" rows={5} /><button className="primary-button" onClick={askShiva}>Ask Shiva</button>{askStatus && <p className="status-copy">{askStatus}</p>}{answer && <div className="answer-card">{answer}</div>}</>}

    {tab === 'Players' && <><div className="players-heading"><div><h2 className="si-sr">{playerScope === 'waivers' ? 'Waiver Wire' : 'All Players'}</h2>{playerWeek ? <small>ESPN · Week {playerWeek}</small> : null}</div><button type="button" className="player-watch-link" onClick={() => setTab('Player Watch')}>Player Watch{watchedPlayers.length ? ` (${watchedPlayers.length})` : ''}</button></div><div className="iq-pool-tabs" role="group" aria-label="Player availability"><button aria-pressed={playerScope === 'waivers'} onClick={() => openScreen?.('Players')}>Waiver Wire</button><button aria-pressed={playerScope === 'all'} onClick={() => openScreen?.('All Players')}>All Players</button></div>{playerScope === 'waivers' && <p className="iq-pool-caption">{!league ? 'Connect a league to see available players.' : league.playerPoolAvailable === false ? 'Availability is unavailable. Refresh your league to check for pickups.' : 'Available in ' + league.league.name}</p>}<div className="players-search-controls"><label className="shiva-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search NFL players" placeholder="Search players" value={playerSearch} onChange={event => setPlayerSearch(event.target.value)} /></label>
      <div className="trade-filters"><select aria-label="Filter players by NFL team" value={playerTeam} onChange={event => setPlayerTeam(event.target.value)}><option value="">All NFL teams</option>{[...new Set(playerDirectory.map(player => player.team).filter(Boolean))].sort().map(team => <option key={team}>{team}</option>)}</select>
      {playerScope === 'all' && league?.teams.some(team => team.owners.length) && <select aria-label="Filter players by manager" value={playerManager} onChange={event => setPlayerManager(event.target.value)}><option value="">All managers</option>{[...new Set(league.teams.flatMap(team => team.owners))].sort().map(manager => <option key={manager}>{manager}</option>)}</select>}</div>
      {playerError && <p className="shiva-note" role="status">{playerError}</p>}</div><div className="filter-pills players-filter-pills">{['ALL','QB','RB','WR','TE','FLEX','K','DST'].map((filter) => <button key={filter} className={playerFilter === filter ? 'active' : ''} onClick={() => setPlayerFilter(filter)}>{filter}</button>)}</div><div className="players-live-list">{!playerRows.length && !playerError && (playerScope === 'all' || league) && <p className="shiva-note">{playerScope==='waivers' && !pool.length ? 'No confirmed pickups available.' : players.length ? 'No matching players.' : 'Loading current players…'}</p>}{playerRows.map((player, index) => <div role="button" tabIndex={0} className="players-live-row clickable-player" style={clubStyle(player.team)} key={player.id} onClick={() => openRanked(player.name, player)} onKeyDown={(event) => { if (event.currentTarget !== event.target) return; if (event.key === 'Enter' || event.key === ' ') openRanked(player.name, player) }}><span className="players-live-rank">{`#${player.rank || index + 1}`}</span><FootballPortrait id={player.espnId||player.id} name={player.name} team={player.team} pos={player.pos}/><div className="players-live-copy"><b>{player.name}</b><small>{player.pos} · {player.team || '—'}{player.injuryStatus && player.injuryStatus !== 'ACTIVE' ? ` · ${player.injuryStatus}` : ''}{playerScope==='waivers' && availability.get(String(player.espnId||player.id))?.status === 'WAIVERS' ? ' · Waivers' : ''}</small></div><div className="players-live-proj"><b>{num(player.projectedPoints)}</b><span>PRJ</span></div><button type="button" className={`player-watch-flag${watchedPlayers.includes(player.name) ? ' active' : ''}`} aria-label={`${watchedPlayers.includes(player.name) ? 'Remove' : 'Add'} ${player.name} ${watchedPlayers.includes(player.name) ? 'from' : 'to'} Player Watch`} aria-pressed={watchedPlayers.includes(player.name)} onClick={(event) => { event.stopPropagation(); toggleWatchedPlayer(player.name) }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 17V3.25m0 .75h7.2l-1.35 2.35L12.2 8.7H5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button></div>)}</div></>}

    {tab === 'Players' && playerRows.length > 0 && openScreen && <button className="shiva-link si-next-link" onClick={()=>openScreen('Shiva Assist')}>Check lineup options ›</button>}
    {connectStatus && tab !== 'Overview' && <p className="shiva-note" role="status">{connectStatus}</p>}
    {selectedPlayer && <PlayerDetailOverlay key={selectedPlayer.id} player={selectedPlayer} onClose={() => setSelectedPlayer(null)} season={league?.league.season} week={league?.league.scoringPeriod} opponentRanks={league?.opponentRanks} />}
  </>
}
