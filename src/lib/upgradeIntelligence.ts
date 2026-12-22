import { deckAudit, key } from "./engine";
import type { FormUsageStats } from "./formUsageClient";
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

export type DeckUpgradeContext = {
  hasDeck: boolean;
  deckIds: Set<number>;
  deckNameById: Map<number, string>;
  missingCheckIds: Set<string>;
  missingRoleLabels: string[];
  auditPassed: number;
  auditTotal: number;
  avgDeckLevel: number | null;
  roleCounts: Map<string, number>;
};

const AUDIT_ID_TO_ROLE: Record<string, { role: string; label: string }> = {
  win: { role: "Win condition", label: "Win condition" },
  air: { role: "Air defense", label: "Air defense" },
  tank: { role: "Tank killer", label: "Tank killer" },
  ground: { role: "Ground defense", label: "Ground defense" },
  splash: { role: "Swarm control", label: "Splash / swarm" },
  bigspell: { role: "Heavy spell", label: "Heavy spell" },
  smallspell: { role: "Small spell", label: "Small spell" },
};

/** Inspects the player's current deck to detect missing roles, average level, and synergy anchors. */
export function summarizeDeckUpgradeContext(deck: Card[]): DeckUpgradeContext {
  const nonTower = deck.filter((c) => !c.tower);
  const deckIds = new Set(nonTower.map((c) => c.id));
  const deckNameById = new Map(nonTower.map((c) => [c.id, c.name]));
  const roleCounts = new Map<string, number>();
  for (const c of nonTower) {
    for (const r of c.roles ?? []) {
      roleCounts.set(r, (roleCounts.get(r) ?? 0) + 1);
    }
  }
  const levels = nonTower
    .map((c) => c.level)
    .filter((lv): lv is number => typeof lv === "number" && Number.isFinite(lv));
  const avgDeckLevel = levels.length
    ? levels.reduce((sum, lv) => sum + lv, 0) / levels.length
    : null;

  if (nonTower.length === 0) {
    return {
      hasDeck: false,
      deckIds,
      deckNameById,
      missingCheckIds: new Set(),
      missingRoleLabels: [],
      auditPassed: 0,
      auditTotal: 7,
      avgDeckLevel: null,
      roleCounts,
    };
  }

  const audit = deckAudit(nonTower);
  const missingCheckIds = new Set(audit.checks.filter((ch) => !ch.ok).map((ch) => ch.id));
  const missingRoleLabels = audit.checks
    .filter((ch) => !ch.ok)
    .map((ch) => AUDIT_ID_TO_ROLE[ch.id]?.label ?? ch.label);

  return {
    hasDeck: true,
    deckIds,
    deckNameById,
    missingCheckIds,
    missingRoleLabels,
    auditPassed: audit.passed,
    auditTotal: audit.total,
    avgDeckLevel,
    roleCounts,
  };
}

export type CardDeckFitSignals = {
  score: number;
  filledGaps: string[];
  synergyWins: number;
  synergyPartners: string[];
  wilsonWr: number;
  breakpointWeight: number;
  isLowSample: boolean;
  tags: string[];
};

function cardBreakpointImpact(card: Card): { weight: number; tag: string | null } {
  const roles = card.roles ?? [];
  const has = (r: string) => roles.includes(r);
  if (has("Small spell") || has("Heavy spell") || has("Spell")) {
    return { weight: 10, tag: "Spell breakpoint" };
  }
  if (has("Win condition")) {
    return { weight: 9, tag: "Core win-con" };
  }
  if (has("Air defense") || has("Tank killer") || has("Building")) {
    return { weight: 7, tag: null };
  }
  if (has("Mini tank") || has("Swarm control") || has("Ground defense")) {
    return { weight: 5, tag: null };
  }
  if (has("Cycle") && roles.length <= 1) {
    return { weight: 2, tag: null };
  }
  return { weight: 4, tag: null };
}

/**
 * Evaluates how valuable a card is for the player's specific deck using:
 * missing role gaps, Top-50 Ranked pair synergies, Wilson-calibrated win rate,
 * personal battle results, level breakpoints, and level deficit.
 */
export function computeCardDeckFitSignals({
  card,
  context,
  formUsage,
  globalWins,
  globalMatches,
  globalUsers,
  globalSampleSize,
  battleBonusScore,
  cap,
  gameplayScore,
  isFormsScope,
  isReadyNow,
}: {
  card: Card;
  context: DeckUpgradeContext;
  formUsage: FormUsageStats | null;
  globalWins: number;
  globalMatches: number;
  globalUsers: number;
  globalSampleSize: number;
  battleBonusScore: number;
  cap: number;
  gameplayScore: number;
  isFormsScope: boolean;
  isReadyNow: boolean;
}): CardDeckFitSignals {
  const inDeck = context.deckIds.has(card.id);
  const roles = card.roles ?? [];
  const filledGaps: string[] = [];

  if (context.hasDeck && !inDeck) {
    for (const checkId of context.missingCheckIds) {
      const mapping = AUDIT_ID_TO_ROLE[checkId];
      if (mapping && roles.includes(mapping.role)) {
        filledGaps.push(mapping.label);
      }
    }
  }

  let synergyWins = 0;
  const matchedPartners: { name: string; wins: number }[] = [];
  const cardSynergies = formUsage?.synergies?.[card.id];
  if (context.hasDeck && cardSynergies) {
    for (const [partnerId, partnerName] of context.deckNameById.entries()) {
      if (partnerId === card.id) continue;
      const sharedWins = cardSynergies[partnerId] ?? 0;
      if (sharedWins > 0) {
        synergyWins += sharedWins;
        matchedPartners.push({ name: partnerName, wins: sharedWins });
      }
    }
    matchedPartners.sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name));
  }

  const synergyPartners = matchedPartners.slice(0, 2).map((p) => p.name);
  const wilsonWr = globalMatches > 0 ? wilsonWinScore(globalWins, globalMatches) : 0;
  const isLowSample = globalMatches > 0 && globalMatches < 5;

  const { weight: breakpointWeight, tag: breakpointTag } = cardBreakpointImpact(card);
  const levelGap =
    card.owned && card.level != null ? Math.max(0, cap - card.level) : 0;

  // Gap filling (only when evaluating candidates outside current deck, or core upgrades inside deck)
  const gapBonus = filledGaps.length > 0 ? Math.min(28, filledGaps.length * 16) : 0;
  // Penalty for stacking redundant 3rd win-con / 3rd heavy spell into a non-deck pick
  const redundancyPenalty =
    !inDeck && context.hasDeck
      ? (roles.includes("Win condition") && (context.roleCounts.get("Win condition") ?? 0) >= 2
          ? 8
          : 0) +
        (roles.includes("Heavy spell") && (context.roleCounts.get("Heavy spell") ?? 0) >= 2
          ? 6
          : 0)
      : 0;

  // Normalized global strength (combines proven Wilson WR + volume of global wins + top-50 pick share)
  const winVolume = globalWins > 0 ? Math.min(26, Math.log2(globalWins + 1) * 4.5) : 0;
  const usageShare = globalSampleSize > 0 ? Math.min(14, (globalUsers / globalSampleSize) * 18) : 0;
  const globalQuality =
    globalMatches > 0 ? wilsonWr * 0.34 + winVolume + usageShare : usageShare + gameplayScore * 0.5;

  const synergyBonus = Math.min(22, synergyWins > 0 ? Math.log2(synergyWins + 1) * 5.2 : 0);
  const deckCoreBonus = inDeck ? 14 : 0;
  const underLevelNeed =
    !isFormsScope && card.owned && card.level != null
      ? Math.min(14, levelGap * 2.2) +
        (context.avgDeckLevel != null && card.level < context.avgDeckLevel ? 4 : 0)
      : 0;
  const formBonus =
    (card.hasEvolution || card.evo ? 3 : 0) + (card.hasHero || card.hero ? 3 : 0);
  const readinessBonus = isReadyNow ? 3 : 0;

  const total = Math.max(
    0,
    Math.round(
      (globalQuality +
        gapBonus +
        synergyBonus +
        deckCoreBonus +
        underLevelNeed +
        breakpointWeight +
        battleBonusScore * 0.55 +
        formBonus +
        readinessBonus -
        redundancyPenalty) *
        10,
    ) / 10,
  );

  const tags: string[] = [];
  if (filledGaps.length > 0) {
    tags.push(`Fills gap: ${filledGaps[0]}`);
  }
  if (synergyPartners.length > 0) {
    tags.push(`Synergy w/ ${synergyPartners.join(" + ")}`);
  }
  if (breakpointTag && (inDeck || gapBonus > 0 || globalWins > 0)) {
    tags.push(breakpointTag);
  }
  if (isLowSample) {
    tags.push(`Low sample (n=${globalMatches})`);
  }

  return {
    score: total,
    filledGaps,
    synergyWins,
    synergyPartners,
    wilsonWr: Math.round(wilsonWr),
    breakpointWeight,
    isLowSample,
    tags,
  };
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
