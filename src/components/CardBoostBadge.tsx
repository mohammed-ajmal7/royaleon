"use client";

import { useEffect, useState } from "react";
import type { Card } from "../lib/model";
import {
  CARD_BOOST_LEVEL_ICON,
  formatBoostRemaining,
  resolveActiveBoost,
  soonestBoostExpiryMs,
  type CardBoost,
} from "../lib/cardBoost";
import { cardMaxDisplayLevel, type CardStatSortMetric, type CardStatSortMode } from "../lib/cardCollectionSort";
import type { MechanicsCatalog } from "../lib/mechanics";

export type CardPreviewForm = "base" | "evolution" | "hero";

/** Schedules a single timer for the soonest active boost expiry so expired boosts auto-clear. */
export function useBoostClock(
  cards: readonly Pick<Card, "level" | "boost">[],
  explicitNowMs?: number,
): number {
  const [clockMs, setClockMs] = useState<number>(() => explicitNowMs ?? Date.now());
  const nowMs = explicitNowMs ?? clockMs;

  useEffect(() => {
    if (explicitNowMs !== undefined) return;
    const current = Date.now();
    const soonest = soonestBoostExpiryMs(cards, current);
    if (soonest === null) return;
    const delay = Math.min(2_147_483_647, Math.max(50, soonest - current + 50));
    const timer = window.setTimeout(() => setClockMs(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [cards, explicitNowMs, clockMs]);

  return nowMs;
}

/** Compact thumbnail boost badge rendered only while a card boost is active. */
export function CardBoostIconOverlay({
  card,
  nowMs,
}: {
  card: Pick<Card, "level" | "boost">;
  nowMs?: number;
}) {
  const boost = resolveActiveBoost(card, nowMs);
  if (!boost) return null;
  const label = `BOOSTED · Level ${boost.level}`;
  return (
    <span className="ri-card-boost-badge" title={label} aria-label={label}>
      <img src={CARD_BOOST_LEVEL_ICON} alt="" className="ri-card-boost-icon" aria-hidden="true" />
    </span>
  );
}

/** Visually distinct boost level pill separated from actual card level. */
export function CardBoostPill({
  boost,
  compact = false,
}: {
  boost: CardBoost;
  compact?: boolean;
}) {
  const fullLabel = `BOOSTED · Level ${boost.level}`;
  return (
    <span
      className={"ri-card-boost-pill" + (compact ? " is-compact" : "")}
      title={compact ? fullLabel : undefined}
      aria-label={compact ? fullLabel : undefined}
    >
      <img src={CARD_BOOST_LEVEL_ICON} alt="" className="ri-card-boost-pill-icon" aria-hidden="true" />
      <span>{compact ? `Lv ${boost.level}` : fullLabel}</span>
    </span>
  );
}

/** Collection caption reflecting either current owned level or Max comparison level while preserving boosts. */
export function CollectionCardSummary({
  card,
  form,
  nowMs,
  compareMode = "current",
  sort = "none",
  mechanics,
  cap = 16,
}: {
  card: Card;
  form: CardPreviewForm;
  nowMs?: number;
  compareMode?: CardStatSortMode;
  sort?: CardStatSortMetric;
  mechanics?: MechanicsCatalog | null;
  cap?: number;
}) {
  const boost = resolveActiveBoost(card, nowMs);
  const maxLevel = compareMode === "max"
    ? cardMaxDisplayLevel(card, sort, mechanics, cap)
    : null;
  const levelLabel = maxLevel !== null
    ? `Lv ${maxLevel}`
    : card.owned
      ? `Lv ${card.level ?? "?"}`
      : "Locked";

  let baseText: string;
  if (form === "base") {
    baseText =
      levelLabel +
      (maxLevel !== null && !card.owned ? " · Locked" : "") +
      (card.evo === true ? " · Evo" : "") +
      (card.hero === true ? " · Hero" : "");
  } else {
    const isEvolution = form === "evolution";
    const label = isEvolution ? "Evolution" : "Hero";
    const unlocked = isEvolution ? card.evo : card.hero;
    const status = unlocked === true
      ? "Unlocked"
      : unlocked === false && card.owned
        ? "Locked"
        : !card.owned
          ? "Card locked"
          : "Status unknown";
    baseText = `${levelLabel} · ${label} · ${status}`;
  }

  return (
    <>
      <span className="ri-card-actual-caption">{baseText}</span>
      {boost && <CardBoostPill boost={boost} compact />}
    </>
  );
}

/** Card details boost callout showing temporary boosted level alongside actual card level. */
export function CardBoostInspectorBanner({
  card,
  nowMs,
  onRemove,
}: {
  card: Pick<Card, "owned" | "level" | "boost">;
  nowMs?: number;
  onRemove?: () => void;
}) {
  const boost = resolveActiveBoost(card, nowMs);
  if (!boost) return null;
  const actualText =
    card.owned && card.level != null
      ? `Actual level ${card.level}`
      : card.owned
        ? "Actual level unknown"
        : "Not owned";
  const remaining = formatBoostRemaining(boost.expiresAt, nowMs);
  return (
    <div className="ri-inspector-boost-row" role="status">
      <CardBoostPill boost={boost} />
      <span className="ri-inspector-boost-actual">
        {actualText}{remaining ? ` · ${remaining}` : ""}
      </span>
      {onRemove && boost.source === "manual" && (
        <button type="button" className="ri-inspector-boost-remove" onClick={onRemove}>
          Remove boost
        </button>
      )}
    </div>
  );
}
