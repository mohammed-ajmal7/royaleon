import { analyseDeckPlaystyle, type DeckPlaystyleAnalysis } from "./deckArchetypeScoring";
import { buildDeckPlaybook, type DeckPlaybook } from "./deckPlaybook";
import { assessStrategy, type StrategyFocus, type StrategyReport } from "./deckStrategy";
import {
  deckAudit,
  defaults,
  evaluate,
  generate,
  key,
  legal,
  type Constraints,
} from "./engine";
import { resolveMechanics, type MechanicsCatalog } from "./mechanics";
import type { FormUsageStats } from "./formUsageClient";
import type { Card } from "./model";
import { applySpecialSlotAssignments, assignSpecialSlots, type SpecialSlotAssignment } from "./specialDeckSlots";
import {
  evaluateDeckCombos,
  incrementalComboGain,
  pairComboWeight,
  topComboPartnersFor,
  type DeckComboSummary,
} from "./deckComboEngine";

export type FavouriteStrategyId = "balanced" | "aggressive" | "defensive" | "fast-cycle";

export type FavouriteStrategyOption = {
  id: FavouriteStrategyId;
  label: string;
  description: string;
  focus: StrategyFocus;
  engineMode: string;
  maxElixir: number;
};

export const FAVOURITE_STRATEGIES: FavouriteStrategyOption[] = [
  {
    id: "balanced",
    label: "Balanced",
    description: "Balanced defense, dual spells & counterpush",
    focus: "balanced",
    engineMode: "Best overall",
    maxElixir: 4.5,
  },
  {
    id: "aggressive",
    label: "Aggressive",
    description: "High pressure & tower push support",
    focus: "heavy-push",
    engineMode: "Maximum offense",
    maxElixir: 5.2,
  },
  {
    id: "defensive",
    label: "Defensive",
    description: "Layered air/ground defense & buildings",
    focus: "defend-counterattack",
    engineMode: "Maximum defense",
    maxElixir: 4.5,
  },
  {
    id: "fast-cycle",
    label: "Fast Cycle",
    description: "Low-cost rotation to out-cycle counters",
    focus: "fast-attack",
    engineMode: "Fast cycle",
    maxElixir: 3.5,
  },
];

export type SupportingCardExplanation = {
  card: Card;
  primaryRole: string;
  reason: string;
};

export type CompositionScores = {
  synergy: number;
  defense: number;
  tankCounters: number;
  winSupport: number;
  spellCoverage: number;
  elixirCycle: number;
  levelsAndStats: number;
};

export type FavouriteDeckRecommendation = {
  rank: number;
  anchor: Card;
  cards: Card[];
  supportingCards: SupportingCardExplanation[];
  score: number;
  avgElixir: number | null;
  fourCardCycle: number | null;
  composition: CompositionScores;
  strategy: StrategyReport;
  playstyle: DeckPlaystyleAnalysis;
  playbook: DeckPlaybook;
  combos: DeckComboSummary;
  specialSlots: SpecialSlotAssignment[];
  strengths: string[];
  weaknesses: string[];
};

export type FavouriteBuildResult = {
  anchor: Card | null;
  strategy: FavouriteStrategyOption;
  recommendations: FavouriteDeckRecommendation[];
  issues: string[];
  eligibleCount: number;
};

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const round1 = (n: number) => Math.round(n * 10) / 10;
const hasRole = (c: Card, r: string) => c.roles.includes(r);
const isChampion = (c: Card) => c.rarity.toLowerCase() === "champion";

const HEAVY_SPELLS = new Set([
  "Fireball", "Poison", "Lightning", "Rocket", "Earthquake", "Void",
]);
const SMALL_SPELLS = new Set([
  "Arrows", "Zap", "The Log", "Giant Snowball", "Barbarian Barrel", "Royal Delivery",
]);
const BEATDOWN_TANKS = new Set([
  "Golem", "Giant", "Lava Hound", "Electro Giant", "Goblin Giant", "Elixir Golem", "Royal Giant",
]);

function strategyFor(id: FavouriteStrategyId, anchor: Card | null): FavouriteStrategyOption {
  const base = FAVOURITE_STRATEGIES.find((s) => s.id === id) ?? FAVOURITE_STRATEGIES[0];
  if (
    id === "aggressive" &&
    anchor &&
    (hasRole(anchor, "Pressure") || ((anchor.elixir ?? 4) <= 4 && !BEATDOWN_TANKS.has(anchor.name)))
  ) {
    return { ...base, focus: "bridge-pressure" };
  }
  return base;
}

function canHitAir(card: Card, mechanics: MechanicsCatalog | null): boolean {
  if (hasRole(card, "Cycle") || SMALL_SPELLS.has(card.name) || HEAVY_SPELLS.has(card.name)) {
    return false;
  }
  const m = resolveMechanics(card, mechanics);
  if (m?.targetsAir === false) return false;
  return m?.targetsAir === true || hasRole(card, "Air defense");
}

function evaluateAnchorSynergy(
  cards: Card[],
  anchor: Card,
  mechanics: MechanicsCatalog | null,
  formUsage: FormUsageStats | null = null,
): number {
  const supporters = cards.filter((c) => c.id !== anchor.id);
  const winCount = cards.filter((c) => hasRole(c, "Win condition")).length;
  const smallSpells = cards.filter((c) => SMALL_SPELLS.has(c.name)).length;
  const heavySpells = cards.filter((c) => HEAVY_SPELLS.has(c.name)).length;
  const airCount = cards.filter((c) => canHitAir(c, mechanics)).length;
  const tankCounters = cards.filter((c) => hasRole(c, "Tank killer") || hasRole(c, "Building")).length;
  const splashCount = cards.filter((c) => hasRole(c, "Swarm control") && !hasRole(c, "Spell")).length;

  let score = 50;

  if (hasRole(anchor, "Win condition")) {
    score += winCount === 1 ? 18 : winCount === 2 ? 8 : -20;
    if (BEATDOWN_TANKS.has(anchor.name)) {
      if (supporters.some((c) => canHitAir(c, mechanics))) score += 10;
      if (splashCount >= 1) score += 8;
      if (heavySpells >= 1) score += 8;
    } else {
      if (smallSpells >= 1 && heavySpells >= 1) score += 14;
      if (supporters.some((c) => hasRole(c, "Mini tank") || hasRole(c, "Building"))) score += 8;
    }
  } else {
    score += winCount === 1 ? 20 : winCount === 2 ? 10 : -25;
    if (!canHitAir(anchor, mechanics) && airCount >= 2) score += 10;
    if (!hasRole(anchor, "Tank killer") && tankCounters >= 1) score += 10;
    if (SMALL_SPELLS.has(anchor.name) && heavySpells >= 1) score += 8;
    if (HEAVY_SPELLS.has(anchor.name) && smallSpells >= 1) score += 8;
  }

  // Proven archetype core pairings
  if (anchor.name === "Balloon" && supporters.some((c) => ["Lava Hound", "Miner", "Knight", "Valkyrie", "Lumberjack"].includes(c.name))) {
    score += 8;
  }
  if (anchor.name === "Graveyard" && supporters.some((c) => hasRole(c, "Mini tank") || c.name === "Poison")) {
    score += 8;
  }
  if (anchor.name === "Hog Rider") {
    if (supporters.some((c) => ["Fireball", "Earthquake"].includes(c.name))) score += 6;
    if (supporters.some((c) => ["Cannon", "Tesla", "Bomb Tower"].includes(c.name))) score += 5;
  }
  if (anchor.name === "Royal Giant") {
    if (supporters.some((c) => ["Fisherman", "Hunter", "Mother Witch", "Lightning", "Fireball"].includes(c.name))) score += 8;
  }
  if (anchor.name === "X-Bow" || anchor.name === "Mortar") {
    if (supporters.some((c) => ["Tesla", "Knight", "Archers", "Fireball", "Rocket", "The Log"].includes(c.name))) score += 7;
    if (supporters.some((c) => BEATDOWN_TANKS.has(c.name))) score -= 18;
  }
  if (anchor.name === "Goblin Barrel" || anchor.name === "Skeleton Barrel" || anchor.name === "Goblin Drill") {
    if (supporters.filter((c) => ["Princess", "Dart Goblin", "Goblin Gang", "Skeleton Army", "Wall Breakers", "Inferno Tower"].includes(c.name)).length >= 2) {
      score += 8;
    }
  }
  if (anchor.name === "Miner" && supporters.some((c) => ["Poison", "Wall Breakers", "Bats", "Balloon"].includes(c.name))) {
    score += 7;
  }
  if (hasRole(anchor, "Spawner") || anchor.name === "Elixir Collector") {
    if (supporters.filter((c) => (c.elixir ?? 99) <= 3).length >= 3) score += 8;
  }

  // Live Top-50 Ranked winning pair synergy around anchor and among teammates
  if (formUsage?.synergies) {
    const anchorSyn = formUsage.synergies[anchor.id];
    if (anchorSyn) {
      const pairSum = supporters.reduce((s, c) => s + (anchorSyn[c.id] ?? 0), 0);
      if (pairSum > 0) score += Math.min(14, Math.log2(pairSum + 1) * 3.2);
    }
  }

  return clamp(score);
}

/** Evaluates complete 8-card deck composition, never raw individual card levels alone. */
function evaluateComposition(
  cards: Card[],
  anchor: Card,
  strategy: FavouriteStrategyOption,
  cap: number,
  mechanics: MechanicsCatalog | null,
  formUsage: FormUsageStats | null = null,
): {
  totalScore: number;
  composition: CompositionScores;
  strategyReport: StrategyReport;
  playstyle: DeckPlaystyleAnalysis;
  combos: DeckComboSummary;
  evalResult: ReturnType<typeof evaluate>;
  specialSlots: SpecialSlotAssignment[];
  audit: ReturnType<typeof deckAudit>;
} {
  const constraints: Constraints = {
    ...defaults,
    cap,
    mode: strategy.engineMode,
    maxElixir: strategy.maxElixir,
    include: [anchor.id],
  };
  const evalResult = evaluate(cards, constraints, mechanics);
  const strategyReport = assessStrategy(cards, mechanics, { focus: strategy.focus });
  const playstyle = analyseDeckPlaystyle(cards, strategy.focus, mechanics);
  const audit = deckAudit(cards);
  const specialSlots = assignSpecialSlots(cards);

  const airScenario = strategyReport.scenarios.find((s) => s.id === "air")?.score ?? 0;
  const groundScenario = strategyReport.scenarios.find((s) => s.id === "ground")?.score ?? 0;
  const tankScenario = strategyReport.scenarios.find((s) => s.id === "tanks")?.score ?? 0;
  const rotationScenario = strategyReport.scenarios.find((s) => s.id === "rotation")?.score ?? 0;

  const smallSpells = cards.filter((c) => SMALL_SPELLS.has(c.name)).length;
  const heavySpells = cards.filter((c) => HEAVY_SPELLS.has(c.name)).length;
  const spellTotal = smallSpells + heavySpells;
  const spellCoverage = clamp(
    (smallSpells >= 1 && heavySpells >= 1
      ? 92
      : spellTotal === 1
        ? 54
        : spellTotal >= 2
          ? 74
          : 10) - Math.max(0, spellTotal - 3) * 25,
  );

  const winCount = cards.filter((c) => hasRole(c, "Win condition")).length;
  const winSupport = clamp(
    (winCount === 1 ? 82 : winCount === 2 ? 68 : 12) +
      (cards.some((c) => hasRole(c, "Support") || hasRole(c, "Mini tank")) ? 12 : 0) +
      (smallSpells >= 1 || heavySpells >= 1 ? 6 : 0),
  );

  const defense = round1((airScenario * 0.52 + groundScenario * 0.48));
  const tankCounters = round1(tankScenario);

  const avg = evalResult.avg;
  const targetAvg =
    strategy.id === "fast-cycle"
      ? 3.1
      : strategy.id === "aggressive"
        ? 3.95
        : strategy.id === "defensive"
          ? 3.7
          : 3.6;
  const elixirFit =
    avg == null
      ? 30
      : clamp(
          100 -
            Math.max(0, avg - (strategy.maxElixir - 0.1)) * 38 -
            Math.abs(avg - targetAvg) * (strategy.id === "fast-cycle" ? 26 : 14),
        );
  const cheapCycleCount = cards.filter((c) => c.id !== anchor.id && (c.elixir ?? 99) <= 2).length;
  const cycleBonus =
    strategy.id === "fast-cycle"
      ? Math.min(18, cheapCycleCount * 6) - cards.filter((c) => c.id !== anchor.id && (c.elixir ?? 0) >= 6).length * 14
      : 0;
  const elixirCycle = round1(clamp(elixirFit * 0.55 + rotationScenario * 0.45 + cycleBonus));

  const anchorSynergy = evaluateAnchorSynergy(cards, anchor, mechanics, formUsage);
  const combos = evaluateDeckCombos(cards, mechanics, strategy.focus);
  const pressureScenario = strategyReport.scenarios.find((s) => s.id === "pressure")?.score ?? 0;
  const defensiveBuildings = cards.filter(
    (c) => hasRole(c, "Building") && c.name !== "Elixir Collector",
  ).length;
  const aggressiveSupport = cards.filter(
    (c) => c.id !== anchor.id && (hasRole(c, "Pressure") || hasRole(c, "Support")),
  ).length;

  let strategyAffinity = 0;
  if (strategy.id === "aggressive") {
    strategyAffinity =
      pressureScenario * 0.2 +
      Math.min(12, aggressiveSupport * 4) -
      (defensiveBuildings >= 2 ? 12 : 0);
  } else if (strategy.id === "defensive") {
    strategyAffinity =
      (defensiveBuildings >= 1 ? 10 : -8) +
      Math.min(10, cards.filter((c) => hasRole(c, "Tank killer")).length * 5);
  } else if (strategy.id === "fast-cycle") {
    strategyAffinity = Math.min(14, cheapCycleCount * 5);
  }

  const synergy = round1(
    clamp(
      combos.comboScore * 0.42 +
        anchorSynergy * 0.28 +
        strategyReport.score * 0.16 +
        playstyle.score * 0.14 +
        strategyAffinity * 0.22,
    ),
  );

  // Actual combat-stat verification coverage via mechanics + real level readiness + legal slots
  const statCovered = cards.filter((c) => {
    const m = resolveMechanics(c, mechanics);
    return m != null && (m.dps != null || m.hitpoints != null || m.damage != null);
  }).length;
  const statSignal = mechanics ? (statCovered / 8) * 100 : evalResult.readiness;
  const slotBonus = Math.min(8, specialSlots.length * 2.5);
  const levelsAndStats = round1(
    clamp(evalResult.readiness * 0.72 + statSignal * 0.2 + slotBonus),
  );

  // Holistic composition penalties prevent unbalanced high-level stacks from winning.
  const auditPenalty = Math.max(0, 5 - audit.passed) * 6;
  const composition: CompositionScores = {
    synergy,
    defense,
    tankCounters,
    winSupport,
    spellCoverage,
    elixirCycle,
    levelsAndStats,
  };

  const weights =
    strategy.id === "aggressive"
      ? { synergy: 0.34, defense: 0.11, tank: 0.09, win: 0.2, spell: 0.1, cycle: 0.08, lvl: 0.08 }
      : strategy.id === "defensive"
        ? { synergy: 0.28, defense: 0.25, tank: 0.19, win: 0.1, spell: 0.08, cycle: 0.05, lvl: 0.05 }
        : strategy.id === "fast-cycle"
          ? { synergy: 0.28, defense: 0.13, tank: 0.1, win: 0.12, spell: 0.09, cycle: 0.22, lvl: 0.06 }
          : { synergy: 0.32, defense: 0.16, tank: 0.13, win: 0.13, spell: 0.09, cycle: 0.1, lvl: 0.07 };

  const weighted =
    composition.synergy * weights.synergy +
    composition.defense * weights.defense +
    composition.tankCounters * weights.tank +
    composition.winSupport * weights.win +
    composition.spellCoverage * weights.spell +
    composition.elixirCycle * weights.cycle +
    composition.levelsAndStats * weights.lvl;

  const totalScore = round1(clamp(weighted - auditPenalty));

  return {
    totalScore,
    composition,
    strategyReport,
    playstyle,
    combos,
    evalResult,
    specialSlots,
    audit,
  };
}

function describeSupportCard(
  card: Card,
  anchor: Card,
  deck: Card[],
  mechanics: MechanicsCatalog | null,
): SupportingCardExplanation {
  let primaryRole = "Flex support";
  if (hasRole(card, "Win condition")) primaryRole = "Win condition";
  else if (SMALL_SPELLS.has(card.name)) primaryRole = "Small spell";
  else if (HEAVY_SPELLS.has(card.name)) primaryRole = "Heavy spell";
  else if (hasRole(card, "Tank killer")) primaryRole = "Tank counter";
  else if (canHitAir(card, mechanics)) primaryRole = "Air defense";
  else if (hasRole(card, "Building")) primaryRole = "Defensive building";
  else if (hasRole(card, "Mini tank")) primaryRole = "Mini tank";
  else if (hasRole(card, "Swarm control")) primaryRole = "Swarm control";
  else if (hasRole(card, "Cycle")) primaryRole = "Cycle utility";
  else if (hasRole(card, "Ground defense")) primaryRole = "Ground defense";

  let note = `Covers ${primaryRole.toLowerCase()} role`;
  if (hasRole(card, "Win condition") && !hasRole(anchor, "Win condition")) {
    note = `Tower win condition paired with ${anchor.name}`;
  } else if (hasRole(anchor, "Win condition") && (SMALL_SPELLS.has(card.name) || HEAVY_SPELLS.has(card.name))) {
    note = `Clears defenders & chips towers for ${anchor.name}`;
  } else if (canHitAir(card, mechanics) && !canHitAir(anchor, mechanics)) {
    note = `Covers anti-air defense for ${anchor.name}`;
  } else if (hasRole(card, "Tank killer")) {
    note = "Stops heavy tanks & fuels counterpush";
  } else if (hasRole(card, "Mini tank")) {
    note = `Absorbs damage to shield ${anchor.name}`;
  } else if (hasRole(card, "Cycle")) {
    note = `Speeds 4-card rotation back to ${anchor.name}`;
  } else if (hasRole(card, "Building")) {
    note = "Pulls enemy win conditions to center";
  }

  const m = resolveMechanics(card, mechanics);
  const statFacts: string[] = [`Lv ${card.level ?? "?"}`];
  if (card.elixir != null) statFacts.push(`${card.elixir} elixir`);
  if (m?.dps != null) statFacts.push(`${Math.round(m.dps)} DPS`);
  else if (m?.damage != null) statFacts.push(`${Math.round(m.damage)} dmg`);
  if (m?.hitpoints != null) statFacts.push(`${Math.round(m.hitpoints)} HP`);
  if (card.specialSlot) statFacts.push(`${card.specialSlot} slot`);

  const extra = deck.length === 8 ? ` (${statFacts.join(" · ")})` : "";
  return {
    card,
    primaryRole,
    reason: note + extra,
  };
}

function buildSeedDecks(
  anchor: Card,
  pool: Card[],
  strategy: FavouriteStrategyOption,
  cap: number,
  mechanics: MechanicsCatalog | null,
  formUsage: FormUsageStats | null = null,
): Card[][] {
  const candidates = new Map<string, Card[]>();
  const addIfPermitted = (cs: Card[]) => {
    if (
      cs.length === 8 &&
      cs.some((c) => c.id === anchor.id) &&
      legal(cs) &&
      cs.some((c) => hasRole(c, "Win condition"))
    ) {
      const avg = cs.every((c) => c.elixir != null)
        ? cs.reduce((s, c) => s + (c.elixir ?? 0), 0) / 8
        : null;
      if (avg != null && avg <= strategy.maxElixir + 1e-6) {
        candidates.set(key(cs), cs);
      }
    }
  };

  // 1) Reuse Royaleon's core multistart generator locked onto the favourite card.
  const engineResults = generate(
    pool,
    {
      ...defaults,
      cap,
      mode: strategy.engineMode,
      maxElixir: strategy.maxElixir,
      minLevel: 1,
      include: [anchor.id],
    },
    [anchor],
    mechanics,
    { focus: strategy.focus },
  );
  for (const res of engineResults) addIfPermitted(res.cards);

  // 2) Construct role-balanced anchor seeds directly across multiple win conditions / flex roles.
  const others = pool.filter((c) => c.id !== anchor.id);
  const anchorSynergies = formUsage?.synergies?.[anchor.id];
  const anchorComboNames = new Set(topComboPartnersFor(anchor.name, 10));
  const scoreSeedCard = (c: Card, preferLowCost: boolean, currentPicked: Card[] = [anchor]) => {
    const levelPart = ((c.level ?? 0) / Math.max(1, cap)) * 12;
    const m = resolveMechanics(c, mechanics);
    const statBonus = m && (m.dps != null || m.hitpoints != null) ? 3 : 0;
    const costAdj = preferLowCost ? -(c.elixir ?? 4) * 2.5 : (c.roles.length * 1.2);
    const styleBias =
      strategy.id === "aggressive" && (hasRole(c, "Pressure") || hasRole(c, "Support"))
        ? 5
        : strategy.id === "defensive" && (hasRole(c, "Building") || hasRole(c, "Tank killer"))
          ? 5
          : 0;
    const rankedSyn = anchorSynergies?.[c.id] ? Math.min(8, Math.log2(anchorSynergies[c.id] + 1) * 2.2) : 0;
    const pairSyn = pairComboWeight(anchor, c) * 1.5 + incrementalComboGain(c, currentPicked) * 1.25;
    const anchorPartnerBoost = anchorComboNames.has(c.name) ? 6 : 0;
    const slotAdj = (c.evo ? 1.5 : 0) + (c.hero ? 1.2 : 0);
    return levelPart + statBonus + costAdj + styleBias + rankedSyn + pairSyn + anchorPartnerBoost + slotAdj;
  };

  const winOptions = hasRole(anchor, "Win condition")
    ? [anchor]
    : others
        .filter((c) => hasRole(c, "Win condition"))
        .sort((a, b) => scoreSeedCard(b, strategy.id === "fast-cycle") - scoreSeedCard(a, strategy.id === "fast-cycle"))
        .slice(0, 6);

  const roleNeeds: ((c: Card) => boolean)[] = [
    (c) => canHitAir(c, mechanics),
    (c) => canHitAir(c, mechanics),
    (c) => hasRole(c, "Tank killer") || hasRole(c, "Building"),
    (c) => SMALL_SPELLS.has(c.name),
    (c) => HEAVY_SPELLS.has(c.name),
    (c) => hasRole(c, "Mini tank") || hasRole(c, "Ground defense"),
    (c) =>
      strategy.id === "fast-cycle"
        ? hasRole(c, "Cycle") || (c.elixir ?? 99) <= 2
        : hasRole(c, "Swarm control") || hasRole(c, "Cycle") || hasRole(c, "Support"),
  ];

  for (const winPick of winOptions) {
    for (let variant = 0; variant < 2; variant++) {
      const picked: Card[] = [anchor];
      const used = new Set<number>([anchor.id]);
      if (winPick.id !== anchor.id) {
        picked.push(winPick);
        used.add(winPick.id);
      }

      // First seed variant anchors top curated combo partners of the favourite card / win condition
      if (variant === 0) {
        const partnerNames = [
          ...topComboPartnersFor(anchor.name, 5),
          ...(winPick.id !== anchor.id ? topComboPartnersFor(winPick.name, 4) : []),
        ];
        for (const pName of partnerNames) {
          if (picked.length >= 4) break;
          const champCount = picked.filter(isChampion).length;
          const matchPartner = others.find(
            (c) => !used.has(c.id) && c.name === pName && (!isChampion(c) || champCount < 2),
          );
          if (matchPartner) {
            picked.push(matchPartner);
            used.add(matchPartner.id);
          }
        }
      }

      for (const pred of roleNeeds) {
        if (picked.length === 8) break;
        const champCount = picked.filter(isChampion).length;
        const options = others
          .filter((c) => !used.has(c.id) && pred(c) && (!isChampion(c) || champCount < 2))
          .sort(
            (a, b) =>
              scoreSeedCard(b, strategy.id === "fast-cycle" || variant === 1, picked) -
              scoreSeedCard(a, strategy.id === "fast-cycle" || variant === 1, picked),
          );
        const pick = options[variant % Math.max(1, Math.min(3, options.length))];
        if (pick) {
          picked.push(pick);
          used.add(pick.id);
        }
      }

      while (picked.length < 8) {
        const champCount = picked.filter(isChampion).length;
        const fill = others
          .filter((c) => !used.has(c.id) && (!isChampion(c) || champCount < 2))
          .sort(
            (a, b) =>
              incrementalComboGain(b, picked) - incrementalComboGain(a, picked) ||
              (a.elixir ?? 4) - (b.elixir ?? 4),
          )[0];
        if (!fill) break;
        picked.push(fill);
        used.add(fill.id);
      }

      addIfPermitted(picked);
    }
  }

  return Array.from(candidates.values());
}

/**
 * Builds and ranks up to 5 distinct 8-card decks anchored on a player's
 * favourite owned card using Royaleon's engine, mechanics, and strategy models.
 */
export function buildAroundFavouriteCard(
  collection: Card[],
  favouriteCardId: number,
  options: {
    strategy?: FavouriteStrategyId;
    cap?: number;
    mechanics?: MechanicsCatalog | null;
    currentDeck?: Card[];
    formUsage?: FormUsageStats | null;
  } = {},
): FavouriteBuildResult {
  const cap = options.cap ?? 16;
  const mechanics = options.mechanics ?? null;
  const formUsage = options.formUsage ?? null;

  const ownedPool = Array.from(
    new Map(
      collection
        .filter(
          (c) =>
            c.owned &&
            !c.tower &&
            c.level != null &&
            Number.isFinite(c.level) &&
            c.elixir != null &&
            Number.isFinite(c.elixir),
        )
        .map((c) => [c.id, c]),
    ).values(),
  );

  const anchor = ownedPool.find((c) => c.id === favouriteCardId) ?? null;
  const strategy = strategyFor(options.strategy ?? "balanced", anchor);
  const issues: string[] = [];

  if (!anchor) {
    issues.push("Selected card is not an owned playable card in your collection.");
    return { anchor: null, strategy, recommendations: [], issues, eligibleCount: ownedPool.length };
  }

  if (ownedPool.length < 8) {
    issues.push(`At least 8 owned non-tower cards are required (currently ${ownedPool.length}).`);
  }

  const nonChampions = ownedPool.filter((c) => !isChampion(c));
  if (nonChampions.length < (isChampion(anchor) ? 6 : 6)) {
    issues.push("At most 2 Champions can be in one deck; at least 6 non-Champion cards are needed.");
  }

  const hasAnyWinCon =
    hasRole(anchor, "Win condition") || ownedPool.some((c) => hasRole(c, "Win condition"));
  if (!hasAnyWinCon) {
    issues.push(
      `No owned Win condition card was found to pair with ${anchor.name}. Unlock a tower-targeting win condition first.`,
    );
  }

  const cheapestSeven = ownedPool
    .filter((c) => c.id !== anchor.id && (!isChampion(anchor) || !isChampion(c)))
    .sort((a, b) => (a.elixir ?? 99) - (b.elixir ?? 99))
    .slice(0, 7);
  if (cheapestSeven.length === 7) {
    const minAvg =
      ((anchor.elixir ?? 0) + cheapestSeven.reduce((s, c) => s + (c.elixir ?? 0), 0)) / 8;
    if (minAvg > strategy.maxElixir + 1e-6) {
      issues.push(
        `Even with your cheapest 7 cards, minimum average elixir around ${anchor.name} is ${minAvg.toFixed(2)}, exceeding the ${strategy.label} limit (${strategy.maxElixir}).`,
      );
    }
  }

  if (issues.length > 0) {
    return { anchor, strategy, recommendations: [], issues, eligibleCount: ownedPool.length };
  }

  const seedDecks = buildSeedDecks(anchor, ownedPool, strategy, cap, mechanics, formUsage);
  if (seedDecks.length === 0) {
    issues.push(
      `Could not assemble a legal 8-card ${strategy.label} deck around ${anchor.name} within the ${strategy.maxElixir} avg elixir cap.`,
    );
    return { anchor, strategy, recommendations: [], issues, eligibleCount: ownedPool.length };
  }

  // Refine each seed via single-card swaps on the 7 supporting slots only (anchor stays locked).
  const memo = new Map<string, ReturnType<typeof evaluateComposition>>();
  const scoreDeck = (cs: Card[]) => {
    const id = key(cs);
    const cached = memo.get(id);
    if (cached) return cached;
    const computed = evaluateComposition(cs, anchor, strategy, cap, mechanics, formUsage);
    memo.set(id, computed);
    return computed;
  };

  const refinedPool = new Map<string, Card[]>();
  const sortedSeeds = [...seedDecks]
    .sort((a, b) => scoreDeck(b).totalScore - scoreDeck(a).totalScore)
    .slice(0, 10);

  for (const start of sortedSeeds) {
    let best = [...start];
    let bestEval = scoreDeck(best);
    refinedPool.set(key(best), best);

    for (let pass = 0; pass < 2; pass++) {
      let improved: Card[] | null = null;
      let improvedEval = bestEval;

      for (let pos = 0; pos < 8; pos++) {
        if (best[pos].id === anchor.id) continue;
        for (const candidate of ownedPool) {
          if (candidate.id === anchor.id || best.some((c, i) => i !== pos && c.id === candidate.id)) {
            continue;
          }
          const trial = [...best];
          trial[pos] = candidate;
          if (!legal(trial) || !trial.some((c) => c.id === anchor.id)) continue;
          const avg = trial.reduce((s, c) => s + (c.elixir ?? 0), 0) / 8;
          if (avg > strategy.maxElixir + 1e-6) continue;
          if (!trial.some((c) => hasRole(c, "Win condition"))) continue;

          const trialEval = scoreDeck(trial);
          if (trialEval.totalScore > improvedEval.totalScore + 0.05) {
            improved = trial;
            improvedEval = trialEval;
            refinedPool.set(key(trial), trial);
          }
        }
      }
      if (!improved) break;
      best = improved;
      bestEval = improvedEval;
    }
  }

  const rankedAll = Array.from(refinedPool.values())
    .map((cs) => ({ cs, detail: scoreDeck(cs) }))
    .sort(
      (a, b) =>
        b.detail.totalScore - a.detail.totalScore ||
        key(a.cs).localeCompare(key(b.cs)),
    );

  // Pick top 5 distinct decks (prefer >= 2 differing support cards first, then fill to 5).
  const chosen: typeof rankedAll = [];
  for (const minDiff of [2, 1]) {
    for (const item of rankedAll) {
      if (chosen.length >= 5) break;
      if (chosen.some((x) => key(x.cs) === key(item.cs))) continue;
      const distinctEnough = chosen.every(
        (existing) =>
          item.cs.filter((c) => !existing.cs.some((e) => e.id === c.id)).length >= minDiff,
      );
      if (distinctEnough) chosen.push(item);
    }
  }

  const recommendations: FavouriteDeckRecommendation[] = chosen.map(({ cs, detail }, idx) => {
    const slotted = applySpecialSlotAssignments(cs);
    const assignedAnchor = slotted.find((c) => c.id === anchor.id) ?? anchor;
    const supportingCards = slotted
      .filter((c) => c.id !== anchor.id)
      .map((card) => describeSupportCard(card, assignedAnchor, slotted, mechanics));

    const playbook =
      buildDeckPlaybook(slotted, mechanics, strategy.focus) ??
      buildDeckPlaybook(cs, mechanics, strategy.focus)!;

    const weaknesses = [
      ...detail.audit.missing.map((m) => `Missing audit check: ${m}`),
      ...detail.strategyReport.risks,
    ]
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .slice(0, 5);

    const strengths = [
      ...detail.strategyReport.strengths,
      ...detail.playstyle.strengths,
    ]
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .slice(0, 5);

    return {
      rank: idx + 1,
      anchor: assignedAnchor,
      cards: slotted,
      supportingCards,
      score: detail.totalScore,
      avgElixir: detail.evalResult.avg != null ? Number(detail.evalResult.avg.toFixed(2)) : null,
      fourCardCycle: detail.evalResult.cycle,
      composition: detail.composition,
      strategy: detail.strategyReport,
      playstyle: detail.playstyle,
      playbook,
      combos: detail.combos,
      specialSlots: detail.specialSlots,
      strengths,
      weaknesses,
    };
  });

  if (recommendations.length === 0) {
    issues.push(`No complete balanced deck met all rules around ${anchor.name}.`);
  }

  return {
    anchor,
    strategy,
    recommendations,
    issues,
    eligibleCount: ownedPool.length,
  };
}
