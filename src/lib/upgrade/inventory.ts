import type { Card } from "../model";
import type { SavedResources } from "../upgradeResources";

/** What the public profile says about a player's cards, shards and progress. */

const RARITY_ORDER = ["Common", "Rare", "Epic", "Legendary", "Champion"];
export const rarityKey = (rarity?: string): string => {
  const name = (rarity ?? "").trim().toLowerCase();
  return RARITY_ORDER.find((entry) => entry.toLowerCase() === name)?.toLowerCase() ?? "common";
};
export { RARITY_ORDER };

export type PlayerInventory = {
  trophies: number | null;
  kingLevel: number | null;
  collectionLevel: number | null;
  starPoints: number | null;
  totalDonations: number | null;
  challengeCardsWon: number | null;
  totalCardCopies: number;
  copiesByRarity: { rarity: string; count: number }[];
  unlockedEvos: number;
  unlockedHeroes: number;
  copiesByCardId: Map<number, number>;
  evoShardsByCardId: Map<number, number>;
  heroCoinsByCardId: Map<number, number>;
  apiBudget: Partial<SavedResources> & { shards?: number };
};

export function extractPlayerInventory(
  rawProfile: unknown,
  ownedNonTower: Card[],
): PlayerInventory {
  const rawObj =
    rawProfile && typeof rawProfile === "object" && !Array.isArray(rawProfile)
      ? (rawProfile as Record<string, unknown>)
      : null;

  const numOrNull = (val: unknown): number | null =>
    typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : null;

  const copiesByCardId = new Map<number, number>();
  const evoShardsByCardId = new Map<number, number>();
  const heroCoinsByCardId = new Map<number, number>();
  const cardById = new Map(ownedNonTower.map((c) => [c.id, c]));
  const rarityTotals = new Map<string, number>();
  let totalCardCopies = 0;
  if (rawObj && Array.isArray(rawObj.cards)) {
    for (const entry of rawObj.cards) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const id = numOrNull(item.id);
      if (id == null) continue;
      const count = numOrNull(item.count);
      if (count != null) {
        copiesByCardId.set(id, count);
        totalCardCopies += count;
        const rarity =
          (typeof item.rarity === "string" && item.rarity) ||
          cardById.get(id)?.rarity ||
          "";
        const key = rarityKey(rarity);
        const label = RARITY_ORDER.find((r) => r.toLowerCase() === key);
        if (label && count > 0) {
          rarityTotals.set(label, (rarityTotals.get(label) ?? 0) + count);
        }
      }
      const cardEvoShards =
        numOrNull(item.evoShards) ??
        numOrNull(item.evolutionShards) ??
        numOrNull(item.shards);
      if (cardEvoShards != null) {
        evoShardsByCardId.set(id, cardEvoShards);
      }
      const cardHeroCoins =
        numOrNull(item.heroCoins) ??
        numOrNull(item.hero_coins);
      if (cardHeroCoins != null) {
        heroCoinsByCardId.set(id, cardHeroCoins);
      }
    }
  }

  const copiesByRarity = RARITY_ORDER.filter((r) => (rarityTotals.get(r) ?? 0) > 0).map(
    (rarity) => ({ rarity, count: rarityTotals.get(rarity) ?? 0 }),
  );

  const apiResources =
    rawObj?.resources && typeof rawObj.resources === "object"
      ? (rawObj.resources as Record<string, unknown>)
      : null;
  const apiWallet =
    rawObj?.wallet && typeof rawObj.wallet === "object"
      ? (rawObj.wallet as Record<string, unknown>)
      : rawObj?.currencies && typeof rawObj.currencies === "object"
        ? (rawObj.currencies as Record<string, unknown>)
        : null;
  let itemHeroCoins: number | null = null;
  let itemEvoShards: number | null = null;
  const rawItems = Array.isArray(rawObj?.items)
    ? rawObj.items
    : Array.isArray(rawObj?.inventory)
      ? rawObj.inventory
      : null;
  if (rawItems) {
    for (const entry of rawItems) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const label = String(item.name ?? item.type ?? "").toLowerCase();
      const amount = numOrNull(item.amount) ?? numOrNull(item.count) ?? numOrNull(item.balance);
      if (amount == null) continue;
      if (label.includes("hero") && label.includes("coin")) itemHeroCoins = amount;
      if (label.includes("evo") && label.includes("shard")) itemEvoShards = amount;
    }
  }

  const apiGold = numOrNull(rawObj?.gold) ?? numOrNull(apiResources?.gold) ?? numOrNull(apiWallet?.gold);
  const apiGems = numOrNull(rawObj?.gems) ?? numOrNull(apiResources?.gems) ?? numOrNull(apiWallet?.gems);
  const apiCrystals =
    numOrNull(rawObj?.crystals) ?? numOrNull(apiResources?.crystals) ?? numOrNull(apiWallet?.crystals);
  const apiBoostPotions =
    numOrNull(rawObj?.boostPotions) ??
    numOrNull(apiResources?.boostPotions) ??
    numOrNull(apiWallet?.boostPotions);
  const apiWild = numOrNull(rawObj?.wildCards) ?? numOrNull(apiResources?.wildCards) ?? numOrNull(apiWallet?.wildCards);
  const apiShards =
    numOrNull(rawObj?.evoShards) ??
    numOrNull(rawObj?.evolutionShards) ??
    numOrNull(rawObj?.shards) ??
    numOrNull(apiResources?.shards) ??
    numOrNull(apiWallet?.evoShards) ??
    itemEvoShards;
  const apiHeroCoins =
    numOrNull(rawObj?.heroCoins) ??
    numOrNull(rawObj?.hero_coins) ??
    numOrNull(apiResources?.heroCoins) ??
    numOrNull(apiWallet?.heroCoins) ??
    itemHeroCoins;
  const apiStarPoints = numOrNull(rawObj?.starPoints);

  return {
    trophies: numOrNull(rawObj?.trophies),
    kingLevel: numOrNull(rawObj?.kingTowerLevel),
    collectionLevel: numOrNull(rawObj?.collectionLevel),
    starPoints: apiStarPoints,
    totalDonations: numOrNull(rawObj?.totalDonations),
    challengeCardsWon: numOrNull(rawObj?.challengeCardsWon),
    totalCardCopies,
    copiesByRarity,
    unlockedEvos: ownedNonTower.filter((c) => c.evo === true).length,
    unlockedHeroes: ownedNonTower.filter((c) => c.hero === true).length,
    copiesByCardId,
    evoShardsByCardId,
    heroCoinsByCardId,
    apiBudget: {
      ...(apiGold != null ? { gold: apiGold } : {}),
      ...(apiGems != null ? { gems: apiGems } : {}),
      ...(apiStarPoints != null ? { starPoints: apiStarPoints } : {}),
      ...(apiCrystals != null ? { crystals: apiCrystals } : {}),
      ...(apiBoostPotions != null ? { boostPotions: apiBoostPotions } : {}),
      ...(apiWild != null ? { commonWildCards: apiWild } : {}),
      ...(apiShards != null ? { shards: apiShards, evoShards: apiShards } : {}),
      ...(apiHeroCoins != null ? { heroCoins: apiHeroCoins } : {}),
    },
  };
}
