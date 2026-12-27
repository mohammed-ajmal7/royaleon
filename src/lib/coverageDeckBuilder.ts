import { withEffectiveBoostLevels } from "./cardBoost";
import {
  assessStrategy,
  evaluateArchetypeFit,
  getDeckArchetype,
  getWinConditionArchetype,
  isGroundBruiser,
  isHeavySpell,
  isProperAirAttacker,
  isProperGroundAttacker,
  isPullBuilding,
  isReliableTankKiller,
  isSmallSpell,
  isSpellResilientAir,
  type Scenario,
  type ThreatId,
  type WinConditionArchetype,
} from "./deckStrategy";
import { deckAudit, defaults, evaluate, key, legal, templates, type Constraints } from "./engine";
import type { FormUsageStats } from "./formUsageClient";
import type { MechanicsCatalog } from "./mechanics";
import { scoreDeckMechanics } from "./mechanicsScoring";
import { rolesFor, type Battle, type Card } from "./model";
import { applySpecialSlotAssignments, assignSpecialSlots, type SpecialSlotAssignment } from "./specialDeckSlots";
import { summarizeCardBattleTelemetry, type BattleTelemetrySummary } from "./upgradeIntelligence";

export const COVERAGE_FACTORS: readonly { id: ThreatId; label: string; short: string; defaultWeight: number }[] = [
  { id: "air", label: "Heavy air attackers", short: "Air attackers", defaultWeight: 23 },
  { id: "tanks", label: "Giant tanks / big pushes", short: "Giant tanks", defaultWeight: 20 },
  { id: "swarms", label: "Swarms / bait", short: "Swarms / bait", defaultWeight: 16 },
  { id: "ground", label: "Ground attackers & lane defense", short: "Ground attackers", defaultWeight: 17 },
  { id: "pressure", label: "Win condition & push support", short: "Win condition", defaultWeight: 15 },
  { id: "rotation", label: "Elixir / four-card rotation", short: "Elixir / cycle", defaultWeight: 9 },
];

export type FactorWeightLevel = 1 | 2 | 3;

export type FactorWeights = Record<ThreatId, FactorWeightLevel>;

export type CoveragePresetId =
  | "all-strong"
  | "anti-air-tank"
  | "swarm-lockdown"
  | "fast-pressure";

export const COVERAGE_PRESETS: readonly {
  id: CoveragePresetId;
  label: string;
  description: string;
  weights: FactorWeights;
}[] = [
  {
    id: "all-strong",
    label: "All 6 Balanced",
    description: "Eliminate weak spots across air, ground, tanks, swarms, win-con & cycle",
    weights: { air: 2, tanks: 2, swarms: 2, ground: 2, pressure: 2, rotation: 2 },
  },
  {
    id: "anti-air-tank",
    label: "Air & Tank Fortress",
    description: "Maximize spell-proof anti-air attackers + heavy tank defense",
    weights: { air: 3, tanks: 3, swarms: 2, ground: 2, pressure: 2, rotation: 1 },
  },
  {
    id: "swarm-lockdown",
    label: "Ground & Swarm Control",
    description: "Lock down bridge ground attackers, swarms, and spell bait",
    weights: { air: 2, tanks: 2, swarms: 3, ground: 3, pressure: 2, rotation: 1 },
  },
  {
    id: "fast-pressure",
    label: "Win-Con & Fast Cycle",
    description: "Maximize win-condition push support and rapid 4-card rotation",
    weights: { air: 2, tanks: 1, swarms: 2, ground: 2, pressure: 3, rotation: 3 },
  },
];

export type CoverageSearchStage = 1 | 2 | 3 | 4;

export type CoverageSearchProgress = {
  stage: CoverageSearchStage;
  stageLabel: string;
  percent: number;
  evaluatedCount: number;
  bestStrongCount: number;
  bestScore: number;
};

export type CoverageDeckCandidate = {
  cards: Card[];
  overallScore: number;
  weightedFactorScore: number;
  lowestFactorScore: number;
  strongCount: number;
  weakCount: number;
  avgElixir: number | null;
  fourCardCycle: number | null;
  avgLevel: number | null;
  archetypeLabel?: string;
  scenarios: Scenario[];
  specialSlots: SpecialSlotAssignment[];
  resilienceTags: string[];
  strengths: string[];
  risks: string[];
  synergies: string[];
};

export type CoverageBuildResult = {
  candidates: CoverageDeckCandidate[];
  eligibleCount: number;
  evaluatedCount: number;
  elapsedMs: number;
  issues: string[];
};

export type CoverageBuildOptions = {
  factorWeights?: Partial<FactorWeights>;
  maxElixir?: number;
  maxCycle?: number;
  minLevel?: number;
  includeIds?: number[];
  excludeIds?: number[];
  cap?: number;
  mechanics?: MechanicsCatalog | null;
  battles?: Battle[];
  formUsage?: FormUsageStats | null;
  currentDeck?: Card[];
  onProgress?: (progress: CoverageSearchProgress) => void;
  signal?: AbortSignal;
};

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const round1 = (n: number) => Math.round(n * 10) / 10;
const hasRole = (c: Card, r: string) => c.roles.includes(r);
const isChamp = (c: Card) => c.rarity.toLowerCase() === "champion";

const ARCHETYPE_LABELS: Record<WinConditionArchetype, string> = {
  "heavy-beatdown": "Heavy Beatdown",
  "giant-beatdown": "Beatdown Control",
  siege: "Siege Control",
  "bridge-spam": "Bridge Spam",
  bait: "Spell Bait",
  graveyard: "Graveyard Control",
  balloon: "Balloon Push",
  "control-cycle": "Cycle / Control",
};

const CONFLICT_SIEGE = new Set(["X-Bow", "Mortar"]);
const CONFLICT_BEATDOWN = new Set(["Golem", "Lava Hound", "Electro Giant", "Elixir Golem"]);

type EvalDetail = {
  overallScore: number;
  weightedFactorScore: number;
  lowestFactorScore: number;
  strongCount: number;
  weakCount: number;
  avgElixir: number | null;
  fourCardCycle: number | null;
  avgLevel: number | null;
  archetypeLabel: string;
  report: ReturnType<typeof assessStrategy>;
  specialSlots: SpecialSlotAssignment[];
  resilienceTags: string[];
};

type EngineContext = {
  pool: Card[];
  winPool: Card[];
  forcedCards: Card[];
  lockedSet: Set<number>;
  permitted: (cs: Card[]) => boolean;
  scoreDeck: (cs: Card[]) => EvalDetail;
  cardPower: (c: Card) => number;
  evaluatedCount: () => number;
  buildSeedDecks: (maxWinCount: number) => Card[][];
  finalizeResults: (optimized: Map<string, Card[]>, startMs: number) => CoverageBuildResult;
};

function calcFourCardCycle(cs: Card[]): number | null {
  if (cs.length < 4 || cs.some((c) => c.elixir == null)) return null;
  return [...cs]
    .sort((a, b) => (a.elixir ?? 0) - (b.elixir ?? 0))
    .slice(0, 4)
    .reduce((sum, c) => sum + (c.elixir ?? 0), 0);
}

function normalizeWeights(partial?: Partial<FactorWeights>): FactorWeights {
  return {
    air: partial?.air ?? 2,
    tanks: partial?.tanks ?? 2,
    swarms: partial?.swarms ?? 2,
    ground: partial?.ground ?? 2,
    pressure: partial?.pressure ?? 2,
    rotation: partial?.rotation ?? 2,
  };
}

function scoreSingleCardStrength(
  c: Card,
  cap: number,
  telemetry: BattleTelemetrySummary | null,
  formUsage: FormUsageStats | null,
  mechanics: MechanicsCatalog | null,
): number {
  let s = ((c.level ?? 1) / Math.max(1, cap)) * 52;
  if (c.evo) s += 8;
  if (c.hero) s += 6;
  if (isSpellResilientAir(c, mechanics)) s += 3.5;
  if (isReliableTankKiller(c)) s += 3.5;
  if (isGroundBruiser(c)) s += 3;

  const t = telemetry?.byCardId.get(c.id);
  if (t && t.decided >= 3 && t.winRate != null) {
    s += ((t.winRate - 50) / 50) * 9;
  }

  if (formUsage) {
    const matches = c.evo
      ? (formUsage.evoMatches?.[c.id] ?? formUsage.cardMatches?.[c.id] ?? 0)
      : c.hero
        ? (formUsage.heroMatches?.[c.id] ?? formUsage.cardMatches?.[c.id] ?? 0)
        : (formUsage.cardMatches?.[c.id] ?? 0);
    const wins = c.evo
      ? (formUsage.evoWins?.[c.id] ?? formUsage.cardWins?.[c.id] ?? 0)
      : c.hero
        ? (formUsage.heroWins?.[c.id] ?? formUsage.cardWins?.[c.id] ?? 0)
        : (formUsage.cardWins?.[c.id] ?? 0);
    if (matches >= 3) {
      const winRate = (wins / matches) * 100;
      s += ((winRate - 50) / 50) * 10;
    }
  }
  return s;
}

function prepareEngineContext(
  collection: Card[],
  options: CoverageBuildOptions,
): EngineContext | { errorResult: CoverageBuildResult } {
  const cap = options.cap ?? 16;
  const maxElixir = options.maxElixir ?? 4.4;
  const maxCycle = options.maxCycle ?? 99;
  const minLevel = options.minLevel ?? 1;
  const includeIds = options.includeIds ?? [];
  const excludeIds = options.excludeIds ?? [];
  const mechanics = options.mechanics ?? null;
  const battles = options.battles ?? [];
  const formUsage = options.formUsage ?? null;
  const weights = normalizeWeights(options.factorWeights);

  const errorResult = (msg: string, eligibleCount = 0): { errorResult: CoverageBuildResult } => ({
    errorResult: {
      candidates: [],
      eligibleCount,
      evaluatedCount: 0,
      elapsedMs: 0,
      issues: [msg],
    },
  });

  if (
    includeIds.length > 8 ||
    new Set(includeIds).size !== includeIds.length ||
    includeIds.some((id) => excludeIds.includes(id)) ||
    !Number.isFinite(maxElixir) ||
    maxElixir <= 0 ||
    !Number.isFinite(maxCycle) ||
    maxCycle < 4
  ) {
    return errorResult("Your locked, excluded, elixir, or cycle settings conflict.");
  }

  // Always apply active temporary boost levels cleanly even for standalone callers
  const effectiveCollection = withEffectiveBoostLevels(collection);
  const excludeSet = new Set(excludeIds);
  const pool = Array.from(
    new Map(
      effectiveCollection
        .filter(
          (c) =>
            c.owned &&
            !c.tower &&
            c.level != null &&
            Number.isFinite(c.level) &&
            c.level >= minLevel &&
            c.elixir != null &&
            Number.isFinite(c.elixir) &&
            !excludeSet.has(c.id),
        )
        .map((c) => [c.id, { ...c, roles: c.roles.length ? c.roles : rolesFor(c.name) }]),
    ).values(),
  );

  if (pool.length < 8) {
    return errorResult(`At least 8 eligible owned cards are required (currently ${pool.length}).`, pool.length);
  }

  const byId = new Map(pool.map((c) => [c.id, c]));
  const forcedCards = includeIds.map((id) => byId.get(id)).filter((c): c is Card => !!c);
  if (forcedCards.length !== includeIds.length) {
    return errorResult("One or more locked cards are unavailable at the chosen minimum level.", pool.length);
  }
  if (forcedCards.filter(isChamp).length > 2) {
    return errorResult("A deck can contain at most 2 Champions.", pool.length);
  }

  const winPool = pool.filter((c) => hasRole(c, "Win condition"));
  if (winPool.length === 0) {
    return errorResult("No eligible Win condition card is available under your current filters.", pool.length);
  }

  // Upfront feasibility check against cheapest possible legal 8-card subset honoring locks
  const remainingSlotsNeeded = 8 - forcedCards.length;
  const remainingCheapest = [...pool]
    .filter((c) => !forcedCards.some((f) => f.id === c.id))
    .filter((c) => !(forcedCards.filter(isChamp).length >= 2 && isChamp(c)))
    .sort((a, b) => (a.elixir ?? 99) - (b.elixir ?? 99))
    .slice(0, remainingSlotsNeeded);

  if (remainingCheapest.length === remainingSlotsNeeded) {
    const cheapestSet = [...forcedCards, ...remainingCheapest];
    const minPossibleAvg = cheapestSet.reduce((s, c) => s + (c.elixir ?? 0), 0) / 8;
    const minPossibleCycle = calcFourCardCycle(cheapestSet) ?? 99;
    if (minPossibleAvg > maxElixir + 1e-6) {
      return errorResult(
        `Even with your cheapest eligible cards, minimum avg elixir is ${minPossibleAvg.toFixed(2)}, above your ${maxElixir} cap.`,
        pool.length,
      );
    }
    if (minPossibleCycle > maxCycle + 1e-6) {
      return errorResult(
        `Even with your cheapest eligible cards, minimum 4-card cycle is ${minPossibleCycle}, above your ${maxCycle} cap.`,
        pool.length,
      );
    }
  }

  const telemetry = battles.length ? summarizeCardBattleTelemetry(battles) : null;
  const maxSpent = maxElixir * 8 + 1e-6;
  const lockedSet = new Set(includeIds);
  const constraints: Constraints = {
    ...defaults,
    cap,
    maxElixir,
    minLevel,
    include: includeIds,
    exclude: excludeIds,
  };

  const powerCache = new Map<number, number>();
  const cardPower = (c: Card): number => {
    let val = powerCache.get(c.id);
    if (val === undefined) {
      val = scoreSingleCardStrength(c, cap, telemetry, formUsage, mechanics);
      powerCache.set(c.id, val);
    }
    return val;
  };

  const permitted = (cs: Card[]): boolean => {
    if (cs.length !== 8 || !legal(cs)) return false;
    if (!forcedCards.every((f) => cs.some((c) => c.id === f.id))) return false;
    if (!cs.some((c) => hasRole(c, "Win condition"))) return false;
    if (cs.reduce((sum, c) => sum + (c.elixir ?? 0), 0) > maxSpent) return false;
    if (maxCycle < 90) {
      const cycle = calcFourCardCycle(cs);
      if (cycle === null || cycle > maxCycle + 1e-6) return false;
    }
    return true;
  };

  const evalMemo = new Map<string, EvalDetail>();
  const scoreDeck = (cs: Card[]): EvalDetail => {
    const id = key(cs);
    const cached = evalMemo.get(id);
    if (cached) return cached;

    const report = assessStrategy(cs, mechanics, { focus: "balanced", battles });
    const evalSummary = evaluate(cs, constraints, mechanics);
    const mechScore = scoreDeckMechanics(cs, mechanics);
    const specialSlots = assignSpecialSlots(cs);
    const archInfo = getDeckArchetype(cs);
    const archFit = evaluateArchetypeFit(cs, mechanics);

    let totalWeight = 0;
    let weightedSum = 0;
    let lowest = 100;
    let strongCount = 0;
    let weakCount = 0;
    let penalty = 0;

    for (const s of report.scenarios) {
      const w = weights[s.id] ?? 2;
      totalWeight += w;
      weightedSum += s.score * w;
      if (s.score < lowest) lowest = s.score;
      if (s.status === "strong") strongCount += 1;
      else if (s.status === "weak") {
        weakCount += 1;
        penalty += (48 - s.score) * 0.34 + 9;
      } else {
        penalty += (72 - s.score) * 0.1;
      }
    }

    const weightedFactorScore = totalWeight > 0 ? weightedSum / totalWeight : report.score;

    // Multi-layered resilience rewards true anti-air, reset-proof tank DPS, dual spells & archetype fit
    const properAir = cs.filter((c) => isProperAirAttacker(c, mechanics));
    const resilientAir = properAir.filter((c) => isSpellResilientAir(c, mechanics));
    const reliableTank = cs.filter(isReliableTankKiller);
    const groundBruisers = cs.filter(isGroundBruiser);
    const pullBuildings = cs.filter(isPullBuilding);
    const hasSmallSpell = cs.some(isSmallSpell);
    const hasHeavySpell = cs.some(isHeavySpell);

    const resilienceTags: string[] = [];
    let resilienceBonus = 0;
    if (resilientAir.length >= 2 || (resilientAir.length >= 1 && properAir.length >= 2)) {
      resilienceBonus += 3.5;
      resilienceTags.push("Spell-Proof Air Attackers");
    }
    if (reliableTank.length >= 1) {
      resilienceBonus += 3.5;
      resilienceTags.push("Reset-Proof Tank Defense");
    }
    if (groundBruisers.length >= 1 && pullBuildings.length >= 1) {
      resilienceBonus += 2;
      resilienceTags.push("Lane Bruiser + Building Pull");
    } else if (groundBruisers.length >= 2) {
      resilienceBonus += 1.5;
      resilienceTags.push("Multi-Bruiser Ground Core");
    }
    if (hasSmallSpell && hasHeavySpell) {
      resilienceBonus += 3;
      resilienceTags.push("Dual Spell Control");
    }
    if (archFit.coherentSupport.length >= 2 && archFit.conflictNotes.length === 0) {
      resilienceBonus += 2.5;
      resilienceTags.push(`${ARCHETYPE_LABELS[archInfo.archetype]} Core`);
    }
    if (specialSlots.length >= 2) {
      resilienceTags.push(`${specialSlots.length}/3 Special Slots Active`);
    }

    const hasSiege = cs.some((c) => CONFLICT_SIEGE.has(c.name));
    const hasSlowBeatdown = cs.some((c) => CONFLICT_BEATDOWN.has(c.name));
    const conflictPenalty = (hasSiege && hasSlowBeatdown ? 20 : 0) + archFit.conflictNotes.length * 4.5;

    let synergyBonus = 0;
    if (formUsage?.synergies) {
      let pairHits = 0;
      for (let i = 0; i < cs.length; i++) {
        const synRow = formUsage.synergies[cs[i].id];
        if (!synRow) continue;
        for (let j = i + 1; j < cs.length; j++) {
          if ((synRow[cs[j].id] ?? 0) > 0) pairHits += 1;
        }
      }
      synergyBonus = Math.min(5, pairHits * 0.75);
    }

    const battleBonus = telemetry
      ? cs.reduce((acc, c) => {
          const item = telemetry.byCardId.get(c.id);
          if (!item || item.decided < 3 || item.winRate == null) return acc;
          return acc + ((item.winRate - 50) / 50) * 0.75;
        }, 0)
      : 0;

    const specialBonus = Math.min(3, specialSlots.length);
    const combatQuality = mechScore.score != null ? mechScore.score * 0.06 : 0;
    const levels = cs
      .map((c) => c.level)
      .filter((lv): lv is number => typeof lv === "number" && Number.isFinite(lv));
    const avgLevel = levels.length
      ? round1(levels.reduce((s, lv) => s + lv, 0) / levels.length)
      : null;

    const raw =
      weightedFactorScore * 0.62 +
      lowest * 0.2 +
      evalSummary.readiness * 0.1 +
      resilienceBonus +
      combatQuality +
      synergyBonus +
      specialBonus +
      Math.max(-3, Math.min(4, battleBonus)) -
      penalty -
      conflictPenalty;

    const detail: EvalDetail = {
      overallScore: round1(clamp(raw)),
      weightedFactorScore: round1(weightedFactorScore),
      lowestFactorScore: round1(lowest),
      strongCount,
      weakCount,
      avgElixir: report.avgElixir != null ? Number(report.avgElixir.toFixed(2)) : null,
      fourCardCycle: report.fourCardCycle,
      avgLevel,
      archetypeLabel: archInfo.primaryWin
        ? `${archInfo.primaryWin.name} ${ARCHETYPE_LABELS[archInfo.archetype]}`
        : ARCHETYPE_LABELS[archInfo.archetype],
      report,
      specialSlots,
      resilienceTags,
    };

    evalMemo.set(id, detail);
    return detail;
  };

  const buildSeedDecks = (maxWinCount: number): Card[][] => {
    const seeds = new Map<string, Card[]>();
    const addSeed = (cards: Card[]) => {
      if (cards.length !== 8 || !permitted(cards)) return;
      seeds.set(key(cards), cards);
    };

    const byPower = [...pool].sort((a, b) => cardPower(b) - cardPower(a));
    const winCandidates = [...winPool]
      .sort((a, b) => cardPower(b) - cardPower(a))
      .slice(0, maxWinCount);

    const pickBest = (
      used: Set<number>,
      current: Card[],
      predicate: (c: Card) => boolean,
      preferCheaper = false,
    ): Card | undefined => {
      const champCount = current.filter(isChamp).length;
      return byPower
        .filter((c) => !used.has(c.id))
        .filter((c) => !(champCount >= 2 && isChamp(c)))
        .filter(predicate)
        .sort((a, b) => {
          const penA = preferCheaper ? (a.elixir ?? 4) * 3.8 : (a.elixir ?? 4) * 0.9;
          const penB = preferCheaper ? (b.elixir ?? 4) * 3.8 : (b.elixir ?? 4) * 0.9;
          return cardPower(b) - penB - (cardPower(a) - penA);
        })[0];
    };

    for (const win of winCandidates) {
      const arch = getWinConditionArchetype(win);
      for (const preferCheaper of [false, true]) {
        const picked: Card[] = [...forcedCards];
        const used = new Set(picked.map((c) => c.id));
        if (!used.has(win.id) && !(picked.filter(isChamp).length >= 2 && isChamp(win))) {
          picked.push(win);
          used.add(win.id);
        }

        // Blueprint slots prioritized around real air attackers, ground attackers, tank defense & coherent spells
        const blueprints: ((c: Card) => boolean)[] = [
          (c) => isSpellResilientAir(c, mechanics) && !isPullBuilding(c),
          (c) => isReliableTankKiller(c),
          (c) => isGroundBruiser(c),
          (c) => isSmallSpell(c),
          (c) => isProperAirAttacker(c, mechanics) && !isPullBuilding(c),
          (c) =>
            arch === "heavy-beatdown"
              ? isHeavySpell(c) || hasRole(c, "Swarm control")
              : isPullBuilding(c) || isHeavySpell(c),
          (c) =>
            arch === "heavy-beatdown"
              ? !isPullBuilding(c) && (hasRole(c, "Swarm control") || isProperAirAttacker(c, mechanics) || isGroundBruiser(c))
              : isHeavySpell(c) || hasRole(c, "Swarm control") || hasRole(c, "Cycle"),
        ];

        for (const match of blueprints) {
          if (picked.length >= 8) break;
          const next = pickBest(used, picked, match, preferCheaper || maxCycle <= 10 || maxElixir <= 3.7);
          if (next) {
            picked.push(next);
            used.add(next.id);
          }
        }

        while (picked.length < 8) {
          const champCount = picked.filter(isChamp).length;
          const currentAudit = deckAudit(picked).passed;
          const fill = byPower
            .filter((c) => !used.has(c.id))
            .filter((c) => !(champCount >= 2 && isChamp(c)))
            .sort((a, b) => {
              const aGain = deckAudit([...picked, a]).passed - currentAudit;
              const bGain = deckAudit([...picked, b]).passed - currentAudit;
              const mult = preferCheaper || maxCycle <= 10 ? 2.6 : 1.3;
              return (
                bGain * 14 +
                cardPower(b) -
                (b.elixir ?? 4) * mult -
                (aGain * 14 + cardPower(a) - (a.elixir ?? 4) * mult)
              );
            })[0];
          if (!fill) break;
          picked.push(fill);
          used.add(fill.id);
        }

        addSeed(picked);
      }
    }

    if (options.currentDeck?.length) {
      const mappedCurrent = options.currentDeck.map((c) => byId.get(c.id)).filter((c): c is Card => !!c);
      addSeed(mappedCurrent);
    }
    for (const names of templates) {
      const tmpl = names.map((n) => pool.find((c) => c.name === n)).filter((c): c is Card => !!c);
      if (tmpl.length === 8) addSeed(tmpl);
    }
    return Array.from(seeds.values());
  };

  const finalizeResults = (optimized: Map<string, Card[]>, startMs: number): CoverageBuildResult => {
    const ranked = Array.from(optimized.values())
      .map((cs) => ({ cs, detail: scoreDeck(cs) }))
      .sort(
        (a, b) =>
          b.detail.strongCount - a.detail.strongCount ||
          a.detail.weakCount - b.detail.weakCount ||
          b.detail.overallScore - a.detail.overallScore ||
          b.detail.lowestFactorScore - a.detail.lowestFactorScore ||
          key(a.cs).localeCompare(key(b.cs)),
      );

    const chosen: typeof ranked = [];
    for (const minDiff of [2, 1]) {
      for (const entry of ranked) {
        if (chosen.length >= 5) break;
        if (chosen.some((x) => key(x.cs) === key(entry.cs))) continue;
        if (
          chosen.every(
            (existing) =>
              entry.cs.filter((c) => !existing.cs.some((e) => e.id === c.id)).length >= minDiff,
          )
        ) {
          chosen.push(entry);
        }
      }
    }

    const candidates: CoverageDeckCandidate[] = chosen.map(({ cs, detail }) => {
      const slotted = applySpecialSlotAssignments(cs);
      return {
        cards: slotted,
        overallScore: detail.overallScore,
        weightedFactorScore: detail.weightedFactorScore,
        lowestFactorScore: detail.lowestFactorScore,
        strongCount: detail.strongCount,
        weakCount: detail.weakCount,
        avgElixir: detail.avgElixir,
        fourCardCycle: detail.fourCardCycle,
        avgLevel: detail.avgLevel,
        archetypeLabel: detail.archetypeLabel,
        scenarios: detail.report.scenarios,
        specialSlots: assignSpecialSlots(slotted),
        resilienceTags: detail.resilienceTags,
        strengths: detail.report.strengths,
        risks: detail.report.risks,
        synergies: detail.report.synergies,
      };
    });

    return {
      candidates,
      eligibleCount: pool.length,
      evaluatedCount: evalMemo.size,
      elapsedMs: Math.round(Date.now() - startMs),
      issues: [],
    };
  };

  return {
    pool,
    winPool,
    forcedCards,
    lockedSet,
    permitted,
    scoreDeck,
    cardPower,
    evaluatedCount: () => evalMemo.size,
    buildSeedDecks,
    finalizeResults,
  };
}

function buildCuratedSwapPool(ctx: EngineContext, mechanics: MechanicsCatalog | null, limit: number): Card[] {
  const byPower = [...ctx.pool].sort((a, b) => ctx.cardPower(b) - ctx.cardPower(a));
  const selected = byPower.slice(0, Math.min(byPower.length, limit));
  const matchers: ((c: Card) => boolean)[] = [
    (c) => hasRole(c, "Win condition"),
    (c) => isSpellResilientAir(c, mechanics),
    (c) => isReliableTankKiller(c),
    (c) => isGroundBruiser(c) || isProperGroundAttacker(c, mechanics),
    (c) => isPullBuilding(c),
    (c) => isSmallSpell(c),
    (c) => isHeavySpell(c),
    (c) => hasRole(c, "Cycle"),
  ];
  for (const matcher of matchers) {
    for (const c of byPower.filter(matcher).slice(0, 4)) {
      if (!selected.some((x) => x.id === c.id)) selected.push(c);
    }
  }
  for (const f of ctx.forcedCards) {
    if (!selected.some((c) => c.id === f.id)) selected.push(f);
  }
  return selected;
}

/** Fast synchronous 6-factor coverage generator (ideal for unit tests and SSR). */
export function buildCoverageDecks(
  collection: Card[],
  options: CoverageBuildOptions = {},
): CoverageBuildResult {
  const startMs = Date.now();
  const built = prepareEngineContext(collection, options);
  if ("errorResult" in built) return built.errorResult;

  const seedList = built.buildSeedDecks(10);
  if (seedList.length === 0) {
    return {
      candidates: [],
      eligibleCount: built.pool.length,
      evaluatedCount: 0,
      elapsedMs: Math.round(Date.now() - startMs),
      issues: ["No legal 8-card deck met your max elixir, cycle, and lock limits."],
    };
  }

  const topSeeds = seedList
    .sort((a, b) => built.scoreDeck(b).overallScore - built.scoreDeck(a).overallScore)
    .slice(0, 12);
  const searchPool = buildCuratedSwapPool(built, options.mechanics ?? null, 48);
  const optimized = new Map<string, Card[]>();

  for (const start of topSeeds) {
    let best = [...start];
    let bestDetail = built.scoreDeck(best);
    optimized.set(key(best), best);

    for (let pass = 0; pass < 2; pass++) {
      let nextBest: Card[] | null = null;
      let nextDetail = bestDetail;
      for (let pos = 0; pos < 8; pos++) {
        if (built.lockedSet.has(best[pos].id)) continue;
        for (const candidate of searchPool) {
          if (best.some((c, i) => i !== pos && c.id === candidate.id)) continue;
          const trial = [...best];
          trial[pos] = candidate;
          if (!built.permitted(trial)) continue;
          const trialDetail = built.scoreDeck(trial);
          if (trialDetail.overallScore > nextDetail.overallScore + 0.05) {
            nextBest = trial;
            nextDetail = trialDetail;
            optimized.set(key(trial), trial);
          }
        }
      }
      if (!nextBest) break;
      best = nextBest;
      bestDetail = nextDetail;
    }
  }

  return built.finalizeResults(optimized, startMs);
}

/**
 * Exhaustive, non-blocking async 6-factor optimizer triggered on Generate:
 * 1) Multi-archetype blueprint seeding across ALL eligible win conditions
 * 2) Full-collection steepest-ascent single-card swap hill climbing (up to 5 passes)
 * 3) Bounded 2-card (2-opt) swap escape over top finalists
 * 4) Diversity filtering & special-slot assignment
 */
export async function buildCoverageDecksAsync(
  collection: Card[],
  options: CoverageBuildOptions = {},
): Promise<CoverageBuildResult> {
  const startMs = Date.now();
  const yieldTick = async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    options.signal?.throwIfAborted();
  };

  const built = prepareEngineContext(collection, options);
  if ("errorResult" in built) return built.errorResult;

  const { pool, winPool, lockedSet, permitted, scoreDeck, buildSeedDecks, finalizeResults } = built;

  let bestStrongCount = 0;
  let bestScore = 0;
  const trackBest = (cards: Card[]) => {
    const d = scoreDeck(cards);
    if (d.strongCount > bestStrongCount || (d.strongCount === bestStrongCount && d.overallScore > bestScore)) {
      bestStrongCount = d.strongCount;
      bestScore = d.overallScore;
    }
    return d;
  };

  const reportProgress = (stage: CoverageSearchStage, stageLabel: string, percent: number) => {
    options.onProgress?.({
      stage,
      stageLabel,
      percent: Math.round(Math.min(100, Math.max(0, percent))),
      evaluatedCount: built.evaluatedCount(),
      bestStrongCount,
      bestScore,
    });
  };

  reportProgress(1, `Seeding archetypes across ${winPool.length} win conditions…`, 8);
  await yieldTick();

  const rawSeeds = buildSeedDecks(winPool.length);
  if (rawSeeds.length === 0) {
    return {
      candidates: [],
      eligibleCount: pool.length,
      evaluatedCount: 0,
      elapsedMs: Math.round(Date.now() - startMs),
      issues: ["No legal 8-card deck met your max elixir, cycle, and lock limits."],
    };
  }

  const rankedSeeds = rawSeeds
    .map((cards) => ({ cards, detail: trackBest(cards) }))
    .sort(
      (a, b) =>
        b.detail.strongCount - a.detail.strongCount ||
        b.detail.overallScore - a.detail.overallScore,
    )
    .slice(0, 24);

  reportProgress(2, `Climbing every card in collection (${pool.length} cards)…`, 22);
  await yieldTick();

  const optimized = new Map<string, Card[]>();
  const climbSeeds = rankedSeeds.map((s) => s.cards);

  for (let idx = 0; idx < climbSeeds.length; idx++) {
    let best = [...climbSeeds[idx]];
    let bestDetail = trackBest(best);
    optimized.set(key(best), best);

    for (let pass = 0; pass < 5; pass++) {
      let nextBest: Card[] | null = null;
      let nextDetail = bestDetail;
      for (let pos = 0; pos < 8; pos++) {
        if (lockedSet.has(best[pos].id)) continue;
        for (const candidate of pool) {
          if (best.some((c, i) => i !== pos && c.id === candidate.id)) continue;
          const trial = [...best];
          trial[pos] = candidate;
          if (!permitted(trial)) continue;
          const trialDetail = trackBest(trial);
          if (trialDetail.overallScore > nextDetail.overallScore + 0.04) {
            nextBest = trial;
            nextDetail = trialDetail;
            optimized.set(key(trial), trial);
          }
        }
      }
      if (!nextBest) break;
      best = nextBest;
      bestDetail = nextDetail;
      await yieldTick();
    }

    reportProgress(
      2,
      `Optimizing deck lineups (${idx + 1}/${climbSeeds.length} seeds)…`,
      22 + ((idx + 1) / climbSeeds.length) * 44,
    );
    await yieldTick();
  }

  const finalists = Array.from(optimized.values())
    .sort((a, b) => scoreDeck(b).overallScore - scoreDeck(a).overallScore)
    .slice(0, 5);

  const pairPool = buildCuratedSwapPool(built, options.mechanics ?? null, 24);

  reportProgress(3, "Running 2-card swap escape search on top finalists…", 70);
  await yieldTick();

  for (let fIdx = 0; fIdx < finalists.length; fIdx++) {
    let current = [...finalists[fIdx]];
    let currentDetail = trackBest(current);

    let improved = false;
    for (let i = 0; i < 8; i++) {
      if (lockedSet.has(current[i].id)) continue;
      for (let j = i + 1; j < 8; j++) {
        if (lockedSet.has(current[j].id)) continue;
        for (let a = 0; a < pairPool.length; a++) {
          const candA = pairPool[a];
          if (current.some((c, idx) => idx !== i && idx !== j && c.id === candA.id)) continue;
          for (let b = 0; b < pairPool.length; b++) {
            const candB = pairPool[b];
            if (candA.id === candB.id) continue;
            if (current.some((c, idx) => idx !== i && idx !== j && c.id === candB.id)) continue;
            const trial = [...current];
            trial[i] = candA;
            trial[j] = candB;
            if (!permitted(trial)) continue;
            const trialDetail = trackBest(trial);
            if (trialDetail.overallScore > currentDetail.overallScore + 0.12) {
              current = trial;
              currentDetail = trialDetail;
              optimized.set(key(trial), trial);
              improved = true;
            }
          }
        }
        await yieldTick();
      }
    }

    if (improved) optimized.set(key(current), current);
    reportProgress(
      3,
      `2-card escape search (${fIdx + 1}/${finalists.length} finalists)…`,
      70 + ((fIdx + 1) / finalists.length) * 24,
    );
    await yieldTick();
  }

  reportProgress(4, "Verifying 6-factor coverage & special slots…", 96);
  await yieldTick();

  const finalized = finalizeResults(optimized, startMs);
  reportProgress(4, "Complete — top 6-factor decks ready", 100);
  return finalized;
}
