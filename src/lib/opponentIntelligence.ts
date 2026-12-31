import { assessStrategy } from "./deckStrategy";
import { defaults, evaluate } from "./engine";
import type { MechanicsCatalog } from "./mechanics";
import type { Battle, Card } from "./model";

const lossCount = (count: number) => `${count} ${count === 1 ? "loss" : "losses"}`;

export type ArchetypeMatchupRow = {
  archetype: string;
  battles: number;
  wins: number;
  losses: number;
  unknown: number;
  decided: number;
  winRate: number | null;
  lowSample: boolean;
  sampleOpponentCards: Card[] | null;
  sampleOpponentLabel: string;
};

export type ProblematicCardRow = {
  name: string;
  lossesAgainst: number;
  winsAgainst: number;
  totalSeen: number;
  lossRate: number;
};

export type DefensiveRecommendation = {
  id: string;
  priority: "high" | "medium" | "ok";
  title: string;
  detail: string;
  evidence: string;
};

export type OpponentMatchupReport = {
  totalBattles: number;
  analyzedBattles: number;
  skippedBattles: number;
  archetypes: ArchetypeMatchupRow[];
  difficultMatchups: ArchetypeMatchupRow[];
  problematicCards: ProblematicCardRow[];
  recommendations: DefensiveRecommendation[];
};

const hasAny = (cards: Card[], names: string[]) => {
  const set = new Set(names);
  return cards.some((c) => set.has(c.name));
};

/** Classifies an 8-card Clash Royale deck into a recognizable archetype using card composition. */
export function classifyDeckArchetype(cards: Card[]): string {
  if (!cards.length) return "Unknown";
  const avgElixir = cards.every((c) => c.elixir != null)
    ? cards.reduce((s, c) => s + (c.elixir ?? 0), 0) / cards.length
    : null;

  if (hasAny(cards, ["X-Bow", "Mortar"])) return "Siege (X-Bow / Mortar)";
  if (hasAny(cards, ["Lava Hound"]) || (hasAny(cards, ["Balloon"]) && hasAny(cards, ["Lumberjack", "Miner", "Lava Hound"]))) {
    return "Air Beatdown";
  }
  if (hasAny(cards, ["Goblin Barrel"]) || (hasAny(cards, ["Wall Breakers", "Skeleton Barrel"]) && hasAny(cards, ["Princess", "Dart Goblin"]))) {
    return "Spell / Log Bait";
  }
  if (hasAny(cards, ["Hog Rider"])) {
    return avgElixir != null && avgElixir <= 3.3 ? "Hog Cycle" : "Hog Control";
  }
  if (hasAny(cards, ["Graveyard"])) return "Graveyard Control";
  if (hasAny(cards, ["Royal Giant"])) return "Royal Giant";
  if (hasAny(cards, ["Golem", "Electro Giant", "Elixir Golem", "Giant", "Goblin Giant"])) {
    return "Heavy Beatdown";
  }
  if (hasAny(cards, ["P.E.K.K.A", "Battle Ram", "Ram Rider", "Bandit", "Royal Ghost", "Boss Bandit"])) {
    return "Bridge Spam";
  }
  if (hasAny(cards, ["Royal Hogs", "Royal Recruits", "Three Musketeers"])) {
    return "Split-Lane Pressure";
  }
  if (hasAny(cards, ["Goblin Drill", "Miner"])) {
    return "Miner / Drill Control";
  }
  return "Hybrid / Custom";
}

/**
 * Analyzes battle history to identify opponent archetypes, difficult matchups,
 * recurring problematic opponent cards, and concrete defensive recommendations
 * grounded in your current 8-card deck.
 */
export function analyzeOpponentMatchups(
  battles: Battle[],
  playerDeck: Card[],
  cap = 16,
  mechanics: MechanicsCatalog | null = null,
): OpponentMatchupReport {
  const archetypeMap = new Map<
    string,
    {
      battles: number;
      wins: number;
      losses: number;
      unknown: number;
      sampleOpponentCards: Card[] | null;
      sampleOpponentLabel: string;
    }
  >();

  const cardMap = new Map<string, { winsAgainst: number; lossesAgainst: number; unknownAgainst: number }>();
  let analyzedBattles = 0;
  let skippedBattles = 0;

  for (const battle of battles) {
    const primaryOpp = battle.opponent.find((o) => o.cards.length === 8) ?? battle.opponent[0];
    if (!primaryOpp || primaryOpp.cards.length < 8) {
      skippedBattles += 1;
      continue;
    }
    analyzedBattles += 1;

    const archetype = classifyDeckArchetype(primaryOpp.cards);
    const entry = archetypeMap.get(archetype) ?? {
      battles: 0,
      wins: 0,
      losses: 0,
      unknown: 0,
      sampleOpponentCards: null,
      sampleOpponentLabel: "",
    };
    entry.battles += 1;
    if (battle.outcome === "win") entry.wins += 1;
    else if (battle.outcome === "loss") entry.losses += 1;
    else entry.unknown += 1;
    if (!entry.sampleOpponentCards) {
      entry.sampleOpponentCards = primaryOpp.cards;
      entry.sampleOpponentLabel = `${archetype} · ${primaryOpp.name}`;
    }
    archetypeMap.set(archetype, entry);

    const uniqueOpponentCards = new Set(
      battle.opponent.flatMap((o) => o.cards.map((c) => c.name)),
    );
    for (const cardName of uniqueOpponentCards) {
      const cEntry = cardMap.get(cardName) ?? { winsAgainst: 0, lossesAgainst: 0, unknownAgainst: 0 };
      if (battle.outcome === "win") cEntry.winsAgainst += 1;
      else if (battle.outcome === "loss") cEntry.lossesAgainst += 1;
      else cEntry.unknownAgainst += 1;
      cardMap.set(cardName, cEntry);
    }
  }

  const archetypes: ArchetypeMatchupRow[] = Array.from(archetypeMap.entries())
    .map(([archetype, a]) => {
      const decided = a.wins + a.losses;
      return {
        archetype,
        battles: a.battles,
        wins: a.wins,
        losses: a.losses,
        unknown: a.unknown,
        decided,
        winRate: decided > 0 ? (a.wins / decided) * 100 : null,
        lowSample: decided < 3,
        sampleOpponentCards: a.sampleOpponentCards,
        sampleOpponentLabel: a.sampleOpponentLabel,
      };
    })
    .sort((a, b) => b.battles - a.battles || a.archetype.localeCompare(b.archetype));

  const difficultMatchups = archetypes
    .filter((a) => a.losses > 0 && a.decided > 0)
    .sort(
      (a, b) =>
        (a.winRate ?? 100) - (b.winRate ?? 100) ||
        b.losses - a.losses ||
        b.decided - a.decided,
    )
    .slice(0, 4);

  const problematicCards: ProblematicCardRow[] = Array.from(cardMap.entries())
    .map(([name, c]) => {
      const decided = c.winsAgainst + c.lossesAgainst;
      return {
        name,
        lossesAgainst: c.lossesAgainst,
        winsAgainst: c.winsAgainst,
        totalSeen: decided,
        lossRate: decided > 0 ? (c.lossesAgainst / decided) * 100 : 0,
      };
    })
    .filter((c) => c.lossesAgainst > 0 && c.totalSeen > 0)
    .sort(
      (a, b) =>
        b.lossesAgainst - a.lossesAgainst ||
        b.lossRate - a.lossRate ||
        a.name.localeCompare(b.name),
    )
    .slice(0, 8);

  const recommendations: DefensiveRecommendation[] = [];

  if (playerDeck.length === 8) {
    const evalResult = evaluate(playerDeck, { ...defaults, cap }, mechanics);
    const stratResult = assessStrategy(playerDeck, mechanics);

    const airCards = ["Balloon", "Lava Hound", "Inferno Dragon", "Baby Dragon", "Phoenix"];
    const airLosses = problematicCards
      .filter((c) => airCards.includes(c.name))
      .reduce((s, c) => s + c.lossesAgainst, 0);
    const airArchetype = archetypes.find((a) => a.archetype === "Air Beatdown");
    const airScenario = stratResult.scenarios.find((s) => s.id === "air")?.score ?? 0;

    if (airLosses > 0 || (airArchetype && airArchetype.losses > 0)) {
      recommendations.push({
        id: "air-defense",
        priority: evalResult.air < 2 || airScenario < 60 ? "high" : "medium",
        title:
          evalResult.air < 2
            ? "Add a second reliable air defender"
            : "Hold ranged anti-air off-lane against Air Beatdown",
        detail:
          evalResult.air < 2
            ? `Your current deck carries ${evalResult.air} reliable air counter(s). Pair at least two dedicated ranged/building air defenders so Balloon/Lava Hound can't overwhelm a single spell.`
            : "Your deck has multiple air counters; stagger them apart from tower-spell radius so Lightning or Fireball cannot clip both.",
        evidence: `${lossCount(Math.max(airLosses, airArchetype?.losses ?? 0))} vs air threats`,
      });
    }

    const tankCards = ["Golem", "Giant", "Mega Knight", "P.E.K.K.A", "Electro Giant", "Goblin Giant", "Royal Giant"];
    const tankLosses = problematicCards
      .filter((c) => tankCards.includes(c.name))
      .reduce((s, c) => s + c.lossesAgainst, 0);
    const hasTankKiller = (evalResult.roles["Tank killer"] ?? 0) > 0;
    if (tankLosses > 0 || !hasTankKiller) {
      recommendations.push({
        id: "tank-killer",
        priority: !hasTankKiller && tankLosses > 0 ? "high" : "medium",
        title: hasTankKiller
          ? "Protect your tank killer behind a mini-tank"
          : "Include a high-DPS tank killer for beatdown pushes",
        detail: hasTankKiller
          ? "Heavy tanks punish over-commitment. Kite support troops into the center before dropping your primary tank killer."
          : "No dedicated Tank killer was detected in your selected 8 cards; beatdown tanks can walk through single-target light damage.",
        evidence: tankLosses > 0 ? `${lossCount(tankLosses)} against heavy tanks` : "Static deck coverage check",
      });
    }

    const baitLosses = problematicCards
      .filter((c) => ["Goblin Barrel", "Goblin Gang", "Skeleton Army", "Princess", "Dart Goblin"].includes(c.name))
      .reduce((s, c) => s + c.lossesAgainst, 0);
    const smallSpellCount = evalResult.roles["Small spell"] ?? 0;
    if (baitLosses > 0 && (smallSpellCount === 0 || (evalResult.roles["Swarm control"] ?? 0) < 2)) {
      recommendations.push({
        id: "bait-control",
        priority: smallSpellCount === 0 ? "high" : "medium",
        title: "Keep a dedicated small spell for Goblin Barrel & swarm bait",
        detail:
          smallSpellCount === 0
            ? "Your deck lacks a cheap reset/log spell (Arrows, The Log, Barbarian Barrel, Zap, Snowball), leaving Barrel and Gang expensive to clear."
            : "Save your small spell specifically for Goblin Barrel/bait pressure instead of spending it early on Princess or Skeletons.",
        evidence: `${baitLosses} loss appearance(s) of bait/swarm cards`,
      });
    }

    const hogOrSiege = archetypes.filter(
      (a) => (a.archetype.startsWith("Hog") || a.archetype.startsWith("Siege")) && a.losses > 0,
    );
    if (hogOrSiege.length > 0 && (evalResult.roles.Building ?? 0) === 0) {
      recommendations.push({
        id: "building-pull",
        priority: "medium",
        title: "Consider a defensive building or heavy tank pull",
        detail:
          "Without a Building card, Hog Rider and Siege win conditions force negative-elixir troop responses across long matches.",
        evidence: `${lossCount(hogOrSiege.reduce((s, a) => s + a.losses, 0))} vs Hog/Siege archetypes`,
      });
    }

    if (!recommendations.length && analyzedBattles > 0) {
      recommendations.push({
        id: "solid-coverage",
        priority: "ok",
        title: "Balanced defensive coverage against observed opponents",
        detail:
          "No glaring structural role weakness appeared against your recent opponent archetypes. Focus on card cycle timing and elixir discipline.",
        evidence: `Reviewed ${analyzedBattles} battles`,
      });
    }
  } else if (analyzedBattles > 0) {
    recommendations.push({
      id: "select-deck",
      priority: "medium",
      title: "Select an 8-card deck to unlock tailored defensive recommendations",
      detail: "Once 8 cards are active, Royaleon compares your air, tank, swarm, and building tools against difficult opponents.",
      evidence: `Analyzed ${analyzedBattles} opponent decks`,
    });
  }

  return {
    totalBattles: battles.length,
    analyzedBattles,
    skippedBattles,
    archetypes,
    difficultMatchups,
    problematicCards,
    recommendations,
  };
}
