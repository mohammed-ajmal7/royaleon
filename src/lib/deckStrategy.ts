import type { Battle, Card } from "./model";
import { resolveMechanics, type MechanicsCatalog } from "./mechanics";

/**
 * Explainable strategy evaluation and Clash Royale combat-role helpers.
 * These are domain-aware matchup heuristics (not a live battle simulator).
 */
export type StrategyFocus =
  | "balanced"
  | "fast-attack"
  | "heavy-push"
  | "spell-bait"
  | "bridge-pressure"
  | "defend-counterattack"
  | "royal-giant";

export const focusChoices: { value: StrategyFocus; label: string; explanation: string }[] = [
  { value: "balanced", label: "Balanced", explanation: "Equal focus on attack and defense." },
  { value: "fast-attack", label: "Fast Attack", explanation: "Quick attacks and fast card rotation." },
  { value: "heavy-push", label: "Heavy Push", explanation: "Build powerful, overwhelming pushes." },
  { value: "spell-bait", label: "Spell Bait", explanation: "Force opponents to waste their spells." },
  { value: "bridge-pressure", label: "Bridge Pressure", explanation: "Constant pressure at the bridge." },
  {
    value: "defend-counterattack",
    label: "Defend & Counterattack",
    explanation: "Defend efficiently and punish opponents.",
  },
];

export type ThreatId = "air" | "tanks" | "swarms" | "ground" | "pressure" | "rotation";

export type Scenario = {
  id: ThreatId;
  label: string;
  score: number;
  status: "strong" | "watch" | "weak";
  defenders: string[];
  explanation: string;
  caution: string | null;
};

export type BattleSignal = {
  id: "air" | "tanks" | "swarms";
  name: string;
  seen: number;
  losses: number;
  wins: number;
};

export type StrategyReport = {
  score: number;
  focus: StrategyFocus;
  headline: string;
  avgElixir: number | null;
  fourCardCycle: number | null;
  scenarios: Scenario[];
  strengths: string[];
  risks: string[];
  synergies: string[];
  cards: { id: number; name: string; why: string; data: string }[];
  limitations: string[];
  battleSignals: BattleSignal[];
};

export type ReasoningContext = {
  focus?: StrategyFocus;
  battles?: Battle[];
};

export type WinConditionArchetype =
  | "heavy-beatdown"
  | "giant-beatdown"
  | "siege"
  | "bridge-spam"
  | "bait"
  | "graveyard"
  | "balloon"
  | "control-cycle";

export const HEAVY_SPELLS = new Set([
  "Fireball",
  "Poison",
  "Lightning",
  "Rocket",
  "Earthquake",
  "Void",
]);

export const SMALL_SPELLS = new Set([
  "Arrows",
  "Zap",
  "The Log",
  "Giant Snowball",
  "Barbarian Barrel",
  "Royal Delivery",
  "Vines",
  "Goblin Curse",
  "Rage",
]);

export const DEFENSIVE_BUILDINGS = new Set([
  "Cannon",
  "Tesla",
  "Inferno Tower",
  "Bomb Tower",
  "Tombstone",
  "Goblin Cage",
]);

// Building-targeting win conditions and death-damage/reflect units whose mechanics
// flags can report targetsAir=true even though they NEVER shoot down air threats.
const NON_AIR_DEFENDERS = new Set([
  "Golem",
  "Elixir Golem",
  "Ice Golem",
  "Giant",
  "Royal Giant",
  "Goblin Giant",
  "Electro Giant",
  "Balloon",
  "Lava Hound",
  "Hog Rider",
  "Battle Ram",
  "Ram Rider",
  "Wall Breakers",
  "Goblin Barrel",
  "Goblin Drill",
  "Skeleton Barrel",
  "Rune Giant",
  "Minion Giant",
  "Royal Hogs",
  "Miner",
  "Mortar",
  "X-Bow",
  "Elixir Collector",
  "Mega Knight",
  "Giant Skeleton",
  "Mirror",
  "Clone",
  "Freeze",
  "Tornado",
]);

// Sustained, spell-resilient anti-air attackers (troops + Tesla that withstand a single Zap/Arrows/Log).
const SPELL_RESILIENT_AIR_ATTACKERS = new Set([
  "Musketeer",
  "Archers",
  "Baby Dragon",
  "Electro Dragon",
  "Electro Wizard",
  "Hunter",
  "Executioner",
  "Wizard",
  "Ice Wizard",
  "Phoenix",
  "Mega Minion",
  "Flying Machine",
  "Archer Queen",
  "Little Prince",
  "Witch",
  "Mother Witch",
  "Zappies",
  "Three Musketeers",
  "Furnace",
  "Rascals",
  "Tesla",
  "Goblinstein",
  "Spirit Empress",
  "Skeleton Dragons",
  "Inferno Dragon",
]);

// Fragile or reset-vulnerable active air attackers (still count as air attackers, but less resilient alone).
const FRAGILE_AIR_ATTACKERS = new Set([
  "Firecracker",
  "Dart Goblin",
  "Princess",
  "Magic Archer",
  "Minions",
  "Minion Horde",
  "Inferno Tower",
]);

// High-DPS ground tank killers that cannot be erased or stunned by a single Zap/Arrows/Log.
const RELIABLE_TANK_KILLERS = new Set([
  "Mini P.E.K.K.A",
  "P.E.K.K.A",
  "Hunter",
  "Prince",
  "Mighty Miner",
  "Archer Queen",
  "Lumberjack",
  "Boss Bandit",
  "Elite Barbarians",
]);

// High-DPS tank threats that are vulnerable to Zap/resets or small/medium spells.
const CONDITIONAL_TANK_KILLERS = new Set([
  "Inferno Tower",
  "Inferno Dragon",
  "Sparky",
  "Skeleton Army",
  "Barbarians",
  "Minion Horde",
  "Bats",
]);

// Sturdy ground melee/bruiser units able to soak, block bridge pressure, and trade cleanly.
const GROUND_BRUISERS = new Set([
  "Knight",
  "Valkyrie",
  "Ice Golem",
  "Dark Prince",
  "Prince",
  "Mini P.E.K.K.A",
  "P.E.K.K.A",
  "Royal Ghost",
  "Bandit",
  "Boss Bandit",
  "Mega Knight",
  "Bowler",
  "Fisherman",
  "Mighty Miner",
  "Golden Knight",
  "Monk",
  "Skeleton King",
  "Battle Healer",
  "Berserker",
  "Cannon Cart",
  "Rascals",
  "Royal Recruits",
  "Hunter",
  "Lumberjack",
  "Guards",
  "Barbarians",
  "Elite Barbarians",
  "Giant Skeleton",
  "Sparky",
]);

const SWARM_SPLASH_UNITS = new Set([
  "Valkyrie",
  "Dark Prince",
  "Bomber",
  "Wizard",
  "Ice Wizard",
  "Electro Wizard",
  "Baby Dragon",
  "Witch",
  "Princess",
  "Firecracker",
  "Magic Archer",
  "Executioner",
  "Mega Knight",
  "Giant Skeleton",
  "Sparky",
  "Bowler",
  "Royal Ghost",
  "Bomb Tower",
  "Furnace",
  "Skeleton Dragons",
  "Mother Witch",
  "Goblin Demolisher",
]);

const BEATDOWN_HEAVY = new Set(["Golem", "Lava Hound", "Electro Giant", "Elixir Golem", "Goblin Giant"]);
const BEATDOWN_GIANT = new Set(["Giant", "Royal Giant", "Rune Giant", "Minion Giant"]);
const SIEGE_WINS = new Set(["X-Bow", "Mortar"]);
const BRIDGE_SPAM_WINS = new Set(["Battle Ram", "Ram Rider", "Royal Hogs"]);
const BAIT_WINS = new Set(["Goblin Barrel", "Skeleton Barrel", "Goblin Drill", "Wall Breakers"]);

const ARCHETYPE_SUPPORT: Record<WinConditionArchetype, Set<string>> = {
  "heavy-beatdown": new Set([
    "Night Witch",
    "Baby Dragon",
    "Electro Dragon",
    "Phoenix",
    "Mega Minion",
    "Lumberjack",
    "Prince",
    "Dark Prince",
    "Mini P.E.K.K.A",
    "Skeleton Dragons",
    "Musketeer",
    "Witch",
    "Elixir Collector",
    "Tornado",
    "Lightning",
    "Fireball",
    "Arrows",
    "Zap",
    "Rage",
    "Barbarian Barrel",
    "Flying Machine",
    "Inferno Dragon",
    "Tombstone",
  ]),
  "giant-beatdown": new Set([
    "Prince",
    "Dark Prince",
    "Mini P.E.K.K.A",
    "Musketeer",
    "Mega Minion",
    "Phoenix",
    "Electro Wizard",
    "Fisherman",
    "Hunter",
    "Mother Witch",
    "Bowler",
    "Witch",
    "Night Witch",
    "Sparky",
    "Lightning",
    "Fireball",
    "Arrows",
    "Zap",
    "The Log",
    "Barbarian Barrel",
  ]),
  siege: new Set([
    "Tesla",
    "Knight",
    "Valkyrie",
    "Archers",
    "Musketeer",
    "Skeletons",
    "Ice Spirit",
    "Electro Spirit",
    "Fireball",
    "Rocket",
    "Poison",
    "The Log",
    "Arrows",
    "Tornado",
    "Ice Wizard",
  ]),
  "bridge-spam": new Set([
    "P.E.K.K.A",
    "Mega Knight",
    "Bandit",
    "Royal Ghost",
    "Dark Prince",
    "Magic Archer",
    "Electro Wizard",
    "Mother Witch",
    "Minions",
    "Firecracker",
    "Flying Machine",
    "Zappies",
    "Poison",
    "Fireball",
    "Zap",
    "Arrows",
    "Barbarian Barrel",
  ]),
  bait: new Set([
    "Princess",
    "Dart Goblin",
    "Goblin Gang",
    "Skeleton Army",
    "Guards",
    "Knight",
    "Valkyrie",
    "Mighty Miner",
    "Inferno Tower",
    "Tesla",
    "Cannon",
    "Rocket",
    "Fireball",
    "The Log",
    "Arrows",
    "Ice Spirit",
    "Skeleton Barrel",
    "Wall Breakers",
    "Miner",
  ]),
  graveyard: new Set([
    "Knight",
    "Valkyrie",
    "Ice Golem",
    "Baby Dragon",
    "Bowler",
    "Ice Wizard",
    "Executioner",
    "Witch",
    "Poison",
    "Freeze",
    "Tornado",
    "Barbarian Barrel",
    "The Log",
    "Tombstone",
    "Bomb Tower",
    "Cannon",
    "Tesla",
  ]),
  balloon: new Set([
    "Lava Hound",
    "Lumberjack",
    "Miner",
    "Baby Dragon",
    "Inferno Dragon",
    "Mega Minion",
    "Musketeer",
    "Ice Golem",
    "Freeze",
    "Snowball",
    "Giant Snowball",
    "Arrows",
    "Zap",
    "Fireball",
    "Barbarian Barrel",
    "Tesla",
    "Bomb Tower",
  ]),
  "control-cycle": new Set([
    "Musketeer",
    "Archers",
    "Firecracker",
    "Queen",
    "Archer Queen",
    "Little Prince",
    "Knight",
    "Valkyrie",
    "Ice Golem",
    "Mighty Miner",
    "Cannon",
    "Tesla",
    "Bomb Tower",
    "Inferno Tower",
    "Fireball",
    "Earthquake",
    "Poison",
    "The Log",
    "Zap",
    "Arrows",
    "Skeletons",
    "Ice Spirit",
    "Electro Spirit",
    "Bats",
  ]),
};

const score100 = (n: number) => Math.round(Math.max(0, Math.min(100, n)) * 10) / 10;
const unique = <T,>(values: T[]) => [...new Set(values)];
const names = (cards: Card[]) => cards.map((c) => c.name);
const has = (deck: Card[], name: string) => deck.some((c) => c.name === name);
const role = (c: Card, r: string) => c.roles.includes(r);
const english = (a: string[]) => (a.length ? a.join(", ") : "none identified");

export function isSmallSpell(c: Card): boolean {
  return SMALL_SPELLS.has(c.name);
}

export function isHeavySpell(c: Card): boolean {
  return HEAVY_SPELLS.has(c.name);
}

export function isPullBuilding(c: Card): boolean {
  return DEFENSIVE_BUILDINGS.has(c.name);
}

/**
 * True only for active sustained anti-air attackers (troops or Tesla/Inferno Tower),
 * strictly excluding building-targeting tanks with death damage (Golem, Lava Hound, etc.),
 * spirits, one-shot cycle bait, and spells.
 */
export function isProperAirAttacker(c: Card, mechanics?: MechanicsCatalog | null): boolean {
  if (SMALL_SPELLS.has(c.name) || HEAVY_SPELLS.has(c.name) || NON_AIR_DEFENDERS.has(c.name)) {
    return false;
  }
  if (role(c, "Cycle") || c.name === "Goblin Gang") {
    return false;
  }
  if (SPELL_RESILIENT_AIR_ATTACKERS.has(c.name) || FRAGILE_AIR_ATTACKERS.has(c.name)) {
    return true;
  }
  const m = resolveMechanics(c, mechanics);
  if (m?.buildingsOnly === true || m?.targetsAir === false) return false;
  if (m?.kind === "Spell") return false;
  if (m?.targetsAir === true) {
    // Only trust generic targetsAir when the unit is ranged or explicitly marked Air defense
    return role(c, "Air defense") || (m.rangeTiles != null && m.rangeTiles >= 2);
  }
  return role(c, "Air defense");
}

export function isSpellResilientAir(c: Card, mechanics?: MechanicsCatalog | null): boolean {
  if (!isProperAirAttacker(c, mechanics)) return false;
  if (FRAGILE_AIR_ATTACKERS.has(c.name)) return false;
  if (SPELL_RESILIENT_AIR_ATTACKERS.has(c.name)) return true;
  const m = resolveMechanics(c, mechanics);
  // Treat higher-HP sustained air attackers as spell-resilient even for newer cards
  return m?.hitpoints != null ? m.hitpoints >= 600 : role(c, "Air defense");
}

export function isReliableTankKiller(c: Card): boolean {
  return RELIABLE_TANK_KILLERS.has(c.name);
}

export function isConditionalTankKiller(c: Card): boolean {
  return CONDITIONAL_TANK_KILLERS.has(c.name) || (role(c, "Tank killer") && !RELIABLE_TANK_KILLERS.has(c.name));
}

export function isGroundBruiser(c: Card): boolean {
  return GROUND_BRUISERS.has(c.name);
}

export function isProperGroundAttacker(c: Card, mechanics?: MechanicsCatalog | null): boolean {
  if (SMALL_SPELLS.has(c.name) || HEAVY_SPELLS.has(c.name) || role(c, "Building") || c.name === "Elixir Collector") {
    return false;
  }
  if (role(c, "Win condition") && !["Miner", "P.E.K.K.A", "Mega Knight", "Mortar", "Royal Giant"].includes(c.name)) {
    return false;
  }
  if (GROUND_BRUISERS.has(c.name)) return true;
  const m = resolveMechanics(c, mechanics);
  if (m?.kind === "Spell" || m?.buildingsOnly === true) return false;
  return role(c, "Ground defense") || role(c, "Tank killer");
}

export function getWinConditionArchetype(c: Card): WinConditionArchetype {
  if (BEATDOWN_HEAVY.has(c.name)) return "heavy-beatdown";
  if (BEATDOWN_GIANT.has(c.name)) return "giant-beatdown";
  if (SIEGE_WINS.has(c.name)) return "siege";
  if (BRIDGE_SPAM_WINS.has(c.name)) return "bridge-spam";
  if (BAIT_WINS.has(c.name)) return "bait";
  if (c.name === "Graveyard") return "graveyard";
  if (c.name === "Balloon") return "balloon";
  return "control-cycle";
}

export function getDeckArchetype(deck: Card[]): {
  primaryWin: Card | null;
  archetype: WinConditionArchetype;
  wins: Card[];
} {
  const wins = deck.filter((c) => role(c, "Win condition"));
  const primaryWin =
    [...wins].sort((a, b) => (b.elixir ?? 0) - (a.elixir ?? 0))[0] ?? null;
  const archetype = primaryWin ? getWinConditionArchetype(primaryWin) : "control-cycle";
  return { primaryWin, archetype, wins };
}

export function evaluateArchetypeFit(
  deck: Card[],
  mechanics?: MechanicsCatalog | null,
): {
  fitScore: number;
  coherentSupport: Card[];
  conflictNotes: string[];
  archetype: WinConditionArchetype;
} {
  const { primaryWin, archetype, wins } = getDeckArchetype(deck);
  if (!primaryWin) {
    return {
      fitScore: 0,
      coherentSupport: [],
      conflictNotes: ["No repeatable win condition identified."],
      archetype,
    };
  }

  const supportSet = ARCHETYPE_SUPPORT[archetype];
  const others = deck.filter((c) => c.id !== primaryWin.id);
  const coherentSupport = others.filter((c) => supportSet.has(c.name));
  const cheap = others.filter(isSmallSpell);
  const big = others.filter(isHeavySpell);
  const conflictNotes: string[] = [];

  let base = wins.length === 1 ? 42 : wins.length === 2 ? 36 : 20;
  if (wins.length > 2) conflictNotes.push("Too many win conditions split elixir and weaken defense.");

  // Check coherent archetype support count
  base += Math.min(4, coherentSupport.length) * 11;
  if (cheap.length > 0) base += 8;
  if (big.length > 0 || (archetype === "bait" && (has(deck, "Rocket") || has(deck, "Goblin Barrel")))) {
    base += 8;
  }

  const cycleOnlyCount = others.filter(
    (c) => ["Skeletons", "Ice Spirit", "Electro Spirit", "Fire Spirit", "Heal Spirit"].includes(c.name),
  ).length;

  if (archetype === "heavy-beatdown") {
    const hasPassiveBuilding = others.some((c) => ["Inferno Tower", "Tesla", "X-Bow", "Mortar"].includes(c.name));
    if (hasPassiveBuilding) {
      base -= 22;
      conflictNotes.push(`${primaryWin.name} beatdown loses push elixir when paired with passive/siege buildings.`);
    }
    if (cycleOnlyCount >= 2) {
      base -= 16;
      conflictNotes.push(`${primaryWin.name} needs heavy counterpush support rather than multiple 1-elixir cycle fillers.`);
    }
    const heavyFollowers = coherentSupport.filter((c) => !isSmallSpell(c) && !isHeavySpell(c));
    if (heavyFollowers.length < 2) {
      base -= 14;
      conflictNotes.push(`${primaryWin.name} lacks dedicated beatdown follow-up troops behind the tank.`);
    }
  } else if (archetype === "siege") {
    if (others.some((c) => BEATDOWN_HEAVY.has(c.name))) {
      base -= 28;
      conflictNotes.push("Slow beatdown tank clashes directly with siege gameplan.");
    }
    if (!others.some(isGroundBruiser)) {
      base -= 12;
      conflictNotes.push("Siege needs a sturdy mini-tank to protect the X-Bow/Mortar at the bridge.");
    }
  } else if (archetype === "balloon" && !has(deck, "Lava Hound") && !has(deck, "Lumberjack") && !has(deck, "Miner") && !others.some(isGroundBruiser)) {
    base -= 12;
    conflictNotes.push("Balloon lacks a tanky partner or fast spell combo to force tower locks.");
  } else if (archetype === "graveyard" && !big.some((c) => ["Poison", "Freeze"].includes(c.name))) {
    base -= 8;
    conflictNotes.push("Graveyard prefers Poison or Freeze to punish defending swarms.");
  }

  // Fallback mechanics support check for newer win-condition cards
  if (coherentSupport.length === 0) {
    const fallbackSupport = others.filter((c) => isProperAirAttacker(c, mechanics) || isGroundBruiser(c));
    base += Math.min(2, fallbackSupport.length) * 6;
  }

  return {
    fitScore: score100(base),
    coherentSupport,
    conflictNotes,
    archetype,
  };
}

const simpleGameRole = (c: Card, mechanics?: MechanicsCatalog | null) => {
  const parts: string[] = [];
  if (role(c, "Win condition")) parts.push("main tower pressure");
  if (isReliableTankKiller(c)) parts.push("spell-proof tank killer");
  else if (isConditionalTankKiller(c)) parts.push("conditional tank threat");
  if (isProperAirAttacker(c, mechanics)) parts.push("sustained anti-air");
  if (SWARM_SPLASH_UNITS.has(c.name) || (role(c, "Swarm control") && !isSmallSpell(c) && !isHeavySpell(c))) {
    parts.push("splash clearance");
  }
  if (isGroundBruiser(c)) parts.push("ground lane fighter");
  else if (isProperGroundAttacker(c, mechanics)) parts.push("ground defense");
  if (isPullBuilding(c)) parts.push("pulling/holding enemy pushes");
  if (role(c, "Cycle")) parts.push("cheap rotation");
  if (isSmallSpell(c)) parts.push("fast spell utility");
  if (isHeavySpell(c)) parts.push("heavy spell pressure");
  return parts.slice(0, 3);
};

/** Public battle results identify card presence, not placement or why a player lost. */
export function observedThreats(battles: Battle[]): BattleSignal[] {
  const oneVsOne = battles
    .filter((b) => b.team.length === 1 && b.opponent.length === 1 && (b.outcome === "win" || b.outcome === "loss"))
    .slice(0, 50);
  const definitions: { id: BattleSignal["id"]; name: string; match: (c: Card) => boolean }[] = [
    {
      id: "air",
      name: "Air-heavy threats",
      match: (c) =>
        [
          "Balloon",
          "Lava Hound",
          "Inferno Dragon",
          "Electro Dragon",
          "Baby Dragon",
          "Phoenix",
          "Minion Horde",
          "Minions",
          "Flying Machine",
          "Skeleton Dragons",
        ].includes(c.name),
    },
    {
      id: "tanks",
      name: "Large ground pushes",
      match: (c) =>
        ["Golem", "Giant", "Royal Giant", "Goblin Giant", "Electro Giant", "Mega Knight", "P.E.K.K.A", "Giant Skeleton"].includes(
          c.name,
        ),
    },
    {
      id: "swarms",
      name: "Swarm or bait pressure",
      match: (c) =>
        ["Goblin Barrel", "Skeleton Army", "Goblin Gang", "Minion Horde", "Bats", "Royal Recruits", "Graveyard", "Minions"].includes(
          c.name,
        ),
    },
  ];
  return definitions.map((d) => {
    const matches = oneVsOne.filter((b) => b.opponent.some((p) => p.cards.some(d.match)));
    return {
      id: d.id,
      name: d.name,
      seen: matches.length,
      losses: matches.filter((b) => b.outcome === "loss").length,
      wins: matches.filter((b) => b.outcome === "win").length,
    };
  });
}

export function assessStrategy(
  deck: Card[],
  mechanics?: MechanicsCatalog | null,
  context: ReasoningContext = {},
): StrategyReport {
  const focus = context.focus ?? "balanced";
  const avg =
    deck.length === 8 && deck.every((c) => c.elixir !== null)
      ? deck.reduce((sum, c) => sum + (c.elixir ?? 0), 0) / 8
      : null;
  const four =
    deck.length >= 4 && deck.every((c) => c.elixir !== null)
      ? [...deck]
          .sort((a, b) => (a.elixir ?? 0) - (b.elixir ?? 0))
          .slice(0, 4)
          .reduce((sum, c) => sum + (c.elixir ?? 0), 0)
      : null;

  // 1. Proper air attackers (excludes building-only/death-damage tanks, spirits, spells)
  const air = deck.filter((c) => isProperAirAttacker(c, mechanics));
  const resilientAir = air.filter((c) => isSpellResilientAir(c, mechanics) && !isPullBuilding(c));
  const nonBuildingAir = air.filter((c) => !isPullBuilding(c));
  const antiAirBuilding = air.filter((c) => isPullBuilding(c));

  // 2. Proper tank killers (reliable reset-proof vs conditional Zap/spell-vulnerable)
  const reliableTank = deck.filter(isReliableTankKiller);
  const conditionalTank = deck.filter((c) => !isReliableTankKiller(c) && isConditionalTankKiller(c));
  const pullBuildings = deck.filter(isPullBuilding);
  const allTank = unique([...reliableTank, ...conditionalTank].map((c) => c.id))
    .map((id) => deck.find((c) => c.id === id)!)
    .filter(Boolean);

  // 3. Swarm & bait control
  const splash = deck.filter(
    (c) => (SWARM_SPLASH_UNITS.has(c.name) || role(c, "Swarm control")) && !isSmallSpell(c) && !isHeavySpell(c),
  );
  const cheap = deck.filter(isSmallSpell);
  const big = deck.filter(isHeavySpell);

  // 4. Proper ground attackers & lane defenders
  const groundBruisers = deck.filter(isGroundBruiser);
  const groundAttackers = deck.filter((c) => isProperGroundAttacker(c, mechanics));

  // 5. Win condition & coherent archetype push support
  const wins = deck.filter((c) => role(c, "Win condition"));
  const archFit = evaluateArchetypeFit(deck, mechanics);
  const cycle = deck.filter((c) => role(c, "Cycle"));

  const warnings: string[] = [];
  const synergies: string[] = [];
  const scenarios: Scenario[] = [];

  const add = (
    id: ThreatId,
    label: string,
    value: number,
    defenders: Card[],
    explanation: string,
    caution: string | null = null,
  ) => {
    const score = score100(value);
    scenarios.push({
      id,
      label,
      score,
      status: score >= 72 ? "strong" : score >= 48 ? "watch" : "weak",
      defenders: unique(names(defenders)),
      explanation,
      caution,
    });
  };

  // Factor 1: Heavy air attackers
  let airScore =
    Math.min(2, nonBuildingAir.length) * 26 +
    Math.min(2, resilientAir.length) * 14 +
    (antiAirBuilding.length ? 16 : 0) +
    (nonBuildingAir.some((c) => isReliableTankKiller(c) || c.name === "Inferno Dragon") ? 6 : 0);
  if (nonBuildingAir.length === 0 && antiAirBuilding.length === 0) airScore = 0;
  else if (nonBuildingAir.length === 1 && antiAirBuilding.length === 0) {
    airScore = Math.min(airScore, resilientAir.length ? 54 : 44);
  } else if (resilientAir.length === 0 && antiAirBuilding.every((c) => c.name === "Inferno Tower")) {
    airScore = Math.min(airScore, 66);
  }
  const airCaution =
    air.length === 0
      ? "Zero active air attackers leaves Balloon and Lava Hound uncontested."
      : resilientAir.length === 0
        ? "All current air answers are fragile to Arrows/Zap/resets — add a spell-resilient ranged air attacker."
        : air.length < 2
          ? "A single air attacker can be spelled or pulled away."
          : null;
  const airExplanation = air.length
    ? `${english(names(air))} provide active anti-air damage${resilientAir.length >= 2 ? " with multi-card spell resilience" : resilientAir.length === 1 ? " with spell-resilient core coverage" : " (spell-vulnerable alone)"}.`
    : "No active air attacker identified — death-damage tanks and spells do not replace true anti-air units.";
  add("air", "Heavy air attackers", airScore, air, airExplanation, airCaution);

  // Factor 2: Giant tanks / big pushes
  let tankScore =
    Math.min(2, reliableTank.length) * 38 +
    (reliableTank.length === 0 ? Math.min(2, conditionalTank.length) * 24 : Math.min(1, conditionalTank.length) * 16) +
    (pullBuildings.length ? 18 : 0) +
    (groundBruisers.length && (reliableTank.length || conditionalTank.length) ? 8 : 0);
  if (reliableTank.length === 0 && conditionalTank.length >= 1) {
    // Inferno Tower / Skarmy / Bats / IDrag alone can be disrupted by Zap + Arrows
    tankScore = Math.min(tankScore, pullBuildings.length && conditionalTank.length >= 2 ? 68 : 60);
  }
  const tankDefenders = unique([...allTank, ...pullBuildings].map((c) => c.id))
    .map((id) => deck.find((c) => c.id === id)!)
    .filter(Boolean);
  const tankCaution =
    allTank.length === 0
      ? "Missing a dedicated high-DPS tank killer for Golem, P.E.K.K.A, or Giant pushes."
      : reliableTank.length === 0
        ? `${english(names(conditionalTank))} can threaten tanks, but Zap/Arrows/resets can disrupt all your tank answers.`
        : null;
  const tankExplanation = allTank.length
    ? `${english(names(allTank))}${pullBuildings.length && !allTank.every((c) => pullBuildings.includes(c)) ? ` + ${english(names(pullBuildings.filter((b) => !allTank.includes(b))))} kite/pull` : ""} contest high-HP tank pushes${reliableTank.length ? " with reset-proof DPS" : " (reset/spell-sensitive)"}.`
    : "No dedicated high-DPS tank killer identified.";
  add("tanks", "Giant tanks / big pushes", tankScore, tankDefenders, tankExplanation, tankCaution);

  // Factor 3: Swarms / bait
  const swarmScore =
    Math.min(2, splash.length) * 27 +
    Math.min(2, cheap.length) * 24 +
    (big.length ? 8 : 0) +
    (splash.some((c) => isProperAirAttacker(c, mechanics)) ? 10 : 0);
  const swarmDefenders = unique([...splash, ...cheap].map((c) => c.id))
    .map((id) => deck.find((c) => c.id === id)!)
    .filter(Boolean);
  add(
    "swarms",
    "Swarms / bait",
    swarmScore,
    swarmDefenders,
    splash.length || cheap.length
      ? `${splash.length ? `Splash: ${english(names(splash))}` : "No troop splash"}${cheap.length ? ` · Fast spells: ${english(names(cheap))}` : ""}.`
      : "Swarm and bait cleanup is missing.",
    !cheap.length ? "No low-cost spell to clean Goblin Barrel / Skeletons / Bats for positive trades." : null,
  );

  // Factor 4: Ground attackers & lane defense (separated cleanly from win conditions!)
  let groundScore =
    Math.min(2, groundBruisers.length) * 30 +
    Math.min(2, Math.max(0, groundAttackers.length - groundBruisers.length)) * 12 +
    (pullBuildings.length ? 22 : 0) +
    (groundAttackers.some((c) => isReliableTankKiller(c)) ? 12 : 0);
  if (groundBruisers.length === 0 && groundAttackers.length > 0) {
    groundScore = Math.min(groundScore, 64);
  }
  const groundDefenders = unique([...groundBruisers, ...pullBuildings, ...groundAttackers].map((c) => c.id))
    .map((id) => deck.find((c) => c.id === id)!)
    .filter(Boolean);
  const groundExplanation =
    groundBruisers.length || pullBuildings.length
      ? `${groundBruisers.length ? english(names(groundBruisers)) : english(names(groundAttackers))} anchor ground lanes${pullBuildings.length ? ` alongside ${english(names(pullBuildings))} for kiting/pulls` : ""}.`
      : groundAttackers.length
        ? `${english(names(groundAttackers))} offer light ground defense without a sturdy bruiser or pull building.`
        : "No reliable ground attacker or lane blocker identified.";
  const groundCaution =
    groundBruisers.length === 0 && pullBuildings.length === 0
      ? "Missing both a sturdy ground fighter and a defensive pull building."
      : groundBruisers.length === 0
        ? "No sturdy melee mini-tank to absorb bridge spam like Bandit, Prince, or Dark Prince."
        : null;
  add("ground", "Ground attackers & lane defense", groundScore, groundDefenders, groundExplanation, groundCaution);

  // Factor 5: Win condition & push support
  const pressureDefenders = unique([...wins, ...archFit.coherentSupport, ...big].map((c) => c.id))
    .map((id) => deck.find((c) => c.id === id)!)
    .filter(Boolean);
  const pressureExplanation = wins.length
    ? archFit.conflictNotes.length
      ? `Win condition: ${english(names(wins))} · ${archFit.conflictNotes[0]}`
      : `Win condition: ${english(names(wins))}${archFit.coherentSupport.length ? ` backed by ${english(names(archFit.coherentSupport.slice(0, 4)))}` : ""}${big.length ? ` + ${english(names(big))}` : ""}.`
    : "No repeatable tower-damage win condition identified.";
  add(
    "pressure",
    "Win condition & push support",
    archFit.fitScore,
    pressureDefenders,
    pressureExplanation,
    archFit.conflictNotes[0] ?? null,
  );

  // Factor 6: Elixir / four-card rotation
  const isHeavyBeatdown = archFit.archetype === "heavy-beatdown";
  const targetAvg = isHeavyBeatdown ? 3.9 : 3.35;
  const targetFour = isHeavyBeatdown ? 11 : 10;
  const rotation =
    avg === null || four === null
      ? null
      : score100(
          100 -
            Math.max(0, avg - targetAvg) * 24 -
            Math.max(0, four - targetFour) * 6.5 +
            (cycle.length && !isHeavyBeatdown ? 6 : 0),
        );
  add(
    "rotation",
    "Elixir / four-card rotation",
    rotation ?? 35,
    cycle,
    avg !== null && four !== null
      ? `Average ${avg.toFixed(2)} elixir; fastest 4-card rotation costs ${four} elixir${cycle.length ? ` (${english(names(cycle.slice(0, 3)))})` : ""}.`
      : "Incomplete elixir data; rotation cannot be reliably calculated.",
    avg !== null && avg > (isHeavyBeatdown ? 4.4 : 4.1)
      ? "Heavy average elixir can punish over-commitment against fast cycle pressure."
      : null,
  );

  if (archFit.coherentSupport.length >= 2 && archFit.conflictNotes.length === 0 && wins.length) {
    synergies.push(
      `${english(names(wins))} pairs naturally with ${english(names(archFit.coherentSupport.slice(0, 3)))} inside its win-condition gameplan.`,
    );
  }
  if (resilientAir.length >= 1 && antiAirBuilding.length > 0) {
    synergies.push("Anti-air building plus spell-resilient air troop provides layered aerial defense.");
  } else if (resilientAir.length >= 2) {
    synergies.push(`${english(names(resilientAir.slice(0, 2)))} give spell-resilient twin air coverage.`);
  }
  if (reliableTank.length && pullBuildings.length) {
    synergies.push(`${reliableTank[0].name} + ${pullBuildings[0].name} combine kite pulls with reset-proof tank DPS.`);
  }
  if (cheap.length && big.length) {
    synergies.push(`Dual spell suite (${cheap[0].name} + ${big[0].name}) covers both swarm bait and tower finish.`);
  }

  if (splash.length >= 3 && splash.filter((c) => (c.elixir ?? 0) >= 4).length >= 2) {
    warnings.push("Several expensive splash supporters overlap. Consider a cheaper single-target defender or spell.");
  }
  if (reliableTank.length === 0 && conditionalTank.length > 0) {
    warnings.push("Tank answers rely on resettable/spellable cards; add a sturdy high-DPS tank killer if possible.");
  }
  if (cheap.length === 0) warnings.push("No cheap spell. Bait and low-HP swarm answers may be inefficient.");
  if (resilientAir.length === 0 && air.length < 2) warnings.push("Air defense lacks spell-resilient sustained attackers.");
  if (!wins.length) warnings.push("No recognized repeatable tower-damage win condition.");
  for (const note of archFit.conflictNotes) warnings.push(note);

  const weightByFocus: Record<StrategyFocus, Record<ThreatId, number>> = {
    balanced: { air: 23, tanks: 20, swarms: 16, ground: 17, pressure: 15, rotation: 9 },
    "fast-attack": { air: 15, tanks: 11, swarms: 10, ground: 10, pressure: 28, rotation: 26 },
    "heavy-push": { air: 16, tanks: 20, swarms: 12, ground: 16, pressure: 29, rotation: 7 },
    "spell-bait": { air: 14, tanks: 10, swarms: 34, ground: 11, pressure: 24, rotation: 7 },
    "bridge-pressure": { air: 13, tanks: 9, swarms: 9, ground: 11, pressure: 40, rotation: 18 },
    "defend-counterattack": { air: 23, tanks: 22, swarms: 14, ground: 22, pressure: 14, rotation: 5 },
    "royal-giant": { air: 23, tanks: 21, swarms: 14, ground: 13, pressure: 22, rotation: 7 },
  };
  const weights = weightByFocus[focus];
  let total = scenarios.reduce((sum, s) => sum + (s.score * weights[s.id]) / 100, 0);
  if (splash.length >= 3 && splash.filter((c) => (c.elixir ?? 0) >= 4).length >= 2) total -= 7;
  if (wins.length !== 1) total -= Math.min(15, Math.abs(wins.length - 1) * 7);
  if (focus === "royal-giant" && !has(deck, "Royal Giant")) total -= 30;
  if (air.length === 0) total -= 14;
  if (archFit.conflictNotes.length) total -= Math.min(14, archFit.conflictNotes.length * 6);

  const strengths = scenarios.filter((s) => s.status === "strong").map((s) => `${s.label}: ${s.explanation}`);
  const risks = unique([
    ...scenarios.filter((s) => s.status === "weak").map((s) => `${s.label}: ${s.caution ?? s.explanation}`),
    ...warnings,
  ]).slice(0, 7);

  const cards = deck.map((c) => {
    const m = resolveMechanics(c, mechanics);
    const known =
      (m?.hitpoints !== null && m?.hitpoints !== undefined) ||
      (m?.damage !== null && m?.damage !== undefined);
    const labels = simpleGameRole(c, mechanics);
    const data = known
      ? `Reference stats at Lv ${c.level ?? "?"}${m?.hitpoints != null ? `, ${m.hitpoints} HP` : ""}${m?.damage != null ? `, ${m.damage} hit damage` : ""} (community source; patch may differ)`
      : "Numerical combat data incomplete; role classification is editorial.";
    let why = labels.length ? labels.join(", ") : "No established combat role in the current classification.";
    if (c.name === "Inferno Tower") why += "; resets and distractions are a specific vulnerability";
    if (c.name === "Ice Spirit") why += "; one-use utility, not a sustained air defender";
    if (c.name === "Golem") why += "; building-targeting win condition (death damage is not active anti-air)";
    if (c.name === "Royal Giant") why += "; support and opponent building responses determine tower damage";
    return { id: c.id, name: c.name, why, data };
  });

  const signals = observedThreats(context.battles ?? []);
  const signalCount = signals.reduce((sum, s) => sum + s.seen, 0);
  const limitations = [
    "Threat coverage is estimated from combat roles and static stats; not a battle simulation or win rate.",
    "Battle logs reveal cards and outcomes, not placement or timing mistakes.",
    "Evolution/hero availability does not prove that form is equipped or active in the recommended deck.",
    "Community combat tables can lag balance changes and lack conditional abilities.",
    ...(signalCount < 4 ? ["Insufficient observed matchup evidence to infer your personal biggest weakness."] : []),
  ];
  const ranked = [...scenarios].sort((a, b) => a.score - b.score);
  const headline = ranked.length
    ? `Strongest factor: ${ranked.at(-1)?.label ?? "none"}. Most exposed factor: ${ranked[0]?.label ?? "none"}.`
    : "No scenario assessment available.";

  return {
    score: score100(total),
    focus,
    headline,
    avgElixir: avg,
    fourCardCycle: four,
    scenarios,
    strengths,
    risks,
    synergies,
    cards,
    limitations,
    battleSignals: signals,
  };
}

export type SwapExplanation = { out: string[]; added: string[]; gains: string[]; costs: string[] };

export function compareStrategy(
  current: Card[],
  candidate: Card[],
  mechanics?: MechanicsCatalog | null,
  context: ReasoningContext = {},
): SwapExplanation {
  const removed = current.filter((c) => !candidate.some((d) => d.id === c.id));
  const added = candidate.filter((c) => !current.some((d) => d.id === c.id));
  const before = assessStrategy(current, mechanics, context);
  const after = assessStrategy(candidate, mechanics, context);
  const gains: string[] = [];
  const costs: string[] = [];
  for (const next of after.scenarios) {
    const previous = before.scenarios.find((s) => s.id === next.id);
    if (!previous) continue;
    const delta = next.score - previous.score;
    if (delta >= 8) gains.push(`${next.label} coverage improves by ${delta.toFixed(0)} heuristic points.`);
    if (delta <= -8) costs.push(`${next.label} coverage declines by ${Math.abs(delta).toFixed(0)} heuristic points.`);
  }
  if (after.avgElixir !== null && before.avgElixir !== null) {
    const difference = after.avgElixir - before.avgElixir;
    if (difference >= 0.35) costs.push(`Average elixir becomes ${difference.toFixed(2)} heavier.`);
    if (difference <= -0.35) gains.push(`Average elixir falls by ${Math.abs(difference).toFixed(2)}.`);
  }
  return { out: names(removed), added: names(added), gains, costs };
}
