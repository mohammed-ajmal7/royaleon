import { assessStrategy } from "./deckStrategy";
import { deckAudit, defaults, evaluate } from "./engine";
import type { MechanicsCatalog } from "./mechanics";
import type { Battle, Card } from "./model";

export interface DeckCoachingResult {
  avgElixir: number | null;
  cycle: number | null;
  evaluationScore: number;
  weaknesses: string[];
  winTips: string[];
}

/**
 * Derives observed battle weaknesses/risks and concrete next-match counter
 * guidance strictly from logged match losses, crown trades, and deck structure.
 */
export function buildBattleDeckCoaching({
  cards,
  lossOppCards,
  avgCrownsFor,
  avgCrownsAgainst,
  cap = 16,
  mechanics = null,
  battles = [],
}: {
  cards: Card[];
  lossOppCards: Map<string, number>;
  avgCrownsFor: number | null;
  avgCrownsAgainst: number | null;
  cap?: number;
  mechanics?: MechanicsCatalog | null;
  battles?: Battle[];
}): DeckCoachingResult {
  const evalSummary = evaluate(cards, { ...defaults, cap }, mechanics);
  const strategy = assessStrategy(cards, mechanics, { battles });
  const audit = deckAudit(cards);

  const lossThreatEntries = Array.from(lossOppCards.entries()).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );

  const topBattleWeaknesses = lossThreatEntries
    .slice(0, 2)
    .map(([cardName, count]) => `Lost ${count}× when facing ${cardName}`);

  const staticWeaknesses = [...audit.missing, ...strategy.risks]
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .slice(0, 3);

  const weaknesses = [...topBattleWeaknesses, ...staticWeaknesses].slice(0, 4);

  const ownSpells = cards.filter((c) => c.roles.includes("Spell")).map((c) => c.name);
  const ownAir = cards.filter((c) => c.roles.includes("Air defense")).map((c) => c.name);
  const ownTanks = cards
    .filter((c) => c.roles.includes("Mini tank") || c.roles.includes("Building"))
    .map((c) => c.name);

  const winTips: string[] = [];
  if (lossThreatEntries.length > 0) {
    const [topThreat, threatLosses] = lossThreatEntries[0];
    const counters = [
      ...ownSpells.slice(0, 1),
      ...ownAir.slice(0, 1),
      ...ownTanks.slice(0, 1),
    ].filter((v, idx, arr) => arr.indexOf(v) === idx);

    winTips.push(
      counters.length > 0
        ? `Lost ${threatLosses}× vs ${topThreat}: hold ${counters.join(" / ")} in rotation so it can’t get free value.`
        : `Lost ${threatLosses}× vs ${topThreat}: track opponent’s cycle and avoid committing elixir at the bridge before answering it.`,
    );
  }

  if (avgCrownsFor != null && avgCrownsAgainst != null) {
    if (avgCrownsAgainst > avgCrownsFor) {
      winTips.push(
        `Tighten defense first (conceding ${avgCrownsAgainst.toFixed(1)} crowns vs ${avgCrownsFor.toFixed(1)} taken): protect your tower and counterpush instead of forcing early pressure.`,
      );
    } else if (avgCrownsFor >= 1.5) {
      winTips.push(
        `Converting ${avgCrownsFor.toFixed(1)} crowns/match: keep forcing single-lane defense and double-elixir follow-ups while your counters are in hand.`,
      );
    }
  }

  if (audit.missing.some((m) => /air/i.test(m))) {
    winTips.push(
      "Air defense is thin — hold anti-air units/spells strictly for flying threats and pressure opposite lane if needed.",
    );
  } else if (audit.missing.some((m) => /spell/i.test(m))) {
    winTips.push(
      "Missing spell coverage — punish clustered backline units early before opponent builds a big push.",
    );
  } else if (evalSummary.avg != null && evalSummary.avg >= 4.0) {
    winTips.push(
      `Heavy ${evalSummary.avg.toFixed(2)} avg elixir: defend passively in 1× elixir and build your full push in 2× elixir.`,
    );
  } else if (evalSummary.cycle != null && evalSummary.cycle <= 10) {
    winTips.push(
      `Fast ${evalSummary.cycle}-elixir 4-card cycle: defend cleanly, then out-cycle the opponent’s main answer.`,
    );
  }

  if (winTips.length < 3 && strategy.strengths[0]) {
    winTips.push(`Lean on deck strength: ${strategy.strengths[0]}`);
  }

  return {
    avgElixir: evalSummary.avg,
    cycle: evalSummary.cycle,
    evaluationScore: evalSummary.score,
    weaknesses,
    winTips: winTips.slice(0, 4),
  };
}
