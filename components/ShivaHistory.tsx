'use client'

import { useEffect, useMemo, useState } from 'react'
import { useShivaHistory } from '../lib/use-shiva-history'
import LeagueHistory from './LeagueHistory'
import {
  dynastyRuns,
  fourYearWins,
  leagueNames,
  record,
  scoped,
  type Run,
  type Season,
  type TeamSeason,
} from '../lib/history-records'
import type { SavedLeague } from '../lib/types'

type Pick = { round: number; pick: number; team: number; name: string; pos: string }
const sections = {
  'By Year': 'By year',
  Championships: 'Titles',
  'Record Book': 'Records',
  'Sako: Worst of the Worst': 'Sako',
  'Shiva Dynasties': 'Dynasties',
}
const tabs = Object.keys(sections) as (keyof typeof sections)[]
type Tab = (typeof tabs)[number]
const number = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const shortLeague = (id: string) => id === '1465338' ? 'Shiva 1' : leagueNames[id]
const runYears = (years: number[]) => years.length === 1
  ? String(years[0])
  : years[years.length - 1] - years[0] + 1 === years.length
    ? `${years[0]}–${years[years.length - 1]}`
    : years.join(', ')

type Choice = { value: string; label: string }

function Filter({
  name,
  value,
  onChange,
  options,
}: {
  name: string
  value: string
  onChange: (s: string) => void
  options: Choice[]
}) {
  // Let the selected manager / team wrap without sacrificing the native phone picker.
  return (
    <label className="hist-filter">
      <span>{name}</span>
      <b aria-hidden="true">{options.find((option) => option.value === value)?.label ?? value}</b>
      <select aria-label={name} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

function Trophies({ wins }: { wins: TeamSeason[] }) {
  return (
    <div className="hist-trophies">
      {wins.map((r) => (
        <div
          role="img"
          className="hist-prize"
          key={r.year + r.league}
          aria-label={`${r.year} ${leagueNames[r.league]} champion`}
        >
          <span className="hist-award">
            <img src="/shiva-history-trophy.webp" width="315" height="420" alt="" />
            <span>{r.year}</span>
          </span>
          <span className="hist-prize-year">{r.year}</span>
          <small className="hist-prize-league">{leagueNames[r.league]}</small>
        </div>
      ))}
    </div>
  )
}
function RunCard({ run, index }: { run: Run; index: number }) {
  return (
    <article className="hist-card hist-run">
      <header>
        <div className="hist-rank">{index + 1}</div>
        <h3>{run.manager}</h3>
        <span className="hist-years">{run.start}–{run.end}</span>
        <span className="hist-run-leagues">{run.leagues.map((id) => leagueNames[id]).join(' & ')}</span>
      </header>
      <Trophies wins={run.trophies} />
      <div className="hist-run-summary">
        {run.leagueSummaries.map((summary) => (
          <section className="hist-run-league" key={summary.league} aria-label={`${leagueNames[summary.league]} results`}>
            <header className="hist-run-league-heading">
              <h4>{leagueNames[summary.league]}</h4>
              <span>{runYears(summary.years)}</span>
            </header>
            <dl className="hist-run-stats">
              <div>
                <dt>Championships</dt>
                <dd><b>{summary.championships}</b> out of {summary.years.length} {summary.years.length === 1 ? 'year' : 'years'}</dd>
              </div>
              <div>
                <dt>Finals appearances</dt>
                <dd><b>{summary.finals}</b> out of {summary.years.length} {summary.years.length === 1 ? 'year' : 'years'}</dd>
              </div>
            </dl>
          </section>
        ))}
        <dl className="hist-run-stats hist-run-total">
          <div>
            <dt>{run.leagues.length > 1 ? 'Combined record' : 'Total record'}</dt>
            <dd><b>{record(run.combinedRecord)}</b></dd>
          </div>
        </dl>
      </div>
      <details>
        <summary>Season breakdown</summary>
        {run.highlights.map((highlight) => <p key={highlight}>{highlight}</p>)}
        {run.breakdown.map((r) => (
          <div className="hist-line" key={`${r.year}-${r.league}-${r.id}`}>
            <b>{r.year}</b>
            <span>
              {leagueNames[r.league]} ·{' '}
              {r.finish === 1 ? <b className="hist-title">Champion</b> : r.finish === 2 ? 'Runner-up' : `Finish #${r.finish}`}
            </span>
            <strong>{record(r)}</strong>
          </div>
        ))}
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
          <table aria-label="Draft selections">
            <thead>
              <tr>
                <th scope="col">Rd / pick</th>
                <th scope="col">Selection</th>
                {team === 'all' && <th scope="col">Manager</th>}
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
        <p role="status">Loading draft picks…</p>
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
          options={available.map(({ year }) => ({ value: String(year), label: String(year) }))}
        />
        <Filter
          name="Team"
          value={team}
          onChange={setTeam}
          options={[
            { value: 'all', label: 'All teams' },
            ...rows.map((r) => ({ value: String(r.id), label: `${r.manager} · ${r.team}` })),
          ]}
        />
      </div>
      <h2>
        {leagueNames[league]} · {s.year}
      </h2>
      <p className="hist-meta">
        {s.complete ? 'Final standings' : `In progress · Week ${s.week} snapshot`} · {rows.length} teams ·{' '}
        {s.playoffTeams} playoff spots
      </p>
      {selected ? (
        <article className="hist-card hist-team">
          <button className="hist-back" onClick={() => setTeam('all')}>‹ All teams</button>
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
        <div className="hist-scroll hist-standings">
          <table aria-label={`${s.year} standings`}>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Manager / team</th>
                <th scope="col">W–L</th>
                <th scope="col"><abbr title="Points for">PF</abbr></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{s.complete ? r.finish : i + 1}</td>
                  <th scope="row">
                    <button onClick={() => setTeam(String(r.id))} aria-label={r.manager}>
                      {r.manager}
                      <small>{r.team}</small>
                    </button>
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
type RankedRow = {
  id: string
  manager: string
  years: string
  league: string
  result: string
  total: number
}

function RecordBook({ scope, seasons }: { scope: string; seasons: Season[] }) {
  const [view, setView] = useState('Scoring seasons')
  const scoring = view === 'Scoring seasons'
  const stretches = view === 'Four-year win leaders'
  const rows: RankedRow[] = stretches
    ? fourYearWins(scope, seasons).map((r) => ({
        id: `${r.manager}-${r.start}-${r.league}`,
        manager: r.manager,
        years: `${r.start}–${r.end}`,
        league: r.league,
        result: record(r),
        total: r.w,
      }))
    : scoped(scope, seasons)
        .sort((a, b) => scoring ? b.pf - a.pf : b.w - a.w || a.year - b.year)
        .map((r) => ({
          id: `${r.year}-${r.league}-${r.id}`,
          manager: r.manager,
          years: String(r.year),
          league: r.league,
          result: record(r),
          total: scoring ? r.pf : r.w,
        }))
  const top = rows.filter((r, i) => i < 10 || r.total === rows[9]?.total)
  const title = scoring
    ? 'Top 10 scoring seasons'
    : stretches ? 'Best four-year stretches' : 'Top 10 seasons by wins'
  return (
    <>
      <Filter
        name="Leaderboard"
        value={view}
        onChange={setView}
        options={['Scoring seasons', 'Winning seasons', 'Four-year win leaders'].map((label) => ({
          label, value: label,
        }))}
      />
      <h2>{title}</h2>
      <p className="hist-meta">Completed regular seasons · Equal totals share rank.</p>
      <div className="hist-scroll hist-records">
        <table aria-label={title}>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Manager</th>
              <th scope="col">Record</th>
              <th scope="col">{scoring ? 'Points' : 'Wins'}</th>
            </tr>
          </thead>
          <tbody>
            {top.map((r) => (
              <tr key={r.id}>
                <td>{top.findIndex((x) => x.total === r.total) + 1}</td>
                <th scope="row">
                  {r.manager}
                  <small>{r.years} · {shortLeague(r.league)}</small>
                </th>
                <td>{r.result}</td>
                <td><b>{number(r.total)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Sacco({ scope, seasons }: { scope: string; seasons: Season[] }) {
  const games = (r: TeamSeason) => r.w + r.l + r.t
  const ppg = (r: TeamSeason) => r.pf / games(r)
  // One win over a 14-game season is equivalent to 100 points.
  const score = (r: TeamSeason) => ppg(r) + (100 * (r.w + r.t / 2)) / games(r)
  const completed = scoped(scope, seasons)
    .filter((r) => games(r) > 0 && Number.isFinite(r.pf))
    .sort((a, b) =>
      score(a) - score(b) || ppg(a) - ppg(b) || a.year - b.year ||
      a.league.localeCompare(b.league) || a.id - b.id
    )
  const top = completed.slice(0, 10)
  const years = completed.map((r) => r.year)
  return (
    <>
      <h2>Sako: Worst of the Worst</h2>
      <p className="sako-tag">It sucks to suck, and these teams sucked the most</p>
      <p className="hist-meta">
        {top.length
          ? `Top ${top.length} of ${completed.length} · ${Math.min(...years)}–${Math.max(...years)}`
          : 'No completed seasons'}
      </p>
      <details className="hist-method">
        <summary>How teams rank</summary>
        <p>
          Add points per game to winning percentage on a 0–100 scale. The lowest score ranks worst.
          Over 14 games, one extra win offsets 100 points for. Only completed regular seasons count.
          A tie counts as half a win.
        </p>
      </details>
      <div className="hist-scroll season-ranks">
        <table aria-label="Sako rankings">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Manager</th>
              <th scope="col">Record</th>
              <th scope="col"><abbr title="Points for">PF</abbr></th>
              <th scope="col"><abbr title="Points per game">PPG</abbr></th>
            </tr>
          </thead>
          <tbody>
            {top.map((r, i) => (
              <tr key={`${r.league}-${r.year}-${r.id}`}>
                <td>{i + 1}</td>
                <th scope="row">
                  <details>
                    <summary>
                      {r.manager}
                      <small>{r.year} · {shortLeague(r.league)}</small>
                    </summary>
                    <small>{r.team}</small>
                  </details>
                </th>
                <td>{record(r)}</td>
                <td>{number(r.pf)}</td>
                <td>{number(ppg(r))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export default function ShivaHistory({
  saved,
  initialDynasties = false,
  connected = [],
}: {
  saved?: SavedLeague
  initialDynasties?: boolean
  connected?: SavedLeague[]
}) {
  const seasons = useShivaHistory()
  const [tab, setTab] = useState<Tab>(initialDynasties ? 'Shiva Dynasties' : 'By Year')
  const isOther = Boolean(saved && (saved.provider !== 'espn' || !leagueNames[saved.league_id]))
  const [byLeague, setByLeague] = useState(isOther ? 'saved:' + saved?.id : saved?.league_id || '1465338')
  const [scope, setScope] = useState('both')
  const league = tab === 'By Year' ? byLeague : scope
  const savedLeagues = connected.filter((row) => row.provider !== 'espn' || !leagueNames[row.league_id])
  if (saved && isOther && !savedLeagues.some((row) => row.id === saved.id)) savedLeagues.push(saved)
  const leagues = [
    ...(tab === 'By Year'
      ? savedLeagues.map((row) => ({
          value: 'saved:' + row.id,
          label: row.nickname || row.league_name || row.league_data?.league.name || row.league_id,
        }))
      : [{ value: 'both', label: 'Both leagues' }]),
    ...Object.entries(leagueNames).map(([value, label]) => ({ value, label })),
  ]
  const runs = useMemo(() => dynastyRuns(scope, seasons), [scope, seasons])
  const completed = scoped(scope, seasons)
  const wins = completed.filter((r) => r.finish === 1)
  const champs = [...new Set(wins.map((r) => r.manager))]
    .map((manager) => ({
      manager,
      titles: wins
        .filter((r) => r.manager === manager)
        .sort((a, b) => a.year - b.year || a.league.localeCompare(b.league)),
    }))
    .sort((a, b) => b.titles.length - a.titles.length || a.manager.localeCompare(b.manager))
  return (
    <section className="hist-shell si-archive">
      <nav className="hist-tabs" aria-label="History sections">
        {tabs.map((t) => (
          <button
            aria-label={t}
            aria-pressed={tab === t}
            key={t}
            onClick={() => {
              setTab(t)
              if (t === 'Shiva Dynasties' || t === 'Sako: Worst of the Worst') setScope('both')
            }}
          >
            {sections[t]}
          </button>
        ))}
      </nav>
      <div className="hist-content">
        <Filter
          name="League"
          value={league}
          onChange={tab === 'By Year' ? setByLeague : setScope}
          options={leagues}
        />
        {tab === 'By Year' &&
          (league.startsWith('saved:') ? (
            <LeagueHistory key={league} saved={savedLeagues.find((row) => 'saved:' + row.id === league) ?? saved} />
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
              <article className="hist-card hist-champion" key={c.manager}>
                <header>
                  <div className="hist-rank">
                    {champs.findIndex((x) => x.titles.length === c.titles.length) + 1}
                  </div>
                  <h3>{c.manager}</h3>
                  <span className="hist-count">
                    {c.titles.length} {c.titles.length === 1 ? 'title' : 'titles'}
                  </span>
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
            <h2>Dynasty Runs</h2>
            <p className="hist-meta">
              {runs.length
                ? `The ${runs.length} most dominant stretches in ${scope === 'both' ? 'Shiva Kamini and Shiva 2.0' : leagueNames[scope]} history. Each run spans two to four years.`
                : 'No qualifying runs'}
            </p>
            {runs.map((run, i) => (
              <RunCard key={run.manager + run.start} run={run} index={i} />
            ))}
          </>
        )}
      </div>
    </section>
  )
}
