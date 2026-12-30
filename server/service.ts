import { z } from "zod";
import { tag, normalize, Snapshot, Battle } from "../src/lib/model";
import { legal, defaults, evaluate, modes } from "../src/lib/engine";
import { liveDeckLab } from "./liveDeckLab";
import { clanRanks, isBoard, leaderboard } from "./leaderboards";
import { publicGame } from "./publicGame";
import { API_RESOURCES, resourcePath } from "../src/lib/apiResources";
import {
  createSignedVaultSetCookies,
  MAX_VAULT_TAGS,
  readSignedVaultCookie,
  removeVaultTag,
  sanitizeVaultState,
  upsertVaultTag,
  type VaultState,
  type VaultTagEntry,
} from "./playerTagVault";
export interface Statement {
  bind(...v: unknown[]): Statement;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
}
export interface DB {
  prepare(s: string): Statement;
  batch(s: Statement[]): Promise<unknown[]>;
}
export type Env = {
  DB?: DB;
  CLASH_API_TOKEN?: string;
  CLASH_API_BASE?: string;
  APP_ACCESS_KEY?: string;
  VAULT_SECRET?: string;
  DISPLAY_LEVEL_CAP?: string;
};
export class APIError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const cache = new Map<string, { at: number; value: unknown }>(),
  limits = new Map<string, { at: number; count: number }>();
/** Favourite cards change rarely, so one lookup per player serves everyone for half an hour. */
const FAVOURITE_TTL = 30 * 60 * 1000;
const FAVOURITE_LIMIT = 25;
const favouriteCache = new Map<string, { at: number; value: PublicFavourite | null }>();
export type PublicFavourite = { id: number; name: string; image?: string };
let formUsageCache: {
  at: number;
  value: {
    sampleSize: number;
    fetchedAt: string;
    evolution: Record<number, number>;
    hero: Record<number, number>;
    cards: Record<number, number>;
    matchSampleSize: number;
    cardMatches: Record<number, number>;
    cardWins: Record<number, number>;
    evoMatches: Record<number, number>;
    evoWins: Record<number, number>;
    heroMatches: Record<number, number>;
    heroWins: Record<number, number>;
    synergies: Record<number, Record<number, number>>;
    warnings: string[];
  };
} | null = null;
export function clearCache() {
  cache.clear();
  limits.clear();
  favouriteCache.clear();
  formUsageCache = null;
}
export async function upstream(
  path: string,
  env: Env,
  fetcher: typeof fetch = fetch,
  bypassCache = false,
) {
  if (!env.CLASH_API_TOKEN)
    throw new APIError(
      503,
      "Live API is not configured. Add CLASH_API_TOKEN as a server secret. The demo is separate from your real account.",
    );
  const base = env.CLASH_API_BASE ?? "https://api.clashroyale.com/v1";
  if (
    ![
      "https://api.clashroyale.com/v1",
      "https://proxy.royaleapi.dev/v1",
    ].includes(base)
  )
    throw new APIError(500, "Unsupported API base URL.");
  const url = base + path,
    c = bypassCache ? undefined : cache.get(url);
  if (c && Date.now() - c.at < freshFor(path)) return c;
  for (let i = 0; i < 3; i++) {
    let r: Response;
    try {
      r = await fetcher(url, {
        headers: { Authorization: `Bearer ${env.CLASH_API_TOKEN}` },
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      if (i < 2) continue;
      throw new APIError(
        502,
        "Game API unavailable. Your last saved snapshot is preserved.",
      );
    }
    if (r.ok) {
      const result = { at: Date.now(), value: await r.json() };
      if (cache.size >= 150) cache.delete(cache.keys().next().value!);
      cache.set(url, result);
      return result;
    }
    if ((r.status === 429 || r.status >= 500) && i < 2) {
      await new Promise((r) => setTimeout(r, 250 * 2 ** i));
      continue;
    }
    throw new APIError(
      r.status >= 500 ? 502 : r.status,
      r.status === 403
        ? "API access denied. Check the token and IP allowlist."
        : r.status === 404
          ? path.startsWith("/players/") ? "Player not found. Check the tag." : "The resource was not found or this game endpoint is unavailable."
          : r.status === 429
            ? "Game API rate limit reached. Try again later."
            : "Game API request failed.",
    );
  }
  throw new APIError(502, "API unavailable.");
}
export async function load(
  tagInput: string,
  env: Env,
  fetcher: typeof fetch = fetch,
  fresh = false,
) {
  const t = tag(tagInput),
    p = "/players/" + encodeURIComponent(t);
  const result = await Promise.allSettled([
    upstream(p, env, fetcher, fresh),
    upstream("/cards", env, fetcher),
    upstream(p + "/battlelog", env, fetcher, fresh),
    upstream(p + "/upcomingchests", env, fetcher, fresh),
  ]);
  const [a, b, c, d] = result;
  if (a.status === "rejected") throw a.reason;
  if (b.status === "rejected") throw b.reason;
  const cap = Number(env.DISPLAY_LEVEL_CAP ?? 16);
  const s = normalize(
    a.value.value,
    b.value.value,
    c.status === "fulfilled" ? c.value.value : [],
    d.status === "fulfilled" ? d.value.value : {},
    new Date(a.value.at).toISOString(),
    Number.isInteger(cap) && cap > 0 && cap <= 30 ? cap : 16,
  );
  if (c.status === "rejected")
    s.warnings.push("Battle refresh failed. No fresh battles loaded.");
  if (d.status === "rejected")
    s.warnings.push("Upcoming chest refresh failed.");
  return s;
}

function publicRanked(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const obj = value as Record<string, unknown>;
  const leagueNumber = typeof obj.leagueNumber === "number" ? obj.leagueNumber : null;
  const trophies = typeof obj.trophies === "number" ? obj.trophies : null;
  const rank = typeof obj.rank === "number" ? obj.rank : null;
  if (leagueNumber == null && trophies == null && rank == null) return null;
  return { leagueNumber, trophies, rank };
}

/** Fetch a player's public profile, ranked summary, deck, and owned card levels without battles or chests. */
export async function scout(
  tagInput: string,
  env: Env,
  fetcher: typeof fetch = fetch,
) {
  const playerTag = tag(tagInput);
  const path = "/players/" + encodeURIComponent(playerTag);
  const [profile, catalog] = await Promise.all([
    upstream(path, env, fetcher),
    upstream("/cards", env, fetcher),
  ]);
  const cap = Number(env.DISPLAY_LEVEL_CAP ?? 16);
  const s = normalize(
    profile.value,
    catalog.value,
    [],
    {},
    new Date(profile.at).toISOString(),
    Number.isInteger(cap) && cap > 0 && cap <= 30 ? cap : 16,
  );
  const raw = s.raw && typeof s.raw === "object" ? (s.raw as Record<string, unknown>) : null;
  return {
    tag: s.tag,
    name: s.name,
    trophies: s.trophies,
    bestTrophies: s.bestTrophies,
    kingLevel: s.kingLevel,
    arena: s.arena,
    clan: s.clan,
    cap: s.cap,
    wins: typeof raw?.wins === "number" ? raw.wins : null,
    losses: typeof raw?.losses === "number" ? raw.losses : null,
    threeCrownWins: typeof raw?.threeCrownWins === "number" ? raw.threeCrownWins : null,
    ranked: publicRanked(raw?.currentPathOfLegendSeasonResult),
    bestRanked: publicRanked(raw?.bestPathOfLegendSeasonResult),
    deck: s.deck,
    cards: s.cards.filter((c) => !c.tower),
    catalogCount: s.catalog.filter((c) => !c.tower).length,
  };
}

function readFavourite(profile: unknown): PublicFavourite | null {
  const parsed = z
    .object({
      currentFavouriteCard: z.object({
        id: z.number().int(),
        name: z.string(),
        iconUrls: z.object({ medium: z.string().optional() }).passthrough().optional(),
      }).passthrough(),
    })
    .passthrough()
    .safeParse(profile);
  if (!parsed.success) return null;
  const { id, name, iconUrls } = parsed.data.currentFavouriteCard;
  const image = iconUrls?.medium;
  return { id, name, ...(image?.startsWith("https://api-assets.clashroyale.com/") ? { image } : {}) };
}

/**
 * Official favourite card for a small batch of public players. A player the game API
 * cannot answer is left out of the reply, so "unknown" is never reported as "none".
 */
export async function publicFavourites(
  tagInputs: string[],
  env: Env,
  fetcher: typeof fetch = fetch,
) {
  const tags = [...new Set(tagInputs.map((value) => tag(value)))].slice(0, FAVOURITE_LIMIT);
  const favourites: Record<string, PublicFavourite | null> = {};
  let failure: unknown = null;
  for (let index = 0; index < tags.length; index += 8) {
    await Promise.all(
      tags.slice(index, index + 8).map(async (playerTag) => {
        const known = favouriteCache.get(playerTag);
        if (known && Date.now() - known.at < FAVOURITE_TTL) {
          favourites[playerTag] = known.value;
          return;
        }
        try {
          const profile = await upstream("/players/" + encodeURIComponent(playerTag), env, fetcher);
          const value = readFavourite(profile.value);
          if (favouriteCache.size >= 2000) favouriteCache.delete(favouriteCache.keys().next().value!);
          favouriteCache.set(playerTag, { at: Date.now(), value });
          favourites[playerTag] = value;
        } catch (error) {
          failure = error;
        }
      }),
    );
    // A rate limit or missing token will fail the rest of the batch too.
    if (failure instanceof APIError && [429, 403, 503].includes(failure.status)) break;
  }
  if (failure && !Object.keys(favourites).length) throw failure;
  return { favourites };
}

/** Public clan and roster information. A roster failure must not hide clan facts. */
export async function clanInfo(
  tagInput: string,
  env: Env,
  fetcher: typeof fetch = fetch,
) {
  const clanTag = tag(tagInput);
  const path = "/clans/" + encodeURIComponent(clanTag);
  const response = await upstream(path, env, fetcher);
  const clan = z.object({
    tag: z.string(),
    name: z.string(),
  }).passthrough().parse(response.value);
  let members: Record<string, unknown>[] = [];
  const warnings: string[] = [];
  try {
    const roster = await upstream(path + "/members", env, fetcher);
    members = z.object({
      items: z.array(z.object({
        tag: z.string(),
        name: z.string(),
      }).passthrough()),
    }).parse(roster.value).items.slice(0, 50);
  } catch {
    warnings.push("Clan roster is temporarily unavailable.");
  }
  let riverRace: Record<string, unknown> | null = null;
  try {
    const response = await upstream(path + "/currentriverrace", env, fetcher);
    const parsed = z.object({
      clan: z.object({ tag: z.string(), name: z.string() }).passthrough(),
    }).passthrough().safeParse(response.value);
    if (parsed.success) riverRace = parsed.data;
    else warnings.push("Current River Race format is unsupported.");
  } catch {
    warnings.push("Current River Race data is unavailable.");
  }
  return { clan, members, riverRace, warnings, fetchedAt: new Date(response.at).toISOString() };
}


/** Official rankings and public in-game events. Empty/error sources remain honest. */
/** The card list changes with game updates, and clan boards move slowly. Everything else is close to live. */
function freshFor(path: string): number {
  if (path === "/cards") return 21_600_000;
  if (/^\/locations\/(global|\d+)\/rankings\/clan/.test(path)) return 300_000;
  if (path.endsWith("/pathoflegend/players?limit=1000")) return 60_000;
  return 8_000;
}

export async function publicRankings(
  env: Env,
  fetcher: typeof fetch = fetch,
) {
  const sources = [
    ["/locations/global/pathoflegend/players?limit=25", "Ranked ladder"],
    ["/locations/global/rankings/players?limit=25", "Trophy Road"],
    ["/events", "In-game events"],
  ] as const;
  const responses = await Promise.allSettled(
    sources.map(([path]) => upstream(path, env, fetcher)),
  );
  const warnings: string[] = [];
  const rankingSchema = z.object({
    items: z.array(z.object({ tag: z.string(), name: z.string() }).passthrough()),
  });
  const parseRanking = (index: number) => {
    const response = responses[index];
    if (response.status === "rejected") {
      warnings.push(sources[index][1] + " data is unavailable.");
      return [];
    }
    const parsed = rankingSchema.safeParse(response.value.value);
    if (!parsed.success) {
      warnings.push(sources[index][1] + " response format is unsupported.");
      return [];
    }
    return parsed.data.items.slice(0, 25);
  };
  const ranked = parseRanking(0);
  const trophyRoad = parseRanking(1);
  const eventResult = responses[2];
  let events: Record<string, unknown>[] = [];
  if (eventResult.status === "fulfilled") {
    if (Array.isArray(eventResult.value.value)) {
      events = eventResult.value.value
        .filter((item): item is Record<string, unknown> =>
          !!item && typeof item === "object" && !Array.isArray(item))
        .slice(0, 16);
    } else {
      warnings.push("In-game events response format is unsupported.");
    }
  } else {
    warnings.push("In-game events are unavailable.");
  }
  return { ranked, trophyRoad, events, warnings };
}

const NON_LADDER_BATTLE_RE =
  /friendly|draft|mirror|touchdown|boat|casual|training|practice|pve|heist|sudden|ramp|elixir|rage|mega/i;

function isCompetitiveBattle(b: { type?: unknown; gameMode?: unknown }) {
  const bType = typeof b.type === "string" ? b.type : "";
  const gName =
    b.gameMode && typeof b.gameMode === "object" && typeof (b.gameMode as { name?: unknown }).name === "string"
      ? (b.gameMode as { name: string }).name
      : "";
  if (bType && NON_LADDER_BATTLE_RE.test(bType)) return false;
  if (gName && NON_LADDER_BATTLE_RE.test(gName)) return false;
  return true;
}

/**
 * Counts active Evolution, Hero, and card usage across the top global Ranked players
 * plus decisive competitive 1v1 match appearances and wins from their latest battle logs.
 */
export async function publicFormUsage(
  env: Env,
  fetcher: typeof fetch = fetch,
  options: { fresh?: boolean } = {},
) {
  const fresh = options.fresh === true;
  if (!fresh && formUsageCache && Date.now() - formUsageCache.at < 60000) {
    return formUsageCache.value;
  }

  let lbItems: Array<{ tag: string }> = [];
  try {
    const lbRes = await upstream(
      "/locations/global/pathoflegend/players?limit=50",
      env,
      fetcher,
      fresh,
    );
    const lbParsed = z
      .object({ items: z.array(z.object({ tag: z.string() }).passthrough()) })
      .safeParse(lbRes.value);
    if (lbParsed.success && lbParsed.data.items.length > 0) {
      lbItems = lbParsed.data.items;
    }
  } catch {
    // Fall back to global Trophy Road rankings if Path of Legend leaderboard is temporarily unavailable.
  }
  if (lbItems.length === 0) {
    const trRes = await upstream(
      "/locations/global/rankings/players?limit=50",
      env,
      fetcher,
      fresh,
    );
    const trParsed = z
      .object({ items: z.array(z.object({ tag: z.string() }).passthrough()) })
      .safeParse(trRes.value);
    if (!trParsed.success) {
      throw new APIError(502, "Ranked leaderboard format is unsupported.");
    }
    lbItems = trParsed.data.items;
  }

  const uniqueTags = Array.from(
    new Set(
      lbItems
        .map((item) => {
          try {
            return tag(item.tag);
          } catch {
            return "";
          }
        })
        .filter(Boolean),
    ),
  ).slice(0, 50);

  const evolution: Record<number, number> = {};
  const hero: Record<number, number> = {};
  const cards: Record<number, number> = {};
  const cardMatches: Record<number, number> = {};
  const cardWins: Record<number, number> = {};
  const evoMatches: Record<number, number> = {};
  const evoWins: Record<number, number> = {};
  const heroMatches: Record<number, number> = {};
  const heroWins: Record<number, number> = {};
  const pairWinCounts = new Map<number, Map<number, number>>();
  let sampleSize = 0;
  let matchSampleSize = 0;

  for (let i = 0; i < uniqueTags.length; i += 10) {
    const batch = uniqueTags.slice(i, i + 10);
    const profiles = await Promise.allSettled(
      batch.map((t) => upstream("/players/" + encodeURIComponent(t), env, fetcher, fresh)),
    );
    for (const res of profiles) {
      if (res.status !== "fulfilled") continue;
      const prof = res.value.value as { currentDeck?: unknown };
      if (!prof || !Array.isArray(prof.currentDeck)) continue;
      sampleSize += 1;
      const seenEvo = new Set<number>();
      const seenHero = new Set<number>();
      const seenCards = new Set<number>();
      for (const [place, raw] of prof.currentDeck.entries()) {
        if (!raw || typeof raw !== "object") continue;
        const c = raw as { id?: unknown; evolutionLevel?: unknown };
        if (typeof c.id !== "number" || !Number.isInteger(c.id)) continue;
        if (!seenCards.has(c.id)) {
          seenCards.add(c.id);
          cards[c.id] = (cards[c.id] ?? 0) + 1;
        }
        // Only the first three places are special slots. Further back the profile marks forms that
        // are unlocked but not equipped.
        const evoLevel =
          place < 3 && typeof c.evolutionLevel === "number" && Number.isInteger(c.evolutionLevel)
            ? c.evolutionLevel
            : 0;
        if ((evoLevel & 1) !== 0 && !seenEvo.has(c.id)) {
          seenEvo.add(c.id);
          evolution[c.id] = (evolution[c.id] ?? 0) + 1;
        }
        if ((evoLevel & 2) !== 0 && !seenHero.has(c.id)) {
          seenHero.add(c.id);
          hero[c.id] = (hero[c.id] ?? 0) + 1;
        }
      }
    }
  }

  const candidateBattles: Array<{
    key: string | null;
    type: string;
    t0: { crowns: number; cards: unknown[] };
    o0: { crowns: number; cards: unknown[] };
  }> = [];
  const seenMatches = new Set<string>();
  for (let i = 0; i < uniqueTags.length; i += 10) {
    const batch = uniqueTags.slice(i, i + 10);
    const logs = await Promise.allSettled(
      batch.map((t) => upstream("/players/" + encodeURIComponent(t) + "/battlelog", env, fetcher, fresh)),
    );
    for (const res of logs) {
      if (res.status !== "fulfilled" || !Array.isArray(res.value.value)) continue;
      for (const rawBattle of res.value.value) {
        if (!rawBattle || typeof rawBattle !== "object") continue;
        const b = rawBattle as {
          type?: unknown;
          gameMode?: unknown;
          battleTime?: unknown;
          team?: unknown;
          opponent?: unknown;
        };
        if (!isCompetitiveBattle(b)) continue;
        if (!Array.isArray(b.team) || !Array.isArray(b.opponent)) continue;
        if (b.team.length !== 1 || b.opponent.length !== 1) continue;
        const t0 = b.team[0] as { tag?: unknown; crowns?: unknown; cards?: unknown };
        const o0 = b.opponent[0] as { tag?: unknown; crowns?: unknown; cards?: unknown };
        if (
          typeof t0?.crowns !== "number" ||
          typeof o0?.crowns !== "number" ||
          t0.crowns === o0.crowns ||
          !Array.isArray(t0.cards) ||
          !Array.isArray(o0.cards) ||
          t0.cards.length === 0 ||
          o0.cards.length === 0 ||
          t0.cards.length > 8 ||
          o0.cards.length > 8
        ) {
          continue;
        }
        const bTime = typeof b.battleTime === "string" ? b.battleTime : "";
        const pairKey = [
          typeof t0.tag === "string" ? t0.tag : "",
          typeof o0.tag === "string" ? o0.tag : "",
        ]
          .sort()
          .join("|");
        const matchKey = bTime && pairKey !== "|" ? `${bTime}|${pairKey}` : null;
        if (matchKey) {
          if (seenMatches.has(matchKey)) continue;
          seenMatches.add(matchKey);
        }
        candidateBattles.push({
          key: matchKey,
          type: typeof b.type === "string" ? b.type : "",
          t0: { crowns: t0.crowns, cards: t0.cards },
          o0: { crowns: o0.crowns, cards: o0.cards },
        });
      }
    }
  }

  const hasRankedBattles = candidateBattles.some((b) => b.type === "pathOfLegend");
  const countedBattles = hasRankedBattles
    ? candidateBattles.filter((b) => b.type === "pathOfLegend")
    : candidateBattles;

  for (const battle of countedBattles) {
    matchSampleSize += 1;
    for (const [side, won] of [
      [battle.t0, battle.t0.crowns > battle.o0.crowns],
      [battle.o0, battle.o0.crowns > battle.t0.crowns],
    ] as const) {
      const seenSide = new Set<number>();
      for (const rawCard of side.cards) {
        if (!rawCard || typeof rawCard !== "object") continue;
        const c = rawCard as { id?: unknown; evolutionLevel?: unknown };
        const cid = c.id;
        if (typeof cid !== "number" || !Number.isInteger(cid) || seenSide.has(cid)) continue;
        seenSide.add(cid);
        cardMatches[cid] = (cardMatches[cid] ?? 0) + 1;
        if (won) {
          cardWins[cid] = (cardWins[cid] ?? 0) + 1;
        }
        const evoLevel =
          typeof c.evolutionLevel === "number" && Number.isInteger(c.evolutionLevel)
            ? c.evolutionLevel
            : 0;
        if ((evoLevel & 1) !== 0) {
          evoMatches[cid] = (evoMatches[cid] ?? 0) + 1;
          if (won) evoWins[cid] = (evoWins[cid] ?? 0) + 1;
        }
        if ((evoLevel & 2) !== 0) {
          heroMatches[cid] = (heroMatches[cid] ?? 0) + 1;
          if (won) heroWins[cid] = (heroWins[cid] ?? 0) + 1;
        }
      }
      if (won && seenSide.size >= 2) {
        const idsInDeck = Array.from(seenSide);
        for (let a = 0; a < idsInDeck.length; a++) {
          const idA = idsInDeck[a];
          let rowA = pairWinCounts.get(idA);
          if (!rowA) {
            rowA = new Map<number, number>();
            pairWinCounts.set(idA, rowA);
          }
          for (let b = 0; b < idsInDeck.length; b++) {
            if (a === b) continue;
            const idB = idsInDeck[b];
            rowA.set(idB, (rowA.get(idB) ?? 0) + 1);
          }
        }
      }
    }
  }

  const minPairWins = matchSampleSize >= 20 ? 2 : 1;
  const synergies: Record<number, Record<number, number>> = {};
  for (const [cardId, partners] of pairWinCounts.entries()) {
    const topPartners = Array.from(partners.entries())
      .filter(([, count]) => count >= minPairWins)
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, 10);
    if (topPartners.length > 0) {
      synergies[cardId] = Object.fromEntries(topPartners);
    }
  }

  const warnings: string[] = [];
  if (sampleSize < uniqueTags.length) {
    warnings.push(`Sampled ${sampleSize} of ${uniqueTags.length} top Ranked players.`);
  }

  const payload = {
    sampleSize,
    fetchedAt: new Date().toISOString(),
    evolution,
    hero,
    cards,
    matchSampleSize,
    cardMatches,
    cardWins,
    evoMatches,
    evoWins,
    heroMatches,
    heroWins,
    synergies,
    warnings,
  };
  if (sampleSize > 0) {
    formUsageCache = { at: Date.now(), value: payload };
  }
  return payload;
}

export async function history(db: DB | undefined, owner: string, t: string) {
  if (!db) return { snapshots: [], battles: [], choices: [] };
  const values = await Promise.all(
    [
      ["ri_snapshots", "observed", 200],
      ["ri_battles", "observed", 1000],
      ["ri_choices", "observed", 100],
    ].map(async ([table, order, n]) =>
      (
        await db
          .prepare(
            `SELECT payload FROM ${table} WHERE owner=? AND tag=? ORDER BY ${order} DESC LIMIT ${n}`,
          )
          .bind(owner, t)
          .all<{ payload: string }>()
      ).results.map((x) => JSON.parse(x.payload)),
    ),
  );
  return {
    snapshots: values[0] as Snapshot[],
    battles: values[1] as Battle[],
    choices: values[2] as {
      id: string;
      observed: string;
      cards: number[];
      mode: string;
      score: number;
    }[],
  };
}
async function ingest(db: DB, owner: string, s: Snapshot) {
  await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO ri_snapshots(owner,tag,id,observed,payload) VALUES(?,?,?,?,?)",
      )
      .bind(owner, s.tag, s.fetchedAt, s.fetchedAt, JSON.stringify(s)),
    ...s.battles.map((b) =>
      db
        .prepare(
          "INSERT OR IGNORE INTO ri_battles(owner,tag,id,observed,payload) VALUES(?,?,?,?,?)",
        )
        .bind(owner, s.tag, b.id, b.time, JSON.stringify(b)),
    ),
  ]);
}
async function throttle(owner: string, env: Env) {
  const at = Math.floor(Date.now() / 60000);
  if (env.DB) {
    const r = await env.DB.prepare(
      "INSERT INTO ri_limits(owner,window,count) VALUES(?,?,1) ON CONFLICT(owner) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END,window=excluded.window RETURNING count",
    )
      .bind(owner, at)
      .first<{ count: number }>();
    if (r && r.count > 20)
      throw new APIError(429, "Too many requests. Try again in a minute.");
  } else {
    if (limits.size > 500) limits.clear();
    const l = limits.get(owner);
    if (!l || l.at !== at) limits.set(owner, { at, count: 1 });
    else if (++l.count > 20)
      throw new APIError(429, "Too many requests. Try again in a minute.");
  }
}
async function ensureSavedTagsTable(db: DB) {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS ri_saved_tags (owner text NOT NULL, tag text NOT NULL, active integer NOT NULL DEFAULT 0, updated_at text NOT NULL, payload text NOT NULL, PRIMARY KEY(owner, tag))",
    )
    .run();
}

async function readOwnerSavedTags(db: DB | undefined, owner: string | null): Promise<VaultState | null> {
  if (!db || !owner) return null;
  try {
    await ensureSavedTagsTable(db);
    const rows = await db
      .prepare("SELECT tag, active, payload FROM ri_saved_tags WHERE owner=? ORDER BY active DESC, updated_at DESC LIMIT " + MAX_VAULT_TAGS)
      .bind(owner)
      .all<{ tag: string; active: number; payload: string }>();
    let activeTag: string | null = null;
    const tags: VaultTagEntry[] = [];
    for (const row of rows.results) {
      if (row.active === 1 && !activeTag) activeTag = row.tag;
      try {
        tags.push(JSON.parse(row.payload) as VaultTagEntry);
      } catch {
        // Ignore corrupt entry
      }
    }
    return sanitizeVaultState({ activeTag, tags });
  } catch {
    return null;
  }
}

/** A full vault says so; it never drops a saved player to make room. */
function assertVaultRoom(vault: VaultState, playerTag: string) {
  if (vault.tags.length >= MAX_VAULT_TAGS && !vault.tags.some((entry) => entry.tag === playerTag))
    throw new APIError(409, `Your vault is full (${MAX_VAULT_TAGS} players). Remove one to save another.`);
}

function withCookies(response: Response, cookies: string[]): Response {
  for (const cookie of cookies) response.headers.append("Set-Cookie", cookie);
  return response;
}

async function writeOwnerSavedTags(db: DB | undefined, owner: string | null, state: VaultState) {
  if (!db || !owner) return;
  try {
    await ensureSavedTagsTable(db);
    const clean = sanitizeVaultState(state);
    await db.prepare("DELETE FROM ri_saved_tags WHERE owner=?").bind(owner).run();
    if (clean.tags.length > 0) {
      await db.batch(
        clean.tags.map((entry) =>
          db
            .prepare(
              "INSERT OR REPLACE INTO ri_saved_tags(owner,tag,active,updated_at,payload) VALUES(?,?,?,?,?)",
            )
            .bind(
              owner,
              entry.tag,
              clean.activeTag === entry.tag ? 1 : 0,
              entry.savedAt,
              JSON.stringify(entry),
            ),
        ),
      );
    }
  } catch {
    // Graceful degradation when DB write fails
  }
}

function mergeVaultStates(cookieState: VaultState, dbState: VaultState | null): VaultState {
  if (!dbState || (dbState.tags.length === 0 && !dbState.activeTag)) return cookieState;
  const byTag = new Map<string, VaultTagEntry>();
  for (const entry of [...dbState.tags, ...cookieState.tags]) {
    const existing = byTag.get(entry.tag);
    if (!existing || entry.savedAt > existing.savedAt) {
      byTag.set(entry.tag, { ...existing, ...entry });
    }
  }
  return sanitizeVaultState({
    activeTag: cookieState.activeTag ?? dbState.activeTag,
    tags: [...byTag.values()],
  });
}

async function parseJsonObject(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (!raw.trim()) return {};
  if (raw.length > 16384) throw new APIError(413, "Request too large.");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new APIError(400, "Expected JSON object body.");
  }
  return parsed as Record<string, unknown>;
}

const URL_TAG_ERROR =
  "Player tags must not be passed in URL parameters. Store your tag in the Player Tag Vault or submit via POST.";

export async function api(req: Request, env: Env, fetcher: typeof fetch = fetch) {
  const json = (x: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    Response.json(x, {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...extraHeaders,
      },
    });
  try {
    const u = new URL(req.url);
    if (u.pathname === "/api/status" && req.method === "GET")
      return json({
        live: !!env.CLASH_API_TOKEN,
        database: !!env.DB,
        version: "0.1.0",
      });
    const owner =
      req.headers.get("oai-authenticated-user-id") ||
      (env.APP_ACCESS_KEY &&
      req.headers.get("x-app-access-key") === env.APP_ACCESS_KEY
        ? "personal"
        : null);
    const forwarded =
      req.headers.get("cf-connecting-ip") ??
      req.headers.get("x-vercel-forwarded-for") ??
      "shared";
    const publicBucket =
      owner ?? "public:" + forwarded.split(",")[0].trim().slice(0, 80);
    /** Portraits, rankings and the public game page have a limit of their own, so they never block a player from loading. */
    const extrasBucket = "extras:" + publicBucket;
    if (
      req.method !== "GET" &&
      req.headers.get("origin") &&
      req.headers.get("origin") !== u.origin
    )
      throw new APIError(403, "Cross-origin write denied.");

    const cookieVault = await readSignedVaultCookie(req, env);
    const currentVault = mergeVaultStates(
      cookieVault,
      await readOwnerSavedTags(env.DB, owner),
    );

    // Secure Player Tag Vault storage & session endpoints (no URL tag query params ever)
    if (u.pathname === "/api/player-tags") {
      if (u.searchParams.has("tag")) throw new APIError(400, URL_TAG_ERROR);
      if (req.method === "GET") {
        return json(currentVault);
      }
      if (req.method === "POST") {
        const body = z
          .object({
            action: z.enum(["save", "activate", "update", "remove", "disconnect", "clear"]),
            tag: z.string().optional(),
            label: z.string().max(40).optional(),
            name: z.string().max(60).optional(),
            kingLevel: z.number().int().min(1).max(99).nullable().optional(),
            trophies: z.number().int().min(0).max(100000).nullable().optional(),
            pinned: z.boolean().optional(),
            activate: z.boolean().optional(),
          })
          .parse(await parseJsonObject(req));

        let nextVault = currentVault;
        if (body.action === "update" && !currentVault.tags.some((entry) => entry.tag === tag(body.tag ?? ""))) {
          // Removed a moment ago: news about a player must not bring them back.
        } else if (body.action === "save" || body.action === "activate" || body.action === "update") {
          if (!body.tag) throw new APIError(400, "Enter a valid player tag.");
          assertVaultRoom(currentVault, tag(body.tag));
          nextVault = upsertVaultTag(
            currentVault,
            {
              tag: body.tag,
              label: body.label,
              name: body.name,
              kingLevel: body.kingLevel,
              trophies: body.trophies,
              pinned: body.pinned,
            },
            // Saving a player keeps the visitor's own account; only the very first tag becomes it.
            { activate: body.action === "activate" || (body.action === "save" && (body.activate ?? !currentVault.activeTag)) },
          );
        } else if (body.action === "remove") {
          if (!body.tag) throw new APIError(400, "Provide a player tag to remove.");
          nextVault = removeVaultTag(currentVault, body.tag);
        } else if (body.action === "disconnect") {
          nextVault = sanitizeVaultState({ ...currentVault, activeTag: null });
        } else if (body.action === "clear") {
          nextVault = { activeTag: null, tags: [] };
        }

        await writeOwnerSavedTags(env.DB, owner, nextVault);
        return withCookies(json(nextVault), await createSignedVaultSetCookies(nextVault, req, env));
      }
    }

    if (u.pathname === "/api/player") {
      if (u.searchParams.has("tag") || req.method === "GET") {
        throw new APIError(400, URL_TAG_ERROR);
      }
      if (req.method === "POST") {
        await throttle(publicBucket, env);
        const body = z
          .object({
            tag: z.string().optional(),
            refresh: z.boolean().optional(),
            // Looking at someone else: nothing about them is saved as this visitor's account.
            visit: z.boolean().optional(),
          })
          .parse(await parseJsonObject(req));
        const rawTag = body.tag?.trim() || currentVault.activeTag || "";
        if (!rawTag) {
          throw new APIError(400, "No active player tag stored. Save or enter a player tag first.");
        }
        const t = tag(rawTag);
        const fresh = body.refresh === true;
        if (body.visit !== true) assertVaultRoom(currentVault, t);
        try {
          const s = await load(t, env, fetcher, fresh);
          if (body.visit === true) return json(s);
          if (owner && env.DB) {
            s.stored = true;
            try {
              await ingest(env.DB, owner, s);
            } catch {
              s.stored = false;
              s.warnings.push(
                "Database save failed; this snapshot is session-only.",
              );
            }
          }
          const updatedVault = upsertVaultTag(
            currentVault,
            {
              tag: s.tag,
              name: s.name,
              kingLevel: s.kingLevel,
              trophies: s.trophies,
            },
            { activate: true },
          );
          await writeOwnerSavedTags(env.DB, owner, updatedVault);
          return withCookies(json(s), await createSignedVaultSetCookies(updatedVault, req, env));
        } catch (e) {
          if (owner && e instanceof APIError && [429, 502, 503].includes(e.status)) {
            const h = await history(env.DB, owner, t);
            if (h.snapshots[0])
              return json({
                ...h.snapshots[0],
                stale: true,
                warnings: [
                  ...h.snapshots[0].warnings,
                  e.message,
                  "Showing last successful stored snapshot.",
                ],
              });
          }
          throw e;
        }
      }
    }

    if (u.pathname === "/api/scout") {
      if (u.searchParams.has("tag") || req.method === "GET") {
        throw new APIError(400, URL_TAG_ERROR);
      }
      if (req.method === "POST") {
        await throttle(publicBucket, env);
        const body = z.object({ tag: z.string() }).parse(await parseJsonObject(req));
        return json(await scout(body.tag, env, fetcher));
      }
    }

    if (u.pathname === "/api/favourites" && req.method === "POST") {
      await throttle(extrasBucket, env);
      const body = z
        .object({ tags: z.array(z.string().max(20)).min(1).max(FAVOURITE_LIMIT) })
        .parse(await parseJsonObject(req));
      return json(await publicFavourites(body.tags, env, fetcher));
    }

    if (u.pathname === "/api/clan" && req.method === "GET") {
      await throttle(publicBucket, env);
      return json(await clanInfo(u.searchParams.get("tag") ?? "", env, fetcher));
    }
    if (u.pathname === "/api/clan-rank" && req.method === "GET") {
      await throttle(extrasBucket, env);
      return json(await clanRanks(tag(u.searchParams.get("tag") ?? ""), (path) => upstream(path, env, fetcher)));
    }
    if (u.pathname === "/api/leaderboard" && req.method === "GET") {
      await throttle(extrasBucket, env);
      const board = u.searchParams.get("board");
      if (!isBoard(board)) throw new APIError(400, "Choose players, clans or wars.");
      return json(await leaderboard(board, (path) => upstream(path, env, fetcher)));
    }
    if (u.pathname === "/api/rankings" && req.method === "GET") {
      await throttle(publicBucket, env);
      return json(await publicRankings(env, fetcher));
    }
    if (u.pathname === "/api/game" && req.method === "GET") {
      await throttle(extrasBucket, env);
      return json(await publicGame((path) => upstream(path, env, fetcher)));
    }
    if (u.pathname === "/api/form-usage" && req.method === "GET") {
      await throttle(publicBucket, env);
      const fresh = u.searchParams.get("fresh") === "1";
      return json(await publicFormUsage(env, fetcher, { fresh }));
    }
    if (u.pathname === "/api/resources") {
      if (req.method === "GET") {
        const id = u.searchParams.get("resource");
        if (!id) return json({ resources: API_RESOURCES });
        if (["player", "battles", "chests"].includes(id) && u.searchParams.has("tag")) {
          throw new APIError(400, URL_TAG_ERROR);
        }
        let path: string;
        try { path = resourcePath(id, u.searchParams); }
        catch(e) { throw new APIError(400,(e as Error).message); }
        await throttle(publicBucket, env);
        const value = await upstream(path, env, fetcher);
        return json({
          resource: id,
          data: value.value,
          fetchedAt: new Date(value.at).toISOString(),
        });
      }
      if (req.method === "POST") {
        const body = z
          .object({
            resource: z.string().optional(),
            tag: z.string().optional(),
            name: z.string().optional(),
            location: z.string().optional(),
            season: z.string().optional(),
            leaderboard: z.string().optional(),
            after: z.string().optional(),
            limit: z.union([z.string(), z.number()]).optional(),
          })
          .parse(await parseJsonObject(req));
        if (!body.resource) return json({ resources: API_RESOURCES });
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(body)) {
          if (k !== "resource" && v !== undefined && String(v).trim() !== "") {
            q.set(k, String(v));
          }
        }
        if (["player", "battles", "chests"].includes(body.resource) && !q.has("tag") && currentVault.activeTag) {
          q.set("tag", currentVault.activeTag);
        }
        let path: string;
        try { path = resourcePath(body.resource, q); }
        catch(e) { throw new APIError(400,(e as Error).message); }
        await throttle(publicBucket, env);
        const value = await upstream(path, env, fetcher);
        return json({
          resource: body.resource,
          data: value.value,
          fetchedAt: new Date(value.at).toISOString(),
        });
      }
    }
    if (u.pathname === "/api/deck-lab" && req.method === "POST") {
      await throttle(publicBucket, env);
      return liveDeckLab(req, env, publicBucket, fetcher);
    }
    if (!owner)
      throw new APIError(
        401,
        "Private history and deck tracking require an authenticated workspace.",
      );
    if (u.pathname === "/api/history") {
      if (u.searchParams.has("tag")) throw new APIError(400, URL_TAG_ERROR);
      if (req.method === "GET") {
        if (!currentVault.activeTag) {
          throw new APIError(400, "No active player tag stored. Store or activate a tag first.");
        }
        return json(await history(env.DB, owner, currentVault.activeTag));
      }
      if (req.method === "POST") {
        const body = z
          .object({
            action: z.enum(["read", "delete"]).optional(),
            tag: z.string().optional(),
          })
          .parse(await parseJsonObject(req));
        const resolved = body.tag ? tag(body.tag) : currentVault.activeTag;
        if (!resolved) {
          throw new APIError(400, "No active player tag stored. Provide tag in POST body or activate a tag.");
        }
        if (body.action === "delete") {
          if (env.DB)
            await env.DB.batch(
              ["ri_choices", "ri_battles", "ri_snapshots"].map((x) =>
                env
                  .DB!.prepare(`DELETE FROM ${x} WHERE owner=? AND tag=?`)
                  .bind(owner, resolved),
              ),
            );
          return json({ deleted: true });
        }
        return json(await history(env.DB, owner, resolved));
      }
      if (req.method === "DELETE") {
        if (!currentVault.activeTag) {
          throw new APIError(400, "No active player tag stored.");
        }
        if (env.DB)
          await env.DB.batch(
            ["ri_choices", "ri_battles", "ri_snapshots"].map((x) =>
              env
                .DB!.prepare(`DELETE FROM ${x} WHERE owner=? AND tag=?`)
                .bind(owner, currentVault.activeTag),
            ),
          );
        return json({ deleted: true });
      }
    }
    if (u.pathname === "/api/choices" && req.method === "POST") {
      await throttle(owner, env);
      if (!env.DB) throw new APIError(503, "Persistent storage is required.");
      const body = await req.text();
      if (body.length > 8192) throw new APIError(413, "Request too large.");
      const input = z
          .object({
            tag: z.string(),
            cards: z.array(z.number().int()).length(8),
            mode: z.enum(modes as [string, ...string[]]),
          })
          .parse(JSON.parse(body)),
        t = tag(input.tag),
        h = await history(env.DB, owner, t),
        s = h.snapshots[0];
      if (!s) throw new APIError(409, "Sync this account first.");
      const cs = input.cards.map((id) => s.cards.find((c) => c.id === id));
      if (
        cs.some((c) => !c) ||
        !legal(cs as NonNullable<(typeof cs)[0]>[]) ||
        cs.some((c) => c?.rarity === "champion")
      )
        throw new APIError(
          400,
          "Choose eight distinct owned non-Champion base cards.",
        );
      const choice = {
        id: crypto.randomUUID(),
        observed: new Date().toISOString(),
        cards: input.cards,
        mode: input.mode,
        score: evaluate(cs as NonNullable<(typeof cs)[0]>[], {
          ...defaults,
          mode: input.mode,
          cap: s.cap,
        }).score,
      };
      await env.DB.prepare(
        "INSERT INTO ri_choices(owner,tag,id,observed,payload) VALUES(?,?,?,?,?)",
      )
        .bind(owner, t, choice.id, choice.observed, JSON.stringify(choice))
        .run();
      return json(choice, 201);
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    return json(
      {
        error:
          e instanceof APIError
            ? e.message
            : e instanceof z.ZodError
              ? "Unexpected data schema. No fabricated replacement was used."
              : e instanceof SyntaxError
                ? "Invalid JSON."
                : e instanceof Error && e.message.includes("player tag")
                  ? e.message
                  : "Request failed; internal details were not exposed.",
      },
      e instanceof APIError
        ? e.status
        : e instanceof z.ZodError ||
            e instanceof SyntaxError ||
            (e instanceof Error && e.message.includes("player tag"))
          ? 400
          : 500,
    );
  }
}

