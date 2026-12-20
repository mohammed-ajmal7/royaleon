"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Clock, X } from "lucide-react";
import type { Card } from "../lib/model";
import {
  applySavedCardBoosts,
  CARD_BOOST_LEVEL_ICON,
  formatBoostRemaining,
  readSavedCardBoosts,
  resolveActiveBoost,
  restoreActualDeckLevels,
  withEffectiveBoostLevels,
  writeSavedCardBoosts,
  type SavedCardBoostMap,
} from "../lib/cardBoost";
import { useBoostClock } from "./CardBoostBadge";
import { GraphicalSelect, type GraphicalSelectOption } from "./GraphicalSelect";

export function usePlayerCardBoosts(
  playerTag: string | undefined,
  rawCatalog: readonly Card[],
  deck: readonly Card[],
  rawDeck: readonly Card[] = [],
  rawPlayerCards: readonly Card[] = [],
) {
  const [savedBoosts, setSavedBoosts] = useState<SavedCardBoostMap>({});

  useEffect(() => {
    setSavedBoosts(readSavedCardBoosts(playerTag));
  }, [playerTag]);

  const rawMerged = useMemo(
    () => applySavedCardBoosts(rawCatalog, savedBoosts),
    [rawCatalog, savedBoosts],
  );
  const nowMs = useBoostClock(rawMerged);

  const catalog = useMemo(
    () => applySavedCardBoosts(rawCatalog, savedBoosts, nowMs),
    [rawCatalog, savedBoosts, nowMs],
  );
  const boostedDeck = useMemo(
    () => applySavedCardBoosts(deck, savedBoosts, nowMs),
    [deck, savedBoosts, nowMs],
  );
  const boostedPlayerDeck = useMemo(
    () => applySavedCardBoosts(rawDeck, savedBoosts, nowMs),
    [rawDeck, savedBoosts, nowMs],
  );
  const playableCards = useMemo(
    () => withEffectiveBoostLevels(applySavedCardBoosts(rawPlayerCards, savedBoosts, nowMs), nowMs),
    [rawPlayerCards, savedBoosts, nowMs],
  );
  const playableDeck = useMemo(
    () => withEffectiveBoostLevels(boostedDeck, nowMs),
    [boostedDeck, nowMs],
  );

  const restoreDeck = useCallback(
    (cards: readonly Card[]) => restoreActualDeckLevels(cards, catalog),
    [catalog],
  );

  const setCardBoost = useCallback(
    (cardId: number, level: number, durationHours = 24 * 7) => {
      const now = Date.now();
      const expiresAt = new Date(now + Math.max(1, durationHours) * 3_600_000).toISOString();
      setSavedBoosts((prev) => {
        const next: SavedCardBoostMap = {
          ...prev,
          [cardId]: { level, expiresAt, source: "manual" },
        };
        writeSavedCardBoosts(playerTag, next, now);
        return next;
      });
    },
    [playerTag],
  );

  const removeCardBoost = useCallback(
    (cardId: number) => {
      const now = Date.now();
      setSavedBoosts((prev) => {
        if (!(cardId in prev)) return prev;
        const next = { ...prev };
        delete next[cardId];
        writeSavedCardBoosts(playerTag, next, now);
        return next;
      });
    },
    [playerTag],
  );

  const clearCardBoosts = useCallback(() => {
    setSavedBoosts({});
    writeSavedCardBoosts(playerTag, {}, Date.now());
  }, [playerTag]);

  return {
    catalog,
    deck: boostedDeck,
    playerDeck: boostedPlayerDeck,
    playableCards,
    playableDeck,
    savedBoosts,
    nowMs,
    setCardBoost,
    removeCardBoost,
    clearCardBoosts,
    restoreDeck,
  };
}

export function CardBoostManager({
  cards,
  kingLevel,
  cap,
  nowMs,
  onApply,
  onRemove,
  onClear,
}: {
  cards: readonly Card[];
  kingLevel?: number | null;
  cap: number;
  nowMs: number;
  onApply: (cardId: number, level: number, durationHours: number) => void;
  onRemove: (cardId: number) => void;
  onClear: () => void;
}) {
  const defaultTarget = Math.min(cap, Math.max(2, kingLevel ?? Math.min(11, cap)));
  const daysInputId = useId();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>("");
  const [targetLevel, setTargetLevel] = useState<number>(defaultTarget);
  const [daysText, setDaysText] = useState<string>("30");
  const parsedDays = /^\d+$/.test(daysText.trim())
    ? Math.min(365, Math.max(0, Number(daysText.trim())))
    : 0;

  useEffect(() => {
    setTargetLevel(defaultTarget);
  }, [defaultTarget]);

  const activeBoosted = useMemo(
    () =>
      cards
        .map((c) => ({ card: c, boost: resolveActiveBoost(c, nowMs) }))
        .filter((x): x is { card: Card; boost: NonNullable<typeof x.boost> } => x.boost !== null),
    [cards, nowMs],
  );

  const eligibleCards = useMemo(
    () =>
      cards.filter(
        (c) => c.owned && !c.tower && (c.level == null || c.level < targetLevel),
      ),
    [cards, targetLevel],
  );

  const resolvedSelectedId = useMemo(() => {
    if (eligibleCards.some((c) => String(c.id) === selectedId)) return selectedId;
    return eligibleCards[0] ? String(eligibleCards[0].id) : "";
  }, [eligibleCards, selectedId]);

  const cardOptions = useMemo<GraphicalSelectOption<string>[]>(
    () =>
      eligibleCards.map((c) => ({
        value: String(c.id),
        label: c.name,
        subtitle: `Lv ${c.level ?? "?"} -> Lv ${targetLevel}`,
        badge: c.elixir != null ? `${c.elixir}` : undefined,
        icon: c.image ? <img src={c.image} alt="" /> : undefined,
      })),
    [eligibleCards, targetLevel],
  );

  const levelOptions = useMemo<GraphicalSelectOption<string>[]>(
    () =>
      Array.from({ length: Math.max(1, cap - 1) }, (_, idx) => cap - idx).map((lvl) => ({
        value: String(lvl),
        label: `Level ${lvl}`,
        subtitle: lvl === kingLevel ? "Matches your King Tower" : undefined,
        badge: lvl === kingLevel ? "King" : undefined,
      })),
    [cap, kingLevel],
  );

  return (
    <section className="ri-boost-bar" aria-label="Boosted card tracking">
      <div className="ri-boost-bar-head">
        <div className="ri-boost-bar-title">
          <img src={CARD_BOOST_LEVEL_ICON} alt="" className="ri-boost-bar-icon" aria-hidden="true" />
          <span>Boosted cards</span>
          <span className={"ri-boost-bar-count" + (activeBoosted.length > 0 ? " is-active" : "")}>
            {activeBoosted.length > 0 ? `${activeBoosted.length} active` : "API unavailable"}
          </span>
        </div>
        <button
          type="button"
          className="ri-boost-bar-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span>{open ? "Close" : activeBoosted.length > 0 ? "Edit" : "+ Track boosted"}</span>
          {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
      </div>

      {activeBoosted.length > 0 && (
        <div className="ri-boost-active-chips">
          {activeBoosted.map(({ card, boost }) => {
            const rem = formatBoostRemaining(boost.expiresAt, nowMs);
            return (
              <span key={card.id} className="ri-boost-active-chip">
                {card.image && <img src={card.image} alt="" className="ri-boost-active-thumb" aria-hidden="true" />}
                <span className="ri-boost-active-name">{card.name}</span>
                <span className="ri-boost-active-lvl">Lv {boost.level}</span>
                {rem && <small className="ri-boost-active-rem">{rem}</small>}
                {boost.source === "manual" && (
                  <button
                    type="button"
                    className="ri-boost-active-remove"
                    aria-label={`Remove boost for ${card.name}`}
                    onClick={() => onRemove(card.id)}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {open && (
        <div className="ri-boost-bar-body">
          <p className="ri-boost-bar-note">
            Supercell’s API hides live seasonal and potion boosts. Mark cards boosted locally (defaults to King Lv {defaultTarget}) without changing actual levels or sorting.
          </p>
          <div className="ri-boost-bar-controls">
            <div className="ri-boost-bar-field is-card">
              <span>Card</span>
              {cardOptions.length > 0 ? (
                <GraphicalSelect
                  compact
                  searchable
                  searchPlaceholder="Search card name…"
                  ariaLabel="Card to boost"
                  value={resolvedSelectedId}
                  options={cardOptions}
                  onChange={setSelectedId}
                />
              ) : (
                <div className="ri-boost-bar-none">All owned cards already reach Lv {targetLevel}.</div>
              )}
            </div>
            <div className="ri-boost-bar-field is-level">
              <span>Boost to</span>
              <GraphicalSelect
                compact
                ariaLabel="Boosted level"
                value={String(targetLevel)}
                options={levelOptions}
                onChange={(v) => setTargetLevel(Number(v) || defaultTarget)}
              />
            </div>
            <div className="ri-boost-bar-field is-duration">
              <label htmlFor={daysInputId}>
                <Clock size={11} aria-hidden="true" /> Timer (days)
              </label>
              <div className="ri-boost-days-wrap">
                <input
                  id={daysInputId}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label="Boost duration in days"
                  placeholder="Days"
                  value={daysText}
                  onChange={(e) => setDaysText(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                />
                <span>days</span>
              </div>
            </div>
            <div className="ri-boost-bar-actions">
              <button
                type="button"
                className="ri-button ri-boost-apply-btn"
                disabled={!resolvedSelectedId || parsedDays < 1}
                onClick={() => {
                  const id = Number(resolvedSelectedId);
                  if (id > 0 && parsedDays >= 1) onApply(id, targetLevel, parsedDays * 24);
                }}
              >
                Apply boost
              </button>
              {activeBoosted.length > 0 && (
                <button type="button" className="ri-button-secondary ri-boost-clear-btn" onClick={onClear}>
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
