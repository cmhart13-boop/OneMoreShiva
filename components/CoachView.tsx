'use client'

import { getSession } from '../lib/client-session'
import { useEffect, useMemo, useState } from 'react'
import { PlayerAvatar, PlayerDetailOverlay, type PlayerDetailData } from './PlayerMedia'
import type { Evidence, LeagueProvider, LeagueState, NewsArticle, Player, SavedLeague } from '../lib/types'
import { sortStandings } from '../lib/standings'
import type { LiveLeagues } from '../lib/live-leagues'
import { analyzeDraft } from '../lib/draft-grade'
import { ACTIVE_LEAGUE_KEY, ACTIVE_SAVED_LEAGUE_KEY, ACTIVE_TEAM_KEY, activateLeague, importSaveActivate, PENDING_LEAGUE_KEY, type LeagueImportRequest } from '../lib/league-client'
import { recommendStart, type Recommendation } from '../lib/recommendation'
import MatchupScore, { currentMatchup, formatPoints } from './MatchupScore'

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
}

const PRO_TEAM: Record<number, string> = {
  1:'ATL',2:'BUF',3:'CHI',4:'CIN',5:'CLE',6:'DAL',7:'DEN',8:'DET',9:'GB',10:'TEN',11:'IND',12:'KC',13:'LV',14:'LAR',15:'MIA',16:'MIN',17:'NE',18:'NO',19:'NYG',20:'NYJ',21:'PHI',22:'ARI',23:'PIT',24:'LAC',25:'SF',26:'SEA',27:'TB',28:'WAS',29:'CAR',30:'JAX',33:'BAL',34:'HOU'
}

function num(value: number | null | undefined, digits = 1, suffix = '') {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${value.toFixed(digits)}${suffix}`
}

function teamLogoUrl(team: string) {
  return team ? `https://a.espncdn.com/i/teamlogos/nfl/500/${team.toLowerCase()}.png` : ''
}

export default function CoachView({ showTabs = true, activeTab, onTabChange, account, currentPlayers, playerError, playerWeek }: CoachViewProps) {
  const [internalTab, setInternalTab] = useState<CoachTab>(activeTab || 'Overview')
  const tab = activeTab ?? internalTab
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
  const [league, setLeague] = useState<LeagueState | null>(null)
  const [teamId, setTeamId] = useState<string | number | null>(null)
  const [standaloneLeagues, setSavedLeagues] = useState<SavedLeague[]>([])
  const savedLeagues = account?.leagues ?? standaloneLeagues
  const [activeSavedId, setActiveSavedId] = useState('')
  const [provider, setProvider] = useState<LeagueProvider>('espn')
  const [leagueId, setLeagueId] = useState('')
  const [season] = useState(2026)
  const [connectStatus, setConnectStatus] = useState('')
  const [authRequired, setAuthRequired] = useState(false)
  const [playerA, setPlayerA] = useState('')
  const [playerB, setPlayerB] = useState('')
  const [evidenceA, setEvidenceA] = useState<Evidence | null>(null)
  const [evidenceB, setEvidenceB] = useState<Evidence | null>(null)
  const [compareLoading, setCompareLoading] = useState(false)
  const [compareSlot, setCompareSlot] = useState('FLEX')
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null)
  const [watchPlayer, setWatchPlayer] = useState('')
  const [compareError, setCompareError] = useState('')
  const [watchedPlayers, setWatchedPlayers] = useState<string[]>([])
  const [watchNews, setWatchNews] = useState<NewsArticle[]>([])
  const [games, setGames] = useState<any[]>([])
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
    fetch(`/api/scoreboard${query}`, { signal: controller.signal }).then(response => response.json())
      .then(data => setGames(data.games || [])).catch(() => {})
    return () => controller.abort()
  }, [scoringWeek, scoringSeason])

  const roster = useMemo(() => league && teamId !== null ? league.roster.filter((row) => String(row.teamId) === String(teamId)) : [], [league, teamId])
  const starters = useMemo(() => roster.filter((row) => row.slot !== 'BE' && row.slot !== 'IR'), [roster])
  const lineupGroups = useMemo(() => {
    const order = Array.from(new Set([...(league?.league.rosterSlots || []), ...roster.map((row) => row.slot)]))
    return order.map((slot) => ({ slot, rows:roster.filter((row) => row.slot === slot) })).filter((group) => group.rows.length)
  }, [league, roster])
  const standings = useMemo(() => sortStandings(league?.teams || []), [league])
  const activeSaved = savedLeagues.find(item => item.id === activeSavedId)
  const eligibleSlots = useMemo(() => Array.from(new Set((league?.league.rosterSlots || starters.map((row) => row.slot)).filter((slot) => !['BE','BN','IR'].includes(slot)))), [league, starters])
  const comparisonRows = useMemo(() => roster.filter((row) => row.slot !== 'IR' && (row.eligibleSlots?.includes(compareSlot) || row.position === compareSlot || row.slot === compareSlot || (compareSlot === 'FLEX' && ['RB','WR','TE'].includes(row.position || '')))), [roster, compareSlot])
  const comparisonNames = useMemo(() => comparisonRows.map((row) => row.player).filter(Boolean), [comparisonRows])
  const playerRows = useMemo(() => {
    const owners = new Map(league?.teams.map(team => [String(team.id), team.owners]))
    const managers = new Map(league?.roster.map(row => [
      league.league.provider === 'espn' ? row.playerId : row.player.toLowerCase(),
      owners.get(String(row.teamId)),
    ]))
    const term = playerSearch.trim().toLowerCase()
    return players.filter(player => {
      const matchPosition = playerFilter === 'ALL' || (playerFilter === 'FLEX'
        ? ['RB','WR','TE'].includes(player.pos) : player.pos === playerFilter)
      const playerKey = league?.league.provider === 'espn' ? player.espnId || player.id : player.name.toLowerCase()
      return matchPosition && (!term || player.name.toLowerCase().includes(term))
        && (!playerTeam || player.team === playerTeam) && (!playerManager || managers.get(playerKey)?.includes(playerManager))
    }).slice(0, 150)
  }, [league, players, playerFilter, playerSearch, playerTeam, playerManager])
  const draftAnalysis = useMemo(() => league ? analyzeDraft(league, players, teamId) : null, [league, players, teamId])

  useEffect(() => {
    if (eligibleSlots.length && !eligibleSlots.includes(compareSlot)) setCompareSlot(eligibleSlots[0])
  }, [eligibleSlots, compareSlot])

  useEffect(() => {
    setPlayerA((value) => comparisonNames.includes(value) ? value : comparisonNames[0] || '')
    setPlayerB((value) => comparisonNames.includes(value) ? value : comparisonNames[1] || '')
    setRecommendation(null)
    setEvidenceA(null); setEvidenceB(null)
  }, [comparisonNames])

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

  const connect = async () => {
    if (!leagueId.trim()) { setConnectStatus('Enter a league ID.'); return }
    const input: LeagueImportRequest = { provider, leagueId:leagueId.trim(), season }
    setAuthRequired(false)
    setConnectStatus('Checking your account…')
    try {
      const session = await getSession()
      const data = session.ok ? await session.json() : null
      if (!data?.user) {
        localStorage.setItem(PENDING_LEAGUE_KEY, JSON.stringify(input))
        window.dispatchEvent(new CustomEvent('shiva:require-auth', { detail:input }))
        setAuthRequired(true)
        setConnectStatus('Sign in to save this league. Your selection is ready to continue.')
        return
      }
      setConnectStatus(`Importing from ${provider === 'espn' ? 'ESPN' : 'Sleeper'}…`)
      await importSaveActivate(input)
      setAuthRequired(false)
      setConnectStatus('League connected and saved.')
    } catch (error) {
      setConnectStatus(error instanceof Error ? error.message : 'League import failed.')
    }
  }

  const openAuthForPendingLeague = () => {
    if (!leagueId.trim()) return
    const input: LeagueImportRequest = { provider, leagueId:leagueId.trim(), season }
    localStorage.setItem(PENDING_LEAGUE_KEY, JSON.stringify(input))
    window.dispatchEvent(new CustomEvent('shiva:require-auth', { detail:input }))
  }

  const compare = async () => {
    if (!playerA || !playerB || playerA === playerB) return
    setCompareLoading(true)
    setCompareError('')
    try {
      const [a, b] = await Promise.all([
        fetch(`/api/evidence?player=${encodeURIComponent(playerA)}`).then((response) => response.json()),
        fetch(`/api/evidence?player=${encodeURIComponent(playerB)}`).then((response) => response.json()),
      ])
      const nextA = a.evidence || null
      const nextB = b.evidence || null
      setEvidenceA(nextA); setEvidenceB(nextB)
      const rowA = comparisonRows.find((row) => row.player === playerA)
      const rowB = comparisonRows.find((row) => row.player === playerB)
      if (rowA && rowB) setRecommendation(recommendStart(rowA, rowB, players, nextA, nextB, league?.league.scoringSettings || {}))
    } catch {
      setCompareError('Player comparison could not load. Try again.')
    } finally { setCompareLoading(false) }
  }

  const winner = recommendation?.winner || null

  const switchLeague = (id: string) => {
    const saved = savedLeagues.find((item) => item.id === id)
    if (!saved?.league_data) return
    setActiveSavedId(id)
    activateLeague(saved.league_data, saved.team_id, saved.id)
  }

  const switchTeam = async (nextId: string) => {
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

  const waiverRows = useMemo(() => {
    if (!league) return []
    const byName = new Map(players.map((player) => [player.name.toLowerCase(), player]))
    return league.freeAgents.map((agent) => ({ agent, player: byName.get(agent.player.toLowerCase()) })).sort((a, b) => (b.agent.projectedPoints ?? b.player?.projectedPoints ?? -1) - (a.agent.projectedPoints ?? a.player?.projectedPoints ?? -1) || (b.agent.percentOwned ?? 0) - (a.agent.percentOwned ?? 0)).slice(0, 40)
  }, [league, players])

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
    const context = [league ? `League: ${league.league.name}` : '', roster.length ? `My roster: ${roster.map((row) => `${row.slot} ${row.player}`).join(', ')}` : ''].filter(Boolean).join('\n')
    try {
      const response = await fetch('/api/ask', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ question, context }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Shiva Intelligence unavailable.')
      setAnswer(data.answer || ''); setAskStatus('')
    } catch (error) { setAskStatus(error instanceof Error ? error.message : 'Shiva Intelligence unavailable.') }
  }

  const rosterRows = (rows: LeagueState['roster']) => <div className="espn-roster">{rows.map((row) => <button type="button" className="espn-roster-row clickable-player" key={`${row.teamId}-${row.playerId}-${row.slot}`} onClick={() => openRosterPlayer(row)}><span className="espn-slot">{row.slot}</span><PlayerAvatar playerId={row.playerId} name={row.player} /><div className="espn-player-copy"><b>{row.player}</b><small>{row.proTeam || PRO_TEAM[row.proTeamId || 0] || row.position || ''}{row.injuryStatus ? ` · ${row.injuryStatus}` : ''}</small></div><span className="espn-row-rank">{rankedByName(row.player)?.rank && rankedByName(row.player)!.rank < 10000 ? `#${rankedByName(row.player)!.rank}` : ''}</span></button>)}</div>

  const watchCurrent = rankedByName(watchPlayer)
  const playerACurrent = playerA ? rankedByName(playerA) : undefined
  const playerBCurrent = playerB ? rankedByName(playerB) : undefined

  return <>
    {showTabs && <div className="coach-tabs">{(['Overview','League','Draft Grade','Start / Sit','Waivers','Lineup','Player Watch','Ask Shiva','Players'] as CoachTab[]).map((item) => <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{item}</button>)}</div>}

    {activeSaved?.syncError && <p className="shiva-note" role="status">Showing saved league data. {activeSaved.syncError}</p>}
    {account?.error && <p className="shiva-note" role="status">{account.error}</p>}
    {league && <div className="panel league-context" aria-label="Active league and team"><label>League<select aria-label="Active league" value={activeSavedId || savedLeagues.find((item) => item.league_data?.league.id === league.league.id)?.id || ''} onChange={(event) => switchLeague(event.target.value)}><option value="">{league.league.name}</option>{savedLeagues.map((item) => <option key={item.id} value={item.id}>{item.nickname || item.league_name || item.league_data?.league.name || `League ${item.league_id}`}</option>)}</select></label><label>Team<select aria-label="Active team" value={teamId ?? ''} onChange={(event) => switchTeam(event.target.value)}>{league.teams.map((team) => <option value={String(team.id)} key={team.id}>{team.name}</option>)}</select></label></div>}

    {tab === 'Overview' && <><div className="coach-hero overview-connect-card"><h2>{league ? `${league.league.name} is connected.` : 'Sync Your League'}</h2>{league ? <><p>{roster.length} players loaded for your selected team. Start/Sit, waivers and lineup checks can use that roster now.</p><button className="ghost-button compact" onClick={() => setTab('League')}>View League →</button></> : <><p className="sync-league-tagline">Partner with Shiva to whoop your friends&apos; ass this season.</p><div className="overview-connect-row provider-connect-row"><label className="provider-field">Provider<select aria-label="League provider" value={provider} onChange={(event) => setProvider(event.target.value as LeagueProvider)}><option value="espn">ESPN</option><option value="sleeper">Sleeper</option></select></label><label className="league-id-field">League ID<input value={leagueId} onChange={(event) => {setLeagueId(event.target.value);setAuthRequired(false)}} inputMode="numeric" placeholder={provider === 'sleeper' ? 'Sleeper league ID' : 'ESPN league ID'} /></label><button className="primary-button compact-connect-button" onClick={connect} disabled={!leagueId.trim() || connectStatus.startsWith('Importing')}>Go</button></div>{connectStatus && <div className="connect-status-row"><p className="status-copy" role="status">{connectStatus}</p>{authRequired&&<button type="button" className="primary-button inline-auth-button" onClick={openAuthForPendingLeague}>Sign Up / Sign In</button>}</div>}</>}</div><div className="strategy-grid"><article className="panel"><span className="eyebrow">LINEUP EDGE</span><h2>{lineupWarnings.some((item) => item.danger) ? 'Thursday FLEX issue found' : 'No Thursday FLEX trap found'}</h2><p>{roster.length ? `Lineup checks use the connected ${league?.league.provider === 'sleeper' ? 'Sleeper' : 'ESPN'} roster.` : 'Connect a league to run the lineup rule engine.'}</p></article><article className="panel"><span className="eyebrow">DRAFT EDGE</span><h2>Rank + ADP, not rank alone</h2><p>Shiva Draft IQ protects against reaching while still filling roster needs.</p></article></div></>}

    {tab === 'League' && (league ? <section className="shiva-surface standings-panel">
      <header className="shiva-standings-header">
        <div>
          <h2>League Standings</h2>
          <p className="shiva-note">{league.league.name} · Week {league.league.scoringPeriod ?? '—'}</p>
          {league.syncedAt && !activeSaved?.syncError && <p className="shiva-note">Synced {new Date(league.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>}
        </div>
        <button className="shiva-link" onClick={() => window.dispatchEvent(new CustomEvent('shiva:refresh-leagues'))}>Refresh standings</button>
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
      <button type="button" className="primary-button" onClick={() => setTab('Overview')}>Add League</button></div>)}

    {tab === 'Draft Grade' && <>{!league || !draftAnalysis?.selected ? <div className="empty-state"><p>Add a league first. Shiva grades the real roster for every team in that league.</p><button type="button" className="primary-button" onClick={() => setTab('Overview')}>Add League</button></div> : <div className="draft-analyzer" aria-label="Draft Analyzer"><div className="draft-analyzer-hero"><span>SHIVA DRAFT IQ</span><h2>Draft Analyzer</h2><p>Live roster strength, depth and positional balance for {draftAnalysis.selected.teamName}.</p></div><section className="draft-grade-card"><small>DRAFT GRADE</small><strong>{draftAnalysis.selected.grade}</strong><b>{draftAnalysis.selected.score}/100</b><p>#{draftAnalysis.selected.overallRank} of {draftAnalysis.teams.length} teams</p></section><section className="draft-grade-summary"><div><span>Starter Strength</span><b>{draftAnalysis.selected.starterRank} of {draftAnalysis.teams.length}</b></div><div><span>Bench Strength</span><b>{draftAnalysis.selected.benchRank} of {draftAnalysis.teams.length}</b></div><div><span>Projected Pts/Week</span><b>{draftAnalysis.selected.projected.toFixed(1)}</b></div><div><span>League Average</span><b>{draftAnalysis.leagueAverage.toFixed(1)}</b></div></section><section className="draft-position-section"><h3>POSITION GRADES</h3><div className="draft-position-grades">{draftAnalysis.selected.positionGrades.map(item => <div key={item.position}><span>{item.position}</span><b>{item.grade}</b></div>)}</div></section><section className="draft-league-table"><h3>LEAGUE DRAFT GRADES</h3>{draftAnalysis.teams.map(team => <button type="button" className={String(team.teamId) === String(teamId) ? 'active' : ''} key={team.teamId} onClick={() => switchTeam(String(team.teamId))}><span>{team.overallRank}</span><b>{team.teamName}</b><em>{team.projected.toFixed(1)} proj</em><strong>{team.grade}</strong></button>)}</section><section className="draft-team-notes"><h3>YOUR TEAM NOTES</h3>{draftAnalysis.selected.notes.map(note => <p key={note}>{note}</p>)}</section></div>}</>}

    {tab === 'Start / Sit' && <><div className="coach-hero"><h2>Start / Sit</h2></div>{!league ? <div className="empty-state">Add a league first to compare players from your real roster.</div> : <>{comparisonNames.length < 2 ? <><div className="start-sit-slot-row"><label className="compare-slot-label">Lineup slot<select aria-label="Lineup slot" value={compareSlot} onChange={(event) => setCompareSlot(event.target.value)}>{eligibleSlots.map((slot) => <option key={slot}>{slot}</option>)}</select></label></div><div className="empty-state">This team does not have two eligible players for {compareSlot}.</div></> : <><div className="start-sit-player-pickers"><label className="start-sit-player-picker"><PlayerAvatar playerId={playerACurrent?.espnId || playerACurrent?.id} name={playerA || 'Player'} /><select aria-label="First player" value={playerA} onChange={(event) => { setPlayerA(event.target.value); setRecommendation(null) }}>{comparisonNames.map((name) => <option key={name}>{name}</option>)}</select></label><label className="start-sit-player-picker"><PlayerAvatar playerId={playerBCurrent?.espnId || playerBCurrent?.id} name={playerB || 'Player'} /><select aria-label="Second player" value={playerB} onChange={(event) => { setPlayerB(event.target.value); setRecommendation(null) }}>{comparisonNames.map((name) => <option key={name}>{name}</option>)}</select></label></div><div className="start-sit-slot-row"><label className="compare-slot-label">Lineup slot<select aria-label="Lineup slot" value={compareSlot} onChange={(event) => setCompareSlot(event.target.value)}>{eligibleSlots.map((slot) => <option key={slot}>{slot}</option>)}</select></label></div><button className="primary-button" onClick={compare} disabled={!playerA || !playerB || playerA === playerB || compareLoading}>{compareLoading ? 'Comparing…' : 'Compare Players'}</button>{compareError && <p role="status" className="shiva-note">{compareError}</p>}{winner && recommendation && <><div className="shiva-call recommendation-call"><span>{recommendation.confidence}</span><h2>Start {winner}</h2><p>{recommendation.explanation}</p></div><div className="compare-grid">{[[playerA,evidenceA],[playerB,evidenceB]].filter(([, evidence]) => evidence).map(([name, evidence]) => { const e = evidence as Evidence; const ranked = rankedByName(String(name)); return <button type="button" className={`compare-card clickable-player ${winner === name ? 'winner recommended' : ''}`} key={String(name)} onClick={() => openRanked(String(name), { ppg:e.ppg })}><div className="compare-head"><div className="player-inline"><PlayerAvatar playerId={ranked?.espnId || ranked?.id} name={String(name)} /><div><b>{String(name)}</b><span>{e.pos} · {e.team}</span></div></div><strong>{winner === name ? 'START' : 'OPTION'}</strong></div><div className="evidence-grid"><div><b>{num(e.floor)}</b><span>Floor</span></div><div><b>{num(e.ppg)}</b><span>PPG</span></div><div><b>{num(e.ceiling)}</b><span>Ceiling</span></div><div><b>{num(e.recent)}</b><span>Recent role</span></div></div></button> })}</div></>}</>}</>}</>}

    {tab === 'Waivers' && <><div className="section-heading"><div><h2>Waiver Wire</h2></div>{league?.playerPoolAvailable === false && <small>Showing last available player pool</small>}</div>{!league ? <div className="empty-state">Connect ESPN to rank your league’s actual free-agent pool.</div> : <div className="player-pool">{waiverRows.map(({ agent, player }, index) => <button type="button" className="pool-row waiver-photo-row clickable-player" key={agent.playerId || agent.player} onClick={() => openRanked(agent.player, { id:agent.playerId, espnId:agent.playerId, team:PRO_TEAM[agent.proTeamId || 0] || player?.team || '', injuryStatus:agent.injuryStatus, percentOwned:agent.percentOwned, percentStarted:agent.percentStarted, rank:player?.rank, posRank:player?.posRank, pos:player?.pos })}><div className="pool-rank">{index + 1}</div><PlayerAvatar playerId={agent.playerId} name={agent.player} /><span className={`pos-chip pos-${player?.pos || 'NA'}`}>{player?.pos || '—'}</span><div className="pool-name"><b>{agent.player}</b><small>{player ? `${player.team} · Shiva ${player.rank < 10000 ? `#${player.rank}` : '—'}` : 'ESPN free agent'}{agent.injuryStatus ? ` · ${agent.injuryStatus}` : ''}</small></div><div className="owned"><b>{num(agent.percentOwned,0,'%')}</b><span>Owned</span></div></button>)}</div>}</>}

    {tab === 'Matchup' && (() => {
      const sides = league && teamId != null ? currentMatchup(league, teamId) : null
      if (!league || !sides) return <p className="empty-state">{league ? 'No matchup is scheduled for your team in this period.' : 'Connect a league to see your matchup.'}</p>
      const lineups = sides.map(side => league.roster.filter(row => String(row.teamId) === String(side.id)
        && !['BE', 'BN', 'IR'].includes(row.slot)))
      const slots = [...new Set([...league.league.rosterSlots, ...lineups.flatMap(rows => rows.map(row => row.slot))])]
        .filter(slot => !['BE', 'BN', 'IR'].includes(slot))

      const playerCell = (row?: LeagueState['roster'][number]) => row
        ? <button type="button" className="shiva-match-player" onClick={() => openRosterPlayer(row)}>
            <PlayerAvatar playerId={row.playerId} name={row.player} />
            <span><b>{row.player}</b><small>{[row.position, row.proTeam || PRO_TEAM[row.proTeamId || 0]].filter(Boolean).join(' · ')}</small></span>
            <strong>{formatPoints(row.projectedPoints)}</strong>
          </button>
        : <span className="shiva-match-empty">Open slot</span>

      return <div className="shiva-matchup-detail">
        <section className="shiva-surface">
          <h2>Matchup {league.league.matchupPeriod ?? league.league.scoringPeriod}</h2>
          <MatchupScore sides={sides} />
        </section>
        <section className="shiva-surface shiva-match-lines" aria-label="Starting lineups">
          <header><h2>Starting Lineups</h2><small>Projected points</small></header>
          {slots.flatMap(slot => {
            const [left, right] = lineups.map(rows => rows.filter(row => row.slot === slot))
            const assigned = league.league.rosterSlots.filter(item => item === slot).length
            return Array.from({ length: Math.max(left.length, right.length, assigned) }, (_, index) =>
              <div className="shiva-match-row" key={`${slot}-${index}`}>
                {playerCell(left[index])}<span className="shiva-match-slot">{slot}</span>{playerCell(right[index])}
              </div>)
          })}
        </section>
      </div>
    })()}

    {tab === 'Lineup' && <>{!league ? <div className="empty-state">Add a league to load its real lineup slots and roster.</div> : <div className="lineup-slot-groups">{lineupGroups.map((group) => <section className="lineup-slot-group" key={group.slot}><div className="section-kicker">{['BE','BN'].includes(group.slot) ? 'BENCH' : group.slot}</div>{rosterRows(group.rows)}</section>)}</div>}</>}

    {tab === 'Player Watch' && <><div className="section-kicker">CURRENT ESPN CONTEXT</div><h2 className="screen-subtitle">Player Watch</h2><p className="lede">Live article mentions for injury, role and team context. This is current news, not a fabricated injury database.</p>{watchedPlayers.length ? <div className="watched-player-pills">{watchedPlayers.map((name) => <button type="button" key={name} className={watchPlayer === name ? 'active' : ''} onClick={() => { setWatchPlayer(name); setWatchNews([]) }}>{name}</button>)}</div> : <div className="empty-state watch-empty">Flag a player from Players to add him to Player Watch.</div>}<div className="watch-controls"><button type="button" className="player-inline clickable-name" onClick={() => watchCurrent && openRanked(watchCurrent.name)}><PlayerAvatar playerId={watchCurrent?.espnId || watchCurrent?.id} name={watchPlayer || 'Player'} /></button><select value={watchPlayer} onChange={(event) => { setWatchPlayer(event.target.value); setWatchNews([]) }}>{players.slice(0, 400).map((player) => <option key={player.id}>{player.name}</option>)}</select><button className="primary-button" onClick={loadWatch}>Check ESPN</button></div>{watchNews.length ? <div className="watch-list">{watchNews.map((article) => <a className="watch-card" href={article.url || '#'} target="_blank" rel="noreferrer" key={article.headline}><span>ESPN</span><b>{article.headline}</b><p>{article.description}</p><em>Open story →</em></a>)}</div> : <div className="empty-state">Choose a player and check the current ESPN feed.</div>}</>}

    {tab === 'Ask Shiva' && <><div className="coach-hero"><span>SHIVA INTELLIGENCE</span><h2>Ask Shiva</h2><p>Ask a roster, draft, lineup, waiver or player-comparison question. Connected league context is included automatically.</p></div><textarea className="ask-box" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Example: Should I start Zay Flowers or DeVonta Smith this week?" rows={5} /><button className="primary-button" onClick={askShiva}>Ask Shiva</button>{askStatus && <p className="status-copy">{askStatus}</p>}{answer && <div className="answer-card">{answer}</div>}</>}

    {tab === 'Players' && <><div className="section-heading players-heading"><div><h2>Players</h2>{playerWeek ? <small>ESPN · Week {playerWeek}</small> : null}</div><button type="button" className="live-dot player-watch-link" onClick={() => setTab('Player Watch')}>Player Watch{watchedPlayers.length ? ` (${watchedPlayers.length})` : ''}</button></div><div className="players-search-controls"><label className="shiva-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search NFL players" placeholder="Search players" value={playerSearch} onChange={event => setPlayerSearch(event.target.value)} /></label>
      <div className="trade-filters"><select aria-label="Filter players by NFL team" value={playerTeam} onChange={event => setPlayerTeam(event.target.value)}><option value="">All NFL teams</option>{[...new Set(players.map(player => player.team).filter(Boolean))].sort().map(team => <option key={team}>{team}</option>)}</select>
      {league?.teams.some(team => team.owners.length) && <select aria-label="Filter players by manager" value={playerManager} onChange={event => setPlayerManager(event.target.value)}><option value="">All managers</option>{[...new Set(league.teams.flatMap(team => team.owners))].sort().map(manager => <option key={manager}>{manager}</option>)}</select>}</div>
      {playerError && <p className="shiva-note" role="status">{playerError}</p>}</div><div className="filter-pills players-filter-pills">{['ALL','QB','RB','WR','TE','FLEX','K','DST'].map((filter) => <button key={filter} className={playerFilter === filter ? 'active' : ''} onClick={() => setPlayerFilter(filter)}>{filter}</button>)}</div><div className="players-live-list">{!playerRows.length && !playerError && <p className="shiva-note">{players.length ? 'No matching players.' : 'Loading current ESPN players…'}</p>}{playerRows.map((player, index) => <div role="button" tabIndex={0} className="players-live-row clickable-player" key={player.id} onClick={() => openRanked(player.name)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') openRanked(player.name) }}><span className="players-live-rank">{`#${player.rank || index + 1}`}</span><PlayerAvatar playerId={player.espnId || player.id} name={player.name} /><div className="players-live-copy"><b>{player.name}</b><small>{player.pos} · {player.team || '—'}{player.injuryStatus ? ` · ${player.injuryStatus}` : ''}</small></div>{player.team && <img className="team-logo" src={teamLogoUrl(player.team)} alt={`${player.team} logo`} loading="lazy" />}<div className="players-live-proj"><b>{num(player.projectedPoints)}</b><span>PROJ</span></div><button type="button" className={`player-watch-flag${watchedPlayers.includes(player.name) ? ' active' : ''}`} aria-label={`${watchedPlayers.includes(player.name) ? 'Remove' : 'Add'} ${player.name} ${watchedPlayers.includes(player.name) ? 'from' : 'to'} Player Watch`} aria-pressed={watchedPlayers.includes(player.name)} onClick={(event) => { event.stopPropagation(); toggleWatchedPlayer(player.name) }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 17V3.25m0 .75h7.2l-1.35 2.35L12.2 8.7H5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button></div>)}</div></>}

    {connectStatus && tab !== 'Overview' && <p className="shiva-note" role="status">{connectStatus}</p>}
    {selectedPlayer && <PlayerDetailOverlay player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />}
  </>
}
