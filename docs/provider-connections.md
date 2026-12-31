# League connections

## Current availability

| Provider | Add leagues | Refresh and account persistence |
| --- | --- | --- |
| ESPN | Enter a league ID, choose the season, then choose your team. Repeat for additional leagues. Private leagues also require the user's SWID and espn_s2. | League/team selections and snapshots are saved to the signed-in Shiva account. Private ESPN credentials are stored in HttpOnly cookies in the current browser; reconnect on a new browser or after signing out. |
| Sleeper | Enter a league ID, or expand **Find all my Sleeper leagues**, enter a username and season, select a league, and confirm your team. Repeat for each league. | Public read-only API; no provider password or API key. Saved league/team selections persist in the Shiva account. Username discovery resolves the stable Sleeper user ID and suggests the user's own/co-owned roster. |
| Yahoo | OAuth connection, account selection, NFL league discovery, team selection and refresh are implemented. **Production is not enabled until approved Yahoo credentials are configured and a real authorization is tested.** | Up to three Yahoo accounts per browser. Saved league/team snapshots persist in the Shiva account. Access/refresh tokens stay in secure HttpOnly cookies, scoped to the Shiva user and Yahoo account. Reconnect on a new browser or after sign-out. |

Shiva sign-in is required for discovery, import and save. Each saved league belongs to its authenticated user through the existing Supabase row-level policies. Multiple leagues across providers can coexist; league identity includes provider and season. Provider access credentials are not included in saved snapshots or browser localStorage.

## Enable Yahoo

1. Obtain Yahoo Fantasy Sports API access for Shiva through [Yahoo's application process](https://sports.yahoo.com/developer/access/). Follow its [application confirmation instructions](https://sports.yahoo.com/developer/application-confirmation/) for the developer application. A Yahoo account or an OAuth token alone does not establish Fantasy API approval.
2. Register a confidential OAuth application with Fantasy Sports read access (`fspt-r`). Read access is sufficient for imports; Shiva does not change the user's lineup on Yahoo.
3. Set these **server-only** production environment variables in the existing Vercel project:
   - `YAHOO_CLIENT_ID`
   - `YAHOO_CLIENT_SECRET`
   - `YAHOO_REDIRECT_URI` (optional if using the default below)
4. Register this exact default callback URL with Yahoo: `https://shiva-app-eight.vercel.app/api/providers/yahoo/callback`. A different deployment origin requires an explicitly configured matching `YAHOO_REDIRECT_URI` and Yahoo registration. The code does not trust an incoming Host header as the OAuth return destination.
5. Apply `supabase/migrations/20261231133246_yahoo_leagues.sql`, deploy, and test with a consenting real Yahoo user: authorize → discover multiple leagues → confirm each team → reload saved leagues → refresh an expired access token → sign out → reconnect. Verify each Yahoo account can access its selected leagues.

The selector shows **“Yahoo connection is not available yet”** while credentials are absent. The connect action is disabled in that state; this is not represented as a working connection. The callback verifies a random one-use state value, its ten-minute expiry and the currently authenticated Shiva user. It checks actual Yahoo Fantasy API access before saving a connection, and always returns to the fixed settings page. Refresh-token rotation is retained; sign-out clears provider cookies.

## Data coverage

- ESPN continues using its existing league adapter and historical league support.
- Sleeper imports league settings, teams, rosters, bench/IR/taxi slots and matchups. Commissioner score overrides are respected. Weekly player points are taken from the provider response when present; missing points remain unavailable. A compact NFL player map is cached for a day, while league data uses a short cache. A provider error is exposed as a failed refresh rather than silently replacing a scoreboard with an empty result.
- Yahoo's prepared adapter imports league settings, standings, team ownership, weekly rosters and team matchup scores/projections. Player IDs retain Yahoo's namespace; Yahoo IDs are never sent to ESPN/Sleeper portrait URLs. Individual player weekly points and the available-player pool are not certified by this adapter, so they remain unavailable rather than being invented. Current week and league-scoped team scores are preserved. Historical archive loading remains ESPN-only.
- The app's read-only imports do not claim to submit lineup changes to any provider.

Official references: [Sleeper API](https://docs.sleeper.com/), [Yahoo API overview](https://sports.yahoo.com/developer/), [Yahoo API documentation](https://sports.yahoo.com/developer/docs/).

## Validation

`tests/mobile/provider-connections.spec.ts` covers Yahoo's nested response normalization, Sleeper reserve/co-owner/score semantics, Sleeper multi-league discovery and selected-team identification, the disabled Yahoo state, and rejection of anonymous discovery/OAuth requests. Existing league tests cover selecting and retaining multiple teams. Tests with fixtures do not establish a live Yahoo account connection; live approval/credential validation remains required.
