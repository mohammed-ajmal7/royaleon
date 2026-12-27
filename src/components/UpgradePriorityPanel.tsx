"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  ArrowUpCircle,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Crosshair,
  Crown,
  Filter,
  Flame,
  Gauge,
  Layers,
  ListOrdered,
  Lock,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { ARCHER_QUEEN_EVOLUTION_IMAGE, type Battle, type Card } from "../lib/model";
import {
  fetchSharedFormUsage,
  getCachedFormUsage,
  subscribeFormUsage,
  type FormUsageStats,
} from "../lib/formUsageClient";
import {
  computeBattleUpgradeBonus,
  computeCardDeckFitSignals,
  summarizeCardBattleTelemetry,
  summarizeDeckUpgradeContext,
} from "../lib/upgradeIntelligence";
import {
  emptyResources,
  goldForNextLevel,
  hasEnteredResources,
  mergeSavedAndApiResources,
  simulateResourceUpgradePlan,
  totalWildCardsCount,
  type ResourceKey,
  type SavedResources,
} from "../lib/upgradeResources";
import { CardFormIcon } from "./CardFormIcon";
import { ElixirIcon } from "./ElixirIcon";
import { ResourcesVaultView, type ResourcePlanScope } from "./ResourcesVaultView";

export type UpgradePrioritySection = "level" | "evolution" | "hero" | "resources";

export type UpgradeLevelScope = "all" | "collection" | "deck";

export type UpgradeFormOwnershipFilter = "all" | "owned" | "locked";

export type UpgradePriorityScope = "all" | "collection" | "bench" | "deck" | "forms";

export type UpgradeFormFilter = "all" | "evo" | "hero";

export type { FormUsageStats };

export type UpgradeRankingMode = "global" | "deck-fit" | "level-role";

export type UpgradeCandidateStatus =
  | "upgrade"
  | "reached"
  | "unowned"
  | "form-unlocked"
  | "form-locked";

export type UpgradeCandidate = {
  card: Card;
  score: number;
  inSelectedDeck: boolean;
  reason: string;
  battleAppearances: number;
  battleWinRate: number | null;
  status: UpgradeCandidateStatus;
  formUnlockLabel: string | null;
  supportsEvo: boolean;
  supportsHero: boolean;
  globalUsersCount: number;
  globalSampleSize: number;
  globalMatchAppearances: number;
  globalMatchWins: number;
  globalMatchWinRate: number | null;
  globalMatchSampleSize: number;
  deckFitScore?: number;
  filledGaps?: string[];
  synergyPartners?: string[];
  wilsonWinRate?: number;
  isLowSample?: boolean;
};

export type RankUpgradeOptions = {
  scope?: UpgradePriorityScope;
  battles?: Battle[];
  playerTag?: string;
  useBattleSignals?: boolean;
  rankingMode?: UpgradeRankingMode;
  readyCardIds?: ReadonlySet<number>;
  catalog?: Card[];
  formFilter?: UpgradeFormFilter;
  formOwnership?: UpgradeFormOwnershipFilter;
  formUsage?: FormUsageStats | null;
};

const ROLE_PRIORITY_WEIGHTS: Record<string, number> = {
  "Win condition": 20,
  Spell: 16,
  "Heavy spell": 14,
  "Small spell": 14,
  "Tank killer": 11,
  "Air defense": 11,
  Building: 8,
  "Ground defense": 8,
  "Swarm control": 8,
  "Mini tank": 4,
  Support: 4,
  Pressure: 4,
  Cycle: 4,
};

function scoreGameplayValue(roles: string[]): { score: number; topRoles: string[] } {
  const valuedRoles = Array.from(new Set(roles))
    .filter((role) => (ROLE_PRIORITY_WEIGHTS[role] ?? 0) > 0)
    .sort((a, b) => (ROLE_PRIORITY_WEIGHTS[b] ?? 0) - (ROLE_PRIORITY_WEIGHTS[a] ?? 0));

  if (!valuedRoles.length) return { score: 0, topRoles: [] };
  const primary = ROLE_PRIORITY_WEIGHTS[valuedRoles[0]] ?? 0;
  const versatility = Math.min(4, (valuedRoles.length - 1) * 2);
  return { score: primary + versatility, topRoles: valuedRoles.slice(0, 2) };
}

function cardSupportsEvo(c: Card): boolean {
  return c.hasEvolution === true || c.evo === true || Boolean(c.evolutionImage);
}

function cardSupportsHero(c: Card): boolean {
  return c.hasHero === true || c.hero === true || Boolean(c.heroImage);
}

/**
 * Ranks Clash Royale cards across Collection/Deck upgrade needs, full CR top-grade All view
 * (owned + unowned + maxed), and Evolution & Hero unlock priority while keeping unlocked/capped order intact.
 */
export function rankUpgradePriorities(
  cards: Card[],
  deck: Card[],
  cap: number,
  options: RankUpgradeOptions = {},
): UpgradeCandidate[] {
  const scope = options.scope ?? "collection";
  const formFilter = options.formFilter ?? "all";
  const formOwnership = options.formOwnership ?? "all";
  const useBattleSignals = options.useBattleSignals ?? true;
  const rankingMode: UpgradeRankingMode =
    options.rankingMode ?? (useBattleSignals ? "global" : "level-role");
  const telemetryEnabled = rankingMode !== "level-role";
  const formUsage = telemetryEnabled ? (options.formUsage ?? null) : null;
  const deckContext = summarizeDeckUpgradeContext(deck);
  const deckIds = new Set(deck.map((d) => d.id));
  const seenIds = new Set<number>();
  const telemetrySummary =
    telemetryEnabled && options.battles?.length
      ? summarizeCardBattleTelemetry(options.battles, options.playerTag)
      : null;

  const ownedById = new Map(cards.map((c) => [c.id, c]));
  const catalogById = new Map((options.catalog ?? []).map((c) => [c.id, c]));
  const catalogIds = new Set((options.catalog ?? []).map((c) => c.id));
  const rawPool =
    (scope === "all" || scope === "forms") && options.catalog?.length
      ? [
          ...options.catalog.map((cat) => {
            const own = ownedById.get(cat.id);
            return own
              ? {
                  ...cat,
                  ...own,
                  hasEvolution: own.hasEvolution ?? cat.hasEvolution,
                  hasHero: own.hasHero ?? cat.hasHero,
                  evolutionImage: own.evolutionImage ?? cat.evolutionImage,
                  heroImage: own.heroImage ?? cat.heroImage,
                  image: own.image ?? cat.image,
                  roles: own.roles?.length ? own.roles : cat.roles,
                }
              : cat;
          }),
          ...cards.filter((own) => !catalogIds.has(own.id)),
        ]
      : cards.map((own) => {
          const cat = catalogById.get(own.id);
          return cat
            ? {
                ...cat,
                ...own,
                hasEvolution: own.hasEvolution ?? cat.hasEvolution,
                hasHero: own.hasHero ?? cat.hasHero,
                evolutionImage: own.evolutionImage ?? cat.evolutionImage,
                heroImage: own.heroImage ?? cat.heroImage,
                image: own.image ?? cat.image,
                roles: own.roles?.length ? own.roles : cat.roles,
              }
            : own;
        });

  return rawPool
    .filter((c) => {
      if (c.tower) return false;
      if (seenIds.has(c.id)) return false;
      seenIds.add(c.id);

      if (scope === "all") return true;
      if (scope === "forms") {
        const hasEvo = cardSupportsEvo(c);
        const hasHero = cardSupportsHero(c);
        if (formFilter === "evo" && !hasEvo) return false;
        if (formFilter === "hero" && !hasHero) return false;
        if (formFilter === "all" && !hasEvo && !hasHero) return false;

        if (formOwnership !== "all") {
          const isUnlocked =
            formFilter === "evo"
              ? c.evo === true
              : formFilter === "hero"
                ? c.hero === true
                : c.evo === true || c.hero === true;
          if (formOwnership === "owned" && !isUnlocked) return false;
          if (formOwnership === "locked" && isUnlocked) return false;
        }
        return true;
      }

      if (!c.owned || c.level == null || !Number.isFinite(c.level) || c.level >= cap) {
        return false;
      }
      if (scope === "deck" && !deckIds.has(c.id)) return false;
      if (scope === "bench" && deckIds.has(c.id)) return false;
      return true;
    })
    .map((card) => {
      const supportsEvo = cardSupportsEvo(card);
      const supportsHero = cardSupportsHero(card);
      const level = card.level ?? 0;
      const gap = Math.max(0, cap - level);
      const inSelectedDeck = deckIds.has(card.id);
      const { score: gameplayScore, topRoles } = scoreGameplayValue(card.roles ?? []);
      const telemetry = telemetrySummary?.byCardId.get(card.id);
      const battleBonus = computeBattleUpgradeBonus(telemetry, (card.roles ?? []).length);

      const globalSampleSize = formUsage?.sampleSize ?? 0;
      const globalMatchSampleSize = formUsage?.matchSampleSize ?? 0;
      const globalUsersCount =
        formUsage && globalSampleSize > 0
          ? scope === "forms"
            ? formFilter === "evo"
              ? (formUsage.evolution[card.id] ?? 0)
              : formFilter === "hero"
                ? (formUsage.hero[card.id] ?? 0)
                : (formUsage.evolution[card.id] ?? 0) + (formUsage.hero[card.id] ?? 0)
            : (formUsage.cards?.[card.id] ?? 0)
          : 0;
      const globalMatchAppearances =
        scope === "forms"
          ? formFilter === "evo"
            ? (formUsage?.evoMatches?.[card.id] ?? 0)
            : formFilter === "hero"
              ? (formUsage?.heroMatches?.[card.id] ?? 0)
              : (formUsage?.evoMatches?.[card.id] ?? 0) + (formUsage?.heroMatches?.[card.id] ?? 0)
          : (formUsage?.cardMatches?.[card.id] ?? 0);
      const globalMatchWins =
        scope === "forms"
          ? formFilter === "evo"
            ? (formUsage?.evoWins?.[card.id] ?? 0)
            : formFilter === "hero"
              ? (formUsage?.heroWins?.[card.id] ?? 0)
              : (formUsage?.evoWins?.[card.id] ?? 0) + (formUsage?.heroWins?.[card.id] ?? 0)
          : (formUsage?.cardWins?.[card.id] ?? 0);
      const globalMatchWinRate =
        globalMatchAppearances > 0
          ? Math.round((globalMatchWins / globalMatchAppearances) * 100)
          : null;
      const hasGlobalCardSignal =
        scope !== "forms" &&
        Boolean(formUsage && (globalMatchSampleSize > 0 || (globalSampleSize > 0 && formUsage.cards)));
      const hasFormMatchSignal =
        scope === "forms" &&
        Boolean(
          formUsage &&
            globalMatchSampleSize > 0 &&
            (formFilter === "evo"
              ? formUsage.evoWins
              : formFilter === "hero"
                ? formUsage.heroWins
                : formUsage.evoWins || formUsage.heroWins),
        );

      const deckFit = computeCardDeckFitSignals({
        card,
        context: deckContext,
        formUsage,
        globalWins: globalMatchWins,
        globalMatches: globalMatchAppearances,
        globalUsers: globalUsersCount,
        globalSampleSize,
        battleBonusScore: battleBonus.score,
        cap,
        gameplayScore,
        isFormsScope: scope === "forms",
        isReadyNow: options.readyCardIds?.has(card.id) ?? false,
      });

      const formCeiling = (supportsEvo ? 4 : 0) + (supportsHero ? 4 : 0);
      const breadth = Math.min(6, (card.roles ?? []).length * 2);
      let score: number;
      if (rankingMode === "deck-fit") {
        score = deckFit.score;
      } else if (rankingMode === "level-role") {
        const deckNeed = inSelectedDeck ? 14 : 0;
        const levelUrgency = card.owned && card.level != null && card.level < cap ? Math.min(12, gap * 2.5) : 0;
        const gapFill = deckFit.filledGaps.length > 0 ? Math.min(16, deckFit.filledGaps.length * 10) : 0;
        score = gameplayScore + breadth + formCeiling + deckNeed + levelUrgency + gapFill;
      } else if (scope === "forms") {
        // Evolution / Hero priority: rank by most Evo/Hero matches won globally (falling back to top-player usage).
        const formImpact = supportsEvo && supportsHero ? 10 : supportsEvo ? 6 : 5;
        const formTieBreaker = gameplayScore + formImpact + Math.min(4, (card.roles ?? []).length * 2);
        if (hasFormMatchSignal) {
          const winPct = globalMatchWinRate ?? 0;
          score =
            globalMatchWins > 0 || globalUsersCount > 0
              ? 1000 + globalMatchWins * 1000 + winPct * 10 + globalUsersCount
              : Math.min(95, Math.max(0, formTieBreaker));
        } else {
          score =
            globalSampleSize > 0
              ? globalUsersCount * 10 + Math.min(9, Math.max(0, Math.round((formTieBreaker + battleBonus.score) / 7)))
              : formTieBreaker + battleBonus.score;
        }
      } else if (hasGlobalCardSignal) {
        // Strictly rank Level cards by global matches won (most wins first), then win %, then top decks.
        const winPct = globalMatchWinRate ?? 0;
        const fallbackTie = Math.min(95, Math.max(0, gameplayScore + breadth + formCeiling));
        score =
          globalMatchWins > 0 || globalUsersCount > 0
            ? 1000 + globalMatchWins * 1000 + winPct * 10 + globalUsersCount
            : fallbackTie;
      } else {
        // Unified offline fallback across All, Collection, and Deck so relative order stays identical.
        score = gameplayScore + breadth + formCeiling + battleBonus.score;
      }

      let status: UpgradeCandidateStatus;
      let formUnlockLabel: string | null = null;
      if (scope === "forms") {
        const gotEvo = card.evo === true && formFilter !== "hero";
        const gotHero = card.hero === true && formFilter !== "evo";
        if (gotEvo && gotHero) {
          status = "form-unlocked";
          formUnlockLabel = "You have got Evo & Hero";
        } else if (gotEvo) {
          status = "form-unlocked";
          formUnlockLabel = "You have got Evo";
        } else if (gotHero) {
          status = "form-unlocked";
          formUnlockLabel = "You have got Hero";
        } else if (!card.owned) {
          status = "unowned";
          formUnlockLabel =
            formFilter === "evo"
              ? "Unowned · 6 Evo Shards"
              : formFilter === "hero"
                ? "Unowned · 200 Hero Coins"
                : supportsEvo && supportsHero
                  ? "Unowned · Evo & Hero"
                  : supportsEvo
                    ? "Unowned · 6 Evo Shards"
                    : "Unowned · 200 Hero Coins";
        } else {
          status = "form-locked";
          formUnlockLabel =
            formFilter === "evo"
              ? "6 Evo Shards"
              : formFilter === "hero"
                ? "200 Hero Coins"
                : supportsEvo && supportsHero
                  ? "6 Shards / 200 Coins"
                  : supportsEvo
                    ? "6 Evo Shards"
                    : "200 Hero Coins";
        }
      } else if (!card.owned) {
        status = "unowned";
      } else if (card.level != null && card.level >= cap) {
        status = "reached";
      } else {
        status = "upgrade";
      }

      const tags = [...topRoles];
      if (status === "reached") {
        tags.push(`Reached Lv ${level}`);
      } else if (status === "upgrade") {
        tags.push(`${gap} ${gap === 1 ? "lvl" : "lvls"} below cap`);
      } else if (status === "unowned") {
        tags.push("Unowned");
      }
      if (scope !== "forms" && (supportsEvo || supportsHero)) {
        if (supportsEvo && supportsHero) tags.push("Evo + Hero");
        else if (supportsEvo) tags.push(card.evo ? "Evo got" : "Evo");
        else if (supportsHero) tags.push(card.hero ? "Hero got" : "Hero");
      }
      if (battleBonus.summary && telemetryEnabled) tags.push(battleBonus.summary);
      if (telemetryEnabled) {
        for (const fitTag of deckFit.tags) {
          if (!tags.includes(fitTag)) tags.push(fitTag);
        }
      } else if (deckFit.filledGaps.length > 0) {
        tags.push(`Fills gap: ${deckFit.filledGaps[0]}`);
      }
      if (inSelectedDeck) tags.push("Active deck");

      return {
        card,
        score,
        inSelectedDeck,
        reason: tags.join(" · "),
        battleAppearances: telemetry?.appearances ?? 0,
        battleWinRate: telemetry?.winRate ?? null,
        status,
        formUnlockLabel,
        supportsEvo,
        supportsHero,
        globalUsersCount,
        globalSampleSize,
        globalMatchAppearances,
        globalMatchWins,
        globalMatchWinRate,
        globalMatchSampleSize,
        deckFitScore: deckFit.score,
        filledGaps: deckFit.filledGaps,
        synergyPartners: deckFit.synergyPartners,
        wilsonWinRate: deckFit.wilsonWr,
        isLowSample: deckFit.isLowSample,
      };
    })
    .sort((a, b) => {
      if (rankingMode === "deck-fit") {
        if ((b.deckFitScore ?? b.score) !== (a.deckFitScore ?? a.score)) {
          return (b.deckFitScore ?? b.score) - (a.deckFitScore ?? a.score);
        }
        if (b.globalMatchWins !== a.globalMatchWins) return b.globalMatchWins - a.globalMatchWins;
        if (b.globalUsersCount !== a.globalUsersCount) return b.globalUsersCount - a.globalUsersCount;
        return a.card.name.localeCompare(b.card.name);
      }
      if (rankingMode === "level-role") {
        if (b.score !== a.score) return b.score - a.score;
        const aForms = (a.supportsEvo ? 1 : 0) + (a.supportsHero ? 1 : 0);
        const bForms = (b.supportsEvo ? 1 : 0) + (b.supportsHero ? 1 : 0);
        if (bForms !== aForms) return bForms - aForms;
        return a.card.name.localeCompare(b.card.name);
      }
      if (a.globalMatchSampleSize > 0 || b.globalMatchSampleSize > 0) {
        if (b.globalMatchWins !== a.globalMatchWins) return b.globalMatchWins - a.globalMatchWins;
        if (a.globalMatchWins > 0 && (b.globalMatchWinRate ?? -1) !== (a.globalMatchWinRate ?? -1)) {
          return (b.globalMatchWinRate ?? -1) - (a.globalMatchWinRate ?? -1);
        }
        if (b.globalUsersCount !== a.globalUsersCount) {
          return b.globalUsersCount - a.globalUsersCount;
        }
        if ((b.globalMatchWinRate ?? -1) !== (a.globalMatchWinRate ?? -1)) {
          return (b.globalMatchWinRate ?? -1) - (a.globalMatchWinRate ?? -1);
        }
        if ((b.deckFitScore ?? 0) !== (a.deckFitScore ?? 0)) {
          return (b.deckFitScore ?? 0) - (a.deckFitScore ?? 0);
        }
        if (b.globalMatchAppearances !== a.globalMatchAppearances) {
          return b.globalMatchAppearances - a.globalMatchAppearances;
        }
      }
      if (b.globalUsersCount !== a.globalUsersCount) {
        return b.globalUsersCount - a.globalUsersCount;
      }
      if (b.score !== a.score) return b.score - a.score;
      if (b.globalMatchWins !== a.globalMatchWins) return b.globalMatchWins - a.globalMatchWins;
      const aForms = (a.supportsEvo ? 1 : 0) + (a.supportsHero ? 1 : 0);
      const bForms = (b.supportsEvo ? 1 : 0) + (b.supportsHero ? 1 : 0);
      if (bForms !== aForms) return bForms - aForms;
      return a.card.name.localeCompare(b.card.name);
    });
}

const RARITY_ORDER = ["Common", "Rare", "Epic", "Legendary", "Champion"];

function rarityKey(rarity?: string): string {
  const norm = (rarity ?? "").trim().toLowerCase();
  return RARITY_ORDER.find((r) => r.toLowerCase() === norm)?.toLowerCase() ?? "common";
}

function classifyTagTone(tag: string): string {
  if (tag === "Active deck") return "is-deck";
  if (tag.startsWith("Fills gap:")) return "is-fit-gap";
  if (tag.startsWith("Synergy w/")) return "is-synergy";
  if (tag.startsWith("Low sample")) return "is-low-sample";
  if (tag === "Spell breakpoint" || tag === "Core win-con") return "is-breakpoint";
  if (tag.startsWith("Used ") || tag.endsWith("% WR") || tag.includes("decks")) return "is-battle";
  if (tag.includes("below cap")) return "is-gap";
  return "is-role";
}

function TagIcon({ tag }: { tag: string }) {
  if (tag === "Active deck") return <Swords size={11} aria-hidden="true" />;
  if (tag.startsWith("Fills gap:")) return <CheckCircle2 size={11} aria-hidden="true" />;
  if (tag.startsWith("Synergy w/")) return <Sparkles size={11} aria-hidden="true" />;
  if (tag.startsWith("Low sample")) return <Gauge size={11} aria-hidden="true" />;
  if (tag === "Spell breakpoint" || tag === "Core win-con") return <Zap size={11} aria-hidden="true" />;
  if (tag.startsWith("Used ") || tag.endsWith("% WR") || tag.includes("decks")) {
    return <TrendingUp size={11} aria-hidden="true" />;
  }
  if (tag.includes("below cap")) return <ArrowUpCircle size={11} aria-hidden="true" />;
  if (tag === "Win condition") return <Crown size={11} aria-hidden="true" />;
  if (tag.includes("Spell") || tag.includes("spell")) return <Flame size={11} aria-hidden="true" />;
  if (tag === "Tank killer" || tag === "Pressure") return <Crosshair size={11} aria-hidden="true" />;
  if (tag.includes("defense") || tag === "Building" || tag === "Mini tank") {
    return <Shield size={11} aria-hidden="true" />;
  }
  return <Zap size={11} aria-hidden="true" />;
}

function fmtCompact(n: number): string {
  return new Intl.NumberFormat("en-US", { notation: n >= 10000 ? "compact" : "standard" }).format(n);
}

const CARDS_FOR_NEXT_LEVEL: Record<string, Record<number, number>> = {
  common: {
    1: 2, 2: 4, 3: 10, 4: 20, 5: 50, 6: 100, 7: 200, 8: 400,
    9: 800, 10: 1000, 11: 1500, 12: 2500, 13: 3500, 14: 5500, 15: 7500,
  },
  rare: {
    3: 2, 4: 4, 5: 10, 6: 20, 7: 50, 8: 100, 9: 200, 10: 300,
    11: 400, 12: 550, 13: 750, 14: 1000, 15: 1400,
  },
  epic: {
    6: 2, 7: 4, 8: 10, 9: 20, 10: 30, 11: 50, 12: 70, 13: 100, 14: 130, 15: 180,
  },
  legendary: {
    9: 2, 10: 4, 11: 6, 12: 9, 13: 12, 14: 14, 15: 20,
  },
  champion: {
    11: 1, 12: 5, 13: 8, 14: 11, 15: 15,
  },
};

export function requiredCardsForNextLevel(
  rarity: string | undefined,
  level: number | null | undefined,
  cap: number,
): number | null {
  if (level == null || !Number.isFinite(level) || level < 1 || level >= cap) return null;
  const table = CARDS_FOR_NEXT_LEVEL[rarityKey(rarity)];
  return table?.[Math.trunc(level)] ?? null;
}

type PlayerInventorySummary = {
  starPoints: number | null;
  totalDonations: number | null;
  challengeCardsWon: number | null;
  totalCardCopies: number;
  copiesByRarity: { rarity: string; count: number }[];
  unlockedEvos: number;
  unlockedHeroes: number;
  copiesByCardId: Map<number, number>;
  evoShardsByCardId: Map<number, number>;
  heroCoinsByCardId: Map<number, number>;
  apiBudget: Partial<SavedResources> & { shards?: number };
};

export function extractPlayerInventory(
  rawProfile: unknown,
  ownedNonTower: Card[],
): PlayerInventorySummary {
  const rawObj =
    rawProfile && typeof rawProfile === "object" && !Array.isArray(rawProfile)
      ? (rawProfile as Record<string, unknown>)
      : null;

  const numOrNull = (val: unknown): number | null =>
    typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : null;

  const copiesByCardId = new Map<number, number>();
  const evoShardsByCardId = new Map<number, number>();
  const heroCoinsByCardId = new Map<number, number>();
  const cardById = new Map(ownedNonTower.map((c) => [c.id, c]));
  const rarityTotals = new Map<string, number>();
  let totalCardCopies = 0;
  if (rawObj && Array.isArray(rawObj.cards)) {
    for (const entry of rawObj.cards) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const id = numOrNull(item.id);
      if (id == null) continue;
      const count = numOrNull(item.count);
      if (count != null) {
        copiesByCardId.set(id, count);
        totalCardCopies += count;
        const rarity =
          (typeof item.rarity === "string" && item.rarity) ||
          cardById.get(id)?.rarity ||
          "";
        const key = rarityKey(rarity);
        const label = RARITY_ORDER.find((r) => r.toLowerCase() === key);
        if (label && count > 0) {
          rarityTotals.set(label, (rarityTotals.get(label) ?? 0) + count);
        }
      }
      const cardEvoShards =
        numOrNull(item.evoShards) ??
        numOrNull(item.evolutionShards) ??
        numOrNull(item.shards);
      if (cardEvoShards != null) {
        evoShardsByCardId.set(id, cardEvoShards);
      }
      const cardHeroCoins =
        numOrNull(item.heroCoins) ??
        numOrNull(item.hero_coins);
      if (cardHeroCoins != null) {
        heroCoinsByCardId.set(id, cardHeroCoins);
      }
    }
  }

  const copiesByRarity = RARITY_ORDER.filter((r) => (rarityTotals.get(r) ?? 0) > 0).map(
    (rarity) => ({ rarity, count: rarityTotals.get(rarity) ?? 0 }),
  );

  const apiResources =
    rawObj?.resources && typeof rawObj.resources === "object"
      ? (rawObj.resources as Record<string, unknown>)
      : null;
  const apiWallet =
    rawObj?.wallet && typeof rawObj.wallet === "object"
      ? (rawObj.wallet as Record<string, unknown>)
      : rawObj?.currencies && typeof rawObj.currencies === "object"
        ? (rawObj.currencies as Record<string, unknown>)
        : null;
  let itemHeroCoins: number | null = null;
  let itemEvoShards: number | null = null;
  const rawItems = Array.isArray(rawObj?.items)
    ? rawObj.items
    : Array.isArray(rawObj?.inventory)
      ? rawObj.inventory
      : null;
  if (rawItems) {
    for (const entry of rawItems) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const label = String(item.name ?? item.type ?? "").toLowerCase();
      const amount = numOrNull(item.amount) ?? numOrNull(item.count) ?? numOrNull(item.balance);
      if (amount == null) continue;
      if (label.includes("hero") && label.includes("coin")) itemHeroCoins = amount;
      if (label.includes("evo") && label.includes("shard")) itemEvoShards = amount;
    }
  }

  const apiGold = numOrNull(rawObj?.gold) ?? numOrNull(apiResources?.gold) ?? numOrNull(apiWallet?.gold);
  const apiGems = numOrNull(rawObj?.gems) ?? numOrNull(apiResources?.gems) ?? numOrNull(apiWallet?.gems);
  const apiCrystals =
    numOrNull(rawObj?.crystals) ?? numOrNull(apiResources?.crystals) ?? numOrNull(apiWallet?.crystals);
  const apiBoostPotions =
    numOrNull(rawObj?.boostPotions) ??
    numOrNull(apiResources?.boostPotions) ??
    numOrNull(apiWallet?.boostPotions);
  const apiWild = numOrNull(rawObj?.wildCards) ?? numOrNull(apiResources?.wildCards) ?? numOrNull(apiWallet?.wildCards);
  const apiShards =
    numOrNull(rawObj?.evoShards) ??
    numOrNull(rawObj?.evolutionShards) ??
    numOrNull(rawObj?.shards) ??
    numOrNull(apiResources?.shards) ??
    numOrNull(apiWallet?.evoShards) ??
    itemEvoShards;
  const apiHeroCoins =
    numOrNull(rawObj?.heroCoins) ??
    numOrNull(rawObj?.hero_coins) ??
    numOrNull(apiResources?.heroCoins) ??
    numOrNull(apiWallet?.heroCoins) ??
    itemHeroCoins;
  const apiStarPoints = numOrNull(rawObj?.starPoints);

  return {
    starPoints: apiStarPoints,
    totalDonations: numOrNull(rawObj?.totalDonations),
    challengeCardsWon: numOrNull(rawObj?.challengeCardsWon),
    totalCardCopies,
    copiesByRarity,
    unlockedEvos: ownedNonTower.filter((c) => c.evo === true).length,
    unlockedHeroes: ownedNonTower.filter((c) => c.hero === true).length,
    copiesByCardId,
    evoShardsByCardId,
    heroCoinsByCardId,
    apiBudget: {
      ...(apiGold != null ? { gold: apiGold } : {}),
      ...(apiGems != null ? { gems: apiGems } : {}),
      ...(apiStarPoints != null ? { starPoints: apiStarPoints } : {}),
      ...(apiCrystals != null ? { crystals: apiCrystals } : {}),
      ...(apiBoostPotions != null ? { boostPotions: apiBoostPotions } : {}),
      ...(apiWild != null ? { commonWildCards: apiWild } : {}),
      ...(apiShards != null ? { shards: apiShards, evoShards: apiShards } : {}),
      ...(apiHeroCoins != null ? { heroCoins: apiHeroCoins } : {}),
    },
  };
}

function renderStatusJump(item: UpgradeCandidate, cap: number) {
  const level = item.card.level ?? 0;
  if (item.status === "form-unlocked") {
    return (
      <span className="ri-up-status-pill is-got">
        <CheckCircle2 size={12} aria-hidden="true" />
        {item.formUnlockLabel ?? "You have got this"}
      </span>
    );
  }
  if (item.status === "form-locked") {
    return (
      <span className="ri-up-status-pill is-unlock">
        <Sparkles size={12} aria-hidden="true" />
        {item.formUnlockLabel ?? "Priority unlock"}
      </span>
    );
  }
  if (item.status === "reached") {
    return (
      <span className="ri-up-status-pill is-reached">
        <CheckCircle2 size={12} aria-hidden="true" />
        You reached Lv {level}/{cap}
      </span>
    );
  }
  if (item.status === "unowned") {
    return (
      <span className="ri-up-status-pill is-unowned">
        <Lock size={11} aria-hidden="true" />
        {item.formUnlockLabel ?? "Not unlocked"}
      </span>
    );
  }
  return (
    <span className="ri-up-level-jump">
      Lv {level} → <strong>{level + 1}</strong>
    </span>
  );
}

function renderScorePill(
  item: UpgradeCandidate,
  scope: UpgradePriorityScope,
  formFilter: UpgradeFormFilter,
  rankingMode: UpgradeRankingMode,
) {
  if (rankingMode === "deck-fit" && item.deckFitScore != null) {
    return (
      <span className="ri-up-score-pill is-deck-fit">
        <Sparkles size={11} aria-hidden="true" /> Fit {Math.round(item.deckFitScore)}
        {item.globalMatchWinRate != null ? ` · ${item.globalMatchWinRate}% WR` : ""}
      </span>
    );
  }
  const slotPrefix =
    scope === "forms"
      ? formFilter === "evo"
        ? "Evo slot · "
        : formFilter === "hero"
          ? "Hero slot · "
          : ""
      : "";
  if (item.globalMatchAppearances > 0 && item.globalMatchWinRate != null) {
    return (
      <span className="ri-up-score-pill">
        <Trophy size={11} aria-hidden="true" /> {slotPrefix}
        {item.globalMatchWins} wins · {item.globalMatchWinRate}% WR
      </span>
    );
  }
  if (scope === "forms" && item.globalSampleSize > 0) {
    return (
      <span className="ri-up-score-pill">
        <Users size={11} aria-hidden="true" /> {slotPrefix}
        {Math.round((item.globalUsersCount / item.globalSampleSize) * 100)}% top use
      </span>
    );
  }
  if (scope !== "forms" && item.globalSampleSize > 0) {
    return (
      <span className="ri-up-score-pill">
        <Users size={11} aria-hidden="true" /> {item.globalUsersCount}/{item.globalSampleSize} top decks
      </span>
    );
  }
  return (
    <span className="ri-up-score-pill">
      <Gauge size={11} aria-hidden="true" /> {Math.round(item.score)} pts
    </span>
  );
}

function renderGlobalTelemetryTags({
  item,
  scope,
  formFilter,
  copyCount,
}: {
  item: UpgradeCandidate;
  scope: UpgradePriorityScope;
  formFilter: UpgradeFormFilter;
  copyCount: number | undefined;
}) {
  const slotPrefix =
    scope === "forms"
      ? formFilter === "evo"
        ? "Evo slot"
        : formFilter === "hero"
          ? "Hero slot"
          : "Active slot"
      : null;

  return (
    <>
      {item.globalMatchAppearances > 0 && (
        <span className="ri-up-tag is-battle">
          <Trophy size={11} aria-hidden="true" />
          <span>
            {slotPrefix ?? "Global"}: {item.globalMatchWins}W in {item.globalMatchAppearances} matches
          </span>
        </span>
      )}
      {item.globalSampleSize > 0 && (
        <span className="ri-up-tag is-battle">
          <Users size={11} aria-hidden="true" />
          <span>
            {slotPrefix ? `${slotPrefix}: ` : "Used by "}
            {item.globalUsersCount}/{item.globalSampleSize} top players (
            {Math.round((item.globalUsersCount / item.globalSampleSize) * 100)}%)
          </span>
        </span>
      )}
      {copyCount != null && (
        <span className="ri-up-tag is-copies">
          <img src="/game-icons/stats/count.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
          <span>{fmtCompact(copyCount)} copies</span>
        </span>
      )}
    </>
  );
}

function renderCubeGridSvg({
  total,
  filled,
  tone,
  ready,
  slotId,
  ariaLabel,
}: {
  total: number;
  filled: number;
  tone: "level" | "hero";
  ready: boolean;
  slotId: string;
  ariaLabel: string;
}) {
  const safeTotal = Math.max(1, Math.trunc(total));
  const safeFilled = Math.max(0, Math.min(safeTotal, Math.trunc(filled)));
  const cols =
    safeTotal <= 50
      ? 25
      : safeTotal <= 200
        ? 40
        : safeTotal <= 500
          ? 50
          : safeTotal <= 1500
            ? 80
            : safeTotal <= 3500
              ? 100
              : 150;
  const rows = Math.max(1, Math.ceil(safeTotal / cols));
  const fullTotalRows = Math.floor(safeTotal / cols);
  const remTotal = safeTotal % cols;
  const fullFilledRows = Math.floor(safeFilled / cols);
  const remFilled = safeFilled % cols;

  const patId = `ri-cpat-${slotId}`;
  const totalMaskId = `ri-tmask-${slotId}`;
  const cubeMaskId = `ri-cmask-${slotId}`;

  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio={rows <= 24 ? "xMidYMid meet" : "none"}
      style={{ aspectRatio: `${cols} / ${Math.min(rows, 22)}` }}
      className={
        `ri-up-cube-svg is-${tone}` + (ready ? " is-reached" : "")
      }
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <pattern id={patId} width="1" height="1" patternUnits="userSpaceOnUse">
          <rect x="0.14" y="0.14" width="0.72" height="0.72" rx="0.16" fill="white" />
        </pattern>
        <mask id={totalMaskId}>
          {fullTotalRows > 0 && (
            <rect x="0" y="0" width={cols} height={fullTotalRows} fill="white" />
          )}
          {remTotal > 0 && (
            <rect x="0" y={fullTotalRows} width={remTotal} height={1} fill="white" />
          )}
        </mask>
        <mask id={cubeMaskId}>
          <rect
            x="0"
            y="0"
            width={cols}
            height={rows}
            fill={`url(#${patId})`}
            mask={`url(#${totalMaskId})`}
          />
        </mask>
      </defs>
      <g mask={`url(#${cubeMaskId})`}>
        <rect x="0" y="0" width={cols} height={rows} className="ri-up-svg-empty" />
        {fullFilledRows > 0 && (
          <rect x="0" y="0" width={cols} height={fullFilledRows} className="ri-up-svg-fill" />
        )}
        {remFilled > 0 && (
          <rect x="0" y={fullFilledRows} width={remFilled} height={1} className="ri-up-svg-fill" />
        )}
      </g>
    </svg>
  );
}

function renderProgressMeter({
  item,
  section,
  cap,
  inventory,
  resource,
  slotPrefix,
}: {
  item: UpgradeCandidate;
  section: UpgradePrioritySection;
  cap: number;
  inventory: PlayerInventorySummary;
  resource: SavedResources;
  slotPrefix: string;
}) {
  const slotId = `${slotPrefix}-${section}-${item.card.id}`;

  if (section === "evolution") {
    const shardsHave =
      item.card.evo === true
        ? 6
        : Math.min(6, Math.max(0, inventory.evoShardsByCardId.get(item.card.id) ?? resource.evoShards));
    const reached = item.card.evo === true || shardsHave >= 6;
    return (
      <div className="ri-up-progress-wrap">
        <div
          className={"ri-up-cube-track is-evo" + (reached ? " is-reached" : "")}
          style={{ gridTemplateColumns: "repeat(6, minmax(0, 1fr))" }}
          aria-label={`Evolution shards ${shardsHave} of 6`}
        >
          {Array.from({ length: 6 }, (_, i) => (
            <span
              key={i}
              className={"ri-up-cube" + (i < shardsHave ? " is-filled" : "")}
            />
          ))}
        </div>
        <span className="ri-up-progress-meta">
          {item.card.evo === true ? "6 / 6 Evo Shards · Got Evo" : `${shardsHave} / 6 Evo Shards`}
        </span>
      </div>
    );
  }

  if (section === "hero") {
    const coinsHave =
      item.card.hero === true
        ? 200
        : Math.min(200, Math.max(0, inventory.heroCoinsByCardId.get(item.card.id) ?? resource.heroCoins));
    const reached = item.card.hero === true || coinsHave >= 200;
    return (
      <div className="ri-up-progress-wrap">
        {renderCubeGridSvg({
          total: 200,
          filled: coinsHave,
          tone: "hero",
          ready: reached,
          slotId,
          ariaLabel: `Hero coins ${coinsHave} of 200`,
        })}
        <span className="ri-up-progress-meta">
          {item.card.hero === true ? "200 / 200 Hero Coins · Got Hero" : `${coinsHave} / 200 Hero Coins`}
        </span>
      </div>
    );
  }

  const level = item.card.level ?? 0;
  const copyCount = inventory.copiesByCardId.get(item.card.id) ?? 0;
  const required = requiredCardsForNextLevel(item.card.rarity, item.card.level, cap);
  if (item.status === "reached") {
    const cubeCount = 12;
    return (
      <div className="ri-up-progress-wrap">
        <div
          className="ri-up-cube-track is-level is-reached"
          style={{ gridTemplateColumns: `repeat(${cubeCount}, minmax(0, 1fr))` }}
          aria-label={`Reached level ${level} of ${cap}`}
        >
          {Array.from({ length: cubeCount }, (_, i) => (
            <span key={i} className="ri-up-cube is-filled" />
          ))}
        </div>
        <span className="ri-up-progress-meta">Maxed Lv {level}/{cap}</span>
      </div>
    );
  }

  if (item.status === "unowned") {
    const cubeCount = 12;
    return (
      <div className="ri-up-progress-wrap">
        <div
          className="ri-up-cube-track is-level"
          style={{ gridTemplateColumns: `repeat(${cubeCount}, minmax(0, 1fr))` }}
          aria-label="Card not unlocked"
        >
          {Array.from({ length: cubeCount }, (_, i) => (
            <span key={i} className="ri-up-cube" />
          ))}
        </div>
        <span className="ri-up-progress-meta">0 cards · Not unlocked</span>
      </div>
    );
  }

  if (required != null) {
    const ready = copyCount >= required;
    return (
      <div className="ri-up-progress-wrap">
        {required <= 20 ? (
          <div
            className={"ri-up-cube-track is-level" + (ready ? " is-reached" : "")}
            style={{ gridTemplateColumns: `repeat(${required}, minmax(0, 1fr))` }}
            aria-label={`Card copies ${copyCount} of ${required}`}
          >
            {Array.from({ length: required }, (_, i) => (
              <span key={i} className={"ri-up-cube" + (i < copyCount ? " is-filled" : "")} />
            ))}
          </div>
        ) : (
          renderCubeGridSvg({
            total: required,
            filled: copyCount,
            tone: "level",
            ready,
            slotId,
            ariaLabel: `Card copies ${copyCount} of ${required}`,
          })
        )}
        <span className="ri-up-progress-meta">
          {fmtCompact(copyCount)} / {fmtCompact(required)} cards{ready ? " · Ready" : ""}
        </span>
      </div>
    );
  }

  const safeCap = Math.max(1, cap);
  const cubeCount = Math.min(20, safeCap);
  const filled = Math.min(cubeCount, Math.round((level / safeCap) * cubeCount));
  return (
    <div className="ri-up-progress-wrap">
      <div
        className="ri-up-cube-track is-level"
        style={{ gridTemplateColumns: `repeat(${cubeCount}, minmax(0, 1fr))` }}
        aria-label={`Card level ${level} of ${safeCap}`}
      >
        {Array.from({ length: cubeCount }, (_, i) => (
          <span key={i} className={"ri-up-cube" + (i < filled ? " is-filled" : "")} />
        ))}
      </div>
      <span className="ri-up-progress-meta">Lv {level} / {safeCap}</span>
    </div>
  );
}

/** Upgrade planner prioritizing owned cards, full CR top-grade All view, and Evo/Hero unlock priorities. */
export function UpgradePriorityPanel({
  playerTag,
  cards,
  catalog,
  deck,
  cap,
  battles = [],
  rawProfile,
  initialSection = "level",
  onSelectCard,
}: {
  playerTag: string;
  cards: Card[];
  catalog?: Card[];
  deck: Card[];
  cap: number;
  battles?: Battle[];
  rawProfile?: unknown;
  initialSection?: UpgradePrioritySection;
  onSelectCard: (card: Card) => void;
}) {
  const safeCap = Math.max(1, cap);
  const ownedNonTower = useMemo(
    () => cards.filter((c) => c.owned && !c.tower && c.level != null),
    [cards],
  );
  const maxedCount = useMemo(
    () => ownedNonTower.filter((c) => (c.level ?? 0) >= cap).length,
    [ownedNonTower, cap],
  );
  const deckNonTower = useMemo(() => deck.filter((c) => !c.tower), [deck]);
  const deckNeedCount = useMemo(
    () => deckNonTower.filter((c) => c.level != null && c.level < cap).length,
    [deckNonTower, cap],
  );
  const inventory = useMemo(
    () => extractPlayerInventory(rawProfile, ownedNonTower),
    [rawProfile, ownedNonTower],
  );
  const apiDefaults = useMemo(
    () => ({
      ...inventory.apiBudget,
      ...(inventory.starPoints != null ? { starPoints: inventory.starPoints } : {}),
    }),
    [inventory.apiBudget, inventory.starPoints],
  );

  const [resource, setResource] = useState<SavedResources>(() =>
    mergeSavedAndApiResources(null, apiDefaults),
  );
  const [savedNotice, setSavedNotice] = useState("");
  const [section, setSection] = useState<UpgradePrioritySection>(initialSection);
  const [levelScope, setLevelScope] = useState<UpgradeLevelScope>("all");
  const [planScope, setPlanScope] = useState<ResourcePlanScope>("deck");
  const [formOwnership, setFormOwnership] = useState<UpgradeFormOwnershipFilter>("all");
  const [formUsage, setFormUsage] = useState<FormUsageStats | null>(() => getCachedFormUsage());
  const [formUsageStatus, setFormUsageStatus] = useState<"idle" | "loading" | "ready" | "unavailable">(
    () => (getCachedFormUsage() ? "ready" : "idle"),
  );
  const [formUsageRefreshNonce, setFormUsageRefreshNonce] = useState(0);
  const [rankingMode, setRankingMode] = useState<UpgradeRankingMode>("global");
  const [query, setQuery] = useState("");
  const [rarityFilter, setRarityFilter] = useState("All");
  const useBattleSignals = rankingMode !== "level-role";

  const scope: UpgradePriorityScope = section === "evolution" || section === "hero" ? "forms" : levelScope;
  const formFilter: UpgradeFormFilter =
    section === "evolution" ? "evo" : section === "hero" ? "hero" : "all";

  const apiBudgetSyncKey = useMemo(
    () =>
      JSON.stringify({
        playerTag,
        apiDefaults,
      }),
    [playerTag, apiDefaults],
  );

  useEffect(() => {
    setSavedNotice("");
    try {
      const raw = window.localStorage.getItem("ri-preferences:" + playerTag);
      const parsed = raw ? (JSON.parse(raw) as { resource?: Record<string, unknown> }) : null;
      setResource(mergeSavedAndApiResources(parsed?.resource, apiDefaults));
    } catch {
      setResource(mergeSavedAndApiResources(null, apiDefaults));
    }
    // Intentionally sync only when playerTag or raw API resource counts change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBudgetSyncKey]);

  useEffect(() => {
    const unsubscribe = subscribeFormUsage((next) => {
      setFormUsage(next);
      setFormUsageStatus("ready");
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (formUsageStatus !== "idle" && formUsageRefreshNonce === 0) return;
    let active = true;
    const isFresh = formUsageRefreshNonce > 0;
    setFormUsageStatus("loading");
    fetchSharedFormUsage({ fresh: isFresh })
      .then((data) => {
        if (!active) return;
        if (data) {
          setFormUsage(data);
          setFormUsageStatus("ready");
        } else {
          setFormUsageStatus("unavailable");
        }
      })
      .catch(() => {
        if (active) setFormUsageStatus("unavailable");
      });
    return () => {
      active = false;
    };
  }, [formUsageStatus, formUsageRefreshNonce]);

  function persistResources(next: SavedResources, notice: string) {
    try {
      window.localStorage.setItem("ri-preferences:" + playerTag, JSON.stringify({ version: 2, resource: next }));
      setSavedNotice(notice);
    } catch {
      setSavedNotice("Storage unavailable");
    }
  }

  function handleChangeResource(key: ResourceKey, value: number) {
    setSavedNotice("");
    setResource((prev) => ({ ...prev, [key]: value }));
  }

  function handleResetResources() {
    const reset = emptyResources({
      ...(inventory.starPoints != null ? { starPoints: inventory.starPoints } : {}),
    });
    setResource(reset);
    persistResources(reset, "Reset");
  }

  const readyCardIds = useMemo(() => {
    const set = new Set<number>();
    for (const item of cards) {
      if (!item.owned || item.tower || item.level == null || item.level >= safeCap) continue;
      const req = requiredCardsForNextLevel(item.rarity, item.level, safeCap);
      const copies = inventory.copiesByCardId.get(item.id) ?? 0;
      if (req != null && copies >= req) set.add(item.id);
    }
    return set;
  }, [cards, safeCap, inventory.copiesByCardId]);

  const deckContext = useMemo(() => summarizeDeckUpgradeContext(deck), [deck]);

  const ranked = useMemo(
    () =>
      rankUpgradePriorities(cards, deck, cap, {
        scope,
        catalog,
        formFilter,
        formOwnership,
        formUsage,
        battles,
        playerTag,
        useBattleSignals,
        rankingMode,
        readyCardIds,
      }),
    [cards, catalog, deck, cap, scope, formFilter, formOwnership, formUsage, battles, playerTag, useBattleSignals, rankingMode, readyCardIds],
  );

  const planLevelCandidates = useMemo(
    () =>
      section === "level" && levelScope === planScope
        ? ranked
        : rankUpgradePriorities(cards, deck, cap, {
            scope: planScope,
            catalog,
            battles,
            playerTag,
            useBattleSignals,
            rankingMode,
            readyCardIds,
            formUsage,
          }),
    [section, levelScope, planScope, ranked, cards, deck, cap, catalog, battles, playerTag, useBattleSignals, rankingMode, readyCardIds, formUsage],
  );

  const lockedEvoPlanCandidates = useMemo(
    () =>
      rankUpgradePriorities(cards, deck, cap, {
        scope: "forms",
        catalog,
        formFilter: "evo",
        formOwnership: "locked",
        formUsage,
        battles,
        playerTag,
        useBattleSignals,
        rankingMode,
        readyCardIds,
      }),
    [cards, catalog, deck, cap, formUsage, battles, playerTag, useBattleSignals, rankingMode, readyCardIds],
  );

  const lockedHeroPlanCandidates = useMemo(
    () =>
      rankUpgradePriorities(cards, deck, cap, {
        scope: "forms",
        catalog,
        formFilter: "hero",
        formOwnership: "locked",
        formUsage,
        battles,
        playerTag,
        useBattleSignals,
        rankingMode,
        readyCardIds,
      }),
    [cards, catalog, deck, cap, formUsage, battles, playerTag, useBattleSignals, rankingMode, readyCardIds],
  );

  const resourcePlan = useMemo(
    () =>
      simulateResourceUpgradePlan({
        levelCandidates: planLevelCandidates,
        evoCandidates: lockedEvoPlanCandidates,
        heroCandidates: lockedHeroPlanCandidates,
        copiesByCardId: inventory.copiesByCardId,
        evoShardsByCardId: inventory.evoShardsByCardId,
        heroCoinsByCardId: inventory.heroCoinsByCardId,
        resource,
        cap: safeCap,
        requiredCardsForLevel: requiredCardsForNextLevel,
      }),
    [
      planLevelCandidates,
      lockedEvoPlanCandidates,
      lockedHeroPlanCandidates,
      inventory.copiesByCardId,
      inventory.evoShardsByCardId,
      inventory.heroCoinsByCardId,
      resource,
      safeCap,
    ],
  );

  const availableRarities = useMemo(
    () => [
      "All",
      ...RARITY_ORDER.filter((r) => ranked.some((item) => rarityKey(item.card.rarity) === r.toLowerCase())),
    ],
    [ranked],
  );

  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = deferredQuery.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      ranked.filter((item) => {
        if (rarityFilter !== "All" && rarityKey(item.card.rarity) !== rarityFilter.toLowerCase()) {
          return false;
        }
        if (
          normalizedQuery &&
          !item.card.name.toLowerCase().includes(normalizedQuery) &&
          !item.reason.toLowerCase().includes(normalizedQuery)
        ) {
          return false;
        }
        return true;
      }),
    [ranked, rarityFilter, normalizedQuery],
  );

  const isUnfiltered = rarityFilter === "All" && !normalizedQuery;
  const topPick =
    ranked.find((item) => item.status === "upgrade" || item.status === "form-locked") ?? ranked[0];
  const hasVaultNotes = hasEnteredResources(resource);
  const readyEvoUnlocks = Math.floor(resource.evoShards / 6);
  const readyHeroUnlocks = Math.floor(resource.heroCoins / 200);
  const readyPlanMoves =
    resourcePlan.summary.affordableLevelUps +
    resourcePlan.summary.affordableEvos +
    resourcePlan.summary.affordableHeroes;
  const showLevelReadiness = resource.gold > 0 || totalWildCardsCount(resource) > 0;

  return (
    <div className="ri-stack ri-up-shell">
      <section className="ri-panel ri-up-header-panel">
        <div className="ri-up-header">
          <div className="ri-up-title-block">
            <div className="ri-up-title-row">
              <h2><Sparkles size={17} aria-hidden="true" /> Upgrade Priority</h2>
              {formUsageStatus === "loading" && (
                <span className="ri-up-sample-pill">
                  <Trophy size={12} aria-hidden="true" />
                  Loading global wins…
                </span>
              )}
              {formUsageStatus === "unavailable" && (
                <button
                  type="button"
                  className="ri-up-sample-pill ri-up-retry-btn"
                  onClick={() => setFormUsageRefreshNonce((n) => n + 1)}
                >
                  <Trophy size={12} aria-hidden="true" />
                  Global wins unavailable · Retry
                </button>
              )}
              {formUsage && (formUsage.matchSampleSize ?? 0) > 0 && (
                <button
                  type="button"
                  className="ri-up-sample-pill ri-up-retry-btn"
                  onClick={() => setFormUsageRefreshNonce((n) => n + 1)}
                  title="Fetch latest global Ranked battle wins"
                >
                  <Trophy size={12} aria-hidden="true" />
                  Global: n={formUsage.matchSampleSize} matches · {formUsage.sampleSize} top players · Refresh
                </button>
              )}
              {formUsage && (formUsage.matchSampleSize ?? 0) === 0 && formUsage.sampleSize > 0 && (
                <button
                  type="button"
                  className="ri-up-sample-pill ri-up-retry-btn"
                  onClick={() => setFormUsageRefreshNonce((n) => n + 1)}
                  title="Fetch latest global Ranked battle wins"
                >
                  <Users size={12} aria-hidden="true" />
                  Top Ranked: n={formUsage.sampleSize} players · Refresh
                </button>
              )}
              {section === "level" && battles.length > 0 && useBattleSignals && (
                <span className="ri-up-sample-pill">
                  <Swords size={12} aria-hidden="true" />
                  Sample: n={battles.length} battles
                </span>
              )}
            </div>
            <p>
              {section === "resources"
                ? "Track your Clash Royale Coins, Gems, Star Points, Crystals & Magic Items to build your strongest upgrade sequence."
                : rankingMode === "deck-fit"
                  ? "Ranks cards using missing deck roles, Top-50 Ranked teammate synergy, confidence-adjusted win rate, breakpoints, and your battle performance."
                  : rankingMode === "level-role"
                    ? "Ranks cards strictly by active deck priority, level deficit, gameplay role weight, and Evolution/Hero ceiling without global telemetry."
                    : section === "evolution"
                      ? "Ranks Evolutions used in active Evolution slots only, from most global match wins downward (6 Evo Shards)."
                      : section === "hero"
                        ? "Ranks Heroes used in active Hero slots only, from most global match wins downward (200 Hero Coins)."
                        : levelScope === "deck"
                          ? "Ranks under-cap cards in your active 8-card deck by globally most used winning cards (match wins first)."
                          : levelScope === "collection"
                            ? "Ranks your owned under-cap collection by globally most used winning cards (match wins first)."
                            : "Ranks every Clash Royale card (owned & unowned) by globally most used winning cards (match wins first)."}
            </p>
          </div>

          <div className="ri-up-controls">
            <div className="ri-up-control-group">
              <span className="ri-up-control-label">
                <Layers size={11} aria-hidden="true" /> Upgrade type
              </span>
              <div className="ri-ownership-toggle ri-up-section-tabs" role="tablist" aria-label="Upgrade section">
                <button
                  type="button"
                  role="tab"
                  aria-selected={section === "level"}
                  className={section === "level" ? "is-active" : ""}
                  onClick={() => {
                    setSection("level");
                    setRarityFilter("All");
                  }}
                >
                  <ArrowUpCircle size={13} aria-hidden="true" /> Level
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={section === "evolution"}
                  className={section === "evolution" ? "is-active" : ""}
                  onClick={() => {
                    setSection("evolution");
                    setRarityFilter("All");
                  }}
                >
                  <CardFormIcon form="evolution" className="ri-up-inline-icon" decorative /> Evolution
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={section === "hero"}
                  className={section === "hero" ? "is-active" : ""}
                  onClick={() => {
                    setSection("hero");
                    setRarityFilter("All");
                  }}
                >
                  <img src="/game-icons/card-forms/hero-coin.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" /> Hero
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={section === "resources"}
                  className={section === "resources" ? "is-active" : ""}
                  onClick={() => setSection("resources")}
                >
                  <Coins size={13} aria-hidden="true" /> Resources
                  {readyPlanMoves > 0 && <span className="ri-up-tab-count">{readyPlanMoves}</span>}
                </button>
              </div>
            </div>

            {section === "resources" ? null : section === "level" ? (
              <div className="ri-up-control-group">
                <span className="ri-up-control-label">
                  <Filter size={11} aria-hidden="true" /> Level scope
                </span>
                <div className="ri-ownership-toggle ri-up-scope-tabs" role="group" aria-label="Level scope">
                  <button
                    type="button"
                    className={levelScope === "all" ? "is-active" : ""}
                    aria-pressed={levelScope === "all"}
                    onClick={() => {
                      setLevelScope("all");
                      setRarityFilter("All");
                    }}
                  >
                    <Crown size={13} aria-hidden="true" /> All
                  </button>
                  <button
                    type="button"
                    className={levelScope === "collection" ? "is-active" : ""}
                    aria-pressed={levelScope === "collection"}
                    onClick={() => {
                      setLevelScope("collection");
                      setRarityFilter("All");
                    }}
                  >
                    <Layers size={13} aria-hidden="true" /> Collection
                  </button>
                  <button
                    type="button"
                    className={levelScope === "deck" ? "is-active" : ""}
                    aria-pressed={levelScope === "deck"}
                    onClick={() => {
                      setLevelScope("deck");
                      setRarityFilter("All");
                    }}
                  >
                    <Swords size={13} aria-hidden="true" /> Deck
                  </button>
                </div>
              </div>
            ) : (
              <div className="ri-up-control-group">
                <span className="ri-up-control-label">
                  <Filter size={11} aria-hidden="true" /> {section === "evolution" ? "Evolution" : "Hero"} filter
                </span>
                <div className="ri-ownership-toggle ri-up-scope-tabs" role="group" aria-label="Form ownership filter">
                  {(
                    [
                      ["all", "All"],
                      ["owned", "Owned"],
                      ["locked", "Locked"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={formOwnership === value ? "is-active" : ""}
                      aria-pressed={formOwnership === value}
                      onClick={() => {
                        setFormOwnership(value);
                        setRarityFilter("All");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="ri-up-control-group">
              <span className="ri-up-control-label">
                <Gauge size={11} aria-hidden="true" /> Ranking mode
              </span>
              <div className="ri-ownership-toggle" role="group" aria-label="Ranking mode">
                <button
                  type="button"
                  className={rankingMode === "global" ? "is-active" : ""}
                  aria-pressed={rankingMode === "global"}
                  onClick={() => setRankingMode("global")}
                >
                  <TrendingUp size={13} aria-hidden="true" /> Battle Intelligence
                </button>
                <button
                  type="button"
                  className={rankingMode === "deck-fit" ? "is-active" : ""}
                  aria-pressed={rankingMode === "deck-fit"}
                  onClick={() => setRankingMode("deck-fit")}
                >
                  <Sparkles size={13} aria-hidden="true" /> Best for Deck
                </button>
                <button
                  type="button"
                  className={rankingMode === "level-role" ? "is-active" : ""}
                  aria-pressed={rankingMode === "level-role"}
                  onClick={() => setRankingMode("level-role")}
                >
                  <SlidersHorizontal size={13} aria-hidden="true" /> Level &amp; Role Only
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="ri-up-kpis">
          <div className="ri-up-kpi">
            <span className="ri-up-kpi-label"><Layers size={13} aria-hidden="true" /> Upgrade queue</span>
            <strong>{ranked.length}</strong>
            <small>{maxedCount} maxed at Lv {cap}</small>
          </div>

          <div className="ri-up-kpi">
            <span className="ri-up-kpi-label"><Swords size={13} aria-hidden="true" /> Active deck</span>
            <strong>{deckNeedCount} / {deckNonTower.length || 8}</strong>
            <small>{deckNeedCount === 0 ? "Deck at cap" : "Need upgrades"}</small>
          </div>

          <button
            type="button"
            className="ri-up-kpi is-interactive"
            disabled={!topPick}
            onClick={() => topPick && onSelectCard(topPick.card)}
          >
            <span className="ri-up-kpi-label"><Trophy size={13} aria-hidden="true" /> Next upgrade</span>
            <strong className="ri-up-kpi-card">
              {topPick?.card.image && (
                <img src={topPick.card.image} alt="" className="ri-up-kpi-mini-img" loading="lazy" />
              )}
              <span>{topPick ? topPick.card.name : "All maxed"}</span>
            </strong>
            <small>
              {topPick
                ? topPick.status === "form-locked" || topPick.status === "form-unlocked"
                  ? topPick.globalMatchAppearances > 0
                    ? `${topPick.formUnlockLabel} · ${topPick.globalMatchWins} wins (${topPick.globalMatchWinRate}% WR)`
                    : topPick.globalSampleSize > 0
                      ? `${topPick.formUnlockLabel} · ${topPick.globalUsersCount}/${topPick.globalSampleSize} top players`
                      : `${topPick.formUnlockLabel} · ${Math.round(topPick.score)} pts`
                  : topPick.status === "reached"
                    ? topPick.globalMatchAppearances > 0
                      ? `Reached Lv ${topPick.card.level} · ${topPick.globalMatchWins} wins (${topPick.globalMatchWinRate}% WR)`
                      : `You reached Lv ${topPick.card.level} · ${Math.round(topPick.score)} pts`
                    : topPick.status === "unowned"
                      ? topPick.globalMatchAppearances > 0
                        ? `Not unlocked · ${topPick.globalMatchWins} wins (${topPick.globalMatchWinRate}% WR)`
                        : `Not unlocked · ${Math.round(topPick.score)} pts`
                      : topPick.globalMatchAppearances > 0
                        ? `Lv ${topPick.card.level} → ${(topPick.card.level ?? 0) + 1} · ${topPick.globalMatchWins} wins (${topPick.globalMatchWinRate}% WR)`
                        : `Lv ${topPick.card.level} → ${(topPick.card.level ?? 0) + 1} · ${Math.round(topPick.score)} pts`
                : `Cap Lv ${cap} reached`}
            </small>
          </button>

          <button
            type="button"
            className={"ri-up-kpi is-interactive" + (section === "resources" ? " is-open" : "")}
            aria-pressed={section === "resources"}
            onClick={() => setSection((prev) => (prev === "resources" ? "level" : "resources"))}
          >
            <span className="ri-up-kpi-label">
              <img src="/game-icons/stats/star-level.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
              Resources vault
            </span>
            <strong>
              {inventory.starPoints != null
                ? `${fmtCompact(inventory.starPoints)} Star Pts`
                : inventory.totalCardCopies > 0
                  ? `${fmtCompact(inventory.totalCardCopies)} copies`
                  : hasVaultNotes
                    ? `${fmtCompact(resource.gold)} Gold`
                    : `${inventory.unlockedEvos} Evos`}
            </strong>
            <small>
              {resource.evoShards > 0 || resource.heroCoins > 0
                ? `${resource.evoShards} Shards (${readyEvoUnlocks} Evo) · ${resource.heroCoins} Coins (${readyHeroUnlocks} Hero)`
                : inventory.totalCardCopies > 0
                  ? `${fmtCompact(inventory.totalCardCopies)} card copies · ${inventory.unlockedEvos} Evos · ${inventory.unlockedHeroes} Heroes`
                  : `${inventory.unlockedEvos} Evos · ${inventory.unlockedHeroes} Heroes · Open vault`}
            </small>
          </button>
        </div>
      </section>

      {section === "resources" ? (
        <ResourcesVaultView
          resource={resource}
          onChangeResource={handleChangeResource}
          onSaveResources={() => persistResources(resource, "Saved on device")}
          onResetResources={handleResetResources}
          savedNotice={savedNotice}
          inventory={inventory}
          plan={resourcePlan}
          planScope={planScope}
          onChangePlanScope={setPlanScope}
          cap={safeCap}
          onSelectCard={onSelectCard}
        />
      ) : <>
      {deckContext.hasDeck && (
        <section className="ri-up-deck-diag" aria-label="Active deck role diagnostics">
          <div className="ri-up-deck-diag-head">
            <strong>
              <Swords size={14} aria-hidden="true" /> Deck Fit Diagnostics · {deckContext.auditPassed}/{deckContext.auditTotal} roles covered
            </strong>
            {deckContext.avgDeckLevel != null && (
              <span className="ri-up-sample-pill">Avg Lv {deckContext.avgDeckLevel.toFixed(1)}</span>
            )}
          </div>
          {deckContext.missingRoleLabels.length > 0 ? (
            <p className="ri-up-deck-diag-copy">
              Missing in deck: <strong>{deckContext.missingRoleLabels.join(", ")}</strong> —{" "}
              {rankingMode === "deck-fit"
                ? "prioritizing cards that cover these gaps and win alongside your core."
                : "switch to Best for Deck to rank cards that fill these exact gaps first."}
            </p>
          ) : (
            <p className="ri-up-deck-diag-copy">
              All 7 core deck roles covered — prioritizing high-synergy upgrades and interaction breakpoints.
            </p>
          )}
        </section>
      )}
      {ranked.length > 0 && (
        <div className="ri-up-toolbar">
          <label className="ri-up-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search card or role..."
              aria-label="Search upgrade candidates"
            />
            {query && (
              <button
                type="button"
                className="ri-up-search-clear"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </label>

          <div className="ri-up-rarity-pills" role="group" aria-label="Filter by rarity">
            {availableRarities.map((rarity) => (
              <button
                key={rarity}
                type="button"
                className={"ri-up-filter-pill" + (rarityFilter === rarity ? " is-active" : "")}
                onClick={() => setRarityFilter(rarity)}
              >
                {rarity !== "All" && (
                  <i className={"ri-up-rarity-dot is-" + rarity.toLowerCase()} aria-hidden="true" />
                )}
                <span>{rarity}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <section className="ri-panel ri-up-list-panel">
        {filtered.length ? (
          <>
            <div className="ri-up-list-head">
              <h3>
                <ListOrdered size={15} aria-hidden="true" />
                {isUnfiltered ? `Upgrade ranking (${filtered.length})` : `Matching cards (${filtered.length})`}
              </h3>
            </div>

            <div className="ri-up-list">
              {filtered.map((item, i) => {
                const rank = i + 1;
                const tags = Array.from(new Set(item.reason.split(" · ").filter(Boolean)));
                const copyCount = inventory.copiesByCardId.get(item.card.id);
                const isArcherQueenEvo =
                  scope === "forms" &&
                  formFilter === "evo" &&
                  (item.card.id === 26000072 || item.card.name === "Archer Queen");
                const cardArt =
                  scope === "forms"
                    ? isArcherQueenEvo
                      ? item.card.evolutionImage ?? ARCHER_QUEEN_EVOLUTION_IMAGE
                      : (formFilter === "hero"
                          ? item.card.heroImage
                          : item.card.evolutionImage ?? item.card.heroImage) ?? item.card.image
                    : item.card.image;
                const fallbackArt = isArcherQueenEvo ? ARCHER_QUEEN_EVOLUTION_IMAGE : item.card.image;

                return (
                  <div key={item.card.id} className={"ri-up-row" + (rank <= 3 ? " is-top" : "")}>
                    <span className={"ri-up-row-rank" + (rank === 1 ? " is-first" : "")}>#{rank}</span>

                    <div className="ri-up-thumb is-sm">
                      {cardArt ? (
                        <img
                          src={cardArt}
                          alt={item.card.name}
                          className="ri-up-card-img"
                          loading="lazy"
                          onError={(e) => {
                            const el = e.currentTarget;
                            if (fallbackArt && fallbackArt !== cardArt && el.dataset.fb !== "1") {
                              el.dataset.fb = "1";
                              el.src = fallbackArt;
                            }
                          }}
                        />
                      ) : (
                        <span>{item.card.name.slice(0, 2)}</span>
                      )}
                      {!item.card.tower && (
                        <span className="ri-up-elixir">
                          <ElixirIcon cost={item.card.elixir} size={15} decorative />
                        </span>
                      )}
                    </div>

                    <div className="ri-up-row-info">
                      <div className="ri-up-name-line">
                        <strong>{item.card.name}</strong>
                        {item.card.evo === true && (
                          <CardFormIcon form="evolution" className="ri-up-form-icon" decorative />
                        )}
                        {item.card.hero === true && (
                          <CardFormIcon form="hero" className="ri-up-form-icon" decorative />
                        )}
                        <span className={"ri-up-rarity-tag is-" + rarityKey(item.card.rarity)}>
                          <i className={"ri-up-rarity-dot is-" + rarityKey(item.card.rarity)} aria-hidden="true" />
                          {item.card.rarity}
                        </span>
                        {item.inSelectedDeck && (
                          <span className="ri-up-deck-badge">
                            <Swords size={11} aria-hidden="true" /> Active Deck
                          </span>
                        )}
                      </div>

                      <div className="ri-up-tags">
                        {renderGlobalTelemetryTags({ item, scope, formFilter, copyCount })}
                        {tags.map((tag) => (
                          <span key={tag} className={"ri-up-tag " + classifyTagTone(tag)}>
                            <TagIcon tag={tag} />
                            <span>{tag}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="ri-up-row-progress">
                      {renderStatusJump(item, cap)}
                      {renderProgressMeter({ item, section, cap, inventory, resource, slotPrefix: "row" })}
                      {section === "level" && (() => {
                        const readiness = resourcePlan.perCardReadiness.get(item.card.id);
                        const goldCost = goldForNextLevel(item.card.rarity, item.card.level, cap);
                        if (!readiness && goldCost == null) return null;
                        if (showLevelReadiness && readiness) {
                          const label =
                            readiness.status === "ready-copies"
                              ? `Ready · ${fmtCompact(readiness.goldCost)} Gold`
                              : readiness.status === "ready-wilds"
                                ? `Uses ${fmtCompact(readiness.wildsNeeded)} ${readiness.wildLabel} · ${fmtCompact(readiness.goldCost)} Gold`
                                : readiness.status === "needs-gold"
                                  ? `Need ${fmtCompact(readiness.missingGold)} more Gold`
                                  : `${fmtCompact(readiness.goldCost)} Gold · Need ${fmtCompact(readiness.missingCopies)} cards`;
                          const tone =
                            readiness.status === "ready-copies" || readiness.status === "ready-wilds"
                              ? " is-ready"
                              : readiness.status === "needs-gold"
                                ? " is-warn"
                                : "";
                          return <span className={`ri-up-resource-hint${tone}`}>{label}</span>;
                        }
                        return goldCost != null ? (
                          <span className="ri-up-resource-hint">Next Lv cost: {fmtCompact(goldCost)} Gold</span>
                        ) : null;
                      })()}
                    </div>

                    <div className="ri-up-row-actions">
                      {renderScorePill(item, scope, formFilter, rankingMode)}
                      <button
                        type="button"
                        className="ri-text-button"
                        onClick={() => onSelectCard(item.card)}
                      >
                        Inspect <ArrowUpRight size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : ranked.length > 0 ? (
          <div className="ri-up-empty-filter">
            <p className="ri-muted">No ranked cards match your current filters.</p>
            <button
              type="button"
              className="ri-button-secondary"
              onClick={() => {
                setQuery("");
                setRarityFilter("All");
                setFormOwnership("all");
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <p className="ri-muted">
            {section === "evolution" || section === "hero"
              ? `No ${section} cards match this filter.`
              : `All matching cards are already at level cap (${cap}).`}
          </p>
        )}
      </section>
      </>}
    </div>
  );
}
