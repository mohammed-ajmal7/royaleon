import type { Battle, Snapshot } from "./model";

export type TrackedChoice = {
  id: string;
  observed: string;
  cards: number[];
  mode: string;
  score: number;
};
export type ProgressPoint = {
  fetchedAt: string;
  trophies: number | null;
  bestTrophies: number | null;
  kingLevel: number | null;
  ownedCards: number;
  totalCatalog: number;
  avgCardLevel: number | null;
  atCapCount: number;
  evoCount: number;
  heroCount: number;
  rankedLeague: number | null;
  rankedTrophies: number | null;
  rankedRank: number | null;
  totalWins: number | null;
  totalLosses: number | null;
  battleWinRate: number | null;
  battleSample: number;
};
export type PlayerHistory = {
  snapshots: Snapshot[];
  battles: Battle[];
  choices: TrackedChoice[];
  progress?: ProgressPoint[];
};
export const emptyHistory = (): PlayerHistory => ({
  snapshots: [],
  battles: [],
  choices: [],
  progress: [],
});
const storageKey = (playerTag: string) =>
  "ri-player-history-v1:" + playerTag.replace(/^#/, "").toUpperCase();

// Never put private app credentials or an entire API profile into local storage.
// Historical snapshots keep only the fields needed for the trophy trend.
function compact(s: Snapshot): Snapshot {
  return {
    ...s,
    cards: [],
    catalog: [],
    deck: [],
    towers: [],
    battles: [],
    chests: [],
    raw: null,
    warnings: [],
  };
}
function numField(obj: unknown, key: string): number | null {
  if (!obj || typeof obj !== "object") return null;
  const val = (obj as Record<string, unknown>)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

/** Extracts compact progression metrics without storing private/heavy snapshot payloads. */
export function extractProgressPoint(s: Snapshot): ProgressPoint {
  const owned = s.cards.filter((c) => !c.tower && c.owned);
  const leveled = owned.filter((c) => typeof c.level === "number" && Number.isFinite(c.level));
  const avgCardLevel = leveled.length
    ? leveled.reduce((sum, c) => sum + (c.level as number), 0) / leveled.length
    : null;
  const rawObj = s.raw && typeof s.raw === "object" ? (s.raw as Record<string, unknown>) : null;
  const pol = rawObj?.currentPathOfLegendSeasonResult;
  const decided = s.battles.filter((b) => b.outcome === "win" || b.outcome === "loss");
  const battleWins = decided.filter((b) => b.outcome === "win").length;

  return {
    fetchedAt: s.fetchedAt,
    trophies: s.trophies,
    bestTrophies: s.bestTrophies,
    kingLevel: s.kingLevel,
    ownedCards: owned.length,
    totalCatalog: s.catalog.filter((c) => !c.tower).length,
    avgCardLevel: avgCardLevel != null ? Number(avgCardLevel.toFixed(2)) : null,
    atCapCount: leveled.filter((c) => (c.level as number) >= s.cap).length,
    evoCount: owned.filter((c) => c.evo === true).length,
    heroCount: owned.filter((c) => c.hero === true).length,
    rankedLeague: numField(pol, "leagueNumber"),
    rankedTrophies: numField(pol, "trophies"),
    rankedRank: numField(pol, "rank"),
    totalWins: numField(rawObj, "wins"),
    totalLosses: numField(rawObj, "losses"),
    battleWinRate: decided.length ? Number(((battleWins / decided.length) * 100).toFixed(1)) : null,
    battleSample: decided.length,
  };
}

export function mergeHistory(
  first: PlayerHistory,
  second: PlayerHistory,
): PlayerHistory {
  const snapshots = new Map<string, Snapshot>();
  for (const s of [...first.snapshots, ...second.snapshots]) {
    if (s?.mode === "live" && typeof s.fetchedAt === "string")
      snapshots.set(s.fetchedAt, compact(s));
  }
  const battles = new Map<string, Battle>();
  for (const b of [...first.battles, ...second.battles]) {
    if (b && typeof b.id === "string" && typeof b.time === "string")
      battles.set(b.id, b);
  }
  const choices = new Map<string, TrackedChoice>();
  for (const c of [...first.choices, ...second.choices]) {
    if (c && typeof c.id === "string" && Array.isArray(c.cards))
      choices.set(c.id, c);
  }
  const progressMap = new Map<string, ProgressPoint>();
  for (const p of [...(first.progress ?? []), ...(second.progress ?? [])]) {
    if (p && typeof p.fetchedAt === "string")
      progressMap.set(p.fetchedAt, p);
  }
  return {
    snapshots: [...snapshots.values()]
      .sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt))
      .slice(0, 90),
    battles: [...battles.values()]
      .sort((a, b) => b.time.localeCompare(a.time))
      .slice(0, 200),
    choices: [...choices.values()]
      .sort((a, b) => b.observed.localeCompare(a.observed))
      .slice(0, 100),
    progress: [...progressMap.values()]
      .sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt))
      .slice(0, 90),
  };
}
export function withSnapshot(
  history: PlayerHistory,
  snapshot: Snapshot,
): PlayerHistory {
  return mergeHistory(history, {
    snapshots: snapshot.mode === "live" ? [snapshot] : [],
    battles: snapshot.mode === "live" ? snapshot.battles : [],
    choices: [],
    progress: snapshot.mode === "live" ? [extractProgressPoint(snapshot)] : [],
  });
}
export function readLocalHistory(playerTag: string): PlayerHistory {
  try {
    const raw = localStorage.getItem(storageKey(playerTag));
    if (!raw) return emptyHistory();
    const stored: unknown = JSON.parse(raw);
    if (!stored || typeof stored !== "object") return emptyHistory();
    const value = stored as Record<string, unknown>;
    if (value.version !== 1 ||
      value.tag !== playerTag.replace(/^#/, "").toUpperCase())
      return emptyHistory();
    const data = value.data as Partial<PlayerHistory> | undefined;
    return mergeHistory(emptyHistory(), {
      snapshots: Array.isArray(data?.snapshots) ? data.snapshots : [],
      battles: Array.isArray(data?.battles) ? data.battles : [],
      choices: Array.isArray(data?.choices) ? data.choices : [],
      progress: Array.isArray(data?.progress) ? data.progress : [],
    });
  } catch {
    return emptyHistory();
  }
}
export function writeLocalHistory(
  playerTag: string,
  history: PlayerHistory,
): boolean {
  const key = storageKey(playerTag);
  const tag = playerTag.replace(/^#/, "").toUpperCase();
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ version: 1, tag, data: mergeHistory(emptyHistory(), history) }),
    );
    return true;
  } catch {
    // Quota or private browsing: retry with fewer historical records.
    try {
      const small = {
        snapshots: history.snapshots.slice(0, 15),
        battles: history.battles.slice(0, 60),
        choices: history.choices.slice(0, 30),
      };
      localStorage.setItem(key, JSON.stringify({
        version: 1,
        tag,
        data: mergeHistory(emptyHistory(), small),
      }));
      return true;
    } catch {
      return false;
    }
  }
}
export function clearLocalHistory(playerTag: string): boolean {
  try {
    localStorage.removeItem(storageKey(playerTag));
    return true;
  } catch {
    return false;
  }
}
