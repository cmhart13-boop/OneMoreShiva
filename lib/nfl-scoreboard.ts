export async function fetchNflScoreboard(week = 0, season = 0, revalidate = 180) {
  const date = season >= 2000 && Number.isInteger(season) ? `&dates=${season}` : ''
  const query = week ? `?week=${week}&seasontype=2${date}` : ''
  const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard${query}`, {
    next: { revalidate },
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'Mozilla/5.0 (One More Shiva)' },
  })
  if (!response.ok) throw new Error(`ESPN returned ${response.status}`)
  return response.json()
}
