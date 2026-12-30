import type { Card } from "./model";

export type ResourceKey =
  | "gold"
  | "gems"
  | "starPoints"
  | "crystals"
  | "commonWildCards"
  | "rareWildCards"
  | "epicWildCards"
  | "legendaryWildCards"
  | "championWildCards"
  | "boostPotions"
  | "evoShards"
  | "heroCoins";

export type SavedResources = Record<ResourceKey, number>;

export type WildCardResourceKey =
  | "commonWildCards"
  | "rareWildCards"
  | "epicWildCards"
  | "legendaryWildCards"
  | "championWildCards";

export type ResourceCatalogItem = {
  key: ResourceKey;
  label: string;
  shortLabel: string;
  category: "currency" | "magic";
  cap: number | null;
  tone: string;
  effectHint: string;
};

/** Official Clash Royale currencies & Magic Items (ordered to match the in-game vault). */
export const CR_RESOURCES: readonly ResourceCatalogItem[] = [
  {
    key: "gold",
    label: "Gold",
    shortLabel: "Gold",
    category: "currency",
    cap: null,
    tone: "gold",
    effectHint: "Pays level upgrades",
  },
  {
    key: "gems",
    label: "Gems",
    shortLabel: "Gems",
    category: "currency",
    cap: null,
    tone: "gems",
    effectHint: "Shop & challenges",
  },
  {
    key: "starPoints",
    label: "Star Points",
    shortLabel: "Star Pts",
    category: "currency",
    cap: null,
    tone: "star",
    effectHint: "Cosmetic star levels",
  },
  {
    key: "crystals",
    label: "Crystals",
    shortLabel: "Crystals",
    category: "currency",
    cap: null,
    tone: "crystal",
    effectHint: "Lv 16 overflow currency",
  },
  {
    key: "commonWildCards",
    label: "Common Wild Cards",
    shortLabel: "Common Wild",
    category: "magic",
    cap: 1000,
    tone: "common",
    effectHint: "Any owned Common",
  },
  {
    key: "rareWildCards",
    label: "Rare Wild Cards",
    shortLabel: "Rare Wild",
    category: "magic",
    cap: 400,
    tone: "rare",
    effectHint: "Any owned Rare",
  },
  {
    key: "epicWildCards",
    label: "Epic Wild Cards",
    shortLabel: "Epic Wild",
    category: "magic",
    cap: 50,
    tone: "epic",
    effectHint: "Any owned Epic",
  },
  {
    key: "legendaryWildCards",
    label: "Legendary Wild Cards",
    shortLabel: "Leg. Wild",
    category: "magic",
    cap: 4,
    tone: "legendary",
    effectHint: "Any owned Legendary",
  },
  {
    key: "championWildCards",
    label: "Champion Wild Cards",
    shortLabel: "Champ Wild",
    category: "magic",
    cap: 1,
    tone: "champion",
    effectHint: "Any owned Champion",
  },
  {
    key: "boostPotions",
    label: "Boost Potion",
    shortLabel: "Boost Potion",
    category: "magic",
    cap: 8,
    tone: "potion",
    effectHint: "3h King-Lv preview",
  },
  {
    key: "evoShards",
    label: "Evo Wild Shards",
    shortLabel: "Evo Shards",
    category: "magic",
    cap: 6,
    tone: "evo",
    effectHint: "6 unlocks 1 Evo",
  },
  {
    key: "heroCoins",
    label: "Hero Coins",
    shortLabel: "Hero Coins",
    category: "magic",
    cap: 200,
    tone: "hero",
    effectHint: "200 unlocks 1 Hero",
  },
] as const;

export const CURRENCY_RESOURCES = CR_RESOURCES.filter((r) => r.category === "currency");
export const MAGIC_ITEM_RESOURCES = CR_RESOURCES.filter((r) => r.category === "magic");

export function emptyResources(overrides?: Partial<SavedResources>): SavedResources {
  return {
    gold: 0,
    gems: 0,
    starPoints: 0,
    crystals: 0,
    commonWildCards: 0,
    rareWildCards: 0,
    epicWildCards: 0,
    legendaryWildCards: 0,
    championWildCards: 0,
    boostPotions: 0,
    evoShards: 0,
    heroCoins: 0,
    ...overrides,
  };
}

/** Parses saved localStorage resources while migrating legacy `{ shards, wildCards }` payloads. */
export function mergeSavedAndApiResources(
  saved: Record<string, unknown> | null | undefined,
  apiDefaults: Partial<SavedResources> & { shards?: number },
): SavedResources {
  const num = (val: unknown): number =>
    typeof val === "number" && Number.isFinite(val) && val >= 0 ? Math.trunc(val) : 0;
  const pick = (key: ResourceKey, apiVal: number | undefined, ...legacyKeys: string[]): number => {
    if (apiVal != null) return Math.max(0, Math.trunc(apiVal));
    if (!saved) return 0;
    if (saved[key] != null) return num(saved[key]);
    for (const alt of legacyKeys) {
      if (saved[alt] != null) return num(saved[alt]);
    }
    return 0;
  };
  return {
    gold: pick("gold", apiDefaults.gold),
    gems: pick("gems", apiDefaults.gems),
    starPoints: pick("starPoints", apiDefaults.starPoints),
    crystals: pick("crystals", apiDefaults.crystals),
    commonWildCards: pick("commonWildCards", apiDefaults.commonWildCards, "wildCards"),
    rareWildCards: pick("rareWildCards", apiDefaults.rareWildCards),
    epicWildCards: pick("epicWildCards", apiDefaults.epicWildCards),
    legendaryWildCards: pick("legendaryWildCards", apiDefaults.legendaryWildCards),
    championWildCards: pick("championWildCards", apiDefaults.championWildCards),
    boostPotions: pick("boostPotions", apiDefaults.boostPotions),
    evoShards: pick("evoShards", apiDefaults.evoShards ?? apiDefaults.shards, "shards"),
    heroCoins: pick("heroCoins", apiDefaults.heroCoins),
  };
}

export function totalWildCardsCount(resource: SavedResources): number {
  return (
    resource.commonWildCards +
    resource.rareWildCards +
    resource.epicWildCards +
    resource.legendaryWildCards +
    resource.championWildCards
  );
}

export function hasEnteredResources(resource: SavedResources): boolean {
  return CR_RESOURCES.some((item) => resource[item.key] > 0);
}

/*
 * What a level costs, from Supercell's tables of 10 November 2025, unchanged since then:
 * https://supercell.com/en/games/clashroyale/blog/news/coming-in-the-next-update
 * Tower Troops cost the same as cards of their rarity.
 */
const RARITIES = ["common", "rare", "epic", "legendary", "champion"] as const;
type RarityKey = (typeof RARITIES)[number];
const rarityOf = (rarity?: string): RarityKey => {
  const name = (rarity ?? "").trim().toLowerCase();
  return RARITIES.find((entry) => entry === name) ?? "common";
};
/** The level a card is unlocked at. */
const START_LEVEL: Record<RarityKey, number> = { common: 1, rare: 3, epic: 6, legendary: 9, champion: 11 };
/** Gold from level 1 to 2, 2 to 3 and so on. */
const GOLD = [5, 20, 50, 150, 400, 1_000, 2_000, 4_000, 8_000, 15_000, 25_000, 40_000, 60_000, 90_000, 120_000];
/** The first upgrade of two rarities is cheaper than for other cards at that level. */
const FIRST_GOLD: Partial<Record<RarityKey, number>> = { epic: 400, legendary: 5_000 };
/** Cards for each upgrade, starting at the level the rarity is unlocked at. */
const COPIES: Record<RarityKey, number[]> = {
  common: [2, 4, 10, 20, 50, 100, 200, 400, 800, 1_000, 1_500, 2_500, 3_500, 5_500, 7_500],
  rare: [2, 4, 10, 20, 50, 100, 200, 300, 400, 550, 750, 1_000, 1_400],
  epic: [2, 4, 10, 20, 30, 50, 70, 100, 130, 180],
  legendary: [2, 4, 6, 9, 12, 14, 20],
  champion: [2, 5, 8, 11, 15],
};

/** Cards needed for the next level, or null when there is none. */
export function requiredCardsForNextLevel(rarity: string | undefined, level: number | null | undefined, cap: number): number | null {
  if (level == null || !Number.isFinite(level) || level < 1 || level >= cap) return null;
  const kind = rarityOf(rarity);
  return COPIES[kind][Math.trunc(level) - START_LEVEL[kind]] ?? null;
}

/**
 * King Tower levels come from the collection: `cards` cards at `level` or higher, by King Tower level.
 * https://supercell.com/en/games/clashroyale/blog/news/new-collection-levels-and-mastery-changes/ (13 May 2026)
 */
export const KING_TOWER_NEEDS: Record<number, { cards: number; level: number }> = {
  2: { cards: 9, level: 1 }, 3: { cards: 9, level: 2 }, 4: { cards: 10, level: 3 }, 5: { cards: 10, level: 4 }, 6: { cards: 10, level: 5 },
  7: { cards: 10, level: 6 }, 8: { cards: 10, level: 7 }, 9: { cards: 10, level: 8 }, 10: { cards: 10, level: 9 }, 11: { cards: 10, level: 10 },
  12: { cards: 11, level: 11 }, 13: { cards: 11, level: 12 }, 14: { cards: 12, level: 13 }, 15: { cards: 13, level: 14 }, 16: { cards: 14, level: 15 },
};

export function rarityWildCardKey(rarity?: string): WildCardResourceKey {
  const norm = (rarity ?? "").trim().toLowerCase();
  if (norm === "rare") return "rareWildCards";
  if (norm === "epic") return "epicWildCards";
  if (norm === "legendary") return "legendaryWildCards";
  if (norm === "champion") return "championWildCards";
  return "commonWildCards";
}

export function rarityWildCardLabel(rarity?: string): string {
  const norm = (rarity ?? "").trim().toLowerCase();
  if (norm === "rare") return "Rare Wilds";
  if (norm === "epic") return "Epic Wilds";
  if (norm === "legendary") return "Legendary Wilds";
  if (norm === "champion") return "Champion Wilds";
  return "Common Wilds";
}

/** Exact Gold needed to upgrade one card from `level` to `level + 1`. */
export function goldForNextLevel(rarity: string | undefined, level: number | null | undefined, cap: number): number | null {
  if (level == null || !Number.isFinite(level) || level < 1 || level >= cap) return null;
  const from = Math.trunc(level), kind = rarityOf(rarity);
  if (from < START_LEVEL[kind]) return null;
  return (from === START_LEVEL[kind] ? FIRST_GOLD[kind] : undefined) ?? GOLD[from - 1] ?? null;
}

export type CardResourceReadiness = {
  status: "ready-copies" | "ready-wilds" | "needs-gold" | "needs-copies";
  ownedCopies: number;
  requiredCopies: number;
  wildsNeeded: number;
  goldCost: number;
  missingGold: number;
  missingCopies: number;
  wildLabel: string;
};

export type PlannedUpgradeStep =
  | {
      kind: "level";
      rank: number;
      card: Card;
      fromLevel: number;
      toLevel: number;
      copiesUsed: number;
      wildsUsed: number;
      wildLabel: string;
      goldCost: number;
      goldLeftAfter: number;
      inDeck: boolean;
    }
  | {
      kind: "evolution";
      rank: number;
      card: Card;
      shardsUsed: number;
      shardsLeftAfter: number;
      inDeck: boolean;
    }
  | {
      kind: "hero";
      rank: number;
      card: Card;
      coinsUsed: number;
      coinsLeftAfter: number;
      inDeck: boolean;
    };

export type BottleneckTarget = {
  card: Card;
  priorityRank: number;
  fromLevel: number;
  toLevel: number;
  missingGold: number;
  missingCopies: number;
  wildsCanCover: number;
  wildLabel: string;
  goldCost: number;
};

export type ResourceUpgradePlan = {
  perCardReadiness: Map<number, CardResourceReadiness>;
  levelSteps: Extract<PlannedUpgradeStep, { kind: "level" }>[];
  evoSteps: Extract<PlannedUpgradeStep, { kind: "evolution" }>[];
  heroSteps: Extract<PlannedUpgradeStep, { kind: "hero" }>[];
  almostReady: BottleneckTarget[];
  potionCandidate: Card | null;
  summary: {
    affordableLevelUps: number;
    affordableEvos: number;
    affordableHeroes: number;
    goldSpent: number;
    goldRemaining: number;
    wildsSpentTotal: number;
    potionsAvailable: number;
  };
};

export type PlanRankItem = {
  card: Card;
  inSelectedDeck: boolean;
  status: string;
};

/**
 * Simulates spending Gold, rarity Wild Cards, Evo Wild Shards, and Hero Coins down
 * the priority ranking to produce an actionable step-by-step upgrade plan.
 */
export function simulateResourceUpgradePlan({
  levelCandidates,
  evoCandidates,
  heroCandidates,
  copiesByCardId,
  evoShardsByCardId,
  heroCoinsByCardId,
  resource,
  cap,
  requiredCardsForLevel,
}: {
  levelCandidates: readonly PlanRankItem[];
  evoCandidates: readonly PlanRankItem[];
  heroCandidates: readonly PlanRankItem[];
  copiesByCardId: ReadonlyMap<number, number>;
  evoShardsByCardId: ReadonlyMap<number, number>;
  heroCoinsByCardId: ReadonlyMap<number, number>;
  resource: SavedResources;
  cap: number;
  requiredCardsForLevel: (rarity: string | undefined, level: number | null | undefined, cap: number) => number | null;
}): ResourceUpgradePlan {
  const perCardReadiness = new Map<number, CardResourceReadiness>();
  const remainingWilds: Record<WildCardResourceKey, number> = {
    commonWildCards: resource.commonWildCards,
    rareWildCards: resource.rareWildCards,
    epicWildCards: resource.epicWildCards,
    legendaryWildCards: resource.legendaryWildCards,
    championWildCards: resource.championWildCards,
  };
  let remainingGold = resource.gold;

  // Individual card readiness snapshot (using total current wallet so queue tags stay intuitive)
  for (const item of levelCandidates) {
    if (item.status !== "upgrade" || !item.card.owned || item.card.level == null) continue;
    const req = requiredCardsForLevel(item.card.rarity, item.card.level, cap);
    const goldCost = goldForNextLevel(item.card.rarity, item.card.level, cap);
    if (req == null || goldCost == null) continue;
    const ownedCopies = Math.max(0, copiesByCardId.get(item.card.id) ?? 0);
    const wildKey = rarityWildCardKey(item.card.rarity);
    const wildAvailable = resource[wildKey];
    const wildLabel = rarityWildCardLabel(item.card.rarity);
    const shortfall = Math.max(0, req - ownedCopies);
    const wildsNeeded = shortfall <= wildAvailable ? shortfall : 0;
    const hasCopies = ownedCopies + wildAvailable >= req;
    const missingCopies = hasCopies ? 0 : req - (ownedCopies + wildAvailable);
    const missingGold = Math.max(0, goldCost - resource.gold);

    const status: CardResourceReadiness["status"] = !hasCopies
      ? "needs-copies"
      : missingGold > 0
        ? "needs-gold"
        : shortfall === 0
          ? "ready-copies"
          : "ready-wilds";

    perCardReadiness.set(item.card.id, {
      status,
      ownedCopies,
      requiredCopies: req,
      wildsNeeded,
      goldCost,
      missingGold,
      missingCopies,
      wildLabel,
    });
  }

  // Greedy multi-step simulation down the priority ranking
  const levelSteps: Extract<PlannedUpgradeStep, { kind: "level" }>[] = [];
  const almostReady: BottleneckTarget[] = [];
  let wildsSpentTotal = 0;

  for (let idx = 0; idx < levelCandidates.length; idx++) {
    const item = levelCandidates[idx];
    if (item.status !== "upgrade" || !item.card.owned || item.card.level == null) continue;
    const req = requiredCardsForLevel(item.card.rarity, item.card.level, cap);
    const goldCost = goldForNextLevel(item.card.rarity, item.card.level, cap);
    if (req == null || goldCost == null) continue;

    const ownedCopies = Math.max(0, copiesByCardId.get(item.card.id) ?? 0);
    const wildKey = rarityWildCardKey(item.card.rarity);
    const wildLabel = rarityWildCardLabel(item.card.rarity);
    const neededFromWilds = Math.max(0, req - ownedCopies);

    if (neededFromWilds <= remainingWilds[wildKey] && goldCost <= remainingGold) {
      const copiesUsed = Math.min(ownedCopies, req);
      remainingWilds[wildKey] -= neededFromWilds;
      remainingGold -= goldCost;
      wildsSpentTotal += neededFromWilds;
      levelSteps.push({
        kind: "level",
        rank: idx + 1,
        card: item.card,
        fromLevel: item.card.level,
        toLevel: item.card.level + 1,
        copiesUsed,
        wildsUsed: neededFromWilds,
        wildLabel,
        goldCost,
        goldLeftAfter: remainingGold,
        inDeck: item.inSelectedDeck,
      });
    } else if (almostReady.length < 4) {
      const wildsCanCover = Math.min(neededFromWilds, remainingWilds[wildKey]);
      const missingCopies = Math.max(0, neededFromWilds - wildsCanCover);
      const missingGold = Math.max(0, goldCost - remainingGold);
      if (missingCopies === 0 || missingGold === 0 || idx < 6) {
        almostReady.push({
          card: item.card,
          priorityRank: idx + 1,
          fromLevel: item.card.level,
          toLevel: item.card.level + 1,
          missingGold,
          missingCopies,
          wildsCanCover,
          wildLabel,
          goldCost,
        });
      }
    }
  }

  // Greedy Evolution unlocks (6 Evo Shards each)
  const evoSteps: Extract<PlannedUpgradeStep, { kind: "evolution" }>[] = [];
  let sharedEvoShards = resource.evoShards;
  for (let idx = 0; idx < evoCandidates.length; idx++) {
    const item = evoCandidates[idx];
    if (item.status !== "form-locked") continue;
    const cardSpecific = evoShardsByCardId.get(item.card.id);
    if (cardSpecific != null && cardSpecific >= 6) {
      evoSteps.push({
        kind: "evolution",
        rank: idx + 1,
        card: item.card,
        shardsUsed: 6,
        shardsLeftAfter: sharedEvoShards,
        inDeck: item.inSelectedDeck,
      });
      continue;
    }
    const alreadyOnCard = Math.max(0, cardSpecific ?? 0);
    const needed = Math.max(1, 6 - alreadyOnCard);
    if (sharedEvoShards >= needed) {
      sharedEvoShards -= needed;
      evoSteps.push({
        kind: "evolution",
        rank: idx + 1,
        card: item.card,
        shardsUsed: needed,
        shardsLeftAfter: sharedEvoShards,
        inDeck: item.inSelectedDeck,
      });
    }
  }

  // Greedy Hero unlocks (200 Hero Coins each)
  const heroSteps: Extract<PlannedUpgradeStep, { kind: "hero" }>[] = [];
  let sharedHeroCoins = resource.heroCoins;
  for (let idx = 0; idx < heroCandidates.length; idx++) {
    const item = heroCandidates[idx];
    if (item.status !== "form-locked") continue;
    const cardSpecific = heroCoinsByCardId.get(item.card.id);
    if (cardSpecific != null && cardSpecific >= 200) {
      heroSteps.push({
        kind: "hero",
        rank: idx + 1,
        card: item.card,
        coinsUsed: 200,
        coinsLeftAfter: sharedHeroCoins,
        inDeck: item.inSelectedDeck,
      });
      continue;
    }
    const alreadyOnCard = Math.max(0, cardSpecific ?? 0);
    const needed = Math.max(1, 200 - alreadyOnCard);
    if (sharedHeroCoins >= needed) {
      sharedHeroCoins -= needed;
      heroSteps.push({
        kind: "hero",
        rank: idx + 1,
        card: item.card,
        coinsUsed: needed,
        coinsLeftAfter: sharedHeroCoins,
        inDeck: item.inSelectedDeck,
      });
    }
  }

  const potionCandidate =
    resource.boostPotions > 0
      ? (levelCandidates.find(
          (item) =>
            item.card.owned &&
            item.card.level != null &&
            item.card.level < cap &&
            !levelSteps.some((step) => step.card.id === item.card.id),
        )?.card ??
        levelCandidates.find((item) => item.card.owned && (item.card.level ?? cap) < cap)?.card ??
        null)
      : null;

  return {
    perCardReadiness,
    levelSteps,
    evoSteps,
    heroSteps,
    almostReady,
    potionCandidate,
    summary: {
      affordableLevelUps: levelSteps.length,
      affordableEvos: evoSteps.length,
      affordableHeroes: heroSteps.length,
      goldSpent: resource.gold - remainingGold,
      goldRemaining: remainingGold,
      wildsSpentTotal,
      potionsAvailable: resource.boostPotions,
    },
  };
}
