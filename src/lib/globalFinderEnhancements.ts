import { resolveActiveBoost } from "./cardBoost";
import { pairComboWeight } from "./deckComboEngine";
import { key } from "./engine";
import type { LiveCandidate } from "./liveDeckLab";
import type { LiveMeta } from "./liveMeta";
import type { MechanicsCatalog } from "./mechanics";
import { resolveMechanics } from "./mechanics";
import type { Card } from "./model";
import { applySpecialSlotAssignments } from "./specialDeckSlots";

export type DeckArchetypeFilter =
  | "all"
  | "cycle"
  | "beatdown"
  | "control"
  | "bait"
  | "bridge-spam"
  | "siege";

export type DeckReadinessFilter = "all" | "ready" | "budget";
export type DeckSortMode = "ready" | "played" | "sync";

export type DeckReadinessSummary = {
  readyNow: boolean;
  totalUpgradesNeeded: number;
  ownedCount: number;
  maxedCount: number;
  targetLevel: number;
  lockedCardNames: string[];
  boostedCardNames: string[];
  avgElixir: number | null;
  fourCardCycle: number | null;
};

export type UnlockImpactEntry = {
  cardId: number;
  cardName: string;
  form: "evolution" | "hero";
  decksCount: number;
  bestRank: number;
  image?: string;
};

export type SmartSwapOption = {
  card: Card;
  exactRoleMatch: boolean;
  sharedRoles: string[];
  synergyWithTeam: number;
  elixirDiff: number | null;
  smartScore: number;
  reason: string;
};

const hasRole = (card: Card, roleName: string) => card.roles.includes(roleName);
const isChampion = (card: Card) => card.rarity.toLowerCase() === "champion";

const BAIT_CORE = new Set([
  "Goblin Barrel",
  "Princess",
  "Dart Goblin",
  "Goblin Gang",
  "Skeleton Barrel",
  "Wall Breakers",
  "Suspicious Bush",
  "Rascals",
]);

const BEATDOWN_WINS = new Set([
  "Golem",
  "Lava Hound",
  "Giant",
  "Goblin Giant",
  "Electro Giant",
  "Elixir Golem",
]);

const BRIDGE_SPAM_CORE = new Set([
  "Battle Ram",
  "Ram Rider",
  "Bandit",
  "Royal Ghost",
  "P.E.K.K.A",
  "Boss Bandit",
]);

const SIEGE_WINS = new Set(["X-Bow", "Mortar"]);

/**
 * Classifies any 8-card deck into a clean competitive archetype family so users
 * can filter meta decks by Cycle / Beatdown / Control / Bait / Bridge Spam / Siege.
 */
export function classifyDeckArchetype(cards: Card[]): Exclude<DeckArchetypeFilter, "all"> {
  if (cards.some((c) => SIEGE_WINS.has(c.name))) return "siege";
  if (cards.some((c) => BEATDOWN_WINS.has(c.name))) return "beatdown";
  if (cards.filter((c) => BAIT_CORE.has(c.name)).length >= 3) return "bait";
  if (cards.filter((c) => BRIDGE_SPAM_CORE.has(c.name)).length >= 3) return "bridge-spam";
  const avg =
    cards.length === 8 && cards.every((c) => c.elixir != null)
      ? cards.reduce((s, c) => s + (c.elixir ?? 0), 0) / 8
      : null;
  if (avg !== null && avg <= 3.35) return "cycle";
  return "control";
}

export function archetypeDisplayLabel(kind: Exclude<DeckArchetypeFilter, "all">): string {
  switch (kind) {
    case "cycle":
      return "Fast Cycle";
    case "beatdown":
      return "Beatdown";
    case "control":
      return "Control";
    case "bait":
      return "Spell Bait";
    case "bridge-spam":
      return "Bridge Spam";
    case "siege":
      return "Siege";
  }
}

/**
 * Computes RoyaleTools-style Ready Now / Upgrades Needed / Owned / Boosted
 * telemetry for any 8-card lineup against the player's loaded account.
 */
export function computeDeckReadiness(
  deckCards: Card[],
  ownedCatalog: Card[],
  cap: number,
  nowMs: number = Date.now(),
): DeckReadinessSummary {
  const ownedMap = new Map<number, Card>(
    ownedCatalog.filter((c) => c.owned && !c.tower).map((c) => [c.id, c]),
  );
  const ownedLevels = [...ownedMap.values()]
    .map((c) => c.level)
    .filter((lvl): lvl is number => lvl !== null && Number.isInteger(lvl))
    .sort((a, b) => a - b);
  const upperQuartile = ownedLevels.length
    ? ownedLevels[Math.min(ownedLevels.length - 1, Math.floor((ownedLevels.length - 1) * 0.75))]
    : Math.min(cap, 14);
  const targetLevel = Math.min(cap, Math.max(11, upperQuartile));

  let totalUpgradesNeeded = 0;
  let ownedCount = 0;
  let maxedCount = 0;
  const lockedCardNames: string[] = [];
  const boostedCardNames: string[] = [];

  for (const card of deckCards) {
    const ownedCard = ownedMap.get(card.id) ?? (card.owned ? card : undefined);
    if (!ownedCard || !ownedCard.owned) {
      lockedCardNames.push(card.name);
      totalUpgradesNeeded += targetLevel;
      continue;
    }
    ownedCount++;
    const boostActive = Boolean(
      resolveActiveBoost(ownedCard, nowMs) || resolveActiveBoost(card, nowMs),
    );
    const effectiveLvl = boostActive
      ? Math.max(ownedCard.level ?? 0, ownedCard.boost?.level ?? card.boost?.level ?? 0)
      : (ownedCard.level ?? card.level ?? 0);

    if (boostActive) boostedCardNames.push(card.name);
    if (effectiveLvl >= Math.min(cap, 15)) maxedCount++;
    if (effectiveLvl > 0 && effectiveLvl < targetLevel) {
      totalUpgradesNeeded += targetLevel - effectiveLvl;
    }
  }

  const avgElixir =
    deckCards.length === 8 && deckCards.every((c) => c.elixir != null)
      ? Number((deckCards.reduce((s, c) => s + (c.elixir ?? 0), 0) / 8).toFixed(2))
      : null;
  const fourCardCycle =
    deckCards.length >= 4 && deckCards.every((c) => c.elixir != null)
      ? [...deckCards]
          .map((c) => c.elixir ?? 0)
          .sort((a, b) => a - b)
          .slice(0, 4)
          .reduce((s, v) => s + v, 0)
      : null;

  return {
    readyNow: lockedCardNames.length === 0 && totalUpgradesNeeded <= 2,
    totalUpgradesNeeded,
    ownedCount,
    maxedCount,
    targetLevel,
    lockedCardNames,
    boostedCardNames,
    avgElixir,
    fourCardCycle,
  };
}

/**
 * Surfaces which locked/unowned Evolutions and Heroes appear most frequently across
 * scanned Top-Ranked decks — fulfilling the unlock impact insights promised by RoyaleTools.
 */
export function computeEvoHeroUnlockImpact(
  meta: LiveMeta | null,
  playerCards: Card[],
  limit = 6,
): UnlockImpactEntry[] {
  if (!meta?.players?.length) return [];
  const ownedById = new Map<number, Card>(playerCards.map((c) => [c.id, c]));
  const counts = new Map<string, UnlockImpactEntry>();

  for (const player of meta.players) {
    for (const c of player.cards) {
      if (c.active !== "evolution" && c.active !== "hero") continue;
      const owned = ownedById.get(c.id);
      const alreadyUnlocked =
        c.active === "evolution" ? owned?.evo === true : owned?.hero === true;
      if (alreadyUnlocked) continue;
      const entryKey = `${c.id}:${c.active}`;
      const existing = counts.get(entryKey);
      if (existing) {
        existing.decksCount += 1;
        existing.bestRank = Math.min(existing.bestRank, player.rank);
      } else {
        counts.set(entryKey, {
          cardId: c.id,
          cardName: c.name,
          form: c.active,
          decksCount: 1,
          bestRank: player.rank,
          image: c.active === "evolution" ? (owned?.evolutionImage ?? c.image) : (owned?.heroImage ?? c.image),
        });
      }
    }
  }

  return [...counts.values()]
    .sort((a, b) => b.decksCount - a.decksCount || a.bestRank - b.bestRank || a.cardId - b.cardId)
    .slice(0, limit);
}

/**
 * Finds role-compatible & synergy-ranked owned substitutes for interactive card
 * swapping inside any Global Deck Finder result (fixing alphabetical-only lists).
 */
export function findSmartDeckSwaps(
  deckCards: Card[],
  targetCardId: number,
  ownedPool: Card[],
  mechanics: MechanicsCatalog | null,
  query = "",
  sortBy: "smart" | "level" | "az" = "smart",
): SmartSwapOption[] {
  const target = deckCards.find((c) => c.id === targetCardId);
  if (!target) return [];

  const teammates = deckCards.filter((c) => c.id !== targetCardId);
  const deckIds = new Set(deckCards.map((c) => c.id));
  const otherChamps = teammates.filter(isChampion).length;
  const normalizedQuery = query.trim().toLowerCase();
  const targetMechanics = resolveMechanics(target, mechanics);

  const options: SmartSwapOption[] = [];
  for (const cand of ownedPool) {
    if (!cand.owned || cand.tower || deckIds.has(cand.id)) continue;
    if (isChampion(cand) && otherChamps >= 2) continue;
    if (normalizedQuery && !cand.name.toLowerCase().includes(normalizedQuery)) continue;

    const sharedRoles = cand.roles.filter((r) => target.roles.includes(r));
    const sameSpellClass =
      (hasRole(target, "Small spell") && hasRole(cand, "Small spell")) ||
      (hasRole(target, "Heavy spell") && hasRole(cand, "Heavy spell"));
    const sameWinClass = hasRole(target, "Win condition") && hasRole(cand, "Win condition");
    const exactRoleMatch =
      sameSpellClass ||
      sameWinClass ||
      sharedRoles.some((r) =>
        ["Air defense", "Tank killer", "Mini tank", "Ground defense", "Swarm control", "Building"].includes(r),
      );

    const candMechanics = resolveMechanics(cand, mechanics);
    const preservesAir = targetMechanics?.targetsAir ? (candMechanics?.targetsAir === true ? 8 : -10) : 0;

    let synergyWithTeam = 0;
    for (const mate of teammates) {
      synergyWithTeam += pairComboWeight(cand, mate);
    }

    const elixirDiff =
      cand.elixir != null && target.elixir != null ? cand.elixir - target.elixir : null;
    const costCloseness = elixirDiff === null ? 0 : Math.max(-12, 8 - Math.abs(elixirDiff) * 3.5);
    const levelFit = (cand.level ?? 0) * 1.4;
    const formBonus = (cand.evo ? 3 : 0) + (cand.hero ? 2.5 : 0);

    const smartScore =
      (exactRoleMatch ? 24 : 0) +
      sharedRoles.length * 6 +
      preservesAir +
      synergyWithTeam * 1.35 +
      costCloseness +
      levelFit +
      formBonus;

    const reasonParts: string[] = [];
    if (sharedRoles.length > 0) reasonParts.push(sharedRoles.slice(0, 2).join(" · "));
    if (synergyWithTeam >= 6) reasonParts.push("High team sync");
    if (elixirDiff !== null) {
      reasonParts.push(
        elixirDiff === 0
          ? "Same elixir"
          : elixirDiff < 0
            ? `${Math.abs(elixirDiff)} cheaper`
            : `+${elixirDiff} elixir`,
      );
    }
    if (cand.evo) reasonParts.push("Evo");
    if (cand.hero) reasonParts.push("Hero");

    options.push({
      card: cand,
      exactRoleMatch,
      sharedRoles,
      synergyWithTeam: Math.round(synergyWithTeam * 10) / 10,
      elixirDiff,
      smartScore: Math.round(smartScore * 10) / 10,
      reason: reasonParts.join(" · ") || "Owned substitute",
    });
  }

  return options.sort((a, b) => {
    if (sortBy === "az") return a.card.name.localeCompare(b.card.name);
    if (sortBy === "level") {
      return (
        (b.card.level ?? 0) - (a.card.level ?? 0) ||
        b.smartScore - a.smartScore ||
        a.card.name.localeCompare(b.card.name)
      );
    }
    return (
      Number(b.exactRoleMatch) - Number(a.exactRoleMatch) ||
      b.smartScore - a.smartScore ||
      (b.card.level ?? 0) - (a.card.level ?? 0) ||
      a.card.name.localeCompare(b.card.name)
    );
  });
}

/**
 * Generates clean single-line Royaleon share summary text for clipboard export.
 */
export function formatDeckShareSummary(
  title: string,
  cards: Card[],
  readiness: DeckReadinessSummary,
): string {
  const names = applySpecialSlotAssignments(cards)
    .map((c) => `${c.name}${c.specialSlot ? ` [${c.specialSlot}]` : ""}`)
    .join(" · ");
  const elixirPart = readiness.avgElixir != null ? `${readiness.avgElixir.toFixed(2)} avg elixir` : "";
  const cyclePart = readiness.fourCardCycle != null ? `${readiness.fourCardCycle} cycle` : "";
  return `${title}${elixirPart ? ` (${elixirPart}${cyclePart ? ` · ${cyclePart}` : ""})` : ""}\n${names}`;
}

export function sortAndFilterGlobalCandidates(
  candidates: LiveCandidate[],
  ownedCatalog: Card[],
  cap: number,
  options: {
    sortMode: DeckSortMode;
    archetype: DeckArchetypeFilter;
    readiness: DeckReadinessFilter;
  },
): { candidate: LiveCandidate; readiness: DeckReadinessSummary; archetype: Exclude<DeckArchetypeFilter, "all"> }[] {
  const enriched = candidates.map((candidate) => ({
    candidate,
    readiness: computeDeckReadiness(candidate.cards, ownedCatalog, cap),
    archetype: classifyDeckArchetype(candidate.cards),
  }));

  const filtered = enriched.filter((item) => {
    if (options.archetype !== "all" && item.archetype !== options.archetype) return false;
    if (options.readiness === "ready" && !item.readiness.readyNow) return false;
    if (options.readiness === "budget" && item.readiness.totalUpgradesNeeded > 12) return false;
    return true;
  });

  return filtered.sort((a, b) => {
    if (options.sortMode === "played") {
      return (
        b.candidate.evidence.exactBaseDeckAccounts - a.candidate.evidence.exactBaseDeckAccounts ||
        a.candidate.evidence.sourceRank - b.candidate.evidence.sourceRank ||
        b.candidate.recommendationScore - a.candidate.recommendationScore
      );
    }
    if (options.sortMode === "sync") {
      return (
        b.candidate.combos.comboScore - a.candidate.combos.comboScore ||
        b.candidate.recommendationScore - a.candidate.recommendationScore ||
        key(a.candidate.cards).localeCompare(key(b.candidate.cards))
      );
    }
    // "ready": balances fewer needed upgrades with recommendation quality
    return (
      b.candidate.recommendationScore - a.candidate.recommendationScore ||
      a.readiness.totalUpgradesNeeded - b.readiness.totalUpgradesNeeded ||
      key(a.candidate.cards).localeCompare(key(b.candidate.cards))
    );
  });
}
