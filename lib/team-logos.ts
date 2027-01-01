// ESPN's source canvases include different amounts of transparent padding.
// These bounds describe the original artwork, without changing or redrawing it.
type TeamLogoSpec = { bounds: [number, number, number, number]; size?: number; portraitScale?: number; centeredScale?: number }
const LOGOS: Record<string, TeamLogoSpec> = {
  ARI: { bounds: [20, 32, 461, 436], portraitScale: .975, centeredScale: .88 },
  ATL: { bounds: [20, 32, 460, 436] },
  BAL: { bounds: [20, 139, 461, 222] },
  BUF: { bounds: [20, 96, 461, 308] },
  CAR: { bounds: [19, 126, 462, 248], portraitScale: .92 },
  CHI: { bounds: [20, 24, 460, 452], centeredScale: .98 },
  CIN: { bounds: [20, 88, 460, 324], portraitScale: .98 },
  CLE: { bounds: [20, 75, 460, 356] },
  DAL: { bounds: [20, 32, 460, 436] },
  DEN: { bounds: [20, 113, 460, 274], portraitScale: .945 },
  DET: { bounds: [20, 75, 461, 350] },
  GB: { bounds: [20, 100, 461, 300] },
  HOU: { bounds: [20, 41, 461, 418] },
  IND: { bounds: [32, 19, 436, 462] },
  JAX: { bounds: [19, 79, 462, 342], portraitScale: .985 },
  KC: { bounds: [19, 100, 461, 300] },
  LV: { bounds: [30, 17, 440, 466], centeredScale: .99 },
  LAC: { bounds: [19, 147, 462, 206] },
  LAR: { bounds: [20, 83, 460, 333] },
  MIA: { bounds: [19, 66, 462, 368] },
  MIN: { bounds: [67, 23, 366, 454] },
  NE: { bounds: [19, 139, 462, 222], portraitScale: .935 },
  NO: { bounds: [62, 20, 376, 460] },
  NYG: { bounds: [20, 71, 460, 358], portraitScale: .93, centeredScale: .965 },
  NYJ: { bounds: [164, 1455, 3768, 1186], size: 4096 },
  PHI: { bounds: [19, 92, 461, 316], portraitScale: .89 },
  PIT: { bounds: [19, 19, 462, 462] },
  SEA: { bounds: [19, 147, 462, 206] },
  SF: { bounds: [19, 113, 462, 274] },
  TB: { bounds: [19, 45, 462, 410], portraitScale: .98, centeredScale: .95 },
  TEN: { bounds: [20, 20, 460, 460] },
  WAS: { bounds: [19, 122, 462, 256], portraitScale: .82 },
}

export function normalizeClub(team?: string | null) {
  const code = typeof team === 'string' ? team.trim().toUpperCase() : ''
  return ({ WSH: 'WAS', JAC: 'JAX', LA: 'LAR', STL: 'LAR', OAK: 'LV', SD: 'LAC' } as Record<string, string>)[code] || code
}

export function teamLogoAsset(team: string) {
  const club = normalizeClub(team)
  const spec = LOGOS[club]
  if (!spec) return null
  const code = club === 'WAS' ? 'wsh' : club.toLowerCase()
  // These verified ESPN variants retain contrast on the teams' blue backgrounds.
  const directory = club === 'NYG' || club === 'LAR' || club === 'NYJ' ? '500-dark' : '500'
  return { ...spec, size: spec.size || 500, src: `https://a.espncdn.com/i/teamlogos/nfl/${directory}/${code}.png` }
}

export function teamLogoUrl(team: string) {
  return teamLogoAsset(team)?.src || ''
}
