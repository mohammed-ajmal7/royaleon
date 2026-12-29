import type { Battle, Card } from "./model";
import { withEffectiveBoostLevels } from "./cardBoost";
import type { Constraints } from "./engine";
import { evaluate, key, legal } from "./engine";
import { assessStrategy, type StrategyFocus } from "./deckStrategy";
import {
  getMechanicsRecord,
  resolveMechanics,
  statForLevel,
  type MechanicsCatalog,
} from "./mechanics";
import { mechanicsOf } from "./mechanicsScoring";
import { ownedLevelBenchmark } from "./slotReplacements";
import { analyseDeckPlaystyle, playstyleCardAffinity, type DeckPlaystyleAnalysis } from "./deckArchetypeScoring";
import { applySpecialSlotAssignments, assignSpecialSlots } from "./specialDeckSlots";
import { computeBattleUpgradeBonus, summarizeCardBattleTelemetry } from "./upgradeIntelligence";
import {
  comboPartnersInDeck,
  evaluateDeckCombos,
  incrementalComboGain,
  pairComboWeight,
  topComboPartnersFor,
  type DeckComboSummary,
} from "./deckComboEngine";

/**
 * Independent OWNED-COLLECTION generator. No top-player sample, external
 * popularity signal or fabricated combat/evolution multipliers are used.
 *
 * Each role receives a DIFFERENT card. This is a fixed balanced-control
 * blueprint, not a universal best deck or an exhaustive match simulator.
 */
export const SELF_SLOTS = [
  { id: "win", label: "Win condition", purpose: "Reliable tower damage" },
  { id: "mini", label: "Mini tank", purpose: "Absorbs ground damage" },
  { id: "air", label: "Air defender", purpose: "Sustained anti-air damage" },
  { id: "splash", label: "Air + splash", purpose: "Controls grouped air and ground troops" },
  { id: "tank", label: "Tank killer / building", purpose: "Stops high-hitpoint threats" },
  { id: "ground", label: "Ground defense", purpose: "Efficient defensive rotation" },
  { id: "small", label: "Small spell", purpose: "Swarm and bait removal" },
  { id: "heavy", label: "Heavy spell", purpose: "Support removal and spell pressure" },
] as const;
export type SelfSlotId = (typeof SELF_SLOTS)[number]["id"];

export type SelfCardComparison = {
  card: Card;
  grade: number;
  /** Relative, role-specific comparison of verified mechanics only. */
  numericScore: number | null;
  numericCoverage: number;
  specialBonus: number;
  measured: { label: string; value: number; unit: string; relative: number }[];
  hp: number | null;
  damage: number | null;
  dps: number | null;
  hitSpeed: number | null;
  range: number | null;
  splash: number | null;
  abilityRecorded: boolean | null;
  evolved: { form: string; hp: number | null; damage: number | null; dps: number | null } | null;
  target: string;
  confidence: number;
  evidence: string;
};
export type SelfSlotComparison = {
  id: SelfSlotId;
  label: string;
  purpose: string;
  chosen: SelfCardComparison;
  alternatives: SelfCardComparison[];
  considered: number;
};
export type SelfMadeCandidate = {
  cards: Card[];
  score: number;
  evaluation: ReturnType<typeof evaluate>;
  strategy: ReturnType<typeof assessStrategy>;
  playstyle: DeckPlaystyleAnalysis;
  slots: SelfSlotComparison[];
  averageRolePower: number;
  synergyScore: number;
  combos: DeckComboSummary;
  ownedEvolutionCount: number;
  suggestedEvolutions: string[];
  specialSlots: { slot:"Evolution"|"Hero"|"Wild"|"Evolved Champion"; card:string; form:"evolution"|"hero"|"champion" }[];
  warnings: string[];
};
export type SelfMadeResult = {
  candidates: SelfMadeCandidate[];
  issues: string[];
  eligibleCardCount: number;
  slotCounts: Record<SelfSlotId, number>;
  source: string | null;
};

export type ExactSlotReplacement = {
  slotId: SelfSlotId;
  slotLabel: string;
  exactRoleMatch: boolean;
  replacingCard: Card;
  candidate: SelfCardComparison;
  rank: number;
  newDeckScore: number;
  scoreDelta: number;
  newAvgElixir: number | null;
  elixirDelta: number | null;
  newFourCardCycle: number | null;
  preservedTags: string[];
  comboPartners: string[];
  reason: string;
};

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/**
 * Whole-deck cohesion is scored separately from individual card power.
 * This prevents eight individually strong cards from automatically winning
 * when they duplicate jobs, lack answers, or have an incoherent elixir curve.
 */
function scoreDeckSynergy(
  cards: Card[],
  mechanics: MechanicsCatalog | null,
  focus: StrategyFocus,
  comboSummary?: DeckComboSummary,
): number {
  const count = (predicate: (card: Card) => boolean) => cards.filter(predicate).length;
  const win = count(card => role(card, "Win condition"));
  const air = count(card => canSustainAir(card, mechanics));
  const tankAnswers = new Set(cards.filter(card => role(card, "Tank killer") || role(card, "Building")).map(card => card.id)).size;
  const ground = count(card => role(card, "Ground defense"));
  const splash = count(card => role(card, "Swarm control") && !role(card, "Spell"));
  const small = count(card => role(card, "Small spell"));
  const heavy = count(card => role(card, "Heavy spell"));
  const support = count(card => role(card, "Support"));
  const pressure = count(card => role(card, "Pressure"));
  const avg = cards.length === 8 && cards.every(card => card.elixir !== null)
    ? cards.reduce((sum, card) => sum + (card.elixir ?? 0), 0) / 8 : null;
  const fit = (value: number, target: number) =>
    clamp(100 - Math.max(0, target - value) * 32 - Math.max(0, value - target - 1) * 18);
  const factors = [
    { score: win === 1 ? 100 : win === 2 ? 62 : 15, weight: 20 },
    { score: fit(air, 2), weight: 18 },
    { score: fit(tankAnswers, 2), weight: 14 },
    { score: fit(ground, 2), weight: 10 },
    { score: fit(splash + small, 2), weight: 10 },
    { score: small > 0 && heavy > 0 ? 100 : small + heavy > 0 ? 55 : 10, weight: 12 },
    { score: focus === "heavy-push" ? fit(support, 3) : focus === "bridge-pressure" ? fit(pressure, 2) : 75, weight: 8 },
    { score: avg === null ? 35 : focus === "fast-attack"
      ? clamp(100 - Math.max(0, avg - 3.4) * 35 - Math.max(0, 2.6 - avg) * 20)
      : focus === "heavy-push"
        ? clamp(100 - Math.max(0, 4 - avg) * 28 - Math.max(0, avg - 5.2) * 28)
        : clamp(100 - Math.max(0, avg - 4.2) * 30), weight: 8 },
  ];
  const hasSiege=cards.some(c=>c.name==="X-Bow"||c.name==="Mortar");
  const hasSlowBeatdown=cards.some(c=>["Golem","Lava Hound","Electro Giant","Elixir Golem"].includes(c.name));
  const conflictPenalty=hasSiege&&hasSlowBeatdown?28:0;
  const cheapCount=count(c=>(c.elixir??99)<=2);
  const cycleAdjust=focus==="fast-attack"?Math.min(8,cheapCount*3):0;
  const structuralBalance = clamp(round(factors.reduce((sum,factor)=>sum+factor.score*factor.weight,0)/
    factors.reduce((sum,factor)=>sum+factor.weight,0)+cycleAdjust-conflictPenalty));
  const combo = comboSummary ?? evaluateDeckCombos(cards, mechanics, focus);
  let activePairs = 0;
  let strongPairBonus = 0;
  const linkCounts = new Map<number, number>();
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const w = pairComboWeight(cards[i], cards[j]);
      if (w > 0) {
        activePairs++;
        linkCounts.set(cards[i].id, (linkCounts.get(cards[i].id) ?? 0) + 1);
        linkCounts.set(cards[j].id, (linkCounts.get(cards[j].id) ?? 0) + 1);
        if (w >= 7) strongPairBonus += 1.2;
      }
    }
  }
  const isolatedCount = cards.filter((c) => (linkCounts.get(c.id) ?? 0) === 0).length;
  const pairDensity = clamp(32 + activePairs * 3.1 + Math.min(18, strongPairBonus) - isolatedCount * 8);
  return clamp(round(structuralBalance * 0.34 + combo.comboScore * 0.44 + pairDensity * 0.22));
}
const round = (n: number) => Math.round(n * 10) / 10;
const role = (c: Card, name: string) => c.roles.includes(name);
const defensiveBuildings = new Set([
  "Cannon", "Tesla", "Inferno Tower", "Bomb Tower", "Tombstone", "Goblin Cage",
]);
const isTroopOrBuilding = (c: Card) =>
  !role(c, "Spell") && !role(c, "Win condition");
const canSustainAir = (card: Card, mechanics: MechanicsCatalog | null) => {
  if (!role(card, "Air defense") || !isTroopOrBuilding(card) || role(card, "Cycle"))
    return false;
  const known = resolveMechanics(card, mechanics);
  return known?.targetsAir !== false && known?.buildingsOnly !== true;
};

/** Never substitute a ground-only splash unit for an air-splash answer. */
export function qualifiesForSelfSlot(
  slot: SelfSlotId,
  card: Card,
  mechanics: MechanicsCatalog | null = null,
  focus: StrategyFocus = "balanced",
): boolean {
  switch (slot) {
    case "win": return role(card, "Win condition");
    case "mini": return (
      role(card, "Mini tank") ||
      (focus === "bridge-pressure" && role(card, "Pressure")) ||
      (focus === "heavy-push" && role(card, "Support"))
    ) && !role(card, "Spell") && (card.elixir ?? 99) <= 5;
    case "air": return canSustainAir(card, mechanics);
    case "splash": return canSustainAir(card, mechanics) &&
      role(card, "Swarm control");
    case "tank": return role(card, "Tank killer") || defensiveBuildings.has(card.name);
    case "ground": return (
      role(card, "Ground defense") ||
      role(card, "Tank killer") ||
      (role(card, "Cycle") && !role(card, "Spell")) ||
      (role(card, "Support") && !role(card, "Spell")) ||
      (focus === "bridge-pressure" && role(card, "Pressure"))
    ) && isTroopOrBuilding(card);
    case "small": return role(card, "Small spell");
    case "heavy": return role(card, "Heavy spell") || card.name === "Tornado" || card.name === "Freeze";
  }
}

/**
 * Pure card combat evaluation based on owned/boosted Card Level, Hit Damage,
 * Hit Speed (faster attack interval = stronger), Hitpoints, and Ground/Air/Both targeting.
 * Does NOT rank cards by DPS.
 */
type MetricId =
  | "hp"
  | "damage"
  | "hitSpeed"
  | "hpPerElixir"
  | "damagePerElixir"
  | "targetScope"
  | "range"
  | "splash"
  | "unitCount"
  | "elixir";
type MetricSpec = { id: MetricId; label: string; weight: number; unit: string; lowerIsBetter?: boolean };
const METRICS: Record<SelfSlotId, readonly MetricSpec[]> = {
  win: [
    { id: "damage", label: "Hit damage", weight: 26, unit: "damage" },
    { id: "hitSpeed", label: "Hit speed", weight: 20, unit: "s", lowerIsBetter: true },
    { id: "hp", label: "Hitpoints", weight: 28, unit: "HP" },
    { id: "damagePerElixir", label: "Damage efficiency", weight: 10, unit: "dmg/elixir" },
    { id: "targetScope", label: "Ground / Air targeting", weight: 6, unit: "targets" },
    { id: "elixir", label: "Deployment cost", weight: 10, unit: "elixir", lowerIsBetter: true },
  ],
  mini: [
    { id: "hp", label: "Hitpoints", weight: 36, unit: "HP" },
    { id: "hpPerElixir", label: "HP efficiency", weight: 26, unit: "HP/elixir" },
    { id: "damage", label: "Hit damage", weight: 16, unit: "damage" },
    { id: "hitSpeed", label: "Hit speed", weight: 14, unit: "s", lowerIsBetter: true },
    { id: "elixir", label: "Deployment cost", weight: 8, unit: "elixir", lowerIsBetter: true },
  ],
  air: [
    { id: "damage", label: "Anti-air hit damage", weight: 24, unit: "damage" },
    { id: "hitSpeed", label: "Hit speed", weight: 28, unit: "s", lowerIsBetter: true },
    { id: "hp", label: "Hitpoints", weight: 14, unit: "HP" },
    { id: "targetScope", label: "Ground / Air targeting", weight: 14, unit: "targets" },
    { id: "range", label: "Attack range", weight: 14, unit: "tiles" },
    { id: "elixir", label: "Deployment cost", weight: 6, unit: "elixir", lowerIsBetter: true },
  ],
  splash: [
    { id: "splash", label: "Area radius", weight: 24, unit: "tiles" },
    { id: "damage", label: "Area hit damage", weight: 20, unit: "damage" },
    { id: "hitSpeed", label: "Hit speed", weight: 22, unit: "s", lowerIsBetter: true },
    { id: "hp", label: "Hitpoints", weight: 12, unit: "HP" },
    { id: "targetScope", label: "Ground / Air targeting", weight: 10, unit: "targets" },
    { id: "range", label: "Attack range", weight: 6, unit: "tiles" },
    { id: "elixir", label: "Deployment cost", weight: 6, unit: "elixir", lowerIsBetter: true },
  ],
  tank: [
    { id: "damage", label: "Hit damage", weight: 30, unit: "damage" },
    { id: "hitSpeed", label: "Hit speed", weight: 28, unit: "s", lowerIsBetter: true },
    { id: "hp", label: "Hitpoints", weight: 16, unit: "HP" },
    { id: "targetScope", label: "Ground / Air targeting", weight: 8, unit: "targets" },
    { id: "range", label: "Attack range", weight: 6, unit: "tiles" },
    { id: "elixir", label: "Deployment cost", weight: 12, unit: "elixir", lowerIsBetter: true },
  ],
  ground: [
    { id: "hp", label: "Hitpoints", weight: 22, unit: "HP" },
    { id: "damage", label: "Hit damage", weight: 20, unit: "damage" },
    { id: "hitSpeed", label: "Hit speed", weight: 22, unit: "s", lowerIsBetter: true },
    { id: "hpPerElixir", label: "HP efficiency", weight: 12, unit: "HP/elixir" },
    { id: "targetScope", label: "Ground / Air targeting", weight: 10, unit: "targets" },
    { id: "unitCount", label: "Unit count", weight: 4, unit: "units" },
    { id: "elixir", label: "Cycle cost", weight: 10, unit: "elixir", lowerIsBetter: true },
  ],
  small: [
    { id: "damage", label: "Spell hit damage", weight: 48, unit: "damage" },
    { id: "splash", label: "Area of effect", weight: 28, unit: "tiles" },
    { id: "targetScope", label: "Ground / Air targeting", weight: 10, unit: "targets" },
    { id: "elixir", label: "Deployment cost", weight: 14, unit: "elixir", lowerIsBetter: true },
  ],
  heavy: [
    { id: "damage", label: "Spell hit damage", weight: 52, unit: "damage" },
    { id: "splash", label: "Area of effect", weight: 24, unit: "tiles" },
    { id: "targetScope", label: "Ground / Air targeting", weight: 12, unit: "targets" },
    { id: "elixir", label: "Deployment cost", weight: 12, unit: "elixir", lowerIsBetter: true },
  ],
};
type Metrics = Record<MetricId, number | null>;
const knownNumber = (value: number | null | undefined) =>
  value !== null && value !== undefined && Number.isFinite(value) && value > 0 ?
    value : null;
function targetScopeScore(m: ReturnType<typeof resolveMechanics>): number | null {
  if (!m) return null;
  if (m.targetsAir && m.targetsGround) return 100;
  if (m.targetsAir || (m.targetsGround && !m.buildingsOnly)) return 64;
  if (m.buildingsOnly) return 54;
  return null;
}
function measuresOf(card: Card, mechanics: MechanicsCatalog | null): Metrics {
  const m = resolveMechanics(card, mechanics);
  const record = getMechanicsRecord(card, mechanics);
  const group = record?.groupUnits ?? [];
  const cost = knownNumber(card.elixir);

  let hp: number | null = knownNumber(m?.hitpoints);
  let damage: number | null = knownNumber(m?.damage);
  let hitSpeed: number | null = knownNumber(m?.hitSpeedSeconds);

  if (group.length > 0) {
    let hpSum = 0;
    let hasHp = false;
    let dmgSum = 0;
    let hasDmg = false;
    let fastestHit: number | null = null;
    for (const member of group) {
      const cnt = Math.max(1, member.count ?? 1);
      const mHp = knownNumber(statForLevel(member.hpByLevel, card.level));
      const mDmg = knownNumber(statForLevel(member.damageByLevel, card.level));
      const mRate = knownNumber(member.hitSpeedSeconds);
      if (mHp !== null) {
        hpSum += mHp * cnt;
        hasHp = true;
      }
      if (mDmg !== null) {
        dmgSum += mDmg * cnt;
        hasDmg = true;
      }
      if (mRate !== null && (fastestHit === null || mRate < fastestHit)) {
        fastestHit = mRate;
      }
    }
    if (hasHp) hp = hpSum;
    if (hasDmg) damage = dmgSum;
    if (fastestHit !== null) hitSpeed = fastestHit;
  }

  return {
    hp,
    damage,
    hitSpeed,
    hpPerElixir: hp !== null && cost !== null ? hp / cost : null,
    damagePerElixir: damage !== null && cost !== null ? damage / cost : null,
    targetScope: targetScopeScore(m),
    range: knownNumber(m?.rangeTiles),
    splash: knownNumber(m?.splashRadiusTiles),
    unitCount: knownNumber(m?.unitCount),
    elixir: cost,
  };
}
function roleProfiles(
  cards: Card[], slot: SelfSlotId, benchmark: number,
  mechanics: MechanicsCatalog | null,
): SelfCardComparison[] {
  const specs=METRICS[slot];
  const rows=cards.map(card => ({card, values:measuresOf(card, mechanics)}));
  const peaks=new Map<MetricId, number>();
  for (const spec of specs) {
    const observed=rows.map(r=>r.values[spec.id]).filter(
      (n):n is number=>n!==null);
    if (observed.length) peaks.set(spec.id, spec.lowerIsBetter ?
      Math.min(...observed) : Math.max(...observed));
  }
  const highestLevel=Math.max(benchmark,...cards.map(c=>c.level??0));
  const combatWeight=specs.filter(x=>x.id!=="elixir")
    .reduce((sum,x)=>sum+x.weight,0);
  return rows.map(({card,values})=>{
    const measured:SelfCardComparison["measured"]=[];
    let weightedSum=0,observedWeight=0,availableCombat=0;
    for(const spec of specs) {
      const value=values[spec.id], peak=peaks.get(spec.id);
      if(value===null || peak===undefined || peak<=0)continue;
      const relative=clamp(100*(spec.lowerIsBetter?peak/value:value/peak));
      weightedSum+=relative*spec.weight;
      observedWeight+=spec.weight;
      if(spec.id!=="elixir")availableCombat+=spec.weight;
      measured.push({
        label:spec.label,value:round(value),unit:spec.unit,
        relative:round(relative),
      });
    }
    const numericCoverage=combatWeight>0?availableCombat/combatWeight:0;
    const numericScore=availableCombat>0&&observedWeight>0?
      weightedSum/observedWeight:null;
    // Compare owned/boosted levels alongside hit damage, hit speed, HP, and targeting.
    const levelScore=clamp(100-Math.max(0,highestLevel-(card.level??0))*12);
    const m=resolveMechanics(card, mechanics);
    let fit=88;
    if(m?.targetsAir && m?.targetsGround) fit+=6;
    if(slot==="air" || slot==="splash")fit+=m?.targetsAir===true?6:0;
    if(slot==="splash")fit+=m?.targetsGround===true?2:0;
    if(slot==="ground")fit+=(card.elixir??99)<=3?6:0;
    if(slot==="mini")fit+=(card.elixir??99)<=3?5:0;
    if(slot==="tank")fit+=defensiveBuildings.has(card.name)?4:0;
    if(slot==="win")fit+=m?.buildingsOnly===true?6:0;
    const detail=profile(card, mechanics);
    const evo=detail.evolved;
    const improves=(evo?.hp!==null && evo?.hp!==undefined &&
      detail.hp!==null && evo.hp>detail.hp) ||
      (evo?.damage!==null && evo?.damage!==undefined &&
      detail.damage!==null && evo.damage>detail.damage);
    const specialBonus=Math.min(7,(card.evo===true?3:0)+
      (card.hero===true?2:0)+(m?.specialAbility?1:0)+(improves?1:0));
    const weight=numericScore===null?0:58*numericCoverage;
    const grade=round(clamp((levelScore*28+clamp(fit)*14+
      (numericScore??0)*weight)/(42+weight)+specialBonus));
    return {
      ...detail,grade,
      numericScore:numericScore===null?null:round(numericScore),
      numericCoverage:Math.round(numericCoverage*1000)/1000,
      specialBonus,measured,
    };
  });
}
function profile(card: Card, mechanics: MechanicsCatalog | null):
  Omit<SelfCardComparison,"grade"|"numericScore"|"numericCoverage"|
    "specialBonus"|"measured"> {
  const raw = mechanicsOf(card, mechanics);
  const m = resolveMechanics(card, mechanics);
  const record = getMechanicsRecord(card, mechanics);
  const evoForm = card.evo === true ?
    Object.entries(record?.extraFormsByLevel ?? {})
      .find(([form]) => /evolution|evolved|\bevo\b/i.test(form)) : undefined;
  const formStat = (pattern: RegExp) => {
    if (!evoForm) return null;
    const entry = Object.entries(evoForm[1]).find(([field]) => pattern.test(field));
    return entry ? statForLevel(entry[1], card.level) : null;
  };
  const evolved = evoForm ? {
    form:evoForm[0],
    hp:formStat(/^(hp|hitpoints|health)$/i),
    damage:formStat(/^(damage|area damage|attack damage)$/i),
    dps:formStat(/^(dps|damage per second)$/i),
  } : null;
  const known: string[] = [];
  if (raw.hp !== null) known.push("HP " + Math.round(raw.hp));
  if (raw.damage !== null) known.push("Damage " + Math.round(raw.damage));
  if (raw.hitSpeed !== null) known.push("Hit " + raw.hitSpeed + "s");
  if (raw.targets !== "Unknown") known.push(raw.targets);
  if (card.evo === true) known.push("Evolution unlocked");
  if (card.hero === true) known.push("Hero unlocked");
  if (m?.specialAbility) known.push("Special ability recorded");
  if (evolved && [evolved.hp,evolved.damage].some(x=>x!==null))
    known.push("Published " + evolved.form + " stats available");
  return {
    card,hp:raw.hp,damage:raw.damage,dps:raw.dps,
    hitSpeed:raw.hitSpeed,range:raw.range,splash:raw.splash,
    abilityRecorded:m?.specialAbility ?? null,evolved,
    target:raw.targets,confidence:raw.confidence,
    evidence:known.length?known.join(" · "):
      "Only owned level, elixir and editorial role are currently verified",
  };
}

/**
 * Use the same canonical slot rules and deterministic utility ranking as
 * every other deck pathway.
 */
function planSpecialSlots(cards:Card[]):{
  slot:"Evolution"|"Hero"|"Wild"|"Evolved Champion";card:string;form:"evolution"|"hero"|"champion";
}[] {
  return assignSpecialSlots(cards).map(({slot,card,form})=>({slot,card,form}));
}

type Assignment = { id: SelfSlotId; card: Card; grade: number };
type Beam = { chosen: Assignment[]; ids: Set<number>; spent: number; value: number; roleValue: number };

function buildEligibleRoleOptions(
  collection: Card[],
  q: Constraints,
  mechanics: MechanicsCatalog | null,
  focus: StrategyFocus,
): { pool: Card[]; options: Map<SelfSlotId, SelfCardComparison[]> } {
  const effectiveCollection = withEffectiveBoostLevels(collection);
  const pool = [
    ...new Map(
      effectiveCollection
        .filter(
          (c) =>
            c.owned &&
            !c.tower &&
            c.level !== null &&
            Number.isInteger(c.level) &&
            c.level >= q.minLevel &&
            c.elixir !== null &&
            Number.isFinite(c.elixir) &&
            c.elixir >= 0 &&
            !q.exclude.includes(c.id),
        )
        .map((c) => [c.id, { ...c, active: "base" }]),
    ).values(),
  ];
  const benchmark = ownedLevelBenchmark(pool);
  const options = new Map<SelfSlotId, SelfCardComparison[]>();
  for (const slot of SELF_SLOTS) {
    const eligible = pool.filter((c) => qualifiesForSelfSlot(slot.id, c, mechanics, focus));
    const matches = roleProfiles(eligible, slot.id, benchmark, mechanics).sort(
      (a, b) =>
        b.grade - a.grade ||
        (b.numericScore ?? -1) - (a.numericScore ?? -1) ||
        (b.card.level ?? 0) - (a.card.level ?? 0) ||
        a.card.id - b.card.id,
    );
    options.set(slot.id, matches);
  }
  return { pool, options };
}

function buildSelfMadeCandidate(
  orderedCards: Card[],
  slotChoiceIds: Map<SelfSlotId, number>,
  options: Map<SelfSlotId, SelfCardComparison[]>,
  q: Constraints,
  mechanics: MechanicsCatalog | null,
  focus: StrategyFocus,
  battles: Battle[],
): SelfMadeCandidate | null {
  if (!legal(orderedCards)) return null;
  const evaluation = evaluate(orderedCards, q, mechanics);
  if (evaluation.avg === null || evaluation.avg > q.maxElixir + 1e-7) return null;

  const strategy = assessStrategy(orderedCards, mechanics, { focus, battles });
  const playstyle = analyseDeckPlaystyle(orderedCards, focus, mechanics, battles);

  const slots: SelfSlotComparison[] = SELF_SLOTS.map((slot) => {
    const chosenId = slotChoiceIds.get(slot.id);
    const slotList = options.get(slot.id) ?? [];
    const matched =
      slotList.find((x) => x.card.id === chosenId) ??
      roleProfiles(
        orderedCards.filter((c) => c.id === chosenId),
        slot.id,
        ownedLevelBenchmark(orderedCards),
        mechanics,
      )[0];
    return {
      id: slot.id,
      label:
        slot.id === "mini" && focus === "bridge-pressure"
          ? "Mini tank / pressure unit"
          : slot.id === "mini" && focus === "heavy-push"
            ? "Mini tank / push support"
            : slot.label,
      purpose:
        slot.id === "ground" && focus === "bridge-pressure"
          ? "Ground response or second bridge-pressure threat"
          : slot.purpose,
      chosen: matched,
      alternatives: slotList.filter((x) => x.card.id !== matched.card.id),
      considered: slotList.length,
    };
  });

  const averageRolePower = round(
    slots.reduce((sum, s) => sum + s.chosen.grade, 0) / slots.length,
  );
  const combos = evaluateDeckCombos(orderedCards, mechanics, focus);
  const synergyScore = scoreDeckSynergy(orderedCards, mechanics, focus, combos);
  const evolutionReady = orderedCards.filter((c) => c.evo === true);
  const specialSlots = planSpecialSlots(orderedCards);
  const suggestedEvolutions = specialSlots
    .filter((x) => x.form === "evolution")
    .map((x) => x.card);
  const evolutionBonus = Math.min(3.75, specialSlots.length * 1.25);
  const extraWins = Math.max(0, orderedCards.filter((c) => role(c, "Win condition")).length - 1);
  const score = round(
    clamp(
      averageRolePower * 0.24 +
        synergyScore * 0.4 +
        playstyle.score * 0.14 +
        strategy.score * 0.12 +
        evaluation.score * 0.1 +
        evolutionBonus -
        extraWins * 2.5,
    ),
  );

  const warnings = [
    "The 2026 deck system has an Evolution, Hero and Wild slot; active forms depend on unlocked slots and the game mode.",
    "Royaleon automatically assigns eligible cards from this deck to the Evolution, Hero and Wild slots. This is an app-side deck setup and does not change your in-game account.",
    "Comparison numbers use base forms at your owned level, never invented Evolution damage multipliers.",
    "Some published combat values may lag the current balance patch.",
  ];
  if (slots.some((s) => s.chosen.confidence < 0.4)) {
    warnings.push("Incomplete HP, damage or targeting values: low-confidence comparisons are clearly marked.");
  }
  if (playstyle.score < 55) {
    warnings.push("This is the strongest legal deck found in your owned pool, but your collection cannot fully satisfy the selected playstyle.");
  }

  return {
    cards: applySpecialSlotAssignments(orderedCards),
    score,
    evaluation,
    strategy,
    playstyle,
    slots,
    averageRolePower,
    synergyScore,
    combos,
    ownedEvolutionCount: evolutionReady.length,
    suggestedEvolutions,
    specialSlots,
    warnings,
  };
}

/**
 * Bounded beam search compares EVERY eligible owned card for EVERY role.
 * It does not claim exhaustive global optimality over all 8-card permutations.
 */
export function generateSelfMadeDecks(
  collection: Card[],
  constraints: Constraints,
  mechanics: MechanicsCatalog | null = null,
  focus: StrategyFocus = "balanced",
  battles: Battle[] = [],
): SelfMadeResult {
  const issues: string[] = [];
  const slotCounts = Object.fromEntries(
    SELF_SLOTS.map(slot => [slot.id, 0]),
  ) as Record<SelfSlotId, number>;
  const empty = (): SelfMadeResult => ({
    candidates: [], issues, eligibleCardCount: 0,
    slotCounts, source: mechanics?.source ?? null,
  });
  const q = constraints;
  if (q.include.length > 8 || new Set(q.include).size !== q.include.length ||
    q.include.some(id => q.exclude.includes(id)) ||
    !Number.isFinite(q.maxElixir) || q.maxElixir <= 0) {
    issues.push("The locked, excluded or maximum-elixir filters conflict.");
    return empty();
  }
  const { pool, options } = buildEligibleRoleOptions(collection, q, mechanics, focus);
  const lockedIds = [...q.include];
  if (focus === "royal-giant" && !lockedIds.some(id =>
    pool.some(c => c.id === id && c.name === "Royal Giant"))) {
    const royalGiant = pool.find(c => c.name === "Royal Giant");
    if (!royalGiant) issues.push(
      "Royal Giant focus requires an eligible owned Royal Giant.");
    else lockedIds.push(royalGiant.id);
  }
  for (const slot of SELF_SLOTS) {
    const matches = options.get(slot.id) ?? [];
    slotCounts[slot.id] = matches.length;
    if (!matches.length)
      issues.push("No owned eligible card for " + slot.label +
        ". Review your minimum level or excluded cards.");
  }
  if (pool.length < 8) issues.push("Fewer than eight eligible owned cards.");
  const forced = new Set(lockedIds);
  for (const id of forced) {
    if (!pool.some(c => c.id === id))
      issues.push("Locked card #" + id + " is not eligible in your collection.");
    else if (!SELF_SLOTS.some(slot => options.get(slot.id)!.some(x => x.card.id === id)))
      issues.push("Locked card #" + id + " cannot fill any of the eight required roles.");
  }
  if (issues.length) return { ...empty(), eligibleCardCount: pool.length };

  // Constrained slots go first; a forced card with only one legal role is
  // reserved by the feasibility check rather than lost to beam greediness.
  const battleSummary=battles.length?summarizeCardBattleTelemetry(battles):null;
  const order=[...SELF_SLOTS].sort((a,b)=>
    options.get(a.id)!.length-options.get(b.id)!.length);
  const maxSpent=q.maxElixir*8+1e-7;
  let beam:Beam[]=[{chosen:[],ids:new Set(),spent:0,value:0,roleValue:0}];
  for(let index=0;index<order.length;index++) {
    const slot=order[index];
    const remaining=order.slice(index+1).map(s=>s.id);
    const next:Beam[]=[];
    for(const state of beam) {
      for(const candidate of options.get(slot.id)!) {
        const card=candidate.card;
        if(state.ids.has(card.id)||state.spent+(card.elixir??0)>maxSpent)
          continue;
        if(card.rarity.toLowerCase()==="champion"&&
          state.chosen.filter(x=>x.card.rarity.toLowerCase()==="champion").length>=2)
          continue;
        const ids=new Set(state.ids);
        ids.add(card.id);
        if([...forced].filter(id=>!ids.has(id)).length>remaining.length)
          continue;
        if([...forced].some(id=>!ids.has(id)&&
          !remaining.some(r=>options.get(r)!.some(x=>x.card.id===id))))
          continue;
        // Rank partial decks by measured role power plus a small,
        // playstyle-specific affinity and personal match performance so top-performing cards survive pruning.
        const affinity=playstyleCardAffinity(slot.id,card,focus);
        const telemetry=battleSummary?.byCardId.get(card.id);
        const battleNudge=telemetry&&telemetry.decided>=3
          ? Math.max(-2,Math.min(4,computeBattleUpgradeBonus(telemetry,card.roles.length).score*0.2))
          : 0;
        const comboGain=incrementalComboGain(card,state.chosen.map(x=>x.card))*1.35;
        next.push({
          chosen:[...state.chosen,{id:slot.id,card,grade:candidate.grade}],
          ids,spent:state.spent+(card.elixir??0),
          value:state.value+candidate.grade+affinity*.75+battleNudge+comboGain,
          roleValue:state.roleValue+candidate.grade,
        });
      }
    }
    // Keep a deep, win-condition-diverse beam (up to 1000 states) so strong
    // combinations across multiple archetypes survive to final 10-deck ranking.
    next.sort((a, b) => b.value - a.value ||
      a.spent - b.spent ||
      [...a.ids].sort((x,y)=>x-y).join(",").localeCompare(
        [...b.ids].sort((x,y)=>x-y).join(",")));
    const unique = new Set<string>();
    const deduped: Beam[] = [];
    const perWinCount = new Map<number, number>();
    const overflow: Beam[] = [];
    for (const s of next) {
      const id = s.chosen.map(c => c.id + ":" + c.card.id).sort().join("|");
      if (unique.has(id)) continue;
      unique.add(id);
      const winId = s.chosen.find(c => c.id === "win")?.card.id ?? 0;
      const seenWin = perWinCount.get(winId) ?? 0;
      if (seenWin < 180) {
        deduped.push(s);
        perWinCount.set(winId, seenWin + 1);
      } else {
        overflow.push(s);
      }
      if (deduped.length >= 1000) break;
    }
    beam = deduped.length >= 1000 ? deduped : [...deduped, ...overflow].slice(0, 1000);
    if (!beam.length) break;
  }

  const full: SelfMadeCandidate[] = [];
  const seen = new Set<string>();
  const tryPushCards = (orderedCards: Card[], choiceIds: Map<SelfSlotId, number>) => {
    if (!legal(orderedCards)) return null;
    const deckKey = key(orderedCards);
    if (seen.has(deckKey)) return null;
    seen.add(deckKey);
    const built = buildSelfMadeCandidate(
      orderedCards,
      choiceIds,
      options,
      q,
      mechanics,
      focus,
      battles,
    );
    if (built) full.push(built);
    return built;
  };

  for (const state of beam) {
    if (state.chosen.length !== 8 || [...forced].some(id => !state.ids.has(id)))
      continue;
    const cards = SELF_SLOTS.map(slot =>
      state.chosen.find(x => x.id === slot.id)!.card);
    const slotChoiceIds = new Map<SelfSlotId, number>(
      state.chosen.map((item) => [item.id, item.card.id]),
    );
    tryPushCards(cards, slotChoiceIds);
  }

  // Local optimization pass on the top beam seeds so single-card upgrades
  // across the full eligible pool can push suitability even higher.
  full.sort((a,b) => b.score - a.score ||
    b.playstyle.score - a.playstyle.score ||
    b.averageRolePower - a.averageRolePower ||
    key(a.cards).localeCompare(key(b.cards)));

  const topForPolish = full.slice(0, 24);
  for (const cand of topForPolish) {
    let best = cand;
    const baseIds = new Map<SelfSlotId, number>(
      best.slots.map((s) => [s.id, s.chosen.card.id]),
    );
    const baseCards = best.slots.map((s) => s.chosen.card);
    for (let sIdx = 0; sIdx < SELF_SLOTS.length; sIdx++) {
      const slot = SELF_SLOTS[sIdx];
      const oldCard = baseCards[sIdx];
      if (!oldCard || forced.has(oldCard.id)) continue;
      const wantedPartners = new Set(
        baseCards
          .filter((_, idx) => idx !== sIdx)
          .flatMap((partnerCard) => topComboPartnersFor(partnerCard.name, 10)),
      );
      const slotPool = options.get(slot.id) ?? [];
      const topByGrade = slotPool.slice(0, 14);
      const comboMatches = slotPool.filter(
        (alt) => wantedPartners.has(alt.card.name) && !topByGrade.some((x) => x.card.id === alt.card.id),
      );
      for (const alt of [...topByGrade, ...comboMatches]) {
        if (best.cards.some((c) => c.id === alt.card.id)) continue;
        const nextCards = best.slots.map((s, idx) => (idx === sIdx ? alt.card : s.chosen.card));
        const nextIds = new Map(best.slots.map((s) => [s.id, s.chosen.card.id] as const));
        nextIds.set(slot.id, alt.card.id);
        const improved = tryPushCards(nextCards, nextIds);
        if (improved && improved.score > best.score) best = improved;
      }
    }

    // Coordinated 2-slot combo polish: jointly optimize win/support/spell pairs so
    // mutually dependent combo partners unlock together.
    const pairSlotGroups: [SelfSlotId, SelfSlotId][] = [
      ["mini", "heavy"],
      ["mini", "small"],
      ["splash", "heavy"],
      ["air", "tank"],
      ["ground", "small"],
    ];
    for (const [slotAId, slotBId] of pairSlotGroups) {
      const idxA = SELF_SLOTS.findIndex((s) => s.id === slotAId);
      const idxB = SELF_SLOTS.findIndex((s) => s.id === slotBId);
      if (idxA < 0 || idxB < 0) continue;
      const currentA = best.slots[idxA]?.chosen.card;
      const currentB = best.slots[idxB]?.chosen.card;
      if (!currentA || !currentB || forced.has(currentA.id) || forced.has(currentB.id)) continue;
      const winCard = best.slots[0]?.chosen.card;
      const anchorNames = new Set(
        [winCard, currentA, currentB]
          .filter((x): x is Card => Boolean(x))
          .flatMap((x) => topComboPartnersFor(x.name, 8)),
      );
      const poolA = (options.get(slotAId) ?? [])
        .filter((alt) => anchorNames.has(alt.card.name) || (options.get(slotAId) ?? []).slice(0, 5).includes(alt))
        .slice(0, 7);
      const poolB = (options.get(slotBId) ?? [])
        .filter((alt) => anchorNames.has(alt.card.name) || (options.get(slotBId) ?? []).slice(0, 5).includes(alt))
        .slice(0, 7);
      for (const altA of poolA) {
        if (best.slots.some((s, idx) => idx !== idxA && idx !== idxB && s.chosen.card.id === altA.card.id)) continue;
        for (const altB of poolB) {
          if (altA.card.id === altB.card.id) continue;
          if (best.slots.some((s, idx) => idx !== idxA && idx !== idxB && s.chosen.card.id === altB.card.id)) continue;
          const nextCards = best.slots.map((s, idx) =>
            idx === idxA ? altA.card : idx === idxB ? altB.card : s.chosen.card,
          );
          const nextIds = new Map(best.slots.map((s) => [s.id, s.chosen.card.id] as const));
          nextIds.set(slotAId, altA.card.id);
          nextIds.set(slotBId, altB.card.id);
          const improved = tryPushCards(nextCards, nextIds);
          if (improved && improved.score > best.score) best = improved;
        }
      }
    }
    void baseIds;
  }

  full.sort((a,b) => b.score - a.score ||
    b.strategy.score - a.strategy.score ||
    b.playstyle.score - a.playstyle.score ||
    b.averageRolePower - a.averageRolePower ||
    key(a.cards).localeCompare(key(b.cards)));

  // Pick up to 10 distinct combinations: prefer >=2 card differences first,
  // then allow 1-card variations if fewer than 10 broad cores exist.
  const selected: SelfMadeCandidate[] = [];
  for (const minDiff of [2, 1]) {
    for (const candidate of full) {
      if (selected.length >= 10) break;
      const deckKey = key(candidate.cards);
      if (selected.some((existing) => key(existing.cards) === deckKey)) continue;
      if (
        selected.every(
          (existing) =>
            candidate.cards.filter((c) => !existing.cards.some((x) => x.id === c.id)).length >=
            minDiff,
        )
      ) {
        selected.push(candidate);
      }
    }
  }
  if (!selected.length) issues.push(
    "No eight distinct owned cards can fill all roles within the current lock, level and elixir limits. " +
    "Try a higher elixir cap or relax the filters.",
  );
  return {
    candidates:selected, issues, eligibleCardCount:pool.length,
    slotCounts, source:mechanics?.source ?? null,
  };
}

function qualifiesAsBackupForSlot(
  slotId: SelfSlotId,
  card: Card,
  mechanics: MechanicsCatalog | null,
): boolean {
  if (role(card, "Spell")) {
    return slotId === "small" || slotId === "heavy";
  }
  const m = resolveMechanics(card, mechanics);
  switch (slotId) {
    case "win":
      return role(card, "Win condition") || role(card, "Pressure");
    case "mini":
    case "ground":
      return (role(card, "Mini tank") || role(card, "Ground defense") || role(card, "Tank killer") || role(card, "Support")) && isTroopOrBuilding(card);
    case "air":
      return m?.buildingsOnly !== true && m?.targetsAir !== false && (role(card, "Air defense") || m?.targetsAir === true);
    case "splash":
      return role(card, "Swarm control") || canSustainAir(card, mechanics);
    case "tank":
      return role(card, "Tank killer") || defensiveBuildings.has(card.name) || role(card, "Ground defense");
    case "small":
    case "heavy":
      return false;
  }
}

/**
 * Returns up to `limit` (default 5) exact, legal replacement cards from the
 * player's eligible collection for a single chosen card in a Collection Builder deck.
 * Prioritizes exact same-role matches and fills remaining spots (up to 5) with
 * compatible substitutes if fewer than 5 strict same-slot cards are owned.
 */
export function getExactSlotReplacements(
  candidate: SelfMadeCandidate,
  targetCardId: number,
  collection: Card[],
  constraints: Constraints,
  mechanics: MechanicsCatalog | null = null,
  focus: StrategyFocus = "balanced",
  battles: Battle[] = [],
  limit = 5,
): ExactSlotReplacement[] {
  const targetSlot = candidate.slots.find((s) => s.chosen.card.id === targetCardId);
  const currentCard = candidate.cards.find((c) => c.id === targetCardId);
  if (!targetSlot || !currentCard) return [];

  // Allow replacing even if the user had previously locked targetCardId via Must Include
  const localConstraints: Constraints = {
    ...constraints,
    include: constraints.include.filter((id) => id !== targetCardId),
  };

  const { pool, options } = buildEligibleRoleOptions(collection, localConstraints, mechanics, focus);
  const poolById = new Map(pool.map((c) => [c.id, c]));
  const deckIds = new Set(candidate.cards.map((c) => c.id));
  const strictList = options.get(targetSlot.id) ?? [];
  const strictIds = new Set(strictList.map((x) => x.card.id));

  // If fewer than 5 strict slot matches are available outside the deck, also score
  // capability-compatible cards from the eligible owned pool so the user gets up to 5 choices.
  const outsideStrict = strictList.filter((x) => x.card.id !== targetCardId && !deckIds.has(x.card.id));
  const backupCards =
    outsideStrict.length >= limit
      ? []
      : pool.filter(
          (c) =>
            c.id !== targetCardId &&
            !deckIds.has(c.id) &&
            !strictIds.has(c.id) &&
            qualifiesAsBackupForSlot(targetSlot.id, c, mechanics),
        );
  const backupProfiles = backupCards.length
    ? roleProfiles(backupCards, targetSlot.id, ownedLevelBenchmark(pool), mechanics)
    : [];

  const mergedCandidates: SelfCardComparison[] = [...strictList, ...backupProfiles];

  const baseOrderedCards = candidate.slots.map(
    (s) => poolById.get(s.chosen.card.id) ?? s.chosen.card,
  );
  const baseChoiceIds = new Map<SelfSlotId, number>(
    candidate.slots.map((s) => [s.id, s.chosen.card.id]),
  );

  const scored: { item: Omit<ExactSlotReplacement, "rank">; sortScore: number; exactRoleMatch: boolean }[] = [];

  for (const alt of mergedCandidates) {
    if (alt.card.id === targetCardId || deckIds.has(alt.card.id)) continue;

    const exactRoleMatch = strictIds.has(alt.card.id);
    const trialCards = baseOrderedCards.map((c) =>
      c.id === targetCardId ? alt.card : c,
    );
    const trialChoiceIds = new Map(baseChoiceIds);
    trialChoiceIds.set(targetSlot.id, alt.card.id);

    const expandedOptions = new Map(options);
    if (!exactRoleMatch) {
      expandedOptions.set(targetSlot.id, [...strictList, alt]);
    }

    const rebuilt = buildSelfMadeCandidate(
      trialCards,
      trialChoiceIds,
      expandedOptions,
      localConstraints,
      mechanics,
      focus,
      battles,
    );
    if (!rebuilt) continue;

    const elixirDiff =
      alt.card.elixir != null && currentCard.elixir != null
        ? alt.card.elixir - currentCard.elixir
        : null;
    const sameElixirBand = elixirDiff != null && Math.abs(elixirDiff) <= 1;
    const newAvgElixir = rebuilt.evaluation.avg != null ? Number(rebuilt.evaluation.avg.toFixed(2)) : null;
    const oldAvgElixir = candidate.evaluation.avg != null ? Number(candidate.evaluation.avg.toFixed(2)) : null;
    const avgElixirDelta =
      newAvgElixir != null && oldAvgElixir != null
        ? Number((newAvgElixir - oldAvgElixir).toFixed(2))
        : null;
    const scoreDelta = round(rebuilt.score - candidate.score);
    const comboPartners = comboPartnersInDeck(alt.card, trialCards)
      .slice(0, 3)
      .map((item) => item.name);

    const preservedTags: string[] = [
      exactRoleMatch ? `Exact role: ${targetSlot.label}` : `Compatible fit: ${targetSlot.label}`,
    ];
    if (comboPartners.length > 0) preservedTags.push(`Combos with ${comboPartners.join(" & ")}`);
    if (sameElixirBand) preservedTags.push("Matching elixir curve");
    if (alt.card.evo) preservedTags.push("Evolution unlocked");
    if (alt.card.hero) preservedTags.push("Hero unlocked");

    const signedScore = `${scoreDelta >= 0 ? "+" : ""}${scoreDelta.toFixed(1)} pts`;
    const speedPart = alt.hitSpeed != null ? `${alt.hitSpeed}s hit` : "";
    const dmgPart = alt.damage != null ? `${Math.round(alt.damage)} dmg` : "";
    const hpPart = alt.hp != null ? `${Math.round(alt.hp)} HP` : "";
    const targetPart = alt.target && alt.target !== "Unknown" ? alt.target : "";
    const comboNote = comboPartners.length > 0 ? `Combos: ${comboPartners.join(", ")}` : "";
    const costNote =
      elixirDiff === null
        ? ""
        : elixirDiff === 0
          ? "Same elixir"
          : elixirDiff < 0
            ? `${Math.abs(elixirDiff)} elixir lighter`
            : `+${elixirDiff} elixir heavier`;
    const reason = [
      `Lv ${alt.card.level ?? "?"}`,
      comboNote,
      costNote,
      dmgPart,
      speedPart,
      hpPart,
      targetPart,
      signedScore,
    ]
      .filter(Boolean)
      .join(" · ");

    const sortScore =
      (exactRoleMatch ? 12 : 0) +
      rebuilt.score * 0.62 +
      rebuilt.combos.comboScore * 0.16 +
      alt.grade * 0.3 +
      comboPartners.length * 2.5 +
      (sameElixirBand ? 4 : 0) +
      (alt.card.evo ? 1.5 : 0) +
      (alt.card.hero ? 1 : 0);

    scored.push({
      sortScore,
      exactRoleMatch,
      item: {
        slotId: targetSlot.id,
        slotLabel: targetSlot.label,
        exactRoleMatch,
        replacingCard: currentCard,
        candidate: alt,
        newDeckScore: rebuilt.score,
        scoreDelta,
        newAvgElixir,
        elixirDelta: avgElixirDelta,
        newFourCardCycle: rebuilt.evaluation.cycle,
        preservedTags,
        comboPartners,
        reason,
      },
    });
  }

  return scored
    .sort(
      (a, b) =>
        Number(b.exactRoleMatch) - Number(a.exactRoleMatch) ||
        b.sortScore - a.sortScore ||
        b.item.newDeckScore - a.item.newDeckScore ||
        b.item.candidate.grade - a.item.candidate.grade ||
        a.item.candidate.card.id - b.item.candidate.card.id,
    )
    .slice(0, Math.max(0, Math.min(5, limit)))
    .map((entry, idx) => ({
      ...entry.item,
      rank: idx + 1,
    }));
}

/**
 * Applies a chosen exact replacement card onto a Collection Builder candidate
 * and recomputes all suitability, strategy, playstyle, and special-slot metadata.
 */
export function applySlotReplacementToCandidate(
  candidate: SelfMadeCandidate,
  targetCardId: number,
  replacementCardId: number,
  collection: Card[],
  constraints: Constraints,
  mechanics: MechanicsCatalog | null = null,
  focus: StrategyFocus = "balanced",
  battles: Battle[] = [],
): SelfMadeCandidate | null {
  const targetSlot = candidate.slots.find((s) => s.chosen.card.id === targetCardId);
  if (!targetSlot) return null;

  const localConstraints: Constraints = {
    ...constraints,
    include: constraints.include.filter((id) => id !== targetCardId),
  };

  const { pool, options } = buildEligibleRoleOptions(collection, localConstraints, mechanics, focus);
  const replacementCard = pool.find((c) => c.id === replacementCardId);
  if (!replacementCard) return null;
  if (candidate.cards.some((c) => c.id === replacementCardId)) return null;

  const strictList = options.get(targetSlot.id) ?? [];
  const expandedOptions = new Map(options);
  if (!strictList.some((x) => x.card.id === replacementCardId)) {
    const repProfile = roleProfiles([replacementCard], targetSlot.id, ownedLevelBenchmark(pool), mechanics)[0];
    if (repProfile) expandedOptions.set(targetSlot.id, [...strictList, repProfile]);
  }

  const poolById = new Map(pool.map((c) => [c.id, c]));
  const updatedCards = candidate.slots.map((s) =>
    s.chosen.card.id === targetCardId
      ? replacementCard
      : (poolById.get(s.chosen.card.id) ?? s.chosen.card),
  );
  const updatedChoiceIds = new Map<SelfSlotId, number>(
    candidate.slots.map((s) => [
      s.id,
      s.chosen.card.id === targetCardId ? replacementCardId : s.chosen.card.id,
    ]),
  );

  return buildSelfMadeCandidate(
    updatedCards,
    updatedChoiceIds,
    expandedOptions,
    localConstraints,
    mechanics,
    focus,
    battles,
  );
}
