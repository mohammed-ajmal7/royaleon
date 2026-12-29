import type { Card } from "./model";
import { withEffectiveBoostLevels } from "./cardBoost";
import { key } from "./engine";
import { resolveMechanics, type MechanicsCatalog } from "./mechanics";
import {
  evaluateDeckCombos,
  getPairComboDetail,
  pairComboWeight,
  topComboPartnersFor,
  type ComboCategory,
  type DeckComboSummary,
} from "./deckComboEngine";
import {
  applySpecialSlotAssignments,
  assignSpecialSlots,
  type SpecialSlotAssignment,
} from "./specialDeckSlots";

export type SyncPoolFilter = "all" | "unlocked";

export const MOST_SYNCING_MAX_DECKS = 50;
export const MOST_SYNCING_PAGE_SIZE = 5;

export const MOST_SYNCING_ELIXIR_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "Any elixir" },
  { value: 2.8, label: "≤ 2.8" },
  { value: 3.1, label: "≤ 3.1" },
  { value: 3.4, label: "≤ 3.4" },
  { value: 3.8, label: "≤ 3.8" },
  { value: 4.2, label: "≤ 4.2" },
];

export type SyncedPairLink = {
  cardA: string;
  cardB: string;
  weight: number;
  category: ComboCategory;
  reason: string;
};

export type CardSyncContribution = {
  cardId: number;
  cardName: string;
  linksCount: number;
  strongLinksCount: number;
  syncScore: number;
  partners: string[];
};

export type MostSyncingDeckCandidate = {
  rank: number;
  cards: Card[];
  title: string;
  syncScore: number;
  pairDensityScore: number;
  activePairsCount: number;
  totalPossiblePairs: 28;
  strongLinksCount: number;
  minTeammateLinks: number;
  avgElixir: number | null;
  fourCardCycle: number | null;
  ownedCount: number;
  lockedCount: number;
  combos: DeckComboSummary;
  topPairs: SyncedPairLink[];
  cardLinks: Record<number, CardSyncContribution>;
  specialSlots: SpecialSlotAssignment[];
  summary: string;
};

export type MostSyncingDeckResult = {
  filter: SyncPoolFilter;
  maxAvgElixir: number | null;
  decks: MostSyncingDeckCandidate[];
  eligibleCardCount: number;
  unlockedCardCount: number;
  lockedIncludedCount: number;
  evaluatedCount: number;
  issues: string[];
};

const clamp = (value: number) => Math.max(0, Math.min(100, value));
const round1 = (value: number) => Math.round(value * 10) / 10;
const hasRole = (card: Card, roleName: string) => card.roles.includes(roleName);
const isChampion = (card: Card) => card.rarity.toLowerCase() === "champion";

/**
 * Curated top-player combinational 8-card sync templates covering every major
 * Clash Royale archetype family (used as high-sync seeds against the active pool).
 */
const PRO_SYNC_TEMPLATES: { title: string; cards: string[] }[] = [
  {
    title: "Hog 2.6 Classic Cycle",
    cards: ["Hog Rider", "Musketeer", "Ice Golem", "Cannon", "Fireball", "The Log", "Skeletons", "Ice Spirit"],
  },
  {
    title: "Hog EQ Mighty Miner",
    cards: ["Hog Rider", "Mighty Miner", "Firecracker", "Earthquake", "The Log", "Tesla", "Skeletons", "Ice Spirit"],
  },
  {
    title: "Hog EQ Knight Cycle",
    cards: ["Hog Rider", "Knight", "Firecracker", "Earthquake", "The Log", "Cannon", "Skeletons", "Ice Spirit"],
  },
  {
    title: "Hog Valkyrie ExeNado",
    cards: ["Hog Rider", "Executioner", "Valkyrie", "Tornado", "Rocket", "The Log", "Ice Spirit", "Goblins"],
  },
  {
    title: "Hog Bomb Tower EQ",
    cards: ["Hog Rider", "Mighty Miner", "Firecracker", "Bomb Tower", "Earthquake", "The Log", "Skeletons", "Electro Spirit"],
  },
  {
    title: "Classic Log Bait",
    cards: ["Goblin Barrel", "Princess", "Knight", "Goblin Gang", "Inferno Tower", "Rocket", "The Log", "Ice Spirit"],
  },
  {
    title: "Log Bait Mighty Miner",
    cards: ["Goblin Barrel", "Princess", "Dart Goblin", "Goblin Gang", "Mighty Miner", "Cannon", "The Log", "Ice Spirit"],
  },
  {
    title: "Valkyrie Log Bait Control",
    cards: ["Goblin Barrel", "Princess", "Valkyrie", "Goblin Gang", "Inferno Tower", "Rocket", "The Log", "Electro Spirit"],
  },
  {
    title: "Hyper Bait Wall Breakers",
    cards: ["Goblin Barrel", "Princess", "Dart Goblin", "Wall Breakers", "Goblin Gang", "Knight", "The Log", "Ice Spirit"],
  },
  {
    title: "Rascals Prince Log Bait",
    cards: ["Goblin Barrel", "Princess", "Rascals", "Goblin Gang", "Rocket", "The Log", "Dart Goblin", "Skeletons"],
  },
  {
    title: "Golem Night Witch Beatdown",
    cards: ["Golem", "Night Witch", "Baby Dragon", "Lumberjack", "Tornado", "Lightning", "Barbarian Barrel", "Bomber"],
  },
  {
    title: "Golem Electro Dragon Pump",
    cards: ["Golem", "Night Witch", "Electro Dragon", "Baby Dragon", "Elixir Collector", "Tornado", "Lightning", "Barbarian Barrel"],
  },
  {
    title: "LavaLoon Guards Arrows",
    cards: ["Lava Hound", "Balloon", "Flying Machine", "Inferno Dragon", "Skeleton Dragons", "Guards", "Tombstone", "Arrows"],
  },
  {
    title: "LavaLoon Classic Zap",
    cards: ["Lava Hound", "Balloon", "Mega Minion", "Baby Dragon", "Guards", "Tombstone", "Fireball", "Zap"],
  },
  {
    title: "LavaLoon Phoenix Barbarians",
    cards: ["Lava Hound", "Balloon", "Phoenix", "Inferno Dragon", "Skeleton Dragons", "Barbarians", "Tombstone", "Arrows"],
  },
  {
    title: "Splashyard Tornado Control",
    cards: ["Graveyard", "Knight", "Baby Dragon", "Ice Wizard", "Tornado", "Poison", "Tombstone", "Barbarian Barrel"],
  },
  {
    title: "Bowler Freeze Graveyard",
    cards: ["Graveyard", "Bowler", "Baby Dragon", "Ice Wizard", "Tornado", "Freeze", "Inferno Dragon", "Barbarian Barrel"],
  },
  {
    title: "Giant Graveyard Beatdown",
    cards: ["Giant", "Graveyard", "Night Witch", "Musketeer", "Bats", "Snowball", "Arrows", "Skeleton Army"],
  },
  {
    title: "Giant Graveyard Bowler",
    cards: ["Giant", "Graveyard", "Bowler", "Mega Minion", "Baby Dragon", "Arrows", "Giant Snowball", "Guards"],
  },
  {
    title: "Giant Double Prince",
    cards: ["Giant", "Prince", "Dark Prince", "Mega Minion", "Electro Wizard", "Fireball", "Zap", "Miner"],
  },
  {
    title: "Giant Sparky Zap Bait",
    cards: ["Giant", "Sparky", "Dark Prince", "Mega Minion", "Bats", "Minion Horde", "Zap", "Arrows"],
  },
  {
    title: "Goblin Giant Sparky Rage",
    cards: ["Goblin Giant", "Sparky", "Dark Prince", "Mini P.E.K.K.A", "Mother Witch", "Phoenix", "Rage", "Arrows"],
  },
  {
    title: "Electro Giant Nado Lightning",
    cards: ["Electro Giant", "Golden Knight", "Dark Prince", "Bomber", "Tornado", "Lightning", "Barbarian Barrel", "Cannon"],
  },
  {
    title: "Elixir Golem Healer E-Drag",
    cards: ["Elixir Golem", "Battle Healer", "Electro Dragon", "Night Witch", "Phoenix", "Tornado", "Rage", "Arrows"],
  },
  {
    title: "PEKKA Bridge Spam Magic Archer",
    cards: ["P.E.K.K.A", "Battle Ram", "Bandit", "Royal Ghost", "Electro Wizard", "Magic Archer", "Poison", "Zap"],
  },
  {
    title: "PEKKA Ram Rider Lightning",
    cards: ["P.E.K.K.A", "Ram Rider", "Bandit", "Royal Ghost", "Electro Wizard", "Mother Witch", "Lightning", "Barbarian Barrel"],
  },
  {
    title: "Royal Giant Fisherman Hunter",
    cards: ["Royal Giant", "Fisherman", "Hunter", "Mother Witch", "Royal Ghost", "Electro Spirit", "Lightning", "The Log"],
  },
  {
    title: "Royal Giant Monk Phoenix",
    cards: ["Royal Giant", "Monk", "Fisherman", "Phoenix", "Hunter", "Electro Spirit", "Lightning", "Barbarian Barrel"],
  },
  {
    title: "Royal Hogs AQ EQ Delivery",
    cards: ["Royal Hogs", "Archer Queen", "Earthquake", "Royal Delivery", "The Log", "Cannon", "Skeletons", "Ice Spirit"],
  },
  {
    title: "Royal Hogs Fireball Bait",
    cards: ["Royal Hogs", "Flying Machine", "Zappies", "Mother Witch", "Goblin Cage", "Royal Recruits", "Arrows", "Barbarian Barrel"],
  },
  {
    title: "X-Bow 3.0 Siege",
    cards: ["X-Bow", "Tesla", "Knight", "Archers", "Fireball", "The Log", "Skeletons", "Electro Spirit"],
  },
  {
    title: "IceBow Rocket Tornado",
    cards: ["X-Bow", "Tesla", "Knight", "Ice Wizard", "Tornado", "Rocket", "The Log", "Skeletons"],
  },
  {
    title: "Mortar Skeleton King Bait",
    cards: ["Mortar", "Skeleton King", "Goblin Gang", "Dart Goblin", "Spear Goblins", "Cannon Cart", "Miner", "Arrows"],
  },
  {
    title: "Mortar Miner Poison Control",
    cards: ["Mortar", "Miner", "Valkyrie", "Musketeer", "Poison", "The Log", "Skeletons", "Ice Spirit"],
  },
  {
    title: "Miner Wall Breakers Marcher",
    cards: ["Miner", "Wall Breakers", "Magic Archer", "Valkyrie", "Tornado", "Bomb Tower", "The Log", "Spear Goblins"],
  },
  {
    title: "Miner Poison Control",
    cards: ["Miner", "Poison", "Knight", "Bomb Tower", "Bats", "Little Prince", "The Log", "Wall Breakers"],
  },
  {
    title: "Miner Loon 2.9 Cycle",
    cards: ["Balloon", "Miner", "Musketeer", "Ice Golem", "Bomb Tower", "Giant Snowball", "Barbarian Barrel", "Skeletons"],
  },
  {
    title: "LumberLoon Freeze Bowler",
    cards: ["Balloon", "Lumberjack", "Bowler", "Inferno Dragon", "Electro Dragon", "Tornado", "Freeze", "Barbarian Barrel"],
  },
  {
    title: "Goblin Drill Poison Cycle",
    cards: ["Goblin Drill", "Poison", "Valkyrie", "Bomber", "Tesla", "The Log", "Skeletons", "Ice Spirit"],
  },
  {
    title: "Mighty Miner Drill Cycle",
    cards: ["Goblin Drill", "Mighty Miner", "Firecracker", "Bomb Tower", "Poison", "The Log", "Wall Breakers", "Skeletons"],
  },
  {
    title: "Mega Knight Zap Bait",
    cards: ["Mega Knight", "Skeleton Barrel", "Miner", "Inferno Dragon", "Bats", "Goblin Gang", "Spear Goblins", "Zap"],
  },
  {
    title: "Mega Knight Prince Wall Breakers",
    cards: ["Mega Knight", "Prince", "Wall Breakers", "Miner", "Archer Queen", "Goblin Gang", "Arrows", "Zap"],
  },
  {
    title: "Three Musketeers Pump Split",
    cards: ["Three Musketeers", "Elixir Collector", "Battle Ram", "Royal Ghost", "Bandit", "Ice Golem", "Heal Spirit", "Barbarian Barrel"],
  },
  {
    title: "Skeleton Barrel MK Bait",
    cards: ["Skeleton Barrel", "Goblin Barrel", "Mega Knight", "Princess", "Dart Goblin", "Goblin Gang", "The Log", "Arrows"],
  },
  {
    title: "Giant Skeleton Clone Bomb",
    cards: ["Giant Skeleton", "Skeleton Barrel", "Tornado", "Clone", "Night Witch", "Bats", "Mother Witch", "Arrows"],
  },
  {
    title: "Rune Giant Hunter Burst",
    cards: ["Rune Giant", "Hunter", "Dart Goblin", "Lumberjack", "Phoenix", "Bats", "Arrows", "Zap"],
  },
  {
    title: "Goblinstein Graveyard Control",
    cards: ["Graveyard", "Goblinstein", "Knight", "Baby Dragon", "Poison", "Tornado", "Tombstone", "Barbarian Barrel"],
  },
  {
    title: "Goblinstein Hog EQ Cycle",
    cards: ["Hog Rider", "Goblinstein", "Firecracker", "Cannon", "Earthquake", "The Log", "Skeletons", "Ice Spirit"],
  },
  {
    title: "Phoenix Royal Giant Lightning",
    cards: ["Royal Giant", "Phoenix", "Fisherman", "Hunter", "Electro Spirit", "Royal Ghost", "Lightning", "Barbarian Barrel"],
  },
  {
    title: "Ram Rider Boss Bandit Bridge",
    cards: ["Ram Rider", "Boss Bandit", "Bandit", "Royal Ghost", "Electro Wizard", "Magic Archer", "Lightning", "Barbarian Barrel"],
  },
  {
    title: "Spirit Empress Lava Skies",
    cards: ["Lava Hound", "Balloon", "Spirit Empress", "Inferno Dragon", "Skeleton Dragons", "Guards", "Tombstone", "Arrows"],
  },
];

function isLegalTeam(cards: Card[]): boolean {
  if (cards.length !== 8) return false;
  if (new Set(cards.map((c) => c.id)).size !== 8) return false;
  if (cards.some((c) => c.tower || c.elixir === null || !Number.isFinite(c.elixir))) return false;
  if (cards.filter(isChampion).length > 2) return false;
  return true;
}

/**
 * Resolves candidate pool strictly respecting the All vs Unlocked-Only filter.
 * - "unlocked": only owned non-tower cards and unlocked special forms.
 * - "all": all non-tower cards in the catalog (locked + unlocked), enabling
 *   evolutions/heroes on capable cards for combinational planning while keeping
 *   `owned` truthful so UI displays Locked indicators accurately.
 */
export function resolveSyncCardPool(
  cards: Card[],
  catalog: Card[],
  filter: SyncPoolFilter,
): Card[] {
  const boostedOwned = withEffectiveBoostLevels(cards);
  const ownedById = new Map<number, Card>(
    boostedOwned.filter((c) => !c.tower).map((c) => [c.id, c]),
  );

  if (filter === "unlocked") {
    return [...ownedById.values()]
      .filter((c) => c.owned && c.elixir !== null && Number.isFinite(c.elixir))
      .map((c) => ({ ...c }));
  }

  const boostedCatalog = withEffectiveBoostLevels(catalog);
  const merged = new Map<number, Card>();
  for (const c of boostedCatalog) {
    if (c.tower || c.elixir === null || !Number.isFinite(c.elixir)) continue;
    const ownedEntry = ownedById.get(c.id);
    const base = ownedEntry ?? c;
    const evoCapable = base.evo === true || base.hasEvolution === true || Boolean(base.evolutionImage);
    const heroCapable = base.hero === true || base.hasHero === true || Boolean(base.heroImage);
    merged.set(base.id, {
      ...base,
      owned: Boolean(ownedEntry?.owned ?? base.owned),
      level: base.level ?? 11,
      evo: evoCapable ? true : base.evo,
      hero: heroCapable ? true : base.hero,
    });
  }
  for (const [id, ownedCard] of ownedById) {
    if (!merged.has(id) && ownedCard.elixir !== null && Number.isFinite(ownedCard.elixir)) {
      const evoCapable =
        ownedCard.evo === true || ownedCard.hasEvolution === true || Boolean(ownedCard.evolutionImage);
      const heroCapable =
        ownedCard.hero === true || ownedCard.hasHero === true || Boolean(ownedCard.heroImage);
      merged.set(id, {
        ...ownedCard,
        evo: evoCapable ? true : ownedCard.evo,
        hero: heroCapable ? true : ownedCard.hero,
      });
    }
  }
  return [...merged.values()];
}

function deckMetrics(
  rawCards: Card[],
  mechanics: MechanicsCatalog | null,
): Omit<MostSyncingDeckCandidate, "rank"> {
  const arranged = applySpecialSlotAssignments(rawCards);
  const specialSlots = assignSpecialSlots(arranged);
  const combos = evaluateDeckCombos(arranged, mechanics, "balanced");

  const cardLinks: Record<number, CardSyncContribution> = {};
  for (const c of arranged) {
    cardLinks[c.id] = {
      cardId: c.id,
      cardName: c.name,
      linksCount: 0,
      strongLinksCount: 0,
      syncScore: 0,
      partners: [],
    };
  }

  const pairDetails: SyncedPairLink[] = [];
  let activePairsCount = 0;
  let strongLinksCount = 0;
  let totalPosWeight = 0;
  let negPenalty = 0;

  for (let i = 0; i < arranged.length; i++) {
    for (let j = i + 1; j < arranged.length; j++) {
      const a = arranged[i];
      const b = arranged[j];
      const w = pairComboWeight(a, b);
      if (w > 0) {
        activePairsCount++;
        totalPosWeight += w;
        if (w >= 6) strongLinksCount++;
        cardLinks[a.id].linksCount += 1;
        cardLinks[b.id].linksCount += 1;
        cardLinks[a.id].syncScore += w;
        cardLinks[b.id].syncScore += w;
        if (w >= 6) {
          cardLinks[a.id].strongLinksCount += 1;
          cardLinks[b.id].strongLinksCount += 1;
        }
        cardLinks[a.id].partners.push(b.name);
        cardLinks[b.id].partners.push(a.name);

        const detail = getPairComboDetail(a, b);
        if (detail && detail.weight >= 3) {
          pairDetails.push({
            cardA: a.name,
            cardB: b.name,
            weight: round1(detail.weight),
            category: detail.category,
            reason: detail.reason,
          });
        }
      } else if (w < 0) {
        negPenalty += Math.abs(w);
      }
    }
  }

  pairDetails.sort((x, y) => y.weight - x.weight || x.cardA.localeCompare(y.cardA));

  const counts = Object.values(cardLinks).map((entry) => entry.linksCount);
  const minTeammateLinks = counts.length ? Math.min(...counts) : 0;
  const isolatedCount = counts.filter((cnt) => cnt === 0).length;

  // Mutual kit cohesion: an 8-card team works together completely when it has
  // a Win Condition, >=2 Anti-Air defenders, Tank/Ground answers, Dual-Spell balance & clean rotation.
  const winCount = arranged.filter((c) => hasRole(c, "Win condition")).length;
  const airDefenders = arranged.filter((c) => {
    const m = resolveMechanics(c, mechanics);
    return hasRole(c, "Air defense") && !hasRole(c, "Spell") && m?.targetsAir !== false && m?.buildingsOnly !== true;
  }).length;
  const tankStoppers = arranged.filter(
    (c) => hasRole(c, "Tank killer") || hasRole(c, "Building"),
  ).length;
  const smallSpells = arranged.filter((c) => hasRole(c, "Small spell")).length;
  const heavySpells = arranged.filter((c) => hasRole(c, "Heavy spell")).length;
  const avgElixir = arranged.every((c) => c.elixir != null)
    ? arranged.reduce((s, c) => s + (c.elixir ?? 0), 0) / 8
    : null;
  const fourCardCycle = arranged.every((c) => c.elixir != null)
    ? [...arranged]
        .map((c) => c.elixir ?? 0)
        .sort((a, b) => a - b)
        .slice(0, 4)
        .reduce((s, v) => s + v, 0)
    : null;

  const kitChecks = [
    winCount === 1 ? 100 : winCount === 2 ? 78 : 22,
    airDefenders >= 2 ? 100 : airDefenders === 1 ? 65 : 18,
    tankStoppers >= 1 ? 100 : 35,
    smallSpells >= 1 && heavySpells >= 1 ? 100 : smallSpells + heavySpells >= 1 ? 68 : 20,
    avgElixir != null
      ? clamp(100 - Math.max(0, avgElixir - 4.4) * 24 - Math.max(0, 2.3 - avgElixir) * 20)
      : 60,
  ];
  const kitCohesion = kitChecks.reduce((s, v) => s + v, 0) / kitChecks.length;

  const pairDensityScore = round1(
    clamp(
      18 +
        (activePairsCount / 28) * 34 +
        Math.min(34, totalPosWeight * 0.42) +
        Math.min(18, strongLinksCount * 2.1) +
        Math.min(8, minTeammateLinks * 2.2) -
        isolatedCount * 11 -
        negPenalty * 1.4,
    ),
  );

  // Reward filling Evolution, Hero, and Evo/Hero slots when teammates actively sync with them
  const specialSlotSynergy = Math.min(
    6,
    specialSlots.reduce((acc, slot) => {
      const links = cardLinks[slot.cardId]?.linksCount ?? 0;
      return acc + (links >= 2 ? 2 : links >= 1 ? 1.2 : 0.6);
    }, 0),
  );

  const conflictTax = combos.conflicts.length * 7;
  const syncScore = round1(
    clamp(
      pairDensityScore * 0.5 +
        combos.comboScore * 0.34 +
        kitCohesion * 0.14 +
        specialSlotSynergy -
        conflictTax,
    ),
  );

  const ownedCount = arranged.filter((c) => c.owned).length;
  const lockedCount = 8 - ownedCount;
  const primaryWin =
    arranged.find((c) => hasRole(c, "Win condition"))?.name ?? arranged[0]?.name ?? "Custom";
  const topPair = pairDetails[0];
  const title = topPair
    ? `${topPair.cardA} + ${topPair.cardB}`
    : `${primaryWin} Sync Team`;

  const topSummaryLinks = pairDetails
    .slice(0, 3)
    .map((p) => `${p.cardA} + ${p.cardB}`)
    .join(", ");
  const summary = topSummaryLinks
    ? `${activePairsCount}/28 synced card pairs · Core chemistry: ${topSummaryLinks}.`
    : `${activePairsCount}/28 synced card pairs across balanced offense, defense, and spells.`;

  return {
    cards: arranged,
    title,
    syncScore,
    pairDensityScore,
    activePairsCount,
    totalPossiblePairs: 28,
    strongLinksCount,
    minTeammateLinks,
    avgElixir: avgElixir != null ? Number(avgElixir.toFixed(2)) : null,
    fourCardCycle,
    ownedCount,
    lockedCount,
    combos,
    topPairs: pairDetails.slice(0, 8),
    cardLinks,
    specialSlots,
    summary,
  };
}

/**
 * Generates up to 50 highest-syncing 8-card combinations from the active card
 * pool (`"all"` includes locked+unlocked cards with Evos/Heroes; `"unlocked"`
 * restricts strictly to the player's owned cards & unlocked forms).
 */
export function generateMostSyncingDecks(
  cards: Card[],
  catalog: Card[],
  filter: SyncPoolFilter = "all",
  mechanics: MechanicsCatalog | null = null,
  targetCount: number = MOST_SYNCING_MAX_DECKS,
  maxAvgElixir: number | null = null,
): MostSyncingDeckResult {
  const normalizedCap =
    maxAvgElixir != null && Number.isFinite(maxAvgElixir) && maxAvgElixir > 0
      ? Number(maxAvgElixir.toFixed(2))
      : null;
  const pool = resolveSyncCardPool(cards, catalog, filter);
  const unlockedCardCount = cards.filter((c) => c.owned && !c.tower).length;
  const lockedIncludedCount = pool.filter((c) => !c.owned).length;
  const issues: string[] = [];

  if (pool.length < 8) {
    issues.push(
      filter === "unlocked"
        ? `Only ${pool.length} unlocked cards are available — unlock more cards or switch to "All cards" to explore full combinational sync decks.`
        : `Only ${pool.length} cards available in the loaded catalog (need at least 8).`,
    );
    return {
      filter,
      maxAvgElixir: normalizedCap,
      decks: [],
      eligibleCardCount: pool.length,
      unlockedCardCount,
      lockedIncludedCount,
      evaluatedCount: 0,
      issues,
    };
  }

  const n = pool.length;
  const idxById = new Map<number, number>(pool.map((c, idx) => [c.id, idx]));
  const byName = new Map<string, Card>(pool.map((c) => [c.name, c]));

  // Precompute symmetric pair-weight matrix for O(1) clique expansion
  const W: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const w = pairComboWeight(pool[i], pool[j]);
      W[i][j] = w;
      W[j][i] = w;
    }
  }

  const seenRawKeys = new Set<string>();
  const rawDecks: Card[][] = [];

  function registerDeck(candidate: Card[]): boolean {
    if (!isLegalTeam(candidate)) return false;
    const k = key(candidate);
    if (seenRawKeys.has(k)) return false;
    seenRawKeys.add(k);
    rawDecks.push(candidate);
    return true;
  }

  function fastMarginalGain(
    candIdx: number,
    team: number[],
    elixirTarget: number | null = normalizedCap,
  ): number {
    const c = pool[candIdx];
    let pairSum = 0;
    let positiveLinks = 0;
    let champCount = isChampion(c) ? 1 : 0;
    let winCount = hasRole(c, "Win condition") ? 1 : 0;
    let airCount = hasRole(c, "Air defense") && !hasRole(c, "Spell") && !hasRole(c, "Cycle") ? 1 : 0;
    let smallSpells = hasRole(c, "Small spell") ? 1 : 0;
    let heavySpells = hasRole(c, "Heavy spell") ? 1 : 0;
    let tankStoppers = hasRole(c, "Tank killer") || hasRole(c, "Building") ? 1 : 0;
    let elixirSum = c.elixir ?? 0;

    for (const sIdx of team) {
      const s = pool[sIdx];
      const w = W[candIdx][sIdx];
      pairSum += w;
      if (w > 0) positiveLinks++;
      if (isChampion(s)) champCount++;
      if (hasRole(s, "Win condition")) winCount++;
      if (hasRole(s, "Air defense") && !hasRole(s, "Spell") && !hasRole(s, "Cycle")) airCount++;
      if (hasRole(s, "Small spell")) smallSpells++;
      if (hasRole(s, "Heavy spell")) heavySpells++;
      if (hasRole(s, "Tank killer") || hasRole(s, "Building")) tankStoppers++;
      elixirSum += s.elixir ?? 0;
    }

    if (champCount > 2) return -9999;

    let bonus = positiveLinks * 1.8;
    // Reward missing kit coverage while penalizing redundant clutter
    if (hasRole(c, "Win condition")) {
      bonus += winCount === 1 ? 8 : winCount === 2 ? -2.5 : -14;
    }
    if (hasRole(c, "Air defense") && !hasRole(c, "Spell") && !hasRole(c, "Cycle")) {
      bonus += airCount <= 2 ? 5.5 : 0.8;
    }
    if (hasRole(c, "Small spell")) {
      bonus += smallSpells === 1 ? 5 : smallSpells === 2 ? -1 : -8;
    }
    if (hasRole(c, "Heavy spell")) {
      bonus += heavySpells === 1 ? 4.8 : -7.5;
    }
    if (hasRole(c, "Tank killer") || hasRole(c, "Building")) {
      bonus += tankStoppers <= 2 ? 3.5 : 0;
    }
    if (c.evo === true) bonus += 1.6;
    if (c.hero === true) bonus += 1.4;

    const projAvg = elixirSum / (team.length + 1);
    if (elixirTarget != null) {
      if (projAvg > elixirTarget) {
        bonus -= (projAvg - elixirTarget) * 28;
      } else if (c.elixir != null && c.elixir <= 2 && elixirTarget <= 3.4) {
        bonus += 2.6;
      }
    } else if (projAvg > 4.6) {
      bonus -= (projAvg - 4.6) * 6;
    }
    if (team.length === 7 && winCount === 0) bonus -= 18;
    if (team.length === 7 && airCount < 2) bonus -= 8;

    return pairSum * 1.25 + bonus;
  }

  function completeCliqueFromSeed(
    seedIndices: number[],
    elixirTarget: number | null = normalizedCap,
  ): Card[] | null {
    const team = [...new Set(seedIndices)].slice(0, 8);
    const used = new Set<number>(team);
    while (team.length < 8) {
      let bestIdx = -1;
      let bestGain = -Infinity;
      for (let i = 0; i < n; i++) {
        if (used.has(i)) continue;
        const g = fastMarginalGain(i, team, elixirTarget);
        if (g > bestGain) {
          bestGain = g;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      team.push(bestIdx);
      used.add(bestIdx);
    }
    if (team.length !== 8) return null;
    const deck = team.map((i) => pool[i]);
    return isLegalTeam(deck) ? deck : null;
  }

  // 1. Seed & complete curated Top-Player Combinational Archetypes present in the active pool
  for (const tpl of PRO_SYNC_TEMPLATES) {
    const matched = tpl.cards
      .map((name) => byName.get(name))
      .filter((c): c is Card => Boolean(c));
    if (matched.length === 8) {
      registerDeck(matched);
    } else if (matched.length >= 4) {
      const seedIds = matched.map((c) => idxById.get(c.id)!).filter((x) => x !== undefined);
      const completed = completeCliqueFromSeed(seedIds);
      if (completed) registerDeck(completed);
    }
  }

  // 2. Pure Graph-Combinational Clique Expansion from every Win Condition & strong Hub card
  const winIndices = pool
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => hasRole(c, "Win condition"))
    .map(({ idx }) => idx);

  for (const winIdx of winIndices) {
    // Top-6 strongest direct partners for this win condition create distinct branches
    const rankedPartners = Array.from({ length: n }, (_, j) => ({
      j,
      w: W[winIdx][j] + (pool[j].evo ? 0.5 : 0) + (pool[j].hero ? 0.4 : 0),
    }))
      .filter(({ j, w }) => j !== winIdx && w > 0)
      .sort((a, b) => b.w - a.w || pool[a.j].id - pool[b.j].id)
      .slice(0, 6);

    const singles = completeCliqueFromSeed([winIdx]);
    if (singles) registerDeck(singles);

    for (const { j } of rankedPartners) {
      const twoCardCompleted = completeCliqueFromSeed([winIdx, j]);
      if (twoCardCompleted) registerDeck(twoCardCompleted);

      // 3-card triangle seed: winIdx + j + third strongest mutual friend
      let bestThird = -1;
      let bestThirdScore = -Infinity;
      for (let k = 0; k < n; k++) {
        if (k === winIdx || k === j) continue;
        if (isChampion(pool[winIdx]) && isChampion(pool[j]) && isChampion(pool[k])) continue;
        const triScore = W[winIdx][k] + W[j][k];
        if (triScore > bestThirdScore) {
          bestThirdScore = triScore;
          bestThird = k;
        }
      }
      if (bestThird >= 0) {
        const triCompleted = completeCliqueFromSeed([winIdx, j, bestThird]);
        if (triCompleted) registerDeck(triCompleted);
      }
    }
  }

  // 3. Fallback pair seeding when pool has few Win Conditions (e.g. small unlocked starter pool)
  if (rawDecks.length < targetCount * 2) {
    for (let i = 0; i < Math.min(n, 36); i++) {
      let bestPartner = -1;
      let bestW = -Infinity;
      for (let j = 0; j < n; j++) {
        if (i !== j && W[i][j] > bestW) {
          bestW = W[i][j];
          bestPartner = j;
        }
      }
      if (bestPartner >= 0) {
        const d = completeCliqueFromSeed([i, bestPartner]);
        if (d) registerDeck(d);
      }
    }
  }

  // 4. Score all discovered decks & run 1-step neighbor swap polish on top seeds
  const matchesCap = (d: { avgElixir: number | null }) =>
    normalizedCap == null || (d.avgElixir != null && d.avgElixir <= normalizedCap + 1e-9);

  let evaluated: Omit<MostSyncingDeckCandidate, "rank">[] = rawDecks.map((d) =>
    deckMetrics(d, mechanics),
  );
  evaluated.sort(
    (a, b) =>
      b.syncScore - a.syncScore ||
      b.activePairsCount - a.activePairsCount ||
      b.strongLinksCount - a.strongLinksCount ||
      key(a.cards).localeCompare(key(b.cards)),
  );

  const polishSource = normalizedCap != null
    ? evaluated.filter(matchesCap).slice(0, 40).concat(evaluated.filter((d) => !matchesCap(d)).slice(0, 20))
    : evaluated.slice(0, 60);
  const extraPolished: Omit<MostSyncingDeckCandidate, "rank">[] = [];
  for (const seed of polishSource) {
    const seedIds = new Set(seed.cards.map((c) => c.id));
    for (let slotIdx = 0; slotIdx < seed.cards.length; slotIdx++) {
      const wantedNames = new Set(
        seed.cards
          .filter((_, idx) => idx !== slotIdx)
          .flatMap((partner) => topComboPartnersFor(partner.name, 5)),
      );
      for (const name of wantedNames) {
        const replacement = byName.get(name);
        if (!replacement || seedIds.has(replacement.id)) continue;
        if (
          normalizedCap != null &&
          (replacement.elixir ?? 99) > (seed.cards[slotIdx].elixir ?? 0) &&
          (seed.avgElixir ?? 99) > normalizedCap
        ) {
          continue;
        }
        const trial = seed.cards.map((c, idx) => (idx === slotIdx ? replacement : c));
        if (!isLegalTeam(trial)) continue;
        const trialKey = key(trial);
        if (seenRawKeys.has(trialKey)) continue;
        seenRawKeys.add(trialKey);
        const scored = deckMetrics(trial, mechanics);
        if (matchesCap(scored) && scored.syncScore >= seed.syncScore - 3.5) {
          extraPolished.push(scored);
        }
      }
    }
  }

  evaluated = [...evaluated, ...extraPolished]
    .filter(matchesCap)
    .sort(
      (a, b) =>
        b.syncScore - a.syncScore ||
        b.activePairsCount - a.activePairsCount ||
        b.strongLinksCount - a.strongLinksCount ||
        b.pairDensityScore - a.pairDensityScore ||
        key(a.cards).localeCompare(key(b.cards)),
    );

  // 5. Diverse top-50 selection: balance primary win conditions & enforce >=2 distinct card diffs first
  const limit = Math.max(1, targetCount);
  const picked: Omit<MostSyncingDeckCandidate, "rank">[] = [];
  const pickedKeys = new Set<string>();
  const winQuota = new Map<string, number>();

  const primaryWinName = (deck: Omit<MostSyncingDeckCandidate, "rank">) =>
    deck.cards.find((c) => hasRole(c, "Win condition"))?.name ?? "Flex";

  for (const pass of [
    { maxPerWin: 4, minCardDiff: 2 },
    { maxPerWin: 8, minCardDiff: 1 },
    { maxPerWin: limit, minCardDiff: 1 },
  ]) {
    for (const candidate of evaluated) {
      if (picked.length >= limit) break;
      const k = key(candidate.cards);
      if (pickedKeys.has(k)) continue;
      const win = primaryWinName(candidate);
      if ((winQuota.get(win) ?? 0) >= pass.maxPerWin) continue;
      const okDiff =
        pass.minCardDiff <= 1 ||
        picked.every(
          (existing) =>
            candidate.cards.filter((c) => !existing.cards.some((e) => e.id === c.id)).length >=
            pass.minCardDiff,
        );
      if (!okDiff) continue;
      picked.push(candidate);
      pickedKeys.add(k);
      winQuota.set(win, (winQuota.get(win) ?? 0) + 1);
    }
  }

  if (picked.length === 0 && normalizedCap != null) {
    issues.push(
      `No synced 8-card combination averaged ${normalizedCap.toFixed(1)} elixir or less in the selected card pool. Raise the avg elixir cap or switch to "All cards".`,
    );
  }

  picked.sort(
    (a, b) =>
      b.syncScore - a.syncScore ||
      b.activePairsCount - a.activePairsCount ||
      b.strongLinksCount - a.strongLinksCount ||
      key(a.cards).localeCompare(key(b.cards)),
  );

  return {
    filter,
    maxAvgElixir: normalizedCap,
    decks: picked.slice(0, limit).map((item, idx) => ({ ...item, rank: idx + 1 })),
    eligibleCardCount: pool.length,
    unlockedCardCount,
    lockedIncludedCount,
    evaluatedCount: evaluated.length,
    issues,
  };
}
