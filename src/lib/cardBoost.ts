import { z } from "zod";
import type { Card } from "./model";

export const CARD_BOOST_ICON = "/game-icons/card-forms/card-boost.png";
export const CARD_BOOST_LEVEL_ICON = "/game-icons/card-forms/card-boost-level.svg";
export const MAX_BOOST_DAYS = 365;
const MS_PER_DAY = 86_400_000;

export function sanitizeBoostDaysInput(raw: string): string {
  return raw.replace(/[^\d]/g, "").slice(0, 3);
}

export function parseBoostDays(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return 0;
  return Math.min(MAX_BOOST_DAYS, Math.max(0, Number(trimmed)));
}

export function remainingBoostDays(
  expiresAt: string | undefined,
  nowMs: number = Date.now(),
  fallback: number = 30,
): number {
  if (!expiresAt) return fallback;
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms) || ms <= nowMs) return fallback;
  return Math.min(MAX_BOOST_DAYS, Math.max(1, Math.ceil((ms - nowMs) / MS_PER_DAY)));
}

export type CardBoost = {
  level: number;
  expiresAt: string;
  source?: string;
};

const rawBoostObjectSchema = z
  .object({
    active: z.boolean().optional(),
    level: z.number().optional(),
    boostedLevel: z.number().optional(),
    expiresAt: z.union([z.string(), z.number()]).optional(),
    boostExpiration: z.union([z.string(), z.number()]).optional(),
    expiration: z.union([z.string(), z.number()]).optional(),
    source: z.string().optional(),
  })
  .passthrough();

function parseExpiryMs(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  return null;
}

function normalizeBoostLevel(
  rawLevel: unknown,
  maxLevel: number | undefined,
  cap: number,
  fromNestedBoost: boolean,
): number | null {
  if (typeof rawLevel !== "number" || !Number.isInteger(rawLevel) || rawLevel <= 0) {
    return null;
  }
  if (
    maxLevel !== undefined &&
    Number.isInteger(maxLevel) &&
    maxLevel > 0 &&
    maxLevel <= cap &&
    rawLevel <= maxLevel
  ) {
    return rawLevel + cap - maxLevel;
  }
  // Pre-normalized boost objects (e.g. Snapshot/Card JSON) must still sit within 1..cap.
  if (rawLevel <= cap && (fromNestedBoost || maxLevel === undefined)) {
    return rawLevel;
  }
  return null;
}

/**
 * Parses explicit temporary boost fields from raw card input only when structured
 * boost level and a valid future expiration timestamp are both supplied.
 * Never fabricates boosts or expiration times, and never overwrites card.level.
 */
export function parseCardBoost(
  input: unknown,
  options: {
    cap: number;
    maxLevel?: number;
    ownedLevel: number | null;
    nowMs?: number;
  },
): CardBoost | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const raw = input as Record<string, unknown>;
  const nowMs = options.nowMs ?? Date.now();

  const nestedParsed = raw.boost !== undefined ? rawBoostObjectSchema.safeParse(raw.boost) : null;
  const nested = nestedParsed?.success ? nestedParsed.data : undefined;

  if (raw.boosted === false || raw.isBoosted === false || nested?.active === false) {
    return undefined;
  }

  const rawExpires =
    nested?.expiresAt ??
    nested?.boostExpiration ??
    nested?.expiration ??
    raw.boostExpiresAt ??
    raw.boostExpiration ??
    raw.boostUntil;
  const expiresMs = parseExpiryMs(rawExpires);
  if (expiresMs === null || expiresMs <= nowMs) {
    return undefined;
  }

  const fromNested = nested !== undefined && (nested.level !== undefined || nested.boostedLevel !== undefined);
  const rawLevel = nested?.level ?? nested?.boostedLevel ?? raw.boostedLevel ?? raw.boostLevel;
  const resolvedLevel = normalizeBoostLevel(rawLevel, options.maxLevel, options.cap, fromNested);
  if (resolvedLevel === null) {
    return undefined;
  }

  if (options.ownedLevel !== null && resolvedLevel <= options.ownedLevel) {
    return undefined;
  }

  const source =
    typeof nested?.source === "string" && nested.source.trim()
      ? nested.source.trim()
      : typeof raw.boostSource === "string" && raw.boostSource.trim()
        ? raw.boostSource.trim()
        : undefined;

  return {
    level: resolvedLevel,
    expiresAt: new Date(expiresMs).toISOString(),
    ...(source ? { source } : {}),
  };
}

/**
 * Evaluates whether a card has a currently active temporary boost at `nowMs`.
 * Returns null if boost data is absent, invalid, missing expiration, or expired.
 */
export function resolveActiveBoost(
  card: Pick<Card, "level" | "boost">,
  nowMs: number = Date.now(),
): CardBoost | null {
  const boost = card.boost;
  if (!boost) return null;
  if (typeof boost.level !== "number" || !Number.isInteger(boost.level) || boost.level <= 0) {
    return null;
  }
  const expiresMs = parseExpiryMs(boost.expiresAt);
  if (expiresMs === null || expiresMs <= nowMs) {
    return null;
  }
  if (card.level != null && boost.level <= card.level) {
    return null;
  }
  return {
    level: boost.level,
    expiresAt: new Date(expiresMs).toISOString(),
    ...(boost.source ? { source: boost.source } : {}),
  };
}

/** Returns the earliest future boost expiration timestamp across a set of cards, or null. */
export function soonestBoostExpiryMs(
  cards: readonly Pick<Card, "level" | "boost">[],
  nowMs: number = Date.now(),
): number | null {
  let soonest: number | null = null;
  for (const item of cards) {
    const active = resolveActiveBoost(item, nowMs);
    if (!active) continue;
    const ms = Date.parse(active.expiresAt);
    if (Number.isFinite(ms) && ms > nowMs && (soonest === null || ms < soonest)) {
      soonest = ms;
    }
  }
  return soonest;
}

export type SavedCardBoostMap = Record<number, CardBoost>;

const BOOST_STORAGE_PREFIX = "ri-card-boosts-v1:";
const cleanPlayerTag = (tag?: string | null) =>
  (tag ?? "").replace(/^#/, "").trim().toUpperCase();

function pruneSavedBoosts(
  input: Record<string, unknown>,
  nowMs: number,
): SavedCardBoostMap {
  const clean: SavedCardBoostMap = {};
  for (const [idKey, value] of Object.entries(input)) {
    const id = Number(idKey);
    if (!Number.isInteger(id) || id <= 0 || !value || typeof value !== "object") continue;
    const rec = value as Partial<CardBoost>;
    if (typeof rec.level !== "number" || !Number.isInteger(rec.level) || rec.level <= 0) continue;
    const expiresMs = parseExpiryMs(rec.expiresAt);
    if (expiresMs === null || expiresMs <= nowMs) continue;
    clean[id] = {
      level: rec.level,
      expiresAt: new Date(expiresMs).toISOString(),
      source: typeof rec.source === "string" && rec.source.trim() ? rec.source.trim() : "manual",
    };
  }
  return clean;
}

export function readSavedCardBoosts(
  playerTag?: string | null,
  nowMs: number = Date.now(),
): SavedCardBoostMap {
  const tag = cleanPlayerTag(playerTag);
  if (!tag || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(BOOST_STORAGE_PREFIX + tag);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return pruneSavedBoosts(parsed as Record<string, unknown>, nowMs);
  } catch {
    return {};
  }
}

export function writeSavedCardBoosts(
  playerTag: string | null | undefined,
  boosts: SavedCardBoostMap,
  nowMs: number = Date.now(),
): void {
  const tag = cleanPlayerTag(playerTag);
  if (!tag || typeof window === "undefined") return;
  try {
    const clean = pruneSavedBoosts(boosts as unknown as Record<string, unknown>, nowMs);
    if (Object.keys(clean).length === 0) {
      window.localStorage.removeItem(BOOST_STORAGE_PREFIX + tag);
    } else {
      window.localStorage.setItem(BOOST_STORAGE_PREFIX + tag, JSON.stringify(clean));
    }
  } catch {
    // Ignore localStorage quota/privacy errors gracefully.
  }
}

/**
 * Merges explicitly marked local boosts with raw API cards without altering
 * ownership, actual owned level, sorting order, or Upgrade Priority scores.
 */
export function applySavedCardBoosts(
  cards: readonly Card[],
  saved: SavedCardBoostMap,
  nowMs: number = Date.now(),
): Card[] {
  const hasSaved = Object.keys(saved).length > 0;
  return cards.map((card) => {
    const apiActive = resolveActiveBoost(card, nowMs);
    if (apiActive) return card;
    const savedBoost = hasSaved ? saved[card.id] : undefined;
    const active = savedBoost ? resolveActiveBoost({ level: card.level, boost: savedBoost }, nowMs) : null;
    if (active) return { ...card, boost: active };
    if (card.boost) {
      const rest = { ...card };
      delete rest.boost;
      return rest;
    }
    return card;
  });
}

export function formatBoostRemaining(
  expiresAt: string,
  nowMs: number = Date.now(),
): string | null {
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms) || ms <= nowMs) return null;
  const mins = Math.max(1, Math.round((ms - nowMs) / 60_000));
  if (mins < 60) return `${mins}m left`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const remMins = mins % 60;
    return remMins > 0 ? `${hours}h ${remMins}m left` : `${hours}h left`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h left` : `${days}d left`;
}

/** Playable level used by deck builders: active boosted level when higher than owned level. */
export function effectiveCardLevel(
  card: Pick<Card, "level" | "boost">,
  nowMs: number = Date.now(),
): number | null {
  const active = resolveActiveBoost(card, nowMs);
  return active ? active.level : card.level;
}

/** Returns cards with `level` set to their active boosted level for deck builders/analysis. */
export function withEffectiveBoostLevels(
  cards: readonly Card[],
  nowMs: number = Date.now(),
): Card[] {
  return cards.map((card) => {
    const active = resolveActiveBoost(card, nowMs);
    return active ? { ...card, level: active.level, boost: active } : card;
  });
}

/** Copies active temporary boosts from reference cards onto freshly fetched cards (e.g. live scan). */
export function mergeCardBoosts(
  targetCards: readonly Card[],
  sourceCards: readonly Card[],
  nowMs: number = Date.now(),
): Card[] {
  const byId = new Map<number, CardBoost>();
  for (const src of sourceCards) {
    const active = resolveActiveBoost(src, nowMs);
    if (active) byId.set(src.id, active);
  }
  if (byId.size === 0) return [...targetCards];
  return targetCards.map((card) => {
    if (resolveActiveBoost(card, nowMs)) return card;
    const active = byId.get(card.id);
    if (!active) return card;
    if (card.level != null && active.level <= card.level) return card;
    return { ...card, boost: active };
  });
}

/** Restores each built-deck card's true owned level while preserving active boost metadata. */
export function restoreActualDeckLevels(
  chosenCards: readonly Card[],
  referenceCatalog: readonly Card[],
): Card[] {
  const byId = new Map(referenceCatalog.map((c) => [c.id, c]));
  return chosenCards.map((card) => {
    const actual = byId.get(card.id);
    if (!actual) return card;
    const { boost: _dropped, ...base } = card;
    void _dropped;
    return {
      ...base,
      level: actual.level,
      ...(actual.boost ? { boost: actual.boost } : {}),
    };
  });
}
