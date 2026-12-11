'use client'

import { useEffect, useRef, useState } from 'react'
import ShivaMark from '../components/ShivaMark'
import ShivaLogo from '../components/ShivaLogo'
import AccountGate from '../components/AuthButton'
import Loading from './loading'
import CoachView, { type CoachTab } from '../components/CoachView'
import GuideView from '../components/GuideView'
import HomeDashboard from '../components/HomeDashboard'
import HomeLeaders from '../components/HomeLeaders'
import { leaderTabs, type LeaderTab } from '../lib/home-leaders'
import { homeScoringWeek } from '../lib/matchup-week'
import { useHomeWeek } from '../lib/home-week'
import HomeFantasyNews from '../components/HomeFantasyNews'
import ScoresView from '../components/ScoresView'
import TradeNavigator from '../components/TradeNavigator'
import LineupAssist from '../components/LineupAssist'
import PlayoffPush from '../components/PlayoffPush'
import ShivaHistory from '../components/ShivaHistory'
import { ACTIVE_LEAGUE_KEY, ACTIVE_TEAM_KEY, activateLeague } from '../lib/league-client'
import { useLiveLeagues, type LiveLeagues } from '../lib/live-leagues'
import { useLivePlayers } from '../lib/live-players'
import type { SavedLeague } from '../lib/types'

type AskScope = 'league' | 'all'
type IconName = 'home' | 'trophy' | 'chat' | 'bars' | 'swap' | 'news' | 'users' | 'more' | 'plus' | 'document' | 'player-add' | 'calendar' | 'grade'

const navigation = [
  { target: 'Home', label: 'Home', icon: 'home' },
  { target: 'Lineup', label: 'My Team', icon: 'users' },
  { target: 'League', label: 'Leagues', icon: 'trophy' },
  { target: 'Scores', label: 'News', icon: 'news' },
  { target: 'More', label: 'More', icon: 'more' },
] as const

const tools: Array<{ label: string; icon: IconName; target: string }> = [
  { label: 'Start / Sit', icon: 'swap', target: 'Start / Sit' },
  { label: 'Shiva Assist', icon: 'bars', target: 'Shiva Assist' },
  { label: 'League History', icon: 'trophy', target: 'League History' },
  { label: 'Waivers', icon: 'player-add', target: 'Waivers' },
  { label: 'Trade Analyzer', icon: 'swap', target: 'Trade Analyzer' },
  { label: 'Draft Guide', icon: 'document', target: 'Guide' },
  { label: 'Power Rankings', icon: 'bars', target: 'All Players' },
  { label: 'Draft Grade', icon: 'grade', target: 'Draft Grade' },
]

function AppIcon({name}:{name:IconName}) {
  const common={fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round' as const,strokeLinejoin:'round' as const}
  return <svg className="og-icon" viewBox="0 0 24 24" aria-hidden="true" {...common}>
    {name==='home'&&<><path d="m3 11 9-8 9 8"/><path d="M5.5 9.5V21h13V9.5"/></>}
    {name==='trophy'&&<><path d="M8 4h8v4c0 4-1.8 6-4 6s-4-2-4-6V4Z"/><path d="M8 6H4v2c0 2.2 1.5 3.7 4.2 4M16 6h4v2c0 2.2-1.5 3.7-4.2 4M12 14v4M8 21h8M9 18h6"/></>}
    {name==='chat'&&<><path d="M4 5.5h16v11H9l-5 3v-14Z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></>}
    {name==='bars'&&<><path d="M5 20v-6h3v6M10.5 20V9h3v11M16 20V4h3v16"/></>}
    {name==='swap'&&<><path d="M7 3 3 7l4 4M3 7h14a4 4 0 0 1 4 4M17 21l4-4-4-4M21 17H7a4 4 0 0 1-4-4"/></>}
    {name==='news'&&<><path d="M6 3h12v18H6zM9 7h6M9 11h6M9 15h4"/><path d="M3 7h3v12a2 2 0 0 1-2 2"/></>}
    {name==='users'&&<><circle cx="9" cy="8" r="3"/><path d="M3.5 19c.4-3.5 2.3-5 5.5-5s5.1 1.5 5.5 5M15 5.5a3 3 0 0 1 0 5.8M16.5 14c2.5.3 3.8 1.8 4 4.5"/></>}
    {name==='more'&&<><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none"/></>}
    {name==='plus'&&<><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></>}
    {name==='document'&&<><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/></>}
    {name==='player-add'&&<><circle cx="9" cy="7" r="3.5"/><path d="M2.8 20c.4-4.3 2.5-6.4 6.2-6.4s5.8 2.1 6.2 6.4M18.5 7v7M15 10.5h7"/></>}
    {name==='calendar'&&<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/></>}
    {name==='grade'&&<><path d="M7 3h10v3h3v15H4V6h3z"/><path d="M8 12h8M8 16h5M9 3h6v4H9z"/><path d="m15.5 15.5 1.5 1.5 3-3"/></>}
  </svg>
}

function activeLeagueContext(){
  try{const raw=sessionStorage.getItem('shiva-league')||localStorage.getItem(ACTIVE_LEAGUE_KEY);const teamId=sessionStorage.getItem('shiva-team-id')||localStorage.getItem(ACTIVE_TEAM_KEY);if(!raw)return null;const league=JSON.parse(raw);const team=league?.teams?.find((item:any)=>String(item.id)===String(teamId));const roster=(league?.roster||[]).filter((row:any)=>String(row.teamId)===String(teamId));return{league,team,roster}}catch{return null}
}
function AskHome({open,leagues}:{open:(target:string)=>void;leagues:SavedLeague[]}){
  const [scope,setScope]=useState<AskScope>('league');const [question,setQuestion]=useState('');const [answer,setAnswer]=useState('');const [status,setStatus]=useState('');const input=useRef<HTMLInputElement>(null)
  const ask=async()=>{if(!question.trim())return input.current?.focus();if(status==='Thinking…')return;setStatus('Thinking…');setAnswer('');const active=activeLeagueContext();const context:string[]=[];if(scope==='league'){const fallback=leagues[0];const league=active?.league||fallback?.league_data;const team=active?.team||league?.teams?.find((item:any)=>String(item.id)===String(fallback?.team_id));const roster=active?.roster||(league?.roster||[]).filter((row:any)=>String(row.teamId)===String(fallback?.team_id));if(league?.league?.name)context.push(`League: ${league.league.name}`);if(team?.name)context.push(`Team: ${team.name}`);if(roster?.length)context.push(`Roster: ${roster.map((row:any)=>`${row.slot} ${row.player}`).join(', ')}`)}else{for(const saved of leagues){const team=saved.league_data?.teams?.find((item:any)=>String(item.id)===String(saved.team_id));const roster=(saved.league_data?.roster||[]).filter((row:any)=>String(row.teamId)===String(saved.team_id));context.push(`League: ${saved.league_data?.league?.name||saved.league_name||saved.league_id}; Team: ${team?.name||saved.team_name||''}; Roster: ${roster.map((row:any)=>`${row.slot} ${row.player}`).join(', ')}`)}}try{const response=await fetch('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:question.trim(),context:context.join('\n')})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Shiva Intelligence unavailable.');setAnswer(data.answer||'');setStatus('')}catch(error){setStatus(error instanceof Error?error.message:'Shiva Intelligence unavailable.')}}
  return <section className="og-home-ask" aria-label="Ask Shiva"><header><div className="og-home-ask-title"><span><ShivaMark /></span><h2>Ask Shiva</h2></div><div className="og-home-scope"><button type="button" className={scope==='league'?'active':''} onClick={()=>setScope('league')}>This League</button><button type="button" className={scope==='all'?'active':''} onClick={()=>setScope('all')}>All My Leagues</button></div></header><div className="og-home-composer"><input ref={input} aria-label="Ask Shiva home question" value={question} onChange={e=>{setQuestion(e.target.value);setAnswer('');setStatus('')}} onKeyDown={e=>{if(e.key==='Enter')ask()}} placeholder="Ask Shiva a question…"/>{question&&<button type="button" className="og-home-clear" aria-label="Clear home question" onClick={()=>{setQuestion('');setAnswer('');setStatus('')}}>×</button>}<button type="button" className="og-home-send" aria-label="Send home question to Shiva" onClick={ask}>➤</button></div>{(answer||status)&&<div className="og-home-answer"><div className="og-home-answer-head"><b>SHIVA SAYS</b></div><p>{status||answer}</p><div className="og-home-answer-actions"><button onClick={()=>open('Lineup')}><AppIcon name="document"/>Fix Lineup</button><button onClick={()=>{setQuestion(current=>current?`Why? ${current}`:'Why is this the best move?');setAnswer('');requestAnimationFrame(()=>input.current?.focus())}}><span>?</span>Ask Why</button><button onClick={()=>open('Players')}><AppIcon name="bars"/>See Options</button></div></div>}</section>
}

function LeaguePicker({ account }: { account: LiveLeagues }) {
  const active = account.leagues.find(row => row.id === account.activeId) ?? account.leagues[0]
  if (!active) return account.error ? <p className="shiva-note" role="status">{account.error}</p> : null
  const league = active.league_data
  return <div className="shiva-league-strip">
    <div>
      <label htmlFor="current-league">Active league</label>
      <select id="current-league" value={active.id} onChange={event => {
        const row = account.leagues.find(item => item.id === event.target.value)
        if (row?.league_data) activateLeague(row.league_data, row.team_id, row.id)
      }}>
        {account.leagues.map(row => <option key={row.id} value={row.id}>{row.nickname || row.league_name || row.league_data?.league.name || row.league_id}</option>)}
      </select>
      <small>{league?.teams.find(team => String(team.id) === String(active.team_id))?.name || active.team_name}</small>
    </div>
    <div className="shiva-week"><span>{active.provider === 'espn' ? 'ESPN' : 'Sleeper'}</span><b>{league?.league.scoringPeriod ? `Week ${league.league.scoringPeriod}` : league?.league.season || active.season}</b></div>
    {active.syncError && <p role="status">Showing saved league data. {active.syncError}</p>}
  </div>
}

export default function HomePage() {
  return <AccountGate>{(leagues, launching) => <ShivaApp initialLeagues={leagues} launching={launching} />}</AccountGate>
}

function ShivaApp({ initialLeagues, launching }: { initialLeagues: SavedLeague[]; launching: boolean }) {
  const [screen, setScreen] = useState('Home')
  useEffect(()=>{
    if (window.location.hash==='#dynasties') setScreen('Shiva Dynasties')
  },[])
  const [leagueSection, setLeagueSection] = useState<CoachTab>('League')
  const [teamSection, setTeamSection] = useState<CoachTab>('Lineup')
  const [openingTeamLeague, setOpeningTeamLeague] = useState('')
  const [teamHeader, setTeamHeader] = useState<HTMLHeadingElement | null>(null)
  const [teamVisit, setTeamVisit] = useState(0)
  const [playerSection, setPlayerSection] = useState<CoachTab>('Players')

  const account = useLiveLeagues(initialLeagues)
  const [revealed, setRevealed] = useState(false)
  const [playerWaitExpired, setPlayerWaitExpired] = useState(false)
  const active = account.leagues.find(row => row.id === account.activeId) ?? account.leagues[0]
  const league = active?.league_data ?? null
  const period = useHomeWeek()
  const expandedTab = leaderTabs.find(tab => tab === screen)
  const showingLeaders = screen === 'Home' || !!expandedTab
  const homeWeek = homeScoringWeek(league, period)
  const livePlayers = useLivePlayers(league?.league.season, league?.league.scoringPeriod, !!league)
  const separateWeek = homeWeek != null && homeWeek !== (league?.league.scoringPeriod ?? livePlayers.playerWeek)
  const weeklyPlayers = useLivePlayers(league?.league.season ?? period.season, homeWeek, showingLeaders && separateWeek)
  const scores = separateWeek ? weeklyPlayers : livePlayers
  useEffect(() => {
    if (!account.ready || revealed) return
    const timer = window.setTimeout(() => setPlayerWaitExpired(true), 1800)
    return () => window.clearTimeout(timer)
  }, [account.ready, revealed])
  useEffect(() => {
    if (!launching && account.ready && (scores.playerReady || playerWaitExpired)) setRevealed(true)
  }, [launching, account.ready, scores.playerReady, playerWaitExpired])
  const rankedPlayers = !homeWeek || scores.playerWeek === homeWeek ? scores.players : []
  const hasPoints = rankedPlayers.some(player => (player.scoredPoints ?? 0) > 0)
  const scoredWeek = homeWeek ?? scores.playerWeek
  const priorWeek = scoredWeek && scoredWeek > 1 ? scoredWeek - 1 : null
  const prior = useLivePlayers(league?.league.season ?? period.season, priorWeek, showingLeaders && !hasPoints && priorWeek != null)
  const showPrior = !hasPoints && priorWeek != null && prior.playerWeek === priorWeek && prior.players.some(p => (p.scoredPoints ?? 0) > 0)
  const defaultTab: LeaderTab = 'Top Performers'
  const tabContext = `${active?.id ?? ''}-${homeWeek ?? ''}-${period.waiverDay ? 'waivers' : 'scores'}`
  const [choice, setChoice] = useState<{ tab: LeaderTab; context: string }>()
  const leaderTab = choice?.context === tabContext ? choice.tab : defaultTab
  const selectLeaderTab = (tab: LeaderTab) => setChoice({ tab, context: tabContext })
  const [homeMatchup, setHomeMatchup] = useState(false)
  const leaders = <HomeLeaders tab={expandedTab ?? leaderTab} select={selectLeaderTab} expanded={!!expandedTab}
    open={open} league={league} players={(expandedTab ?? leaderTab) === 'Top Performers' && showPrior ? prior.players : rankedPlayers} week={showPrior ? priorWeek : scoredWeek} previous={showPrior} error={scores.playerError} />
  const coachProps = { account, currentPlayers: livePlayers.players, playerError: livePlayers.playerError, playerWeek: livePlayers.playerWeek }

  const trail = useRef<{ screen: string; scroll: number }[]>([])
  function back() {
    const previous = trail.current.pop()
    navigate(previous?.screen ?? 'Home', previous?.scroll ?? 0)
  }

  function open(target: string) {
    if (target === 'Matchup' && screen !== 'Matchup') setHomeMatchup(screen === 'Home')
    if (target === 'Home') trail.current = []
    else if (target !== screen) trail.current.push({ screen, scroll: window.scrollY })
    navigate(target, 0)
  }

  function navigate(target: string, scroll: number) {
    if (target === 'Draft Grade' || target === 'League') setLeagueSection(target)
    if (target === 'Matchup' || target === 'Lineup') {
      if (screen !== 'Matchup' && screen !== 'Lineup') {
        setOpeningTeamLeague(active?.id ?? '')
        setTeamVisit(visit => visit + 1)
      }
      setTeamSection(target)
    }
    if (target === 'Players' || target === 'All Players' || target === 'Player Watch') setPlayerSection(target === 'All Players' ? 'Players' : target)
    if(target==='Shiva Dynasties' || window.location.hash==='#dynasties') {
      const address=new URL(window.location.href)
      address.hash=target==='Shiva Dynasties'?'dynasties':''
      window.history.replaceState(window.history.state,'',address)
    }
    setScreen(target)
    requestAnimationFrame(() => window.scrollTo({ top: scroll, behavior: 'instant' }))
  }

  const inLeague = screen === 'League' || screen === 'Draft Grade'
  const inHistory = screen === 'League History' || screen === 'Shiva Dynasties'
  const inWeather = screen === 'Weather Impact' || screen.startsWith('Weather Impact/')
  const inTeam = screen === 'Lineup' || screen === 'Matchup'
  const inPlayers = ['Players', 'Player Watch', 'All Players'].includes(screen)
  const navTarget = inLeague || inHistory ? 'League' : inTeam ? 'Lineup' : screen === 'Home' || screen === 'Scores' ? screen : 'More'

  if (!revealed) return <Loading />

  return (
    <main className={`app-shell spec-shell og-shell shiva-app${inTeam ? ' shiva-team-screen' : ''}${screen === 'Lineup' ? ' shiva-roster-screen' : ''}${screen === 'Matchup' ? ' shiva-matchup-screen' : ''}`}>
      <header className="shiva-header">
        <div className={`shiva-header-inner${screen === 'Home' ? ' shiva-home-header' : ''}`}>
          {screen !== 'Home' ? <button className="shiva-back" type="button" aria-label="Go back" onClick={back}><span aria-hidden="true">‹</span></button> : <button type="button" className="shiva-brand" onClick={() => open('Home')} aria-label="Shiva IQ home">
            <ShivaLogo header />
          </button>}
          {inLeague && <h1 className="league-title">My Leagues</h1>}
          {screen !== 'Home' && !inTeam && !inLeague && <strong>{inWeather?'Weather Impact':inHistory?'League History':screen}</strong>}
          {inTeam && <h1 className="shiva-team-title" ref={setTeamHeader}>{teamHeader ? null : 'My Team'}</h1>}
          <div className="live-profile"><a href="/settings" className="settings-gear" aria-label="Settings">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
          <path d="M10.3 2h3.4l.6 2.4 1.6.9 2.4-.7 1.7 2.9-1.8 1.7v1.9l1.8 1.7-1.7 2.9-2.4-.7-1.6.9-.6 2.4h-3.4l-.6-2.4-1.6-.9-2.4.7L4 12.8l1.8-1.7V9.2L4 7.5l1.7-2.9 2.4.7 1.6-.9z" transform="translate(0 1.9)" />
          <circle cx="12" cy="12" r="3.2"/>
        </svg>
      </a></div>
        </div>
      </header>
      <section className="content spec-content og-content shiva-content">
        {screen === 'Home' && <div className="og-home shiva-home">
          <HomeDashboard open={open} leagues={account.leagues} activeId={account.activeId} players={livePlayers.players}
            playerWeek={livePlayers.playerWeek} playerError={livePlayers.playerError} period={period} leaders={leaders}>
            <section className="shiva-tools" aria-label="Shiva tools">
              <h2>Fantasy Tools</h2>
              <nav className="og-shortcuts" aria-label="Shiva features">
                {tools.map(item => <button aria-label={item.label} aria-describedby={item.target==='Start / Sit' ? 'compare-starters' : undefined} data-feature={item.target} key={item.target} onClick={() => open(item.target)}><AppIcon name={item.icon} /><b>{item.label}</b>{item.target==='Start / Sit'&&<small id="compare-starters">Compare two starters →</small>}</button>)}
              </nav>
            </section>
          </HomeDashboard>
          <AskHome open={open} leagues={account.leagues} />
          <HomeFantasyNews />
        </div>}
        {expandedTab && <div className="og-inner-page shiva-page">{leaders}</div>}
        {(inLeague || inTeam || inPlayers) && <div className={`og-inner-page shiva-page${inLeague ? " league-view" : ""}`}>

          {!inLeague && <nav className="shiva-segments shiva-league-tabs" aria-label="League views">
            <button aria-pressed={inTeam && teamSection === 'Lineup'} onClick={() => open('Lineup')}>Roster</button>
            <button aria-pressed={inTeam && teamSection === 'Matchup'} onClick={() => open('Matchup')}>Matchup</button>
            <button aria-pressed={inPlayers} onClick={() => open('Players')}>Players</button>
            <button aria-pressed={inLeague} onClick={() => open('League')}>Standings</button>
          </nav>}
          {inLeague && <div className="league-tools" role="group" aria-label="My Leagues tools">
            <button aria-pressed={leagueSection !== 'Draft Grade'} onClick={() => open('League')}>Standings</button>
            <button aria-pressed={leagueSection === 'Draft Grade'} onClick={() => open('Draft Grade')}>Draft Analyzer</button>
            <button type="button" onClick={() => open('League History')}>History</button>
          </div>}
          <CoachView key={inTeam ? `my-team-${teamVisit}` : inPlayers ? screen : 'league-coach'} {...coachProps} playerScope={screen === 'All Players' ? 'all' : 'waivers'} homeMatchup={homeMatchup ? period : undefined} teamHeader={inTeam ? teamHeader : null} openingTeamLeague={inTeam ? openingTeamLeague : undefined} showTabs={false} openScreen={open} activeTab={inLeague ? leagueSection : inTeam ? teamSection : playerSection}
            onTabChange={open} />
          {inLeague && <nav className="league-tools" aria-label="Team shortcuts">
            <button onClick={() => open('Lineup')}>Roster</button>
            <button onClick={() => open('Matchup')}>Matchup</button>
            <button onClick={() => open('Players')}>Players</button>
          </nav>}
        </div>}
        {(screen === 'Playoff Push' || inWeather) && <div className="og-inner-page shiva-page weather-view">
          <LeaguePicker account={account} />
          <PlayoffPush key={active?.id} league={league} teamId={active?.team_id ?? league?.teams[0]?.id} open={open} initialGame={screen.split('/')[1]} showAll />
        </div>}
        {screen === 'Shiva Assist' && <div className="og-inner-page shiva-page">
          <LeaguePicker account={account} />
          <LineupAssist key={active?.id} league={league} teamId={active?.team_id}
            players={livePlayers.players} week={livePlayers.playerWeek} />
        </div>}
        {inHistory && <div className="og-inner-page shiva-page">
          <ShivaHistory connected={account.leagues} key={screen+(active?.id??'')} saved={active} initialDynasties={screen==='Shiva Dynasties'}/>
        </div>}
        {screen === 'Trade Analyzer' && <div className="og-inner-page shiva-page">
          <LeaguePicker account={account} />
          <TradeNavigator key={`${active?.id || ''}:${active?.team_id || ''}`} league={league} teamId={active?.team_id ?? league?.teams[0]?.id ?? null}
            players={livePlayers.players} playerError={livePlayers.playerError} open={open} showLeaguePicker={Boolean(active)} />
        </div>}
        {(screen === 'Waivers' || screen === 'Start / Sit') && <div className="og-inner-page shiva-page"><CoachView {...coachProps} showTabs={false} activeTab={screen} /></div>}
        {screen === 'Ask Shiva' && <div className="og-inner-page shiva-page"><AskHome open={open} leagues={account.leagues} /></div>}
        {screen === 'Guide' && <div className="og-inner-page shiva-page"><GuideView /></div>}
        {screen === 'Scores' && <div className="og-inner-page shiva-page"><ScoresView /></div>}
        {screen === 'More' && <div className="og-inner-page shiva-page">
          <h1>More Shiva</h1>
          <div className="shiva-surface shiva-more-list">
            {[...tools, { label: 'Players', target: 'Players', icon: 'users' as const },
              { label: 'Player Watch', target: 'Player Watch', icon: 'calendar' as const },
              { label: 'Ask Shiva', target: 'Ask Shiva', icon: 'chat' as const },
              { label: 'Manage Leagues', target: 'League', icon: 'trophy' as const },
              { label: 'Scores & NFL News', target: 'Scores', icon: 'news' as const }].map(item =>
              <button key={item.label} onClick={() => open(item.target)}><AppIcon name={item.icon} /><b>{item.label}</b><span aria-hidden="true">›</span></button>
            )}
          </div>
        </div>}
      </section>
      <nav className="bottom-nav spec-bottom og-bottom shiva-nav" aria-label="Primary navigation">
        {navigation.map(item => <button key={item.target} className={navTarget === item.target ? 'active' : ''}
          aria-current={navTarget === item.target ? 'page' : undefined} onClick={() => {
            if (item.target === 'Lineup' && inTeam) {
              setOpeningTeamLeague(active?.id ?? '')
              setTeamVisit(visit => visit + 1)
            }
            open(item.target)
          }}>
          <AppIcon name={item.icon} /><span>{item.label}</span>
        </button>)}
      </nav>
    </main>
  )
}
