import type { StrategyFocus } from "./deckStrategy";
import { deckAudit, defaults, evaluate, generate, key, legal, type Constraints } from "./engine";
import type { FormUsageStats } from "./formUsageClient";
import type { MechanicsCatalog } from "./mechanics";
import type { Card } from "./model";
import { applySpecialSlotAssignments, assignSpecialSlots } from "./specialDeckSlots";
import { wilsonWinScore } from "./upgradeIntelligence";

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

function buildEventChampionSeed(
  pool: Card[],
  ruleset: EventRuleset,
  maxAvgElixir: number,
  formUsage: FormUsageStats | null,
): Card[] | null {
  const isChamp = (c: Card) => c.rarity.toLowerCase() === "champion";
  const rankCard = (c: Card) => {
    const matches = formUsage?.cardMatches?.[c.id] ?? 0;
    const wins = formUsage?.cardWins?.[c.id] ?? 0;
    const metaQuality = matches > 0 ? wilsonWinScore(wins, matches) * 0.2 : 0;
    const roleBonus =
      ruleset.focus === "heavy-push"
        ? (c.roles.includes("Swarm control") ? 8 : 0) +
          (c.roles.includes("Heavy spell") ? 8 : 0) +
          (c.roles.includes("Support") ? 4 : 0)
        : ruleset.focus === "fast-attack"
          ? ((c.elixir ?? 4) <= 3 ? 6 : 0) + (c.roles.includes("Building") ? 6 : 0)
          : c.roles.length * 1.5;
    const special = (c.evo ? 4 : 0) + (c.hero ? 3 : 0);
    return (c.level ?? 0) * 3 + metaQuality + roleBonus + special;
  };
  const champions = pool.filter(isChamp).sort((a, b) => rankCard(b) - rankCard(a));
  if (champions.length === 0) return null;

  const picked: Card[] = [champions[0]];
  const used = new Set<number>([champions[0].id]);
  const slots: ((c: Card) => boolean)[] = [
    (c) => c.roles.includes("Win condition"),
    (c) => c.roles.includes("Air defense") && !c.roles.includes("Cycle"),
    (c) => c.roles.includes("Heavy spell"),
    (c) => c.roles.includes("Small spell"),
    (c) => c.roles.includes("Tank killer") || c.roles.includes("Building"),
    (c) => c.roles.includes("Swarm control"),
    (c) => c.roles.includes("Mini tank") || c.roles.includes("Cycle"),
  ];
  for (const pred of slots) {
    if (picked.length === 8) break;
    const champs = picked.filter(isChamp).length;
    const match = pool
      .filter((c) => !used.has(c.id) && pred(c) && (!isChamp(c) || champs < 2))
      .sort((a, b) => rankCard(b) - rankCard(a))[0];
    if (match) {
      picked.push(match);
      used.add(match.id);
    }
  }
  while (picked.length < 8) {
    const champs = picked.filter(isChamp).length;
    const fill = pool
      .filter((c) => !used.has(c.id) && (!isChamp(c) || champs < 2))
      .sort((a, b) => rankCard(b) - rankCard(a))[0];
    if (!fill) break;
    picked.push(fill);
    used.add(fill.id);
  }
  if (picked.length !== 8 || !legal(picked) || !picked.some((c) => c.roles.includes("Win condition"))) {
    return null;
  }
  const avg = picked.every((c) => c.elixir != null)
    ? picked.reduce((s, c) => s + (c.elixir ?? 0), 0) / 8
    : 99;
  if (avg > maxAvgElixir + 1e-6) return null;
  return applySpecialSlotAssignments(picked);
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
  options: { maxElixirOverride?: number; formUsage?: FormUsageStats | null } = {},
): EventDeckRecommendation[] {
  if (!ruleset.constructible) return [];

  const bannedIds = new Set(ruleset.bannedCardIds);
  const bannedNames = new Set(ruleset.bannedCardNames.map((n) => n.toLowerCase()));
  const effectiveCap = Math.min(playerCap, ruleset.levelCap);
  const formUsage = options.formUsage ?? null;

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

  const maxElixir = options.maxElixirOverride ?? ruleset.maxElixir;
  const constraints: Constraints = {
    ...defaults,
    mode: ruleset.engineMode,
    cap: effectiveCap,
    maxElixir,
    minLevel: 1,
    include: [],
    exclude: ruleset.bannedCardIds,
  };

  const candidates = generate(normalizedPool, constraints, currentDeck, mechanics, {
    focus: ruleset.focus,
  });

  const poolDecks: { cards: Card[]; baseScore: number; evalAvg: number | null }[] =
    candidates.map((c) => ({
      cards: c.cards,
      baseScore: c.recommendationScore,
      evalAvg: c.evaluation.avg,
    }));

  const champSeed = buildEventChampionSeed(normalizedPool, ruleset, maxElixir, formUsage);
  if (champSeed && !poolDecks.some((d) => key(d.cards) === key(champSeed))) {
    const ev = evaluate(champSeed, constraints, mechanics);
    poolDecks.push({
      cards: champSeed,
      baseScore: ev.score,
      evalAvg: ev.avg,
    });
  }

  return poolDecks
    .map((candidate) => {
      // Preserve special slot assignments (Evolution / Hero / Wild) while restoring original owned card metadata.
      const slottedNormalized = applySpecialSlotAssignments(candidate.cards);
      const cards = applySpecialSlotAssignments(
        slottedNormalized.map((c) => {
          const orig = originalById.get(c.id) ?? c;
          return {
            ...orig,
            specialSlot: c.specialSlot,
            specialSlotPosition: c.specialSlotPosition,
            active: c.active,
          };
        }),
      );
      const effLevels = candidate.cards
        .map((c) => c.level)
        .filter((l): l is number => typeof l === "number" && Number.isFinite(l));
      const effectiveAvgLevel = effLevels.length
        ? Number((effLevels.reduce((a, b) => a + b, 0) / effLevels.length).toFixed(2))
        : null;

      const audit = deckAudit(candidate.cards);
      const specialCount = assignSpecialSlots(slottedNormalized).length;
      let bonus = Math.min(3, specialCount);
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
        if ((candidate.evalAvg ?? 99) <= 3.4) {
          bonus += 3;
          fitNotes.push("Fast cycle pressures towers early in Sudden Death");
        }
        if (candidate.cards.some((c) => c.roles.includes("Building"))) {
          bonus += 1.5;
          fitNotes.push("Defensive building protects fragile first-tower lead");
        }
      }

      if (formUsage?.cardMatches) {
        const wrs = candidate.cards
          .map((c) => {
            const m = formUsage.cardMatches?.[c.id] ?? 0;
            const w = formUsage.cardWins?.[c.id] ?? 0;
            return m >= 5 ? wilsonWinScore(w, m) : null;
          })
          .filter((x): x is number => x !== null);
        if (wrs.length >= 4) {
          const avgWr = wrs.reduce((s, v) => s + v, 0) / wrs.length;
          const metaBonus = Math.max(-2, Math.min(4, (avgWr - 50) * 0.15));
          bonus += metaBonus;
          if (metaBonus >= 1.5) {
            fitNotes.push("Backed by strong Top-50 Ranked match performance");
          }
        }
      }

      if (specialCount > 0) {
        fitNotes.push(`${specialCount}/3 special Evo/Hero/Wild slot(s) filled`);
      }

      if (effectiveAvgLevel != null) {
        fitNotes.push(`Normalized avg level ${effectiveAvgLevel.toFixed(1)}/${effectiveCap} under cap`);
      }

      return {
        cards,
        eventScore: Number(Math.min(100, candidate.baseScore + bonus).toFixed(1)),
        effectiveAvgLevel,
        avgElixir: candidate.evalAvg != null ? Number(candidate.evalAvg.toFixed(2)) : null,
        auditPassed: audit.passed,
        auditTotal: audit.total,
        fitNotes,
      };
    })
    .sort((a, b) => b.eventScore - a.eventScore)
    .slice(0, 3);
}
