import { assessStrategy } from "./deckStrategy";
import { defaults, evaluate } from "./engine";
import type { MechanicsCatalog } from "./mechanics";
import type { Card, Snapshot } from "./model";
import { applySpecialSlotAssignments } from "./specialDeckSlots";

export type RankedSummary = {
  leagueNumber: number | null;
  trophies: number | null;
  rank: number | null;
};

export type PublicPlayerProfile = {
  tag: string;
  name: string;
  trophies: number | null;
  bestTrophies: number | null;
  kingLevel: number | null;
  arena: string;
  clan: string;
  cap: number;
  wins: number | null;
  losses: number | null;
  threeCrownWins: number | null;
  ranked: RankedSummary | null;
  bestRanked: RankedSummary | null;
  deck: Card[];
  cards: Card[];
  catalogCount: number;
};

export type CollectionComparisonSummary = {
  ownedCount: number;
  catalogCount: number;
  avgLevel: number | null;
  atCapCount: number;
  evoCount: number;
  heroCount: number;
};

export type DeckComparisonSummary = {
  cards: Card[];
  avgElixir: number | null;
  cycle: number | null;
  avgLevel: number | null;
  strategyScore: number | null;
};

export type CardLevelDiffRow = {
  id: number;
  name: string;
  rarity: string;
  levelA: number | null;
  levelB: number | null;
  delta: number | null;
  inSharedDeck: boolean;
};

export type PlayerComparisonReport = {
  playerA: PublicPlayerProfile;
  playerB: PublicPlayerProfile;
  collectionA: CollectionComparisonSummary;
  collectionB: CollectionComparisonSummary;
  deckA: DeckComparisonSummary;
  deckB: DeckComparisonSummary;
  sharedDeckCardNames: string[];
  trophiesDelta: number | null;
  bestTrophiesDelta: number | null;
  rankedRatingDelta: number | null;
  avgLevelDelta: number | null;
  ownedCardsDelta: number;
  cardDiffs: CardLevelDiffRow[];
};

function num(source: unknown, key: string): number | null {
  if (!source || typeof source !== "object") return null;
  const val = (source as Record<string, unknown>)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function readRanked(source: unknown): RankedSummary | null {
  if (!source || typeof source !== "object") return null;
  const leagueNumber = num(source, "leagueNumber");
  const trophies = num(source, "trophies");
  const rank = num(source, "rank");
  if (leagueNumber == null && trophies == null && rank == null) return null;
  return { leagueNumber, trophies, rank };
}

/** Converts a loaded live/demo Snapshot into a comparable PublicPlayerProfile. */
export function snapshotToPublicProfile(s: Snapshot): PublicPlayerProfile {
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
    wins: num(raw, "wins"),
    losses: num(raw, "losses"),
    threeCrownWins: num(raw, "threeCrownWins"),
    ranked: readRanked(raw?.currentPathOfLegendSeasonResult),
    bestRanked: readRanked(raw?.bestPathOfLegendSeasonResult),
    deck: applySpecialSlotAssignments(s.deck),
    cards: s.cards.filter((c) => !c.tower),
    catalogCount: s.catalog.filter((c) => !c.tower).length,
  };
}

function summarizeCollection(profile: PublicPlayerProfile): CollectionComparisonSummary {
  const owned = profile.cards.filter((c) => !c.tower && c.owned);
  const leveled = owned.filter((c) => typeof c.level === "number" && Number.isFinite(c.level));
  const avgLevel = leveled.length
    ? Number((leveled.reduce((sum, c) => sum + (c.level as number), 0) / leveled.length).toFixed(2))
    : null;
  return {
    ownedCount: owned.length,
    catalogCount: profile.catalogCount || owned.length,
    avgLevel,
    atCapCount: leveled.filter((c) => (c.level as number) >= profile.cap).length,
    evoCount: owned.filter((c) => c.evo === true).length,
    heroCount: owned.filter((c) => c.hero === true).length,
  };
}

function summarizeDeck(profile: PublicPlayerProfile, mechanics: MechanicsCatalog | null): DeckComparisonSummary {
  const cards = applySpecialSlotAssignments(profile.deck);
  if (!cards.length) {
    return { cards: [], avgElixir: null, cycle: null, avgLevel: null, strategyScore: null };
  }
  const ev = evaluate(cards, { ...defaults, cap: profile.cap }, mechanics);
  const leveled = cards.filter((c) => typeof c.level === "number" && Number.isFinite(c.level));
  const avgLevel = leveled.length
    ? Number((leveled.reduce((s, c) => s + (c.level as number), 0) / leveled.length).toFixed(2))
    : null;
  const strategyScore = cards.length === 8 ? assessStrategy(cards, mechanics).score : null;
  return {
    cards,
    avgElixir: ev.avg != null ? Number(ev.avg.toFixed(2)) : null,
    cycle: ev.cycle,
    avgLevel,
    strategyScore,
  };
}

/**
 * Compares two public Clash Royale players across trophies, ranked position,
 * active decks, collection size, and card-by-card level gaps.
 */
export function comparePublicPlayers(
  playerA: PublicPlayerProfile,
  playerB: PublicPlayerProfile,
  mechanics: MechanicsCatalog | null = null,
): PlayerComparisonReport {
  const collectionA = summarizeCollection(playerA);
  const collectionB = summarizeCollection(playerB);
  const deckA = summarizeDeck(playerA, mechanics);
  const deckB = summarizeDeck(playerB, mechanics);

  const deckAIds = new Set(deckA.cards.map((c) => c.id));
  const deckBIds = new Set(deckB.cards.map((c) => c.id));
  const sharedDeckCardNames = deckA.cards
    .filter((c) => deckBIds.has(c.id))
    .map((c) => c.name);

  const mapA = new Map(playerA.cards.filter((c) => !c.tower && c.owned).map((c) => [c.id, c]));
  const mapB = new Map(playerB.cards.filter((c) => !c.tower && c.owned).map((c) => [c.id, c]));
  const allIds = Array.from(new Set([...mapA.keys(), ...mapB.keys()]));

  const cardDiffs: CardLevelDiffRow[] = allIds
    .map((id) => {
      const a = mapA.get(id);
      const b = mapB.get(id);
      const ref = a ?? b!;
      const levelA = a?.level ?? null;
      const levelB = b?.level ?? null;
      const delta = levelA != null && levelB != null ? levelA - levelB : null;
      return {
        id,
        name: ref.name,
        rarity: ref.rarity,
        levelA,
        levelB,
        delta,
        inSharedDeck: deckAIds.has(id) || deckBIds.has(id),
      };
    })
    .sort(
      (a, b) =>
        Math.abs(b.delta ?? -1) - Math.abs(a.delta ?? -1) ||
        Math.max(b.levelA ?? 0, b.levelB ?? 0) - Math.max(a.levelA ?? 0, a.levelB ?? 0) ||
        a.name.localeCompare(b.name),
    );

  return {
    playerA,
    playerB,
    collectionA,
    collectionB,
    deckA,
    deckB,
    sharedDeckCardNames,
    trophiesDelta:
      playerA.trophies != null && playerB.trophies != null
        ? playerA.trophies - playerB.trophies
        : null,
    bestTrophiesDelta:
      playerA.bestTrophies != null && playerB.bestTrophies != null
        ? playerA.bestTrophies - playerB.bestTrophies
        : null,
    rankedRatingDelta:
      playerA.ranked?.trophies != null && playerB.ranked?.trophies != null
        ? playerA.ranked.trophies - playerB.ranked.trophies
        : null,
    avgLevelDelta:
      collectionA.avgLevel != null && collectionB.avgLevel != null
        ? Number((collectionA.avgLevel - collectionB.avgLevel).toFixed(2))
        : null,
    ownedCardsDelta: collectionA.ownedCount - collectionB.ownedCount,
    cardDiffs,
  };
}
