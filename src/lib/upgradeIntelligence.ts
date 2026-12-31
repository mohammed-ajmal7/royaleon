import { key } from "./engine";
import type { Battle, Card } from "./model";

export type CardBattleTelemetry = {
  cardId: number;
  appearances: number;
  wins: number;
  losses: number;
  decided: number;
  winRate: number | null;
  usageRate: number;
  distinctDecks: number;
  distinctModes: number;
};

export type BattleTelemetrySummary = {
  totalDeckBattles: number;
  byCardId: Map<number, CardBattleTelemetry>;
};

function normalizeTag(tag?: string | null): string {
  return (tag ?? "").replace(/^#/, "").trim().toUpperCase();
}

/**
 * Wilson score lower bound (z = 1.28, ~90% one-sided confidence) on [0..100].
 * Prevents tiny-sample 1/1 (100%) outliers from outranking high-sample staples.
 */
export function wilsonWinScore(wins: number, matches: number, z = 1.28): number {
  if (matches <= 0 || wins <= 0) return 0;
  const clampedWins = Math.min(matches, Math.max(0, wins));
  const p = clampedWins / matches;
  const z2 = z * z;
  const denom = 1 + z2 / matches;
  const center = p + z2 / (2 * matches);
  const spread = z * Math.sqrt((p * (1 - p) + z2 / (4 * matches)) / matches);
  return Math.max(0, Math.min(100, ((center - spread) / denom) * 100));
}

/** Extracts real card usage, win/loss performance, and cross-deck/mode versatility from battles. */
export function summarizeCardBattleTelemetry(
  battles: Battle[],
  playerTag?: string,
): BattleTelemetrySummary {
  const target = normalizeTag(playerTag);
  const map = new Map<
    number,
    {
      appearances: number;
      wins: number;
      losses: number;
      decks: Set<string>;
      modes: Set<string>;
    }
  >();

  let totalDeckBattles = 0;

  for (const battle of battles) {
    const ownPerson =
      (target ? battle.team.find((p) => normalizeTag(p.tag) === target) : undefined) ??
      battle.team[0];
    if (!ownPerson || !ownPerson.cards.length) continue;

    totalDeckBattles += 1;
    const deckId = ownPerson.cards.length === 8 ? key(ownPerson.cards) : "";
    const seenInMatch = new Set<number>();

    for (const card of ownPerson.cards) {
      if (card.tower || seenInMatch.has(card.id)) continue;
      seenInMatch.add(card.id);

      const entry = map.get(card.id) ?? {
        appearances: 0,
        wins: 0,
        losses: 0,
        decks: new Set<string>(),
        modes: new Set<string>(),
      };
      entry.appearances += 1;
      if (battle.outcome === "win") entry.wins += 1;
      else if (battle.outcome === "loss") entry.losses += 1;
      if (deckId) entry.decks.add(deckId);
      if (battle.mode) entry.modes.add(battle.mode);
      map.set(card.id, entry);
    }
  }

  const byCardId = new Map<number, CardBattleTelemetry>();
  for (const [cardId, item] of map.entries()) {
    const decided = item.wins + item.losses;
    byCardId.set(cardId, {
      cardId,
      appearances: item.appearances,
      wins: item.wins,
      losses: item.losses,
      decided,
      winRate: decided > 0 ? (item.wins / decided) * 100 : null,
      usageRate: totalDeckBattles > 0 ? item.appearances / totalDeckBattles : 0,
      distinctDecks: item.decks.size,
      distinctModes: item.modes.size,
    });
  }

  return { totalDeckBattles, byCardId };
}

/** Computes transparent battle usage, win-rate performance, and observed versatility points. */
export function computeBattleUpgradeBonus(
  telemetry: CardBattleTelemetry | undefined,
  roleCount: number,
): { score: number; summary: string | null } {
  if (!telemetry || telemetry.appearances === 0) {
    return { score: 0, summary: null };
  }

  const usageBonus = Math.min(14, Math.round(telemetry.usageRate * 24));
  let performanceBonus = 0;
  if (telemetry.decided >= 3 && telemetry.winRate != null) {
    performanceBonus = Math.max(-4, Math.min(10, Math.round(((telemetry.winRate - 50) / 50) * 10)));
  }
  const versatilityBonus =
    (telemetry.distinctDecks >= 2 ? 2 : 0) +
    (telemetry.distinctModes >= 2 ? 2 : 0) +
    (roleCount >= 2 ? 1 : 0);

  const parts = [`Used ${telemetry.appearances}× (${Math.round(telemetry.usageRate * 100)}%)`];
  if (telemetry.decided > 0 && telemetry.winRate != null) {
    parts.push(`${telemetry.wins}W-${telemetry.losses}L (${Math.round(telemetry.winRate)}%)`);
  }
  if (telemetry.distinctDecks >= 2) {
    parts.push(`${telemetry.distinctDecks} decks`);
  }

  return {
    score: usageBonus + performanceBonus + versatilityBonus,
    summary: parts.join(" · "),
  };
}
