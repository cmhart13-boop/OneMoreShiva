'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useShivaHistory } from '../lib/use-shiva-history'
import ShivaMark from './ShivaMark'
import LeagueHistory from './LeagueHistory'
import {
  dynastyRuns,
  fourYearWins,
  leagueNames,
  record,
  runSummary,
  scoped,
  type Run,
  type Season,
  type TeamSeason,
} from '../lib/history-records'
import type { SavedLeague } from '../lib/types'

type Pick = { round: number; pick: number; team: number; name: string; pos: string }
const tabs = ['By Year', 'Championships', 'Record Book', 'Sako: Worst of the Worst', 'Shiva Dynasties'] as const
type Tab = (typeof tabs)[number]
const number = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
function Filter({
  name,
  value,
  onChange,
  children,
}: {
  name: string
  value: string
  onChange: (s: string) => void
  children: ReactNode
}) {
  return (
    <label className="hist-filter">
      <span>{name}</span>
      <select aria-label={name} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </label>
  )
}
function Trophies({ wins }: { wins: TeamSeason[] }) {
  return (
    <div className="hist-trophies">
      {wins.map((r) => (
        <div
          className="hist-prize"
          key={r.year + r.league}
          aria-label={`${r.year} ${leagueNames[r.league]} champion`}
        >
          <div>
            <ShivaMark className="hist-trophy-mark" />
            <b>{r.year}</b>
          </div>
          <small>{leagueNames[r.league]}</small>
        </div>
      ))}
    </div>
  )
}
function RunCard({ run, index }: { run: Run; index: number }) {
  return (
    <article className="hist-card hist-run">
      <header>
        <div className="hist-rank">{String(index + 1).padStart(2, '0')}</div>
        <div>
          <h3>{run.manager}</h3>
          <span className="hist-years">
            {run.start}–{run.end}
          </span>
        </div>
      </header>
      <Trophies wins={run.trophies} />
      <dl className="hist-numbers">
        <div>
          <dt>Titles</dt>
          <dd>{run.trophies.length}</dd>
        </div>
        <div>
          <dt>Finals</dt>
          <dd>{run.finals}</dd>
        </div>
        <div>
          <dt>Season record</dt>
          <dd>{record(run)}</dd>
        </div>
      </dl>
      <p>{runSummary(run)}</p>
      <details>
        <summary>Season breakdown</summary>
        {run.selected.map((r) => (
          <div className="hist-line" key={r.year}>
            <b>{r.year}</b>
            <span>
              {leagueNames[r.league]} ·{' '}
              {r.finish === 1 ? 'Champion' : r.finish === 2 ? 'Runner-up' : `Finish #${r.finish}`}
            </span>
            <strong>{record(r)}</strong>
          </div>
        ))}
        {run.opportunities > run.selected.length && (
          <p>
            All {run.opportunities} league-seasons combined · <b>{record(run.combinedRecord)}</b>
          </p>
        )}
      </details>
    </article>
  )
}
function SeasonDraft({ season, team }: { season: Season; team: string }) {
  const [result, setResult] = useState<{ url: string; data?: Pick[] }>()
  const [expanded, setExpanded] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const url = `/history/${season.league}-${season.year}.json`
  useEffect(() => {
    if (!expanded) return
    const c = new AbortController()
    fetch(url, { signal: c.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error()
        return (await r.json()) as Pick[]
      })
      .then((data) => {
        if (!c.signal.aborted) setResult({ url, data })
      })
      .catch(() => {
        if (!c.signal.aborted) setResult({ url })
      })
    return () => c.abort()
  }, [url, expanded, attempt])
  const data = result?.url === url ? result.data : undefined
  const names = new Map(season.teams.map((t) => [t.id, t.manager]))
  const picks = data?.filter((p) => team === 'all' || String(p.team) === team)
  return (
    <details className="hist-draft" open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>
        Draft board{' '}
        <small>
          {season.rounds} rounds · {season.picks} picks · {season.defenses} D/ST
        </small>
      </summary>
      {picks ? (
        <div className="hist-scroll">
          <table>
            <thead>
              <tr>
                <th>Rd / pick</th>
                <th>Selection</th>
                {team === 'all' && <th>Manager</th>}
              </tr>
            </thead>
            <tbody>
              {picks.map((p) => (
                <tr key={p.pick}>
                  <td>
                    {p.round} / {p.pick}
                  </td>
                  <td>
                    <b>{p.name}</b>
                    <small>{p.pos}</small>
                  </td>
                  {team === 'all' && <td>{names.get(p.team)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : result?.url === url ? (
        <button onClick={() => setAttempt((v) => v + 1)}>Retry draft board</button>
      ) : (
        <p>Loading draft picks…</p>
      )}
    </details>
  )
}
function SeasonPage({ league, seasons }: { league: string; seasons: Season[] }) {
  const available = seasons.filter((s) => s.league === league).sort((a, b) => b.year - a.year)
  const [year, setYear] = useState(String(available.find((s) => s.complete)?.year ?? available[0].year))
  const [team, setTeam] = useState('all')
  const s = available.find((s) => String(s.year) === year) ?? available[0]
  const rows = [...s.teams].sort((a, b) => (s.complete ? a.finish - b.finish : b.w - a.w || b.pf - a.pf))
  const selected = rows.find((r) => String(r.id) === team)
  return (
    <>
      <div className="hist-filters">
        <Filter
          name="Year"
          value={String(s.year)}
          onChange={(v) => {
            setYear(v)
            setTeam('all')
          }}
        >
          {available.map((s) => (
            <option key={s.year}>{s.year}</option>
          ))}
        </Filter>
        <Filter name="Team" value={team} onChange={setTeam}>
          <option value="all">All teams</option>
          {rows.map((r) => (
            <option value={r.id} key={r.id}>
              {r.manager} · {r.team}
            </option>
          ))}
        </Filter>
      </div>
      <h2>
        {leagueNames[league]} · {s.year}
      </h2>
      <p className="hist-meta">
        {s.complete ? 'Final standings' : `In progress · Week ${s.week} snapshot`} · {rows.length} teams ·{' '}
        {s.playoffTeams} playoff spots
      </p>
      {selected ? (
        <article className="hist-card">
          <h3>{selected.team}</h3>
          <p>
            {selected.manager}
            {s.complete ? ` · Finished #${selected.finish}` : ''}
          </p>
          <dl className="hist-numbers">
            <div>
              <dt>Record</dt>
              <dd>{record(selected)}</dd>
            </div>
            <div>
              <dt>Points for</dt>
              <dd>{number(selected.pf)}</dd>
            </div>
            <div>
              <dt>Points against</dt>
              <dd>{number(selected.pa)}</dd>
            </div>
          </dl>
          {s.complete && (
            <p>
              {selected.seed ? `Regular-season seed #${selected.seed} · ` : ''}
              {selected.pw + selected.pl ? `Playoff record ${selected.pw}–${selected.pl}` : 'Missed playoffs'}
            </p>
          )}
        </article>
      ) : (
        <div className="hist-scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Manager / team</th>
                <th>W–L</th>
                <th>PF</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{s.complete ? r.finish : i + 1}</td>
                  <th>
                    <button onClick={() => setTeam(String(r.id))}>{r.manager}</button>
                    <small>{r.team}</small>
                  </th>
                  <td>{record(r)}</td>
                  <td>{number(r.pf)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SeasonDraft season={s} team={team} />
      <p className="hist-meta">
        {s.source} ·{' '}
        <a href={`https://fantasy.espn.com/football/league/standings?leagueId=${s.league}&seasonId=${s.year}`}>
          ESPN standings
        </a>
      </p>
    </>
  )
}
function RankedSeasons({ rows, metric }: { rows: TeamSeason[]; metric: 'Points' | 'Wins' | 'Losses' }) {
  const key = (r: TeamSeason) => (metric === 'Points' ? r.pf : metric === 'Wins' ? r.w : `${r.l}/${r.w}`)
  const cutoff = rows[9] && key(rows[9])
  const top = rows.filter((r, i) => i < 10 || key(r) === cutoff)
  return (
    <div className="hist-scroll">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Manager / season</th>
            <th>Record</th>
            <th>{metric}</th>
          </tr>
        </thead>
        <tbody>
          {top.map((r) => (
            <tr key={r.year + r.league + r.id}>
              <td>{rows.findIndex((x) => key(x) === key(r)) + 1}</td>
              <th>
                {r.manager}
                <small>
                  {r.year} · {leagueNames[r.league]}
                </small>
              </th>
              <td>{record(r)}</td>
              <td>
                <b>{number(metric === 'Points' ? r.pf : metric === 'Wins' ? r.w : r.l)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function RecordBook({ scope, seasons }: { scope: string; seasons: Season[] }) {
  const [view, setView] = useState('Scoring seasons')
  const rows = scoped(scope, seasons).sort((a, b) =>
    view === 'Scoring seasons' ? b.pf - a.pf : b.w - a.w || a.year - b.year,
  )
  const four = fourYearWins(scope, seasons)
  return (
    <>
      <Filter name="Leaderboard" value={view} onChange={setView}>
        {['Scoring seasons', 'Winning seasons', 'Four-year win leaders'].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </Filter>
      <h2>
        {view === 'Scoring seasons'
          ? 'Top 10 scoring seasons'
          : view === 'Winning seasons'
            ? 'Top 10 seasons by wins'
            : 'Best four-year stretches'}
      </h2>
      <p className="hist-meta">Completed regular seasons · Equal totals share rank.</p>
      {view === 'Four-year win leaders' ? (
        <div className="hist-scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Manager / seasons</th>
                <th>Record</th>
                <th>Wins</th>
              </tr>
            </thead>
            <tbody>
              {four.map((r) => (
                <tr key={r.manager + r.start + r.league}>
                  <td>{four.findIndex((x) => x.w === r.w) + 1}</td>
                  <th>
                    {r.manager}
                    <small>
                      {r.start}–{r.end} · {leagueNames[r.league]}
                    </small>
                  </th>
                  <td>{record(r)}</td>
                  <td>
                    <b>{r.w}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <RankedSeasons rows={rows} metric={view === 'Scoring seasons' ? 'Points' : 'Wins'} />
      )}
    </>
  )
}
function Sacco({ scope, seasons }: { scope: string; seasons: Season[] }) {
  const games = (r: TeamSeason) => r.w + r.l + r.t
  const ppg = (r: TeamSeason) => r.pf / games(r)
  // One win over a 14-game season is equivalent to 100 points.
  const score = (r: TeamSeason) => ppg(r) + 100 * (r.w + r.t / 2) / games(r)
  const compare = (a: TeamSeason, b: TeamSeason) => score(a) - score(b) || ppg(a) - ppg(b) || a.year - b.year || a.league.localeCompare(b.league) || a.id - b.id
  const completed = scoped(scope, seasons).filter(r => games(r) > 0 && Number.isFinite(r.pf)).sort(compare)
  return (
    <>
      <h2>Sako: Worst of the Worst</h2>
      <p className="hist-meta" style={{ fontSize: 15, fontWeight: 600, fontStyle: 'italic', margin: '8px 0 16px' }}>It sucks to suck, and these teams sucked the most</p>
      <p className="hist-meta">Top 10 · {completed.length} completed team-seasons · {Math.min(...completed.map(r => r.year))}–{Math.max(...completed.map(r => r.year))}</p>
      <details className="hist-method"><summary>How teams rank</summary><p>Lowest points per game plus 100 times winning percentage (as a fraction) ranks worst. Over 14 games, one extra win offsets 100 points for. This lets substantially weaker scoring outweigh a better record and adjusts for season length. Only completed regular seasons count; ties count as half a win.</p></details>
      <div className="hist-scroll"><table><thead><tr><th>#</th><th>Manager / team</th><th>Record</th><th>PF</th><th>PPG</th></tr></thead><tbody>
      {completed.slice(0, 10).map((r, i) => <tr key={r.league + '-' + r.year + '-' + r.id}><td>{i + 1}</td><th>{r.manager}<small>{r.team}</small><small>{r.year} · {leagueNames[r.league]}</small></th><td>{record(r)}</td><td>{number(r.pf)}</td><td>{number(ppg(r))}</td></tr>)}
      </tbody></table></div>
    </>
  )
}
export default function ShivaHistory({
  saved,
  initialDynasties = false,
}: {
  saved?: SavedLeague
  initialDynasties?: boolean
}) {
  const seasons = useShivaHistory()
  const [tab, setTab] = useState<Tab>(initialDynasties ? 'Shiva Dynasties' : 'By Year')
  const tabBar = useRef<HTMLElement>(null)
  useEffect(() => {
    const bar = tabBar.current
    const active = bar?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (bar && active)
      bar.scrollLeft +=
        active.getBoundingClientRect().left -
        bar.getBoundingClientRect().left -
        (bar.clientWidth - active.offsetWidth) / 2
  }, [tab])
  const isOther = Boolean(saved && (saved.provider !== 'espn' || !leagueNames[saved.league_id]))
  const [byLeague, setByLeague] = useState(isOther ? 'connected' : saved?.league_id || '1465338')
  const [scope, setScope] = useState('both')
  const league = tab === 'By Year' ? byLeague : scope
  const runs = useMemo(() => dynastyRuns(scope, seasons), [scope, seasons])
  const wins = scoped(scope, seasons).filter((r) => r.finish === 1)
  const champs = [...new Set(wins.map((r) => r.manager))]
    .map((manager) => ({
      manager,
      titles: wins
        .filter((r) => r.manager === manager)
        .sort((a, b) => a.year - b.year || a.league.localeCompare(b.league)),
    }))
    .sort((a, b) => b.titles.length - a.titles.length || a.manager.localeCompare(b.manager))
  return (
    <section className="hist-shell">
      <button type="button" className="shiva-link" style={{display:"block",margin:"8px 12px",padding:"10px 0",fontWeight:700}} onClick={()=>{setScope("both");setTab("Sako: Worst of the Worst")}}>Sako: Worst of the Worst ›</button>
      <nav className="hist-tabs" ref={tabBar} aria-label="History sections">
        {tabs.map((t) => (
          <button
            aria-pressed={tab === t}
            key={t}
            onClick={() => {
              setTab(t)
              if (t === 'Shiva Dynasties') setScope('both')
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      <div className="hist-content">
        <Filter name="League" value={league} onChange={tab === 'By Year' ? setByLeague : setScope}>
          {tab !== 'By Year' && <option value="both">Both leagues</option>}
          {tab === 'By Year' && isOther && (
            <option value="connected">
              {saved?.league_name || saved?.league_data?.league.name || 'Connected league'}
            </option>
          )}
          {Object.entries(leagueNames).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Filter>
        {tab === 'By Year' &&
          (league === 'connected' ? (
            <LeagueHistory saved={saved} />
          ) : (
            <SeasonPage key={league} league={league} seasons={seasons} />
          ))}
        {tab === 'Championships' && (
          <>
            <h2>Championships</h2>
            <p className="hist-meta">
              {wins.length} titles · {champs.length} champions
            </p>
            {champs.map((c) => (
              <article className="hist-card" key={c.manager}>
                <header>
                  <div className="hist-rank">
                    {champs.findIndex((x) => x.titles.length === c.titles.length) + 1}
                  </div>
                  <div>
                    <h3>{c.manager}</h3>
                    <p className="hist-meta">
                      {c.titles.length} {c.titles.length === 1 ? 'championship' : 'championships'}
                    </p>
                  </div>
                </header>
                <Trophies wins={c.titles} />
              </article>
            ))}
          </>
        )}
        {tab === 'Record Book' && <RecordBook scope={scope} seasons={seasons} />}
        {tab === 'Sako: Worst of the Worst' && <Sacco scope={scope} seasons={seasons} />}
        {tab === 'Shiva Dynasties' && (
          <>
            <h2>Shiva Dynasty Runs</h2>
            <p className="hist-meta">
              Top 10 · {scope === 'both' ? 'Shiva Kamini & Shiva 2.0' : leagueNames[scope]} ·{' '}
              {Math.min(...scoped(scope, seasons).map((r) => r.year))}–
              {Math.max(...scoped(scope, seasons).map((r) => r.year))}
            </p>
            <details className="hist-method">
              <summary>How the runs rank</summary>
              <p>
                Titles come first, then calendar years in a final, regular-season win percentage, years on the
                podium, and wins. Each trophy and finals appearance counts. A sweep earns two trophies.
              </p>
              <p>
                Each run covers three consecutive years. A fourth year qualifies when both ends have a title. A
                manager’s runs cannot overlap. The record uses one team per year, selected by podium finish,
                wins, win percentage, then final standing and points. Expand a run to see which seasons counted.
              </p>
            </details>
            {runs.map((run, i) => (
              <RunCard key={run.manager + run.start} run={run} index={i} />
            ))}
          </>
        )}
      </div>
    </section>
  )
}
