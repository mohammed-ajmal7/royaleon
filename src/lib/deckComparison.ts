import { formatBattleMode } from "./battlePresentation";
import { assessStrategy } from "./deckStrategy";
import { deckAudit, defaults, evaluate, key, wilson } from "./engine";
import type { MechanicsCatalog } from "./mechanics";
import type { Battle, Card } from "./model";
import { applySpecialSlotAssignments } from "./specialDeckSlots";

export type SavedDeckRecord = {
  id: string;
  name: string;
  cardIds: number[];
  savedAt: string;
  source: "manual" | "battle";
};

export type DeckModeSplit = {
  mode: string;
  battles: number;
  wins: number;
  losses: number;
  winRate: number | null;
};

export type SavedDeckComparisonRow = {
  record: SavedDeckRecord;
  cards: Card[];
  avgElixir: number | null;
  cycle: number | null;
  evaluationScore: number;
  battles: number;
  wins: number;
  losses: number;
  unknown: number;
  decided: number;
  winRate: number | null;
  wilsonLow: number | null;
  avgCrownsFor: number | null;
  avgCrownsAgainst: number | null;
  crownSampleSize: number;
  netTrophies: number | null;
  trophySampleSize: number;
  modes: DeckModeSplit[];
  weaknesses: string[];
};

const STORAGE_PREFIX = "ri-saved-decks-v1:";
const normalizeTag = (tag?: string | null) => (tag ?? "").replace(/^#/, "").trim().toUpperCase();
const canonicalIdsKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join(";");

export function readSavedDecks(playerTag: string): SavedDeckRecord[] {
  const clean = normalizeTag(playerTag);
  if (!clean) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + clean);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { version?: number; decks?: SavedDeckRecord[] };
    if (parsed?.version !== 1 || !Array.isArray(parsed.decks)) return [];
    return parsed.decks.filter(
      (d) =>
        d &&
        typeof d.id === "string" &&
        typeof d.name === "string" &&
        Array.isArray(d.cardIds) &&
        d.cardIds.length === 8,
    );
  } catch {
    return [];
  }
}

export function writeSavedDecks(playerTag: string, decks: SavedDeckRecord[]): boolean {
  const clean = normalizeTag(playerTag);
  if (!clean) return false;
  try {
    window.localStorage.setItem(
      STORAGE_PREFIX + clean,
      JSON.stringify({ version: 1, decks: decks.slice(0, 24) }),
    );
    return true;
  } catch {
    return false;
  }
}

export function upsertSavedDeck(
  existing: SavedDeckRecord[],
  cards: Card[],
  name?: string,
  source: "manual" | "battle" = "manual",
): SavedDeckRecord[] {
  if (cards.length !== 8) return existing;
  const ids = cards.map((c) => c.id);
  const deckKey = canonicalIdsKey(ids);
  const winCon = cards.find((c) => c.roles.includes("Win condition"));
  const defaultName = winCon ? `${winCon.name} deck` : `Saved deck (${cards[0]?.name ?? "Custom"})`;
  const cleanName = (name ?? "").trim() || defaultName;
  const now = new Date().toISOString();

  const matchIdx = existing.findIndex((d) => canonicalIdsKey(d.cardIds) === deckKey);
  if (matchIdx >= 0) {
    return existing.map((d, i) =>
      i === matchIdx ? { ...d, name: cleanName, savedAt: now } : d,
    );
  }
  return [
    { id: deckKey, name: cleanName, cardIds: ids, savedAt: now, source },
    ...existing,
  ].slice(0, 24);
}

/** Finds distinct complete 8-card decks played by the user across battle logs. */
export function detectBattleDecks(
  battles: Battle[],
  playerTag?: string,
): { deckKey: string; name: string; cards: Card[]; count: number }[] {
  const target = normalizeTag(playerTag);
  const map = new Map<string, { cards: Card[]; count: number }>();

  for (const battle of battles) {
    const own =
      (target ? battle.team.find((p) => normalizeTag(p.tag) === target) : undefined) ??
      battle.team[0];
    if (!own || own.cards.length !== 8) continue;
    const deckKey = key(own.cards);
    const prev = map.get(deckKey);
    if (prev) prev.count += 1;
    else map.set(deckKey, { cards: applySpecialSlotAssignments(own.cards), count: 1 });
  }

  return Array.from(map.entries())
    .map(([deckKey, val]) => {
      const winCon = val.cards.find((c) => c.roles.includes("Win condition"));
      return {
        deckKey,
        name: winCon ? `${winCon.name} deck` : "Played battle deck",
        cards: val.cards,
        count: val.count,
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Compares saved decks across battle win rate, crowns, game modes, and structural/battle weaknesses. */
export function compareSavedDecks(
  savedDecks: SavedDeckRecord[],
  battles: Battle[],
  catalog: Card[],
  cap: number,
  mechanics: MechanicsCatalog | null,
  playerTag?: string,
): SavedDeckComparisonRow[] {
  const target = normalizeTag(playerTag);
  const catalogById = new Map(catalog.map((c) => [c.id, c]));

  return savedDecks
    .map((record) => {
      const resolvedCards = record.cardIds
        .map((id) => catalogById.get(id))
        .filter((c): c is Card => Boolean(c));
      if (resolvedCards.length !== 8) return null;

      const cards = applySpecialSlotAssignments(resolvedCards);
      const deckKey = canonicalIdsKey(record.cardIds);
      const evalSummary = evaluate(cards, { ...defaults, cap }, mechanics);
      const strategy = assessStrategy(cards, mechanics);
      const audit = deckAudit(cards);

      let matches = 0;
      let wins = 0;
      let losses = 0;
      let unknown = 0;
      let crownsFor = 0;
      let crownsAgainst = 0;
      let crownSamples = 0;
      let netTrophies = 0;
      let trophySamples = 0;

      const modeMap = new Map<string, { battles: number; wins: number; losses: number }>();
      const lossOppCards = new Map<string, number>();

      for (const battle of battles) {
        const own =
          (target ? battle.team.find((p) => normalizeTag(p.tag) === target) : undefined) ??
          battle.team[0];
        if (!own || own.cards.length !== 8) continue;
        if (canonicalIdsKey(own.cards.map((c) => c.id)) !== deckKey) continue;

        matches += 1;
        if (battle.outcome === "win") wins += 1;
        else if (battle.outcome === "loss") losses += 1;
        else unknown += 1;

        const oppPrimary = battle.opponent[0];
        if (
          typeof own.crowns === "number" &&
          Number.isFinite(own.crowns) &&
          oppPrimary &&
          typeof oppPrimary.crowns === "number" &&
          Number.isFinite(oppPrimary.crowns)
        ) {
          crownsFor += own.crowns;
          crownsAgainst += oppPrimary.crowns;
          crownSamples += 1;
        }

        if (typeof battle.trophyChange === "number" && Number.isFinite(battle.trophyChange)) {
          netTrophies += battle.trophyChange;
          trophySamples += 1;
        }

        const isTwoVTwo = battle.team.length === 2 && battle.opponent.length === 2;
        const modeName = formatBattleMode(battle.mode || "Unknown", isTwoVTwo);
        const m = modeMap.get(modeName) ?? { battles: 0, wins: 0, losses: 0 };
        m.battles += 1;
        if (battle.outcome === "win") m.wins += 1;
        else if (battle.outcome === "loss") m.losses += 1;
        modeMap.set(modeName, m);

        if (battle.outcome === "loss") {
          const seenOpp = new Set(battle.opponent.flatMap((o) => o.cards.map((c) => c.name)));
          for (const cardName of seenOpp) {
            lossOppCards.set(cardName, (lossOppCards.get(cardName) ?? 0) + 1);
          }
        }
      }

      const decided = wins + losses;
      const winRate = decided > 0 ? (wins / decided) * 100 : null;
      const ci = wilson(wins, decided);

      const modes: DeckModeSplit[] = Array.from(modeMap.entries())
        .map(([mode, m]) => {
          const mDecided = m.wins + m.losses;
          return {
            mode,
            battles: m.battles,
            wins: m.wins,
            losses: m.losses,
            winRate: mDecided > 0 ? (m.wins / mDecided) * 100 : null,
          };
        })
        .sort((a, b) => b.battles - a.battles || a.mode.localeCompare(b.mode));

      const topBattleWeaknesses = Array.from(lossOppCards.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 2)
        .map(([cardName, count]) => `Lost ${count}× when facing ${cardName}`);

      const staticWeaknesses = [...audit.missing, ...strategy.risks]
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .slice(0, 3);

      const weaknesses = [...topBattleWeaknesses, ...staticWeaknesses].slice(0, 4);

      return {
        record,
        cards,
        avgElixir: evalSummary.avg,
        cycle: evalSummary.cycle,
        evaluationScore: evalSummary.score,
        battles: matches,
        wins,
        losses,
        unknown,
        decided,
        winRate,
        wilsonLow: ci ? Number((ci.low * 100).toFixed(1)) : null,
        avgCrownsFor: crownSamples > 0 ? crownsFor / crownSamples : null,
        avgCrownsAgainst: crownSamples > 0 ? crownsAgainst / crownSamples : null,
        crownSampleSize: crownSamples,
        netTrophies: trophySamples > 0 ? netTrophies : null,
        trophySampleSize: trophySamples,
        modes,
        weaknesses,
      };
    })
    .filter((row): row is SavedDeckComparisonRow => Boolean(row))
    .sort(
      (a, b) =>
        (b.winRate ?? -1) - (a.winRate ?? -1) ||
        b.battles - a.battles ||
        b.evaluationScore - a.evaluationScore,
    );
}
