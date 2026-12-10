// Left goal belongs to the away team. Resolve a team-relative ball spot only when ESPN names that side.
export function fieldPosition(spot: unknown, downDistance: unknown, away?: string, home?: string) {
  const alias = (team: string) => ({ WSH:'WAS', LA:'LAR', JAC:'JAX' }[team] ?? team)
  if (!away || !home) return null
  for (const value of [spot, downDistance]) {
    if (typeof value !== 'string') continue
    const line = value.toUpperCase().trim()
    if (/^(?:50|MIDFIELD)$|\bAT (?:THE )?50$/.test(line)) return 50
    const match = line.match(/(?:^|\bAT (?:THE )?)([A-Z]{2,4})\s+(\d{1,2})$/)
    if (!match || Number(match[2]) > 50) continue
    const side = alias(match[1]), yard = Number(match[2])
    if (side === alias(away.toUpperCase())) return yard
    if (side === alias(home.toUpperCase())) return 100 - yard
  }
  return null
}
