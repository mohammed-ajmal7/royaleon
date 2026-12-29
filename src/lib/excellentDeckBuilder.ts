import type { Battle, Card } from "./model";
import { withEffectiveBoostLevels } from "./cardBoost";
import { deckAudit, key, legal } from "./engine";
import { assessStrategy, type StrategyReport } from "./deckStrategy";
import { buildDeckPlaybook, type DeckPlaybook } from "./deckPlaybook";
import {
  getMechanicsRecord,
  resolveMechanics,
  statForLevel,
  type MechanicsCatalog,
} from "./mechanics";
import {
  evaluateDeckCombos,
  incrementalComboGain,
  pairComboWeight,
  topComboPartnersFor,
  type DeckComboSummary,
} from "./deckComboEngine";
import { applySpecialSlotAssignments, assignSpecialSlots, type SpecialSlotAssignment } from "./specialDeckSlots";
import { computeBattleUpgradeBonus, summarizeCardBattleTelemetry } from "./upgradeIntelligence";

export const EXCELLENT_MIN_AVG_ELIXIR = 3.0;
export const EXCELLENT_MAX_AVG_ELIXIR = 3.4;
export const EXCELLENT_MIN_CYCLE = 10;
export const EXCELLENT_MAX_CYCLE = 11;

export type ExcellentPillarKey =
  | "elixir"
  | "cycle"
  | "win"
  | "miniTank"
  | "airNormal"
  | "airSplash"
  | "groundNormal"
  | "groundSplash"
  | "spells";

export type ExcellentPillarStatus = {
  key: ExcellentPillarKey;
  label: string;
  met: boolean;
  score: number;
  cards: string[];
  detail: string;
};

export type ExcellentChampionshipMatch = {
  archetype: string;
  overlap: number;
  coreCards: string[];
  plan: string;
};

export type ExcellentCombatSummary = {
  avgLevel: number;
  minCardLevel: number;
  totalHitpoints: number;
  avgHitSpeedSeconds: number | null;
  avgHitDamage: number;
  abilityCount: number;
};

export type ExcellentDeckCandidate = {
  rank: number;
  cards: Card[];
  score: number;
  winProbability: number;
  avgElixir: number;
  fourCardCycle: number;
  hasChampionCycle: boolean;
  combatSummary: ExcellentCombatSummary;
  combos: DeckComboSummary;
  strategy: StrategyReport;
  playbook: DeckPlaybook | null;
  specialSlots: SpecialSlotAssignment[];
  pillars: ExcellentPillarStatus[];
  coreMatch: ExcellentChampionshipMatch | null;
  matchupChecklist: {
    threat: string;
    answer: string;
    ready: boolean;
  }[];
  strengths: string[];
  cautions: string[];
};

export type ExcellentDeckResult = {
  candidates: ExcellentDeckCandidate[];
  issues: string[];
  eligibleCount: number;
  strictElixirMet: boolean;
  strictCycleMet: boolean;
  evaluatedDeckCount: number;
};

const clamp = (v: number) => Math.max(0, Math.min(100, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const hasRole = (c: Card, roleName: string) => c.roles.includes(roleName);
const isChampion = (c: Card) => c.rarity.toLowerCase() === "champion";
const knownNum = (n: number | null | undefined) =>
  n !== null && n !== undefined && Number.isFinite(n) && n > 0 ? n : null;

const SMALL_SPELLS = new Set([
  "The Log",
  "Zap",
  "Arrows",
  "Giant Snowball",
  "Barbarian Barrel",
  "Royal Delivery",
  "Rage",
  "Vines",
]);

const AIR_SPLASH_TROOPS = new Set([
  "Firecracker",
  "Baby Dragon",
  "Princess",
  "Ice Wizard",
  "Executioner",
  "Wizard",
  "Witch",
  "Magic Archer",
  "Skeleton Dragons",
  "Mother Witch",
  "Electro Dragon",
  "Furnace",
  "Goblin Demolisher",
]);

const AIR_SPLASH_SPELLS = new Set([
  "Arrows",
  "Poison",
  "Tornado",
  "Giant Snowball",
  "Zap",
  "Fireball",
]);

const AIR_NORMAL_CARDS = new Set([
  "Musketeer",
  "Archers",
  "Dart Goblin",
  "Archer Queen",
  "Little Prince",
  "Electro Wizard",
  "Hunter",
  "Mega Minion",
  "Flying Machine",
  "Phoenix",
  "Minions",
  "Bats",
  "Spear Goblins",
  "Goblin Gang",
  "Three Musketeers",
  "Tesla",
  "Inferno Dragon",
  "Inferno Tower",
  "Rascals",
  "Zappies",
  "Goblinstein",
  "Spirit Empress",
]);

const GROUND_SPLASH_CARDS = new Set([
  "Valkyrie",
  "Bomb Tower",
  "Dark Prince",
  "Bowler",
  "Bomber",
  "Royal Ghost",
  "Royal Delivery",
  "Goblin Demolisher",
  "Skeleton King",
  "Firecracker",
  "Baby Dragon",
  "Magic Archer",
  "Ice Wizard",
  "Wizard",
  "Executioner",
  "Witch",
  "Princess",
  "Skeleton Dragons",
  "Electro Spirit",
  "Fire Spirit",
  "The Log",
  "Barbarian Barrel",
  "Earthquake",
  "Poison",
  "Fireball",
  "Tornado",
  "Mega Knight",
]);

const GROUND_NORMAL_CARDS = new Set([
  "Cannon",
  "Tesla",
  "Inferno Tower",
  "Goblin Cage",
  "Mini P.E.K.K.A",
  "P.E.K.K.A",
  "Mighty Miner",
  "Prince",
  "Lumberjack",
  "Knight",
  "Guards",
  "Skeletons",
  "Goblins",
  "Goblin Gang",
  "Bandit",
  "Fisherman",
  "Ice Golem",
  "Miner",
  "Hunter",
  "Archers",
  "Musketeer",
  "Dart Goblin",
  "Little Prince",
  "Archer Queen",
  "Electro Wizard",
  "Phoenix",
  "Boss Bandit",
  "Berserker",
  "Barbarians",
]);

const FAST_WIN_CONDITIONS = new Set([
  "Hog Rider",
  "Miner",
  "Wall Breakers",
  "Goblin Barrel",
  "Goblin Drill",
  "Skeleton Barrel",
  "Mortar",
  "Royal Hogs",
  "Balloon",
  "Ram Rider",
  "Battle Ram",
  "Graveyard",
  "X-Bow",
  "Royal Giant",
]);

/**
 * Researched competitive <=3.30 avg elixir fast-cycle winning cores
 * across Ultimate Champion & Grand Challenge archetypes.
 */
type ChampionshipCore = {
  archetype: string;
  winCondition: string;
  cards: string[];
  plan: string;
};

export const CHAMPIONSHIP_CYCLE_CORES: ChampionshipCore[] = [
  {
    archetype: "Hog EQ Firecracker Cycle",
    winCondition: "Hog Rider",
    cards: ["Hog Rider", "Earthquake", "Firecracker", "Mighty Miner", "Valkyrie", "Knight", "Tesla", "Bomb Tower", "Cannon", "The Log", "Barbarian Barrel", "Skeletons", "Ice Spirit", "Electro Spirit"],
    plan: "Defend cleanly with building + Mighty Miner/Valkyrie while Firecracker chips behind Hog + Earthquake.",
  },
  {
    archetype: "Classic Hog 2.6 / Musketeer Cycle",
    winCondition: "Hog Rider",
    cards: ["Hog Rider", "Ice Golem", "Knight", "Musketeer", "Cannon", "Tesla", "Fireball", "The Log", "Skeletons", "Ice Spirit"],
    plan: "Out-cycle opponent building with 1-elixir spirits & Skeletons while Musketeer anchors anti-air counterpushes.",
  },
  {
    archetype: "Royal Hogs Queen EQ (2.9)",
    winCondition: "Royal Hogs",
    cards: ["Royal Hogs", "Earthquake", "Archer Queen", "Little Prince", "Royal Delivery", "Cannon", "Bomb Tower", "Valkyrie", "The Log", "Skeletons", "Ice Spirit"],
    plan: "Lock ground pushes with Delivery + building + Queen 3-card cycle, then split Hogs + EQ on their tower.",
  },
  {
    archetype: "Miner Wall Breakers Control",
    winCondition: "Miner",
    cards: ["Miner", "Wall Breakers", "Poison", "Magic Archer", "Firecracker", "Bomb Tower", "Tesla", "Valkyrie", "Knight", "Bats", "Skeletons", "The Log", "Arrows"],
    plan: "Force defensive spells early, kite pushes with Bomb Tower/Valkyrie, and layer Miner + Wall Breakers split pressure.",
  },
  {
    archetype: "Miner Poison Lockdown",
    winCondition: "Miner",
    cards: ["Miner", "Poison", "Bomb Tower", "Inferno Tower", "Tesla", "Knight", "Valkyrie", "Little Prince", "Ice Wizard", "Baby Dragon", "Firecracker", "The Log", "Skeletons", "Bats"],
    plan: "Shut down pushes cleanly behind splash + building defense, then chip continuously with Miner + Poison.",
  },
  {
    archetype: "Hyper Log Bait Control",
    winCondition: "Goblin Barrel",
    cards: ["Goblin Barrel", "Princess", "Dart Goblin", "Goblin Gang", "Guards", "Knight", "Valkyrie", "Mighty Miner", "Inferno Tower", "Tesla", "Cannon", "The Log", "Rocket", "Fireball", "Ice Spirit"],
    plan: "Bait small spells with Princess, Dart Goblin & Gang so every Goblin Barrel punishes cleanly.",
  },
  {
    archetype: "Goblin Drill Poison Cycle",
    winCondition: "Goblin Drill",
    cards: ["Goblin Drill", "Poison", "Bomb Tower", "Tesla", "Valkyrie", "Knight", "Mighty Miner", "Firecracker", "Ice Wizard", "Magic Archer", "The Log", "Barbarian Barrel", "Skeletons", "Wall Breakers", "Electro Spirit"],
    plan: "Overwhelm single-target defenders using Drill + Poison denial while Bomb Tower & Valkyrie erase bridge spam.",
  },
  {
    archetype: "Mortar Bait / Miner Control",
    winCondition: "Mortar",
    cards: ["Mortar", "Miner", "Skeleton Barrel", "Goblin Gang", "Guards", "Knight", "Valkyrie", "Musketeer", "Archers", "Firecracker", "Dart Goblin", "Fireball", "Poison", "The Log", "Arrows", "Bats"],
    plan: "Split opponent spells across Skeleton Barrel & Gang while Mortar anchors defense and steals tower locks.",
  },
  {
    archetype: "Miner Loon 2.9 Fast Cycle",
    winCondition: "Balloon",
    cards: ["Balloon", "Miner", "Ice Golem", "Musketeer", "Archers", "Bomb Tower", "Cannon", "Tesla", "Giant Snowball", "Arrows", "Barbarian Barrel", "Skeletons", "Ice Spirit"],
    plan: "Use tight Bomb Tower/Musketeer micro defense to build elixir leads for Miner + Balloon + Snowball pushes.",
  },
  {
    archetype: "X-Bow / Queen Cycle Siege",
    winCondition: "X-Bow",
    cards: ["X-Bow", "Tesla", "Knight", "Valkyrie", "Archers", "Ice Wizard", "Fireball", "Rocket", "Tornado", "The Log", "Skeletons", "Ice Spirit", "Electro Spirit"],
    plan: "Cycle Tesla + Knight shields in double elixir and punish negative trades with protected X-Bow locks.",
  },
];

function isAirSplashCard(c: Card, mechanics: MechanicsCatalog | null): boolean {
  if (AIR_SPLASH_TROOPS.has(c.name)) return true;
  if (hasRole(c, "Spell")) return false;
  const m = resolveMechanics(c, mechanics);
  return Boolean(m?.targetsAir && knownNum(m.splashRadiusTiles) !== null);
}

function isAirNormalCard(c: Card, mechanics: MechanicsCatalog | null): boolean {
  if (AIR_NORMAL_CARDS.has(c.name)) return true;
  if (hasRole(c, "Spell") || isAirSplashCard(c, mechanics)) return false;
  const m = resolveMechanics(c, mechanics);
  return Boolean(m?.targetsAir && m.buildingsOnly !== true && !AIR_SPLASH_TROOPS.has(c.name));
}

function isGroundSplashCard(c: Card, mechanics: MechanicsCatalog | null): boolean {
  if (GROUND_SPLASH_CARDS.has(c.name)) return true;
  const m = resolveMechanics(c, mechanics);
  return Boolean(m?.targetsGround && knownNum(m.splashRadiusTiles) !== null);
}

function isGroundNormalCard(c: Card, mechanics: MechanicsCatalog | null): boolean {
  if (GROUND_NORMAL_CARDS.has(c.name)) return true;
  if (hasRole(c, "Spell")) return false;
  const m = resolveMechanics(c, mechanics);
  return Boolean(
    m?.targetsGround &&
      m.buildingsOnly !== true &&
      (hasRole(c, "Ground defense") || hasRole(c, "Tank killer") || hasRole(c, "Building")),
  );
}

function isMiniTankCard(c: Card): boolean {
  return (
    (hasRole(c, "Mini tank") ||
      c.name === "Mighty Miner" ||
      c.name === "Lumberjack" ||
      c.name === "Royal Ghost" ||
      c.name === "Monk" ||
      c.name === "Golden Knight" ||
      c.name === "Skeleton King") &&
    !hasRole(c, "Spell") &&
    (c.elixir ?? 99) <= 5
  );
}

type CardCombatProfile = {
  power: number;
  hp: number | null;
  damage: number | null;
  hitSpeed: number | null;
  hasAbility: boolean;
};

function cardCombatProfile(
  card: Card,
  benchmark: number,
  mechanics: MechanicsCatalog | null,
  battleBonus = 0,
): CardCombatProfile {
  const level = card.level ?? 0;
  const levelFit = clamp(100 - Math.max(0, benchmark - level) * 11);

  const m = resolveMechanics(card, mechanics);
  const record = getMechanicsRecord(card, mechanics);
  const group = record?.groupUnits ?? [];

  let hp = knownNum(m?.hitpoints);
  let dmg = knownNum(m?.damage);
  let hitSpeed = knownNum(m?.hitSpeedSeconds);

  if (group.length > 0) {
    let hSum = 0;
    let dSum = 0;
    let fastest: number | null = null;
    for (const member of group) {
      const cnt = Math.max(1, member.count ?? 1);
      const mh = knownNum(statForLevel(member.hpByLevel, card.level));
      const md = knownNum(statForLevel(member.damageByLevel, card.level));
      const mr = knownNum(member.hitSpeedSeconds);
      if (mh !== null) hSum += mh * cnt;
      if (md !== null) dSum += md * cnt;
      if (mr !== null && (fastest === null || mr < fastest)) fastest = mr;
    }
    if (hSum > 0) hp = hSum;
    if (dSum > 0) dmg = dSum;
    if (fastest !== null) hitSpeed = fastest;
  }

  // Factor in verified Evolution / Hero stat bonuses when unlocked
  if (record?.extraFormsByLevel && (card.evo === true || card.hero === true)) {
    const unlockedPattern =
      card.evo === true && card.hero === true
        ? /evolution|evolved|\bevo\b|hero/i
        : card.evo === true
          ? /evolution|evolved|\bevo\b/i
          : /hero/i;
    const formEntry = Object.entries(record.extraFormsByLevel).find(([form]) =>
      unlockedPattern.test(form),
    );
    if (formEntry) {
      const findFormStat = (re: RegExp) => {
        const pair = Object.entries(formEntry[1]).find(([field]) => re.test(field));
        return pair ? knownNum(statForLevel(pair[1], card.level)) : null;
      };
      const formHp = findFormStat(/^(hp|hitpoints|health)$/i);
      const formDmg = findFormStat(/^(damage|area damage|attack damage)$/i);
      if (formHp !== null && (hp === null || formHp > hp)) hp = formHp;
      if (formDmg !== null && (dmg === null || formDmg > dmg)) dmg = formDmg;
    }
  }

  const cost = Math.max(1, card.elixir ?? 3);
  const tempoFactor = cost === 3 || cost === 4 ? 11 : cost === 2 ? 9 : cost === 1 ? 6 : 2;
  const speedBonus = hitSpeed !== null ? clamp((2.0 - hitSpeed) * 18) * 0.42 : 4;
  const hpBonus = hp !== null ? Math.min(16, hp / (cost * 65)) : 3;
  const dmgBonus = dmg !== null ? Math.min(15, dmg / (cost * 28)) : 3;
  const dualTargetBonus = m?.targetsAir && m?.targetsGround ? 7 : 0;
  const splashBonus = knownNum(m?.splashRadiusTiles) ? 5 : 0;
  const hasAbility = Boolean(
    m?.specialAbility || card.evo === true || card.hero === true || isChampion(card),
  );
  const abilityBonus =
    (card.evo === true ? 6 : 0) +
    (card.hero === true ? 4.5 : 0) +
    (isChampion(card) ? 4 : 0) +
    (m?.specialAbility ? 3 : 0);

  return {
    power: clamp(
      levelFit * 0.48 +
        tempoFactor +
        speedBonus +
        hpBonus +
        dmgBonus +
        dualTargetBonus +
        splashBonus +
        abilityBonus +
        battleBonus,
    ),
    hp,
    damage: dmg,
    hitSpeed,
    hasAbility,
  };
}

function cardCombatPower(
  card: Card,
  benchmark: number,
  mechanics: MechanicsCatalog | null,
  battleBonus = 0,
): number {
  return cardCombatProfile(card, benchmark, mechanics, battleBonus).power;
}

function evaluateDeckPillars(
  cards: Card[],
  mechanics: MechanicsCatalog | null,
  benchmark: number,
  minAvgElixir: number,
  maxAvgElixir: number,
  minCycle: number,
  maxCycle: number,
  telemetryBonusById: Map<number, number>,
  battles: Battle[],
): {
  score: number;
  winProbability: number;
  avgElixir: number;
  fourCardCycle: number;
  hasChampionCycle: boolean;
  combatSummary: ExcellentCombatSummary;
  pillars: ExcellentPillarStatus[];
  coreMatch: ExcellentChampionshipMatch | null;
  combos: DeckComboSummary;
  strategy: StrategyReport;
} {
  const sortedElixir = [...cards].map((c) => c.elixir ?? 4).sort((a, b) => a - b);
  const totalElixir = cards.reduce((s, c) => s + (c.elixir ?? 4), 0);
  const avgElixir = Number((totalElixir / 8).toFixed(2));
  const fourCardCycle = sortedElixir.slice(0, 4).reduce((s, c) => s + c, 0);
  const hasChampionCycle = cards.some(isChampion);

  const wins = cards.filter((c) => hasRole(c, "Win condition"));
  const miniTanks = cards.filter(isMiniTankCard);
  const airNormal = cards.filter((c) => isAirNormalCard(c, mechanics));
  const airSplashTroops = cards.filter((c) => isAirSplashCard(c, mechanics));
  const airSplashSpells = cards.filter((c) => AIR_SPLASH_SPELLS.has(c.name));
  const groundNormal = cards.filter((c) => isGroundNormalCard(c, mechanics));
  const groundSplash = cards.filter((c) => isGroundSplashCard(c, mechanics));
  const buildings = cards.filter((c) => hasRole(c, "Building") && c.name !== "Elixir Collector");
  const smallSpells = cards.filter((c) => SMALL_SPELLS.has(c.name));
  const heavySpells = cards.filter(
    (c) => hasRole(c, "Heavy spell") || c.name === "Tornado" || c.name === "Freeze",
  );

  // Pillar 1: Excellent Average Elixir (target 3.00 to 3.40)
  const elixirMet = avgElixir >= minAvgElixir - 1e-6 && avgElixir <= maxAvgElixir + 1e-6;
  const elixirDist =
    avgElixir < minAvgElixir
      ? minAvgElixir - avgElixir
      : avgElixir > maxAvgElixir
        ? avgElixir - maxAvgElixir
        : 0;
  const elixirScore = elixirMet
    ? clamp(100 - Math.abs(avgElixir - 3.2) * 18)
    : clamp(58 - elixirDist * 68);

  // Pillar 2: Excellent 4-Card Cycle (target 10 to 11) + Champion 3-card cycle boost
  const cycleMet = fourCardCycle >= minCycle && fourCardCycle <= maxCycle;
  const cycleDist =
    fourCardCycle < minCycle
      ? minCycle - fourCardCycle
      : fourCardCycle > maxCycle
        ? fourCardCycle - maxCycle
        : 0;
  const cycleScore = clamp(
    (cycleMet ? 100 : clamp(64 - cycleDist * 14)) + (hasChampionCycle ? 4 : 0),
  );

  // Pillar 3: Win Condition & Push Enabler
  const winCount = wins.length;
  const primaryWin = wins[0] ?? null;
  const hasFastWin = wins.some((c) => FAST_WIN_CONDITIONS.has(c.name));
  const winScore = clamp(
    (winCount === 1 ? 82 : winCount === 2 ? 78 : 15) +
      (hasFastWin ? 12 : 0) +
      (primaryWin && (smallSpells.length > 0 || heavySpells.length > 0) ? 8 : 0) -
      (winCount >= 3 ? 30 : 0),
  );

  // Pillar 4: Mini Tank Frontline
  const miniTankScore = clamp(
    miniTanks.length === 0
      ? 18
      : Math.min(100, 74 + miniTanks.length * 14 + (miniTanks.some((c) => (c.elixir ?? 4) <= 3) ? 8 : 0)),
  );

  // Pillar 5: Dual Air Attack/Defense — Normal (Single Target) + Splash
  const airNormalScore = clamp(
    airNormal.length >= 2 ? 100 : airNormal.length === 1 ? 84 : 15,
  );
  const airSplashScore = clamp(
    airSplashTroops.length >= 1 && airSplashSpells.length >= 1
      ? 100
      : airSplashTroops.length >= 1
        ? 88
        : airSplashSpells.length >= 1
          ? 58
          : 15,
  );

  // Pillar 6: Dual Ground Attack/Defense — Normal (Single Target/Building) + Splash
  const groundNormalScore = clamp(
    groundNormal.length >= 2 && buildings.length >= 1
      ? 100
      : groundNormal.length >= 2
        ? 88
        : groundNormal.length === 1
          ? 70
          : 15,
  );
  const groundSplashScore = clamp(
    groundSplash.filter((c) => !hasRole(c, "Spell")).length >= 1 && smallSpells.length >= 1
      ? 100
      : groundSplash.length >= 2
        ? 86
        : groundSplash.length === 1
          ? 64
          : 18,
  );

  const spellScore = clamp(
    smallSpells.length >= 1 && heavySpells.length >= 1
      ? 100
      : smallSpells.length + heavySpells.length >= 2
        ? 78
        : smallSpells.length === 1 || heavySpells.length === 1
          ? 52
          : 12,
  );

  const combos = evaluateDeckCombos(cards, mechanics, "fast-attack");
  const strategy = assessStrategy(cards, mechanics, { focus: "fast-attack", battles });
  const audit = deckAudit(cards);

  // Find closest Championship Fast-Cycle Core match
  let bestCore: ExcellentChampionshipMatch | null = null;
  for (const core of CHAMPIONSHIP_CYCLE_CORES) {
    if (!cards.some((c) => c.name === core.winCondition)) continue;
    const matched = cards.filter((c) => core.cards.includes(c.name)).map((c) => c.name);
    if (!bestCore || matched.length > bestCore.overlap) {
      bestCore = {
        archetype: core.archetype,
        overlap: matched.length,
        coreCards: matched,
        plan: core.plan,
      };
    }
  }
  const coreBonus = bestCore ? Math.min(12, Math.max(0, bestCore.overlap - 2) * 2.4) : 0;

  // Individual card combat power, HP, hit speed, abilities & level readiness (honoring active boosts)
  const profiles = cards.map((c) =>
    cardCombatProfile(c, benchmark, mechanics, telemetryBonusById.get(c.id) ?? 0),
  );
  const combatAvg = profiles.reduce((s, p) => s + p.power, 0) / 8;
  const levels = cards.map((c) => c.level ?? 0);
  const avgLevel = Number((levels.reduce((s, n) => s + n, 0) / 8).toFixed(1));
  const minCardLevel = Math.min(...levels);
  const levelGaps = levels.map((lv) => Math.max(0, benchmark - lv));
  const biggestGap = Math.max(0, ...levelGaps);
  const levelReadiness = clamp(
    100 - (levelGaps.reduce((s, g) => s + g, 0) / 8) * 12 - biggestGap * 6,
  );
  const totalHitpoints = Math.round(
    profiles.reduce((s, p) => s + (p.hp ?? 0), 0),
  );
  const speedValues = profiles
    .map((p) => p.hitSpeed)
    .filter((v): v is number => v !== null);
  const avgHitSpeedSeconds = speedValues.length
    ? Number((speedValues.reduce((s, n) => s + n, 0) / speedValues.length).toFixed(2))
    : null;
  const dmgValues = profiles
    .map((p) => p.damage)
    .filter((v): v is number => v !== null);
  const avgHitDamage = dmgValues.length
    ? Math.round(dmgValues.reduce((s, n) => s + n, 0) / dmgValues.length)
    : 0;
  const abilityCount = profiles.filter((p) => p.hasAbility).length;

  const specialCount = cards.filter((c) => c.evo === true || c.hero === true).length;
  const specialBonus = Math.min(5, specialCount * 1.6);
  const auditPenalty = Math.max(0, 5 - audit.passed) * 5;

  // Hard bottleneck guard if ANY requested capability is missing
  const coverageScore =
    airNormalScore * 0.16 +
    airSplashScore * 0.17 +
    groundNormalScore * 0.16 +
    groundSplashScore * 0.16 +
    miniTankScore * 0.13 +
    winScore * 0.12 +
    spellScore * 0.1;

  const worstCoverage = Math.min(
    airNormalScore,
    airSplashTroops.length > 0 ? airSplashScore : airSplashScore * 0.8,
    groundNormalScore,
    groundSplashScore,
    miniTankScore,
    spellScore,
  );
  const bottleneckPenalty = worstCoverage < 45 ? (45 - worstCoverage) * 0.35 : 0;
  const spellGapPenalty = smallSpells.length >= 1 && heavySpells.length >= 1 ? 0 : 12;

  const battleTelemetryAvg =
    cards.reduce((s, c) => s + (telemetryBonusById.get(c.id) ?? 0), 0) / 8;

  const totalScore = round1(
    clamp(
      combos.comboScore * 0.27 +
        coverageScore * 0.24 +
        (elixirScore * 0.55 + cycleScore * 0.45) * 0.17 +
        combatAvg * 0.14 +
        levelReadiness * 0.12 +
        strategy.score * 0.06 +
        coreBonus +
        specialBonus -
        auditPenalty -
        bottleneckPenalty -
        spellGapPenalty,
    ),
  );

  // Grounded match-win likelihood combining levels, combat stats, abilities, combos & coverage
  const rawWinSignal =
    totalScore * 0.62 +
    levelReadiness * 0.16 +
    combos.comboScore * 0.12 +
    Math.min(10, abilityCount * 2.2) +
    battleTelemetryAvg * 0.4;
  const winProbability = round1(Math.max(35, Math.min(94, 24 + rawWinSignal * 0.66)));

  const pillars: ExcellentPillarStatus[] = [
    {
      key: "elixir",
      label: "Excellent Avg Elixir",
      met: elixirMet,
      score: round1(elixirScore),
      cards: [`${avgElixir.toFixed(2)} avg`],
      detail: elixirMet
        ? `${avgElixir.toFixed(2)} avg elixir (${minAvgElixir.toFixed(2)}–${maxAvgElixir.toFixed(2)} target)`
        : `${avgElixir.toFixed(2)} outside ${minAvgElixir.toFixed(2)}–${maxAvgElixir.toFixed(2)} band`,
    },
    {
      key: "cycle",
      label: "Excellent 4-Card Cycle",
      met: cycleMet,
      score: round1(cycleScore),
      cards: sortedElixir.slice(0, 4).map((e) => `${e}`),
      detail: cycleMet
        ? `${fourCardCycle} elixir cycle (${minCycle}–${maxCycle} target${hasChampionCycle ? " + Champion 3-card" : ""})`
        : `${fourCardCycle} elixir cycle (outside ${minCycle}–${maxCycle} band)`,
    },
    {
      key: "win",
      label: "Win Condition",
      met: winCount >= 1 && winCount <= 2,
      score: round1(winScore),
      cards: wins.map((c) => c.name),
      detail: wins.length
        ? `${wins.map((c) => c.name).join(" + ")} tower threat`
        : "Missing dedicated win condition",
    },
    {
      key: "miniTank",
      label: "Mini Tank",
      met: miniTanks.length >= 1,
      score: round1(miniTankScore),
      cards: miniTanks.map((c) => c.name),
      detail: miniTanks.length
        ? `${miniTanks.map((c) => c.name).join(", ")} frontline soak & counterpush`
        : "Missing affordable frontline mini tank",
    },
    {
      key: "airNormal",
      label: "Air Attack / Def (Normal)",
      met: airNormal.length >= 1,
      score: round1(airNormalScore),
      cards: airNormal.map((c) => c.name),
      detail: airNormal.length
        ? `${airNormal.map((c) => c.name).join(", ")} single-target air DPS`
        : "Missing single-target anti-air defender",
    },
    {
      key: "airSplash",
      label: "Air Attack / Def (Splash)",
      met: airSplashTroops.length >= 1,
      score: round1(airSplashScore),
      cards: [...airSplashTroops, ...airSplashSpells.filter((s) => !airSplashTroops.some((t) => t.id === s.id))].map((c) => c.name),
      detail: airSplashTroops.length
        ? `${airSplashTroops.map((c) => c.name).join(", ")} clears air swarms + clips defenders`
        : "Only spell-level air splash; add an air-splash unit if owned",
    },
    {
      key: "groundNormal",
      label: "Ground Attack / Def (Normal)",
      met: groundNormal.length >= 1,
      score: round1(groundNormalScore),
      cards: groundNormal.slice(0, 4).map((c) => c.name),
      detail: groundNormal.length
        ? `${groundNormal.slice(0, 3).map((c) => c.name).join(", ")} stops heavy ground tanks`
        : "Missing single-target ground tank stopper",
    },
    {
      key: "groundSplash",
      label: "Ground Attack / Def (Splash)",
      met: groundSplash.length >= 1,
      score: round1(groundSplashScore),
      cards: groundSplash.slice(0, 4).map((c) => c.name),
      detail: groundSplash.length
        ? `${groundSplash.slice(0, 3).map((c) => c.name).join(", ")} sweeps ground swarms`
        : "Missing multi-target ground splash",
    },
    {
      key: "spells",
      label: "Spell Control",
      met: smallSpells.length >= 1 && heavySpells.length >= 1,
      score: round1(spellScore),
      cards: [...smallSpells, ...heavySpells].map((c) => c.name),
      detail:
        smallSpells.length >= 1 && heavySpells.length >= 1
          ? `${smallSpells[0].name} + ${heavySpells[0].name} dual spell coverage`
          : "Need both cheap small spell and heavy/utility spell",
    },
  ];

  return {
    score: totalScore,
    winProbability,
    avgElixir,
    fourCardCycle,
    hasChampionCycle,
    combatSummary: {
      avgLevel,
      minCardLevel,
      totalHitpoints,
      avgHitSpeedSeconds,
      avgHitDamage,
      abilityCount,
    },
    pillars,
    coreMatch: bestCore,
    combos,
    strategy,
  };
}

function buildSeedCandidates(
  pool: Card[],
  forcedIds: Set<number>,
  benchmark: number,
  mechanics: MechanicsCatalog | null,
  telemetryBonusById: Map<number, number>,
): Card[][] {
  const seeds = new Map<string, Card[]>();
  const addSeed = (cs: Card[]) => {
    if (cs.length !== 8 || !legal(cs)) return;
    if (![...forcedIds].every((id) => cs.some((c) => c.id === id))) return;
    if (!cs.some((c) => hasRole(c, "Win condition"))) return;
    seeds.set(key(cs), cs);
  };

  const byPower = [...pool].sort(
    (a, b) =>
      cardCombatPower(b, benchmark, mechanics, telemetryBonusById.get(b.id) ?? 0) -
        cardCombatPower(a, benchmark, mechanics, telemetryBonusById.get(a.id) ?? 0) ||
      (a.elixir ?? 4) - (b.elixir ?? 4) ||
      a.id - b.id,
  );

  const hasOwnedHeavySpell = pool.some(
    (c) => hasRole(c, "Heavy spell") || c.name === "Tornado" || c.name === "Freeze",
  );
  const heavyOrCyclePred = (c: Card) =>
    hasOwnedHeavySpell
      ? hasRole(c, "Heavy spell") || c.name === "Tornado" || c.name === "Freeze"
      : (hasRole(c, "Cycle") && !hasRole(c, "Spell")) || (c.elixir ?? 9) <= 2;
  // 1) Championship core blueprint seeds across every owned win condition
  for (const core of CHAMPIONSHIP_CYCLE_CORES) {
    const winCard = pool.find((c) => c.name === core.winCondition);
    if (!winCard) continue;
    const picked: Card[] = [...forcedIds]
      .map((id) => pool.find((c) => c.id === id))
      .filter((c): c is Card => Boolean(c));
    const used = new Set(picked.map((c) => c.id));
    if (!used.has(winCard.id)) {
      picked.push(winCard);
      used.add(winCard.id);
    }

    const coreMatches = core.cards
      .map((name) => pool.find((c) => c.name === name))
      .filter((c): c is Card => Boolean(c && !used.has(c.id)));

    const rolePredicates: ((c: Card) => boolean)[] = [
      (c) => isMiniTankCard(c),
      (c) => isAirSplashCard(c, mechanics),
      (c) => isAirNormalCard(c, mechanics),
      (c) => isGroundNormalCard(c, mechanics),
      (c) => isGroundSplashCard(c, mechanics),
      (c) => SMALL_SPELLS.has(c.name),
      heavyOrCyclePred,
    ];

    for (const pred of rolePredicates) {
      if (picked.length >= 8) break;
      const champCount = picked.filter(isChampion).length;
      const fromCore = coreMatches
        .filter((c) => !used.has(c.id) && pred(c) && (!isChampion(c) || champCount < 2))
        .sort(
          (a, b) =>
            incrementalComboGain(b, picked) +
            cardCombatPower(b, benchmark, mechanics) * 0.25 -
            (incrementalComboGain(a, picked) + cardCombatPower(a, benchmark, mechanics) * 0.25),
        )[0];
      const fallback = fromCore
        ? fromCore
        : byPower.find(
            (c) =>
              !used.has(c.id) &&
              pred(c) &&
              (!isChampion(c) || champCount < 2) &&
              (c.elixir ?? 4) <= 4,
          );
      if (fallback) {
        picked.push(fallback);
        used.add(fallback.id);
      }
    }

    while (picked.length < 8) {
      const champCount = picked.filter(isChampion).length;
      const fill = byPower
        .filter((c) => !used.has(c.id) && (!isChampion(c) || champCount < 2))
        .sort(
          (a, b) =>
            (a.elixir ?? 4) - (b.elixir ?? 4) ||
            incrementalComboGain(b, picked) - incrementalComboGain(a, picked),
        )[0];
      if (!fill) break;
      picked.push(fill);
      used.add(fill.id);
    }

    addSeed(picked);
  }

  // 2) Combo-driven Beam Search over the 8 structural roles with strict tempo pressure
  type Partial = { cards: Card[]; ids: Set<number>; elixirSum: number; score: number };
  const slots: ((c: Card) => boolean)[] = [
    (c) => hasRole(c, "Win condition") && (c.elixir ?? 9) <= 6,
    (c) => isMiniTankCard(c),
    (c) => isAirSplashCard(c, mechanics),
    (c) => isAirNormalCard(c, mechanics),
    (c) => isGroundNormalCard(c, mechanics),
    (c) => isGroundSplashCard(c, mechanics) || (hasRole(c, "Cycle") && !hasRole(c, "Spell")),
    (c) => SMALL_SPELLS.has(c.name),
    heavyOrCyclePred,
  ];

  const forcedCards = [...forcedIds]
    .map((id) => pool.find((c) => c.id === id))
    .filter((c): c is Card => Boolean(c));
  let beam: Partial[] = [
    {
      cards: [...forcedCards],
      ids: new Set(forcedCards.map((c) => c.id)),
      elixirSum: forcedCards.reduce((s, c) => s + (c.elixir ?? 0), 0),
      score: 0,
    },
  ];

  for (let sIdx = 0; sIdx < slots.length; sIdx++) {
    const pred = slots[sIdx];
    const next: Partial[] = [];
    for (const state of beam) {
      if (state.cards.length === 8) {
        next.push(state);
        continue;
      }
      // If a forced card already fits this predicate cleanly, skip redundant add
      const alreadyHas =
        sIdx > 0 && state.cards.some((c) => pred(c) && (sIdx !== 0 || !hasRole(c, "Win condition")));
      if (alreadyHas && state.cards.length > forcedCards.length && sIdx !== 5 && sIdx !== 7) {
        // Still allow expanding, just also try top matches
      }
      const champCount = state.cards.filter(isChampion).length;
      const maxRemaining = 7 - state.cards.length;
      const minReserve = maxRemaining; // at least 1 elixir per remaining card
      const budgetLeft = EXCELLENT_MAX_AVG_ELIXIR * 8 + 1.5 - state.elixirSum - minReserve;

      const choices = byPower
        .filter(
          (c) =>
            !state.ids.has(c.id) &&
            pred(c) &&
            (!isChampion(c) || champCount < 2) &&
            (c.elixir ?? 4) <= Math.max(4, budgetLeft + 1.5),
        )
        .map((c) => {
          const comboGain = incrementalComboGain(c, state.cards) * 1.8;
          const power = cardCombatPower(c, benchmark, mechanics, telemetryBonusById.get(c.id) ?? 0) * 0.35;
          const projectedAvg = (state.elixirSum + (c.elixir ?? 4)) / (state.cards.length + 1);
          const bandBias = Math.max(0, 10 - Math.abs(projectedAvg - 3.2) * 8);
          return { card: c, stepScore: comboGain + power + bandBias };
        })
        .sort((a, b) => b.stepScore - a.stepScore || a.card.id - b.card.id)
        .slice(0, 14);

      for (const ch of choices) {
        const cards = [...state.cards, ch.card];
        if (cards.length > 8) continue;
        const ids = new Set(state.ids);
        ids.add(ch.card.id);
        next.push({
          cards,
          ids,
          elixirSum: state.elixirSum + (ch.card.elixir ?? 0),
          score: state.score + ch.stepScore,
        });
      }
    }

    if (next.length > 0) {
      const seen = new Set<string>();
      const trimmed: Partial[] = [];
      for (const item of next.sort((a, b) => b.score - a.score || a.elixirSum - b.elixirSum)) {
        const k = [...item.ids].sort((x, y) => x - y).join(",");
        if (seen.has(k)) continue;
        seen.add(k);
        trimmed.push(item);
        if (trimmed.length >= 220) break;
      }
      beam = trimmed;
    }
  }

  for (const state of beam) {
    if (state.cards.length === 8) addSeed(state.cards);
  }

  return Array.from(seeds.values());
}

/**
 * Single-playstyle Excellent Deck Builder:
 * Finds optimal 8-card combo decks featuring <= 3.30 avg elixir, <= 10 4-card cycle,
 * Mini Tank + Win Condition + Air (Splash & Normal) + Ground (Splash & Normal),
 * using deep beam seeding, 1-card swap optimization, and 2-card combo synergy swaps.
 */
export function generateExcellentDecks(
  collection: Card[],
  options: {
    cap?: number;
    minLevel?: number;
    includeIds?: number[];
    excludeIds?: number[];
    mechanics?: MechanicsCatalog | null;
    battles?: Battle[];
  } = {},
): ExcellentDeckResult {
  const cap = options.cap ?? 16;
  const minLevel = options.minLevel ?? 1;
  const excludeSet = new Set(options.excludeIds ?? []);
  const includeIds = options.includeIds ?? [];
  const mechanics = options.mechanics ?? null;
  const battles = options.battles ?? [];

  const effective = withEffectiveBoostLevels(collection);
  const pool = Array.from(
    new Map(
      effective
        .filter(
          (c) =>
            c.owned &&
            !c.tower &&
            c.level !== null &&
            Number.isInteger(c.level) &&
            c.level >= minLevel &&
            c.elixir !== null &&
            Number.isFinite(c.elixir) &&
            !excludeSet.has(c.id),
        )
        .map((c) => [c.id, { ...c, active: "base" }]),
    ).values(),
  );

  const issues: string[] = [];
  if (includeIds.some((id) => excludeSet.has(id))) {
    issues.push("A Must Include card is also listed under Avoid.");
  }
  const forcedSet = new Set(includeIds);
  for (const id of forcedSet) {
    if (!pool.some((c) => c.id === id)) {
      issues.push("A Must Include card is unavailable at your chosen minimum level.");
    }
  }
  if (pool.length < 8) {
    issues.push("At least 8 eligible owned cards are needed to assemble a deck.");
  }
  if (!pool.some((c) => hasRole(c, "Win condition"))) {
    issues.push("No owned Win condition card matches your current filters.");
  }
  if (issues.length > 0) {
    return {
      candidates: [],
      issues,
      eligibleCount: pool.length,
      strictElixirMet: false,
      strictCycleMet: false,
      evaluatedDeckCount: 0,
    };
  }

  const sortedElixirs = [...pool].map((c) => c.elixir ?? 4).sort((a, b) => a - b);
  const minPossibleAvg = sortedElixirs.slice(0, 8).reduce((s, n) => s + n, 0) / 8;
  const maxPossibleAvg = [...sortedElixirs].reverse().slice(0, 8).reduce((s, n) => s + n, 0) / 8;
  const minPossibleCycle = sortedElixirs.slice(0, 4).reduce((s, n) => s + n, 0);
  const maxPossibleCycle = [...sortedElixirs].reverse().slice(0, 4).reduce((s, n) => s + n, 0);
  const strictElixirMet =
    minPossibleAvg <= EXCELLENT_MAX_AVG_ELIXIR + 1e-6 &&
    maxPossibleAvg >= EXCELLENT_MIN_AVG_ELIXIR - 1e-6;
  const strictCycleMet =
    minPossibleCycle <= EXCELLENT_MAX_CYCLE &&
    maxPossibleCycle >= EXCELLENT_MIN_CYCLE;
  if (minPossibleAvg > EXCELLENT_MAX_AVG_ELIXIR + 1e-6) {
    issues.push(
      `Minimum possible average elixir in your filtered pool is ${minPossibleAvg.toFixed(2)} (above ${EXCELLENT_MAX_AVG_ELIXIR.toFixed(2)}). Showing the closest combo builds available.`,
    );
  }

  const benchmark = Math.max(1, ...pool.map((c) => c.level ?? 0), cap * 0.75);
  const telemetryBonusById = new Map<number, number>();
  if (battles.length > 0) {
    const summary = summarizeCardBattleTelemetry(battles);
    for (const c of pool) {
      const t = summary.byCardId.get(c.id);
      if (t && t.decided >= 3) {
        telemetryBonusById.set(c.id, clamp(computeBattleUpgradeBonus(t, c.roles.length).score * 0.15));
      }
    }
  }

  const poolById = new Map(pool.map((c) => [c.id, c]));
  const poolByName = new Map(pool.map((c) => [c.name, c]));

  const evalMemo = new Map<string, ReturnType<typeof evaluateDeckPillars>>();
  const scoreFull = (cs: Card[]) => {
    const k = key(cs);
    const cached = evalMemo.get(k);
    if (cached) return cached;
    const computed = evaluateDeckPillars(
      cs,
      mechanics,
      benchmark,
      EXCELLENT_MIN_AVG_ELIXIR,
      EXCELLENT_MAX_AVG_ELIXIR,
      EXCELLENT_MIN_CYCLE,
      EXCELLENT_MAX_CYCLE,
      telemetryBonusById,
      battles,
    );
    evalMemo.set(k, computed);
    return computed;
  };

  const seeds = buildSeedCandidates(pool, forcedSet, benchmark, mechanics, telemetryBonusById);
  const rankedPool = new Map<string, { cards: Card[]; detail: ReturnType<typeof evaluateDeckPillars> }>();
  const register = (cs: Card[]) => {
    if (cs.length !== 8 || !legal(cs)) return null;
    if (![...forcedSet].every((id) => cs.some((c) => c.id === id))) return null;
    if (!cs.some((c) => hasRole(c, "Win condition"))) return null;
    const k = key(cs);
    const existing = rankedPool.get(k);
    if (existing) return existing;
    const detail = scoreFull(cs);
    const entry = { cards: cs, detail };
    rankedPool.set(k, entry);
    return entry;
  };

  for (const seed of seeds) register(seed);

  // Heavy optimization Pass 1: Full 1-card swap polish across top seeds
  const initialTop = Array.from(rankedPool.values())
    .sort((a, b) => b.detail.score - a.detail.score)
    .slice(0, 20);

  for (const start of initialTop) {
    let best = start;
    for (let pass = 0; pass < 2; pass++) {
      let improved = best;
      for (let pos = 0; pos < 8; pos++) {
        if (forcedSet.has(best.cards[pos].id)) continue;
        for (const alt of pool) {
          if (best.cards.some((c, i) => i !== pos && c.id === alt.id)) continue;
          const trial = [...best.cards];
          trial[pos] = alt;
          if (!legal(trial)) continue;
          if (strictElixirMet) {
            const avgTrial = trial.reduce((s, c) => s + (c.elixir ?? 4), 0) / 8;
            if (avgTrial > EXCELLENT_MAX_AVG_ELIXIR + 0.15 && best.detail.avgElixir <= EXCELLENT_MAX_AVG_ELIXIR) {
              continue;
            }
          }
          const res = register(trial);
          if (res && res.detail.score > improved.detail.score + 0.05) {
            improved = res;
          }
        }
      }
      if (improved.detail.score <= best.detail.score + 0.05) break;
      best = improved;
    }

    // Heavy optimization Pass 2: Targeted 2-card combo synergy swaps
    // Finds strong Clash Royale pairs (pairWeight >= 7) that upgrade 2 slots simultaneously!
    let duoBest = best;
    for (let i = 0; i < 8; i++) {
      if (forcedSet.has(duoBest.cards[i].id)) continue;
      for (const anchorAlt of pool) {
        if (duoBest.cards.some((c, idx) => idx !== i && c.id === anchorAlt.id)) continue;
        const partners = topComboPartnersFor(anchorAlt.name, 5);
        for (const pName of partners) {
          const pCard = poolByName.get(pName);
          if (!pCard || pCard.id === anchorAlt.id || duoBest.cards.some((c) => c.id === pCard.id)) continue;
          if (pairComboWeight(anchorAlt, pCard) < 7) continue;
          for (let j = i + 1; j < 8; j++) {
            if (forcedSet.has(duoBest.cards[j].id)) continue;
            const trial = [...duoBest.cards];
            trial[i] = anchorAlt;
            trial[j] = pCard;
            if (!legal(trial)) continue;
            const avgTrial = trial.reduce((s, c) => s + (c.elixir ?? 4), 0) / 8;
            if (strictElixirMet && avgTrial > EXCELLENT_MAX_AVG_ELIXIR + 0.02) continue;
            const res = register(trial);
            if (res && res.detail.score > duoBest.detail.score + 0.15) {
              duoBest = res;
            }
          }
        }
      }
    }
  }

  // Prefer candidates meeting 3.00-3.40 avg elixir AND 10-11 4-card cycle, ranked by win likelihood & combo synergy
  const tempoTier = (d: ReturnType<typeof evaluateDeckPillars>) => {
    const inElixir =
      d.avgElixir >= EXCELLENT_MIN_AVG_ELIXIR - 1e-6 &&
      d.avgElixir <= EXCELLENT_MAX_AVG_ELIXIR + 1e-6;
    const inCycle =
      d.fourCardCycle >= EXCELLENT_MIN_CYCLE &&
      d.fourCardCycle <= EXCELLENT_MAX_CYCLE;
    return (inElixir ? 1 : 0) + (inCycle ? 1 : 0);
  };
  const allEntries = Array.from(rankedPool.values()).sort((a, b) => {
    const tierDiff = tempoTier(b.detail) - tempoTier(a.detail);
    if (tierDiff !== 0) return tierDiff;
    return (
      b.detail.winProbability - a.detail.winProbability ||
      b.detail.score - a.detail.score ||
      b.detail.combos.comboScore - a.detail.combos.comboScore ||
      key(a.cards).localeCompare(key(b.cards))
    );
  });

  // Select top 5 genuinely distinct combinations (>=2 differing cards preferred, then >=1)
  const chosen: typeof allEntries = [];
  for (const minDiff of [2, 1]) {
    for (const item of allEntries) {
      if (chosen.length >= 5) break;
      const k = key(item.cards);
      if (chosen.some((x) => key(x.cards) === k)) continue;
      if (
        chosen.every(
          (x) => item.cards.filter((c) => !x.cards.some((old) => old.id === c.id)).length >= minDiff,
        )
      ) {
        chosen.push(item);
      }
    }
  }

  const candidates: ExcellentDeckCandidate[] = chosen.map(({ cards, detail }, idx) => {
    const equipped = applySpecialSlotAssignments(cards.map((c) => poolById.get(c.id) ?? c));
    const specialSlots = assignSpecialSlots(cards);
    const playbook = buildDeckPlaybook(equipped, mechanics, "fast-attack");

    const airNorm = detail.pillars.find((p) => p.key === "airNormal");
    const airSpl = detail.pillars.find((p) => p.key === "airSplash");
    const gndNorm = detail.pillars.find((p) => p.key === "groundNormal");
    const gndSpl = detail.pillars.find((p) => p.key === "groundSplash");

    const matchupChecklist = [
      {
        threat: "LavaLoon / Balloon / Flying threats",
        answer: airNorm?.cards.length ? airNorm.cards.join(" + ") : "No dedicated single-target anti-air",
        ready: Boolean(airNorm?.met),
      },
      {
        threat: "Minion Horde / Bats / Swarm air pushes",
        answer: airSpl?.cards.length ? airSpl.cards.join(" + ") : "Limited air splash",
        ready: Boolean(airSpl?.met),
      },
      {
        threat: "Golem / Giant / Mega Knight / P.E.K.K.A",
        answer: gndNorm?.cards.length ? gndNorm.cards.join(" + ") : "No dedicated ground tank stopper",
        ready: Boolean(gndNorm?.met),
      },
      {
        threat: "Graveyard / Log Bait / Swarm spam",
        answer: gndSpl?.cards.length ? gndSpl.cards.join(" + ") : "No ground splash coverage",
        ready: Boolean(gndSpl?.met),
      },
    ];

    const strengths: string[] = [
      `Excellent ${detail.avgElixir.toFixed(2)} avg elixir & ${detail.fourCardCycle}-elixir 4-card cycle${detail.hasChampionCycle ? " (Champion 3-card cycle active)" : ""}.`,
      ...detail.strategy.strengths,
    ];
    if (detail.coreMatch) {
      strengths.unshift(
        `Matches ${detail.coreMatch.archetype} core (${detail.coreMatch.overlap} key cards): ${detail.coreMatch.plan}`,
      );
    }

    const cautions: string[] = [
      ...detail.combos.conflicts,
      ...detail.pillars.filter((p) => !p.met).map((p) => `${p.label}: ${p.detail}`),
      ...detail.strategy.risks,
    ].filter((v, i, arr) => arr.indexOf(v) === i);

    return {
      rank: idx + 1,
      cards: equipped,
      score: detail.score,
      winProbability: detail.winProbability,
      avgElixir: detail.avgElixir,
      fourCardCycle: detail.fourCardCycle,
      hasChampionCycle: detail.hasChampionCycle,
      combatSummary: detail.combatSummary,
      combos: detail.combos,
      strategy: detail.strategy,
      playbook,
      specialSlots,
      pillars: detail.pillars,
      coreMatch: detail.coreMatch,
      matchupChecklist,
      strengths: strengths.slice(0, 5),
      cautions: cautions.slice(0, 4),
    };
  });

  return {
    candidates,
    issues,
    eligibleCount: pool.length,
    strictElixirMet,
    strictCycleMet,
    evaluatedDeckCount: rankedPool.size,
  };
}
