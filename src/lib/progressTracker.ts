import { extractProgressPoint, type PlayerHistory, type ProgressPoint } from "./localHistory";
import type { Battle, Snapshot } from "./model";

export type RankedStatus = {
  currentLeague: number | null;
  currentRating: number | null;
  currentRank: number | null;
  bestLeague: number | null;
  bestRating: number | null;
  bestRank: number | null;
};

export type RarityProgress = {
  rarity: string;
  owned: number;
  total: number;
  avgLevel: number | null;
  atCap: number;
};

export type LevelBucket = {
  level: number;
  count: number;
};

export type WinRateBucket = {
  label: string;
  wins: number;
  losses: number;
  total: number;
  winRate: number;
};

export type PlayerProgressReport = {
  snapshotCount: number;
  trophySeries: { fetchedAt: string; trophies: number }[];
  trophyDelta: number | null;
  ranked: RankedStatus;
  rankedSeries: { fetchedAt: string; rating: number; league: number | null }[];
  rankedDelta: number | null;
  collection: {
    ownedCount: number;
    catalogCount: number;
    collectionPct: number;
    avgLevel: number | null;
    atCapCount: number;
    nearCapCount: number;
    evoCount: number;
    heroCount: number;
    ownedDelta: number | null;
    avgLevelDelta: number | null;
    atCapDelta: number | null;
    rarityBreakdown: RarityProgress[];
    levelDistribution: LevelBucket[];
  };
  lifetime: {
    wins: number | null;
    losses: number | null;
    threeCrownWins: number | null;
    lifetimeWinRate: number | null;
  };
  winRateHistory: WinRateBucket[];
  recentTrophyNet: number | null;
  recentTrophySample: number;
};

function num(source: unknown, key: string): number | null {
  if (!source || typeof source !== "object") return null;
  const val = (source as Record<string, unknown>)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

const RARITY_ORDER = ["Common", "Rare", "Epic", "Legendary", "Champion"];

/**
 * Builds trophy/ranked progression, collection & card level analytics, and
 * chronological win-rate history strictly from observed snapshots and battles.
 */
export function analyzePlayerProgress(
  player: Snapshot,
  history: PlayerHistory,
  battles: Battle[],
): PlayerProgressReport {
  const currentPoint = extractProgressPoint(player);
  const byTime = new Map<string, ProgressPoint>();

  for (const s of history.snapshots) {
    if (s.mode !== "live") continue;
    byTime.set(s.fetchedAt, {
      fetchedAt: s.fetchedAt,
      trophies: s.trophies,
      bestTrophies: s.bestTrophies,
      kingLevel: s.kingLevel,
      ownedCards: 0,
      totalCatalog: 0,
      avgCardLevel: null,
      atCapCount: 0,
      evoCount: 0,
      heroCount: 0,
      rankedLeague: null,
      rankedTrophies: null,
      rankedRank: null,
      totalWins: null,
      totalLosses: null,
      battleWinRate: null,
      battleSample: 0,
    });
  }
  for (const p of history.progress ?? []) {
    byTime.set(p.fetchedAt, p);
  }
  byTime.set(currentPoint.fetchedAt, currentPoint);

  const timeline = Array.from(byTime.values()).sort((a, b) =>
    a.fetchedAt.localeCompare(b.fetchedAt),
  );

  const trophySeries = timeline
    .filter((p): p is ProgressPoint & { trophies: number } => typeof p.trophies === "number")
    .map((p) => ({ fetchedAt: p.fetchedAt, trophies: p.trophies }));

  const trophyDelta =
    trophySeries.length >= 2
      ? trophySeries[trophySeries.length - 1].trophies - trophySeries[0].trophies
      : null;

  const rankedSeries = timeline
    .filter((p): p is ProgressPoint & { rankedTrophies: number } => typeof p.rankedTrophies === "number")
    .map((p) => ({
      fetchedAt: p.fetchedAt,
      rating: p.rankedTrophies,
      league: p.rankedLeague,
    }));

  const rankedDelta =
    rankedSeries.length >= 2
      ? rankedSeries[rankedSeries.length - 1].rating - rankedSeries[0].rating
      : null;

  const rawObj = player.raw && typeof player.raw === "object" ? (player.raw as Record<string, unknown>) : null;
  const currentPol = rawObj?.currentPathOfLegendSeasonResult;
  const bestPol = rawObj?.bestPathOfLegendSeasonResult;

  const ranked: RankedStatus = {
    currentLeague: num(currentPol, "leagueNumber"),
    currentRating: num(currentPol, "trophies"),
    currentRank: num(currentPol, "rank"),
    bestLeague: num(bestPol, "leagueNumber"),
    bestRating: num(bestPol, "trophies"),
    bestRank: num(bestPol, "rank"),
  };

  // Collection & card level breakdown from current live snapshot
  const nonTowerCatalog = player.catalog.filter((c) => !c.tower);
  const ownedCards = player.cards.filter((c) => !c.tower && c.owned);
  const leveledOwned = ownedCards.filter((c) => typeof c.level === "number" && Number.isFinite(c.level));
  const avgLevel = leveledOwned.length
    ? leveledOwned.reduce((s, c) => s + (c.level as number), 0) / leveledOwned.length
    : null;
  const atCapCount = leveledOwned.filter((c) => (c.level as number) >= player.cap).length;
  const nearCapCount = leveledOwned.filter((c) => (c.level as number) >= player.cap - 2).length;
  const evoCount = ownedCards.filter((c) => c.evo === true).length;
  const heroCount = ownedCards.filter((c) => c.hero === true).length;

  const collectionSnapshots = timeline.filter((p) => p.totalCatalog > 0);
  const earliestCollection = collectionSnapshots[0];
  const ownedDelta =
    collectionSnapshots.length >= 2 && earliestCollection
      ? ownedCards.length - earliestCollection.ownedCards
      : null;
  const avgLevelDelta =
    collectionSnapshots.length >= 2 &&
    earliestCollection?.avgCardLevel != null &&
    avgLevel != null
      ? Number((avgLevel - earliestCollection.avgCardLevel).toFixed(2))
      : null;
  const atCapDelta =
    collectionSnapshots.length >= 2 && earliestCollection
      ? atCapCount - earliestCollection.atCapCount
      : null;

  const rarityMap = new Map<string, { owned: number; total: number; lvlSum: number; lvlCount: number; atCap: number }>();
  for (const c of nonTowerCatalog) {
    const label = c.rarity
      ? c.rarity.charAt(0).toUpperCase() + c.rarity.slice(1).toLowerCase()
      : "Unknown";
    const entry = rarityMap.get(label) ?? { owned: 0, total: 0, lvlSum: 0, lvlCount: 0, atCap: 0 };
    entry.total += 1;
    if (c.owned) {
      entry.owned += 1;
      if (typeof c.level === "number" && Number.isFinite(c.level)) {
        entry.lvlSum += c.level;
        entry.lvlCount += 1;
        if (c.level >= player.cap) entry.atCap += 1;
      }
    }
    rarityMap.set(label, entry);
  }

  const rarityBreakdown: RarityProgress[] = Array.from(rarityMap.entries())
    .map(([rarity, r]) => ({
      rarity,
      owned: r.owned,
      total: r.total,
      avgLevel: r.lvlCount > 0 ? Number((r.lvlSum / r.lvlCount).toFixed(2)) : null,
      atCap: r.atCap,
    }))
    .sort((a, b) => {
      const ia = RARITY_ORDER.indexOf(a.rarity);
      const ib = RARITY_ORDER.indexOf(b.rarity);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.rarity.localeCompare(b.rarity);
    });

  const levelCounts = new Map<number, number>();
  for (const c of leveledOwned) {
    const lvl = c.level as number;
    levelCounts.set(lvl, (levelCounts.get(lvl) ?? 0) + 1);
  }
  const levelDistribution: LevelBucket[] = Array.from(levelCounts.entries())
    .map(([level, count]) => ({ level, count }))
    .sort((a, b) => b.level - a.level);

  const lifetimeWins = num(rawObj, "wins");
  const lifetimeLosses = num(rawObj, "losses");
  const lifetimeWinRate =
    lifetimeWins != null && lifetimeLosses != null && lifetimeWins + lifetimeLosses > 0
      ? Number(((lifetimeWins / (lifetimeWins + lifetimeLosses)) * 100).toFixed(1))
      : null;

  // Win-rate history in chronological windows of 5 decided matches (up to 8 windows = 40 matches).
  const chronologicalDecided = [...battles]
    .filter((b): b is Battle & { outcome: "win" | "loss" } => b.outcome === "win" || b.outcome === "loss")
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(-40);

  const winRateHistory: WinRateBucket[] = [];
  const bucketSize = chronologicalDecided.length >= 15 ? 5 : Math.max(1, Math.min(5, chronologicalDecided.length));
  if (chronologicalDecided.length > 0) {
    for (let i = 0; i < chronologicalDecided.length; i += bucketSize) {
      const slice = chronologicalDecided.slice(i, i + bucketSize);
      const wins = slice.filter((b) => b.outcome === "win").length;
      const losses = slice.length - wins;
      const start = i + 1;
      const end = i + slice.length;
      winRateHistory.push({
        label: start === end ? `#${start}` : `#${start}–${end}`,
        wins,
        losses,
        total: slice.length,
        winRate: Number(((wins / slice.length) * 100).toFixed(0)),
      });
    }
  }

  const trophyChanges = battles
    .map((b) => b.trophyChange)
    .filter((t): t is number => typeof t === "number" && Number.isFinite(t));

  return {
    snapshotCount: timeline.length,
    trophySeries,
    trophyDelta,
    ranked,
    rankedSeries,
    rankedDelta,
    collection: {
      ownedCount: ownedCards.length,
      catalogCount: nonTowerCatalog.length,
      collectionPct: nonTowerCatalog.length
        ? Math.round((ownedCards.length / nonTowerCatalog.length) * 100)
        : 0,
      avgLevel: avgLevel != null ? Number(avgLevel.toFixed(2)) : null,
      atCapCount,
      nearCapCount,
      evoCount,
      heroCount,
      ownedDelta,
      avgLevelDelta,
      atCapDelta,
      rarityBreakdown,
      levelDistribution,
    },
    lifetime: {
      wins: lifetimeWins,
      losses: lifetimeLosses,
      threeCrownWins: num(rawObj, "threeCrownWins"),
      lifetimeWinRate,
    },
    winRateHistory,
    recentTrophyNet: trophyChanges.length ? trophyChanges.reduce((a, b) => a + b, 0) : null,
    recentTrophySample: trophyChanges.length,
  };
}
