# Royaleon

A minimal, mobile-first Clash Royale companion app built with Next.js, React and TypeScript.

**Brand:** Royaleon · **Package:** `royaleon` · **Icon:** blue-and-gold royal crown emblem.

Installable web app metadata, branded browser icons and a responsive mobile launcher experience are included. This remains an unofficial fan tool.

**Live:** https://royaleon.vercel.app

**Previous URLs (kept working):** https://crown-pilot.vercel.app, https://crownpilot.vercel.app, and https://royal-intelligence.vercel.app

## Pages

| Page | What it does |
|---|---|
| Home | Live events, top players and every card. No player tag needed |
| Meta | Rankings for players, clans and wars, player search and player comparison |
| Profile | Trophies, season, most used cards, current deck and progress of a player |
| Battles | Results, opponents and decks of the recent battles, and what they show |
| Clan | Roster and River Race |
| Cards | Every card with its level, forms and stats, and which card to upgrade next |
| Decks | Your deck, its analysis, and five deck builders |

Any player can be opened without giving up your own account. Up to fifty players can be saved in the vault. The API Explorer is linked in the footer. Old /advanced links lead to Home.

## Deck builders

| Builder | How it ranks decks |
|---|---|
| Global Deck Finder | Real ranked decks, fitted to your cards, by estimated chance to win |
| Favourite Card | The same, around one to eight cards you choose |
| Collection Builder | Simulated matches against the opponents you really meet |
| Most Syncing Decks | The same, with cards that real players put together |
| Excellent Deck | The same, within limits for elixir and cycle |

## Where things are

- src/app/page.tsx: the app and its pages. src/app/arena/: its styles.
- src/components/ui.tsx: the shared buttons, fields and panels.
- src/lib/useArena.ts: which player and which page is open.
- src/lib/battle/: the battle simulator and the deck search.
- src/lib/upgrade/: the order of upgrades.
- server/service.ts: official API access, error handling, rate limits and authentication.
- src/app/api/[...path]/route.ts: the Next.js adapter for it.

**Server/API separation:** All official game API calls stay on the server. Users cannot specify arbitrary upstream paths. No Supercell token is embedded in the website. API queries validate tags, names, location IDs, seasons, leaderboard IDs and pagination.

## Official Clash Royale API coverage

The API Explorer exposes 26 public GET resources covering:

- Player profile, recent battle log and upcoming chests.
- Clan search, clan profile, members, current river race and river race history.
- Player-created tournaments and Supercell global tournaments.
- Geographic locations, regional/global player rankings, Ranked/Path of Legend standings, clan and war-clan rankings, tournament ranks and historical seasons.
- Game-mode leaderboards, full cards catalog and published events.

The explorer shows concise rows first and the exact returned JSON when expanded. Pagination is bounded to 100 records per request. Empty results and API failures are shown as such.

**Not included:** restricted player token verification, discontinued classic war endpoints, undocumented challenges and the known broken seasonsV2 endpoint. Historical season Trophy Road results may also return unavailable. The official public API does not expose complete current card combat stats or frame-by-frame match replays. Available independent combat measurements are labeled separately.

RoyaleAPI discontinued its independent developer API in 2020. Its still-available proxy relays the **official Supercell API**, not another feature-rich API.

## Development and tests

The project uses pnpm. With Corepack (`corepack enable`), the right version comes from package.json by itself. From the repository root:

    pnpm install
    pnpm dev
    pnpm test
    pnpm typecheck
    pnpm build:vercel

Every PR runs the type check, the tests and the production build. Work goes to `develop` first, then from `develop` to `main`, which is the live site.

Copy .env.example to .env.local for development, and set the same names as server secrets for production. CLASH_API_TOKEN is required. CLASH_API_BASE=https://proxy.royaleapi.dev/v1 uses their documented proxy. Do not commit credentials.

Private saved snapshots require workspace authorization. Public API data can be read without logging in to the game.

## Limits

Recommendations rank verified eligible **owned** cards and use a bounded combination search. Rankings are heuristics and cannot guarantee a global optimum or every-match win. Missing combat measurements are never invented.

## Technical notes

- [Self-made deck methodology](docs/SELF-MADE-DECK-LAB.md)
- [Live global deck scan](docs/LIVE-DECK-LAB.md)
- [Research notes](docs/RESEARCH.md)
- [Official Supercell API](https://developer.clashroyale.com)
- [RoyaleAPI proxy](https://docs.royaleapi.com/proxy)

This is an unofficial fan site, not affiliated with or endorsed by Supercell.

## Brand migration

The visible website, advanced tools, app title, install metadata, logo, and package name are Royaleon. The existing `ri-*` local-storage keys remain unchanged for backwards compatibility so player history and settings are not lost. Existing deployment links should continue to resolve during the rollout.
