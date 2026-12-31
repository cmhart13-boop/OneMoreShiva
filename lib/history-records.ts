import archive from '../data/shiva-history.json'

export const leagueNames: Record<string, string> = { '1465338': 'Shiva Kamini', '1506903': 'Shiva 2.0' }
export const seasons = archive
export type Season = (typeof seasons)[number]
export type TeamSeason = Season['teams'][number] & { year: number; league: string }
export const seasonRecords = (data: Season[]): TeamSeason[] =>
  data
    .filter((s) => s.complete)
    .flatMap((s) => s.teams.map((team) => ({ ...team, league: s.league, year: s.year })))

export function record(team: { w: number; l: number; t: number }) {
  return [team.w, team.l, ...(team.t ? [team.t] : [])].join('–')
}
function rate(team: { w: number; l: number; t: number }) {
  return (team.w + team.t * 0.5) / (team.w + team.l + team.t || 1)
}
function total(rows: TeamSeason[]) {
  return rows.reduce((out, r) => ({ w: out.w + r.w, l: out.l + r.l, t: out.t + r.t }), { w: 0, l: 0, t: 0 })
}
export function scoped(scope: string, data: Season[] = seasons) {
  const records = seasonRecords(data)
  return scope === 'both' ? records : records.filter((r) => r.league === scope)
}
function milestone(row: TeamSeason) {
  return row.finish <= 3 ? row.finish : 4
}
function representative(a: TeamSeason, b: TeamSeason) {
  return (
    milestone(a) - milestone(b) ||
    b.w - a.w ||
    rate(b) - rate(a) ||
    a.finish - b.finish ||
    b.pf - a.pf ||
    a.league.localeCompare(b.league)
  )
}
function seasonOrder(a: TeamSeason, b: TeamSeason) {
  return a.year - b.year || a.league.localeCompare(b.league)
}

// Identify firsts across the completed archive, before picking the top ten runs.
function titleMilestones(rows: TeamSeason[]) {
  const titles = rows.filter((r) => r.finish === 1).sort(seasonOrder)
  const milestones: { from: TeamSeason; to: TeamSeason; text: string }[] = []
  const repeated = new Set<string>()
  let swept = false
  for (const [i, win] of titles.entries()) {
    const prior = titles.find((t) =>
      t.league === win.league && t.manager === win.manager && t.year === win.year - 1
    )
    if (prior) {
      const label = repeated.has(win.league) ? 'Back-to-back champion' : 'First back-to-back champion'
      milestones.push({
        from: prior, to: win,
        text: `${label} in ${leagueNames[win.league]} (${prior.year}–${win.year}).`,
      })
      repeated.add(win.league)
    }
    const other = titles[i - 1]
    if (other?.year === win.year && other.league !== win.league && other.manager === win.manager) {
      milestones.push({
        from: other, to: win,
        text: swept ? `Won both leagues in ${win.year}.` : `First to win both leagues in the same season (${win.year}).`,
      })
      swept = true
    }
  }
  return milestones
}

function makeRun(manager: string, years: TeamSeason[][], milestones: ReturnType<typeof titleMilestones>) {
  const all = years.flat().sort(seasonOrder)
  // Only ranking tiebreakers use a representative team. Show every entry in the results.
  const selected = years.map((teams) => [...teams].sort(representative)[0])
  const trophies = all.filter((r) => r.finish === 1)
  const leagues = [...new Set(all.map((r) => r.league))].sort()
  // A run can include different years in each league. Keep their results and
  // participating years together instead of adding two leagues' seasons.
  const leagueSummaries = leagues.map((league) => {
    const entries = all.filter((r) => r.league === league)
    return {
      league,
      years: [...new Set(entries.map((r) => r.year))].sort((a, b) => a - b),
      championships: new Set(entries.filter((r) => r.finish === 1).map((r) => r.year)).size,
      finals: new Set(entries.filter((r) => r.finish <= 2).map((r) => r.year)).size,
    }
  })
  return {
    manager,
    start: selected[0].year,
    end: selected[selected.length - 1].year,
    leagues,
    leagueSummaries,
    trophies,
    highlights: milestones
      .filter(({ from, to }) => trophies.includes(from) && trophies.includes(to))
      .map((m) => m.text),
    breakdown: all,
    finals: all.filter((r) => r.finish <= 2).length,
    finalYears: selected.filter((r) => r.finish <= 2).length,
    podiumYears: selected.filter((r) => r.finish <= 3).length,
    opportunities: all.length,
    combinedRecord: total(all),
    selected,
    ...total(selected),
  }
}
export type Run = ReturnType<typeof makeRun>
function compareRuns(a: Run, b: Run) {
  return (
    b.trophies.length - a.trophies.length ||
    b.finalYears - a.finalYears ||
    rate(b) - rate(a) ||
    b.podiumYears - a.podiumYears ||
    b.w - a.w ||
    a.start - b.start ||
    a.manager.localeCompare(b.manager)
  )
}
export function dynastyRuns(scope = 'both', data: Season[] = seasons): Run[] {
  const rows = scoped(scope, data),
    candidates: Run[] = []
  const milestones = titleMilestones(rows)
  for (const manager of new Set(rows.map((r) => r.manager))) {
    const own = rows.filter((r) => r.manager === manager)
    const byYear = new Map<number, TeamSeason[]>()
    for (const r of own) byYear.set(r.year, [...(byYear.get(r.year) ?? []), r])
    for (const start of byYear.keys()) {
      const years: TeamSeason[][] = []
      for (let y = start; y < start + 4; y++) {
        const teams = byYear.get(y)
        if (!teams) break
        years.push(teams)
        if (
          years.length === 2 || years.length === 3 ||
          (years.length === 4 && [years[0], teams].every((edge) => edge.some((r) => r.finish === 1)))
        ) {
          candidates.push(makeRun(manager, years, milestones))
        }
      }
    }
  }
  const selected: Run[] = []
  for (const run of candidates.sort(compareRuns)) {
    if (!selected.some((r) => r.manager === run.manager && r.start <= run.end && run.start <= r.end))
      selected.push(run)
    if (selected.length === 10) break
  }
  return selected
}
export function fourYearWins(scope: string, data: Season[] = seasons) {
  const rows = scoped(scope, data)
  const windows = rows
    .flatMap((row) => {
      const span = rows.filter(
        (r) =>
          r.manager === row.manager && r.league === row.league && r.year >= row.year && r.year < row.year + 4,
      )
      return span.length === 4
        ? [{ manager: row.manager, league: row.league, start: row.year, end: row.year + 3, ...total(span) }]
        : []
    })
    .sort((a, b) => b.w - a.w || a.start - b.start || a.manager.localeCompare(b.manager))
  const best: typeof windows = []
  for (const w of windows) {
    if (best.length >= 10 && w.w !== best[9].w) break
    if (
      best.some(
        (r) =>
          r.manager === w.manager &&
          r.league === w.league &&
          Math.min(w.end, r.end) - Math.max(w.start, r.start) + 1 > 1,
      )
    )
      continue
    best.push(w)
  }
  return best
}
export const worstFirst = (a: { l: number; w: number }, b: { l: number; w: number }) => b.l - a.l || a.w - b.w
