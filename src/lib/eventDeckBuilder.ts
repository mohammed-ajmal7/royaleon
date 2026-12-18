import type { StrategyFocus } from "./deckStrategy";
import { deckAudit, defaults, generate, type Constraints } from "./engine";
import type { MechanicsCatalog } from "./mechanics";
import type { Card } from "./model";

export type RawEventItem = Record<string, unknown>;

export type EventRuleset = {
  id: string;
  title: string;
  modeName: string;
  source: "live" | "preset";
  constructible: boolean;
  nonConstructibleReason?: string;
  levelCap: number;
  maxElixir: number;
  focus: StrategyFocus;
  engineMode: string;
  bannedCardIds: number[];
  bannedCardNames: string[];
  rules: string[];
  startTime?: string;
  endTime?: string;
};

export type EventDeckRecommendation = {
  cards: Card[];
  eventScore: number;
  effectiveAvgLevel: number | null;
  avgElixir: number | null;
  auditPassed: number;
  auditTotal: number;
  fitNotes: string[];
};

export const PRACTICE_EVENT_PRESETS: EventRuleset[] = [
  {
    id: "preset:classic",
    title: "Classic / Grand Challenge (Tournament Cap)",
    modeName: "ClassicChallenge",
    source: "preset",
    constructible: true,
    levelCap: 11,
    maxElixir: 4.5,
    focus: "balanced",
    engineMode: "Best overall",
    bannedCardIds: [],
    bannedCardNames: [],
    rules: [
      "Standard event preset: Lv 11 tournament level cap",
      "Constructed 8-card owned deck required",
      "Balanced offense, air defense, and spell coverage prioritized",
    ],
  },
  {
    id: "preset:sudden-death",
    title: "Sudden Death Challenge",
    modeName: "SuddenDeath",
    source: "preset",
    constructible: true,
    levelCap: 11,
    maxElixir: 4.3,
    focus: "fast-attack",
    engineMode: "Fast cycle",
    bannedCardIds: [],
    bannedCardNames: [],
    rules: [
      "Standard event preset: First tower down wins immediately",
      "Lv 11 tournament cap · Favors quick win conditions, heavy spells & defense",
    ],
  },
  {
    id: "preset:triple-elixir",
    title: "Triple Elixir Challenge",
    modeName: "TripleElixir",
    source: "preset",
    constructible: true,
    levelCap: 11,
    maxElixir: 5.5,
    focus: "heavy-push",
    engineMode: "Maximum offense",
    bannedCardIds: [],
    bannedCardNames: [],
    rules: [
      "Standard event preset: 3× elixir generation speed",
      "Lv 11 tournament cap · Favors beatdown win conditions, splash & heavy spells",
    ],
  },
  {
    id: "preset:7x-elixir",
    title: "7× Infinite Elixir",
    modeName: "7xElixir",
    source: "preset",
    constructible: true,
    levelCap: 11,
    maxElixir: 6.5,
    focus: "heavy-push",
    engineMode: "Maximum offense",
    bannedCardIds: [],
    bannedCardNames: [],
    rules: [
      "Standard event preset: 7× elixir acceleration",
      "Lv 11 tournament cap · Favors heavy spells, splash control & beatdown pushes",
    ],
  },
];

function num(obj: unknown, key: string): number | null {
  if (!obj || typeof obj !== "object") return null;
  const v = (obj as Record<string, unknown>)[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * Converts a live Supercell `/v1/events` item into explicit constructibility,
 * level cap, elixir focus, and rule explanations without fabricating unstated fields.
 */
export function parseLiveEventRuleset(
  raw: RawEventItem,
  index: number,
  playerCap = 16,
): EventRuleset {
  const gameMode = (raw.gameMode && typeof raw.gameMode === "object"
    ? (raw.gameMode as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const modeName = String(gameMode.name ?? raw.type ?? "Event");
  const title = String(raw.title ?? raw.name ?? modeName ?? `Event ${index + 1}`);
  const id = String(raw.eventTag ?? raw.id ?? `live:${index}:${title}`);
  const deckSelection = typeof raw.deckSelection === "string" ? raw.deckSelection : "";

  const nonConstructiblePattern = /(draft|mirror|premade|triple\s*draft|mega\s*draft)/i;
  const isDraftOrMirror =
    nonConstructiblePattern.test(modeName) ||
    nonConstructiblePattern.test(title) ||
    nonConstructiblePattern.test(deckSelection);

  const explicitCap = num(raw, "cardLevel") ?? num(raw, "levelCap") ?? num(gameMode, "cardLevel");
  const tournamentStandard = explicitCap == null && !/ladder|uncapped|duel/i.test(modeName + " " + title);
  const levelCap = explicitCap ?? (tournamentStandard ? 11 : playerCap);

  const bannedRaw = Array.isArray(raw.bannedCards) ? raw.bannedCards : [];
  const bannedCardIds: number[] = [];
  const bannedCardNames: string[] = [];
  for (const item of bannedRaw) {
    if (typeof item === "number") bannedCardIds.push(item);
    else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      if (typeof obj.id === "number") bannedCardIds.push(obj.id);
      if (typeof obj.name === "string") bannedCardNames.push(obj.name);
    }
  }

  let focus: StrategyFocus = "balanced";
  let maxElixir = 4.6;
  let engineMode = "Best overall";

  if (/(7x|infinite|triple)/i.test(modeName + " " + title)) {
    focus = "heavy-push";
    maxElixir = 6.2;
    engineMode = "Maximum offense";
  } else if (/(double|2x|ramp)/i.test(modeName + " " + title)) {
    focus = "heavy-push";
    maxElixir = 5.0;
    engineMode = "Best overall";
  } else if (/sudden\s*death/i.test(modeName + " " + title)) {
    focus = "fast-attack";
    maxElixir = 4.3;
    engineMode = "Fast cycle";
  }

  const rules: string[] = [
    `Live event mode: ${modeName}`,
    explicitCap != null
      ? `API-specified card level cap: Lv ${explicitCap}`
      : tournamentStandard
        ? `Tournament-capped event format (normalized to Lv ${levelCap})`
        : `Uses player level scale (cap Lv ${levelCap})`,
  ];
  if (deckSelection) rules.push(`Deck selection from API: ${deckSelection}`);
  if (bannedCardNames.length) rules.push(`Excluded by event rules: ${bannedCardNames.join(", ")}`);
  else if (bannedCardIds.length) rules.push(`${bannedCardIds.length} banned card ID(s) excluded`);

  return {
    id,
    title,
    modeName,
    source: "live",
    constructible: !isDraftOrMirror,
    nonConstructibleReason: isDraftOrMirror
      ? `This event uses ${deckSelection || modeName} selection in-game rather than a pre-built 8-card deck.`
      : undefined,
    levelCap,
    maxElixir,
    focus,
    engineMode,
    bannedCardIds,
    bannedCardNames,
    rules,
    startTime: typeof raw.startTime === "string" ? raw.startTime : undefined,
    endTime: typeof raw.endTime === "string" ? raw.endTime : undefined,
  };
}

/**
 * Recommends legal 8-card decks from owned cards under the target event's
 * level cap, banned-card rules, and game-mode pacing.
 */
export function recommendEventDecks(
  ownedCards: Card[],
  currentDeck: Card[],
  ruleset: EventRuleset,
  playerCap: number,
  mechanics: MechanicsCatalog | null,
  options: { maxElixirOverride?: number } = {},
): EventDeckRecommendation[] {
  if (!ruleset.constructible) return [];

  const bannedIds = new Set(ruleset.bannedCardIds);
  const bannedNames = new Set(ruleset.bannedCardNames.map((n) => n.toLowerCase()));
  const effectiveCap = Math.min(playerCap, ruleset.levelCap);

  const originalById = new Map<number, Card>();
  const normalizedPool: Card[] = [];

  for (const c of ownedCards) {
    if (!c.owned || c.tower || c.level == null) continue;
    if (bannedIds.has(c.id) || bannedNames.has(c.name.toLowerCase())) continue;
    originalById.set(c.id, c);
    normalizedPool.push({
      ...c,
      level: Math.min(c.level, effectiveCap),
    });
  }

  if (normalizedPool.length < 8) return [];

  const constraints: Constraints = {
    ...defaults,
    mode: ruleset.engineMode,
    cap: effectiveCap,
    maxElixir: options.maxElixirOverride ?? ruleset.maxElixir,
    minLevel: 1,
    include: [],
    exclude: ruleset.bannedCardIds,
  };

  const candidates = generate(normalizedPool, constraints, currentDeck, mechanics, {
    focus: ruleset.focus,
  });

  return candidates.slice(0, 3).map((candidate) => {
    const cards = candidate.cards.map((c) => originalById.get(c.id) ?? c);
    const effLevels = candidate.cards
      .map((c) => c.level)
      .filter((l): l is number => typeof l === "number" && Number.isFinite(l));
    const effectiveAvgLevel = effLevels.length
      ? Number((effLevels.reduce((a, b) => a + b, 0) / effLevels.length).toFixed(2))
      : null;

    const audit = deckAudit(candidate.cards);
    let bonus = 0;
    const fitNotes: string[] = [];

    if (ruleset.focus === "heavy-push") {
      const swarmCount = candidate.cards.filter((c) => c.roles.includes("Swarm control")).length;
      const heavySpells = candidate.cards.filter((c) => c.roles.includes("Heavy spell")).length;
      if (swarmCount >= 1) {
        bonus += 2;
        fitNotes.push("Splash control handles multi-troop elixir waves");
      }
      if (heavySpells >= 1) {
        bonus += 2;
        fitNotes.push("Heavy spell converts tower/backline value");
      }
    } else if (ruleset.focus === "fast-attack") {
      if ((candidate.evaluation.avg ?? 99) <= 3.4) {
        bonus += 3;
        fitNotes.push("Fast cycle pressures towers early in Sudden Death");
      }
      if (candidate.cards.some((c) => c.roles.includes("Building"))) {
        bonus += 1.5;
        fitNotes.push("Defensive building protects fragile first-tower lead");
      }
    }

    if (effectiveAvgLevel != null) {
      fitNotes.push(`Normalized avg level ${effectiveAvgLevel.toFixed(1)}/${effectiveCap} under cap`);
    }

    return {
      cards,
      eventScore: Number(Math.min(100, candidate.recommendationScore + bonus).toFixed(1)),
      effectiveAvgLevel,
      avgElixir: candidate.evaluation.avg != null ? Number(candidate.evaluation.avg.toFixed(2)) : null,
      auditPassed: audit.passed,
      auditTotal: audit.total,
      fitNotes,
    };
  }).sort((a, b) => b.eventScore - a.eventScore);
}
