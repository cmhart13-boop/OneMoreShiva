export const espnCookiePrefix = 'shiva-espn-'

export function espnCookieName(userId: string, leagueId: string, season: number) {
  return `${espnCookiePrefix}${userId}-${leagueId}-${season}`
}

export const espnCookieOptions = {
  path: '/api',
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  maxAge: 60 * 60 * 24 * 90,
}

export function espnCredentials(swid: unknown, espnS2: unknown) {
  const values = [swid, espnS2].map(value => typeof value === 'string' ? value.trim() : '')
  if (values.every(value => /^[!-~]{1,900}$/.test(value) && !/[;,]/.test(value))) {
    return { swid: values[0], espnS2: values[1] }
  }
  return null
}

export function readEspnCredentials(value = '') {
  try {
    const data = JSON.parse(value)
    return espnCredentials(data?.swid, data?.espnS2)
  } catch {
    return null
  }
}
