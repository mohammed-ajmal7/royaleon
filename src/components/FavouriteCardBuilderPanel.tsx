"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, ChevronDown, ChevronRight, Lock, Search, Sparkles } from "lucide-react";
import type { Card } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { key } from "../lib/engine";
import {
  buildAroundFavouriteCard,
  FAVOURITE_STRATEGIES,
  type FavouriteStrategyId,
} from "../lib/favouriteDeckBuilder";
import {
  fetchSharedFormUsage,
  getCachedFormUsage,
  subscribeFormUsage,
  type FormUsageStats,
} from "../lib/formUsageClient";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { DeckCombosStrip } from "./DeckCombosStrip";
import { ElixirIcon } from "./ElixirIcon";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";

/**
 * Lets players search and lock one owned card with artwork, name, level, and elixir,
 * then builds up to 5 complete 8-card decks tailored to the chosen strategy.
 */
export function FavouriteCardBuilderPanel({
  ownedCards,
  currentDeck,
  playerCap,
  playerName,
  mechanics,
  onUseDeck,
}: {
  ownedCards: Card[];
  currentDeck: Card[];
  playerCap: number;
  playerName?: string;
  mechanics: MechanicsCatalog | null;
  onUseDeck: (cards: Card[]) => void;
}) {
  const selectableCards = useMemo(
    () =>
      ownedCards
        .filter((c) => c.owned && !c.tower && c.level != null)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ownedCards],
  );

  const [selectedId, setSelectedId] = useState<number>(() => {
    const winFromDeck = currentDeck.find(
      (c) => c.owned && !c.tower && c.roles.includes("Win condition"),
    );
    return (
      winFromDeck?.id ??
      currentDeck.find((c) => c.owned && !c.tower)?.id ??
      selectableCards[0]?.id ??
      0
    );
  });
  const [strategyId, setStrategyId] = useState<FavouriteStrategyId>("balanced");
  const [searchQuery, setSearchQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [formUsage, setFormUsage] = useState<FormUsageStats | null>(() => getCachedFormUsage());
  const [, startTransition] = useTransition();
  const deferredStrategyId = useDeferredValue(strategyId);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeFormUsage(setFormUsage);
    if (!getCachedFormUsage()) {
      void fetchSharedFormUsage({ fresh: false }).then((u) => {
        if (u) setFormUsage(u);
      });
    }
    return unsubscribe;
  }, []);

  const activeAnchorId = useMemo(() => {
    if (selectableCards.some((c) => c.id === selectedId)) return selectedId;
    const winFromDeck = currentDeck.find(
      (c) => c.owned && !c.tower && c.roles.includes("Win condition"),
    );
    return (
      winFromDeck?.id ??
      currentDeck.find((c) => c.owned && !c.tower)?.id ??
      selectableCards[0]?.id ??
      0
    );
  }, [selectableCards, selectedId, currentDeck]);

  const deferredAnchorId = useDeferredValue(activeAnchorId);

  const activeAnchor = useMemo(
    () => selectableCards.find((c) => c.id === activeAnchorId) ?? null,
    [selectableCards, activeAnchorId],
  );

  const matchingCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return selectableCards;
    return selectableCards.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.roles.some((r) => r.toLowerCase().includes(q)),
    );
  }, [selectableCards, searchQuery]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const result = useMemo(
    () =>
      buildAroundFavouriteCard(ownedCards, deferredAnchorId, {
        strategy: deferredStrategyId,
        cap: playerCap,
        mechanics,
        formUsage,
      }),
    [ownedCards, deferredAnchorId, deferredStrategyId, playerCap, mechanics, formUsage],
  );
  const isUpdatingCombos = deferredAnchorId !== activeAnchorId || deferredStrategyId !== strategyId;

  function chooseFavourite(card: Card) {
    setSearchQuery("");
    setDropdownOpen(false);
    startTransition(() => {
      setSelectedId(card.id);
    });
  }

  return (
    <div className="ri-stack ri-fav-panel">
      <div className="ri-section-title">
        <div>
          <h3><Sparkles size={18} aria-hidden="true" /> Build Around Your Favourite Card</h3>
          <p>
            {playerName ? `${playerName} · ` : ""}Lock one owned card and tune the other 7 by strategy.
          </p>
        </div>
      </div>

      <div className="ri-fav-picker-grid">
        {activeAnchor && (
          <div className="ri-fav-selected-card" aria-label="Locked favourite card">
            <div className="ri-fav-selected-thumb">
              {activeAnchor.image ? (
                <img src={activeAnchor.image} alt={activeAnchor.name} />
              ) : (
                <span className="ri-fav-fallback-icon">{activeAnchor.name.slice(0, 2)}</span>
              )}
              <span className="ri-cost">
                <ElixirIcon cost={activeAnchor.elixir} size={22} decorative />
              </span>
            </div>
            <div className="ri-fav-selected-meta">
              <div className="ri-fav-selected-title">
                <strong>{activeAnchor.name}</strong>
                <span className="ri-fav-locked-pill">
                  <Lock size={11} aria-hidden="true" /> Locked
                </span>
              </div>
              <small>
                Level {activeAnchor.level ?? "?"} · {activeAnchor.elixir ?? "?"} elixir ·{" "}
                {activeAnchor.roles.slice(0, 2).join(" / ") || activeAnchor.rarity}
              </small>
            </div>
          </div>
        )}

        <div className="ri-fav-combobox" ref={pickerRef}>
          <label className="ri-field">
            <span>Favourite card</span>
            <div className="ri-fav-search-shell">
              <Search size={15} aria-hidden="true" />
              <input
                role="combobox"
                aria-label="Search owned cards to pick favourite"
                aria-expanded={dropdownOpen}
                aria-controls="ri-fav-card-listbox"
                placeholder="Search owned card…"
                value={searchQuery}
                onFocus={() => setDropdownOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setDropdownOpen(false);
                  }
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setDropdownOpen(true);
                }}
              />
              <button
                type="button"
                className="ri-fav-toggle-btn"
                aria-label="Toggle card list"
                onClick={() => setDropdownOpen((o) => !o)}
              >
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            </div>
          </label>

          {dropdownOpen && (
            <div
              id="ri-fav-card-listbox"
              className="ri-fav-dropdown"
              role="listbox"
              aria-label="Owned cards"
            >
              {matchingCards.length === 0 ? (
                <p className="ri-muted ri-tiny ri-fav-empty-msg">
                  No owned cards match “{searchQuery}”.
                </p>
              ) : (
                matchingCards.slice(0, 40).map((c) => {
                  const isCurrent = c.id === activeAnchorId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="option"
                      aria-selected={isCurrent}
                      className={"ri-fav-option " + (isCurrent ? "is-selected" : "")}
                      onClick={() => chooseFavourite(c)}
                    >
                      {c.image ? (
                        <img src={c.image} alt="" loading="lazy" />
                      ) : (
                        <span className="ri-fav-option-placeholder">{c.name.slice(0, 2)}</span>
                      )}
                      <span className="ri-fav-option-copy">
                        <strong>{c.name}</strong>
                        <small>
                          Lv {c.level ?? "?"} · {c.elixir ?? "?"} elixir ·{" "}
                          {c.roles[0] ?? c.rarity}
                        </small>
                      </span>
                      {isCurrent && <Lock size={13} aria-hidden="true" />}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {currentDeck.some((c) => c.owned && !c.tower) && (
        <div className="ri-revamp-quick-picks">
          <span className="ri-tiny ri-muted">Active deck:</span>
          {currentDeck
            .filter((c) => c.owned && !c.tower)
            .map((c) => {
              const art = activeCardArt(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={"ri-chip ri-card-chip " + (activeAnchorId === c.id ? "is-active" : "")}
                  aria-pressed={activeAnchorId === c.id}
                  onClick={() => chooseFavourite(c)}
                >
                  {art && <img src={art} alt="" loading="lazy" />}
                  <span>{c.name}</span>
                  <small>Lv {c.level ?? "?"}</small>
                </button>
              );
            })}
        </div>
      )}

      <div className="ri-fav-strategy-bar">
        <div className="ri-ownership-toggle" role="group" aria-label="Deck strategy">
          {FAVOURITE_STRATEGIES.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={strategyId === opt.id}
              className={strategyId === opt.id ? "is-active" : ""}
              onClick={() => startTransition(() => setStrategyId(opt.id))}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <small className="ri-muted">
          {isUpdatingCombos ? "Updating best combos…" : result.strategy.description}
        </small>
      </div>

      {result.issues.length > 0 && (
        <div className="ri-alert" role="alert">
          <strong>Missing requirements:</strong>
          <ul className="ri-fav-issues">
            {result.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {result.recommendations.length > 0 && (
        <div className="ri-stack">
          {result.recommendations.map((rec) => {
            const isSelected = key(rec.cards) === key(currentDeck);
            const hasEvoChamp = rec.cards.some((c) => c.specialSlot === "Evolved Champion");
            return (
              <article className="ri-candidate ri-fav-candidate" key={key(rec.cards)}>
                <div className="ri-row ri-space ri-fav-cand-head">
                  <div className="ri-fav-cand-copy">
                    <strong>
                      Option #{rec.rank} · {rec.score.toFixed(1)}/100 · {rec.playstyle.archetype}
                    </strong>
                    <div className="ri-tiny ri-muted">
                      Avg elixir {rec.avgElixir?.toFixed(2) ?? "—"} · 4-card cycle {rec.fourCardCycle ?? "—"}
                      {rec.specialSlots.length > 0
                        ? " · " + rec.specialSlots.map((s) => `${s.slot}: ${s.card}`).join(" · ")
                        : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ri-team-select"
                    disabled={isSelected}
                    onClick={() => onUseDeck(rec.cards)}
                  >
                    {isSelected ? (
                      <>
                        <Check size={14} aria-hidden="true" /> Selected deck
                      </>
                    ) : (
                      "Use this deck"
                    )}
                  </button>
                </div>

                <div className="ri-deck-grid">
                  {rec.cards.map((card, index) => {
                    const isAnchor = card.id === rec.anchor.id;
                    const slotInfo = resolveDeckSlot(card, index, hasEvoChamp);
                    const art = activeCardArt(card);
                    return (
                      <div
                        className={
                          "ri-deck-tile" +
                          deckSlotStateClasses(slotInfo) +
                          (isAnchor ? " is-fav-anchor" : "")
                        }
                        title={slotInfo.tooltip || undefined}
                        key={card.id}
                      >
                        <DeckTileHead
                          slotInfo={slotInfo}
                          levelLabel={"Lv " + (card.level ?? "?")}
                          capped={card.level != null && card.level >= playerCap}
                        />
                        <div className="ri-art">
                          {art && <img src={art} alt="" loading="lazy" />}
                          {!card.tower && (
                            <span className="ri-cost">
                              <ElixirIcon cost={card.elixir} size={24} decorative />
                            </span>
                          )}
                          {isAnchor && (
                            <span className="ri-fav-lock-badge" title="Locked favourite card">
                              <Lock size={10} aria-hidden="true" /> Locked
                            </span>
                          )}
                        </div>
                        <strong>{card.name}</strong>
                        <small>{slotInfo.subLabel}</small>
                      </div>
                    );
                  })}
                </div>

                <div className="ri-fav-metrics" aria-label="Deck composition scores">
                  <span><small>Synergy</small><b>{rec.composition.synergy.toFixed(0)}</b></span>
                  <span><small>Defense</small><b>{rec.composition.defense.toFixed(0)}</b></span>
                  <span><small>Tank stops</small><b>{rec.composition.tankCounters.toFixed(0)}</b></span>
                  <span><small>Win support</small><b>{rec.composition.winSupport.toFixed(0)}</b></span>
                  <span><small>Spells</small><b>{rec.composition.spellCoverage.toFixed(0)}</b></span>
                  <span><small>Cycle</small><b>{rec.composition.elixirCycle.toFixed(0)}</b></span>
                  <span><small>Levels</small><b>{rec.composition.levelsAndStats.toFixed(0)}</b></span>
                </div>

                <DeckCombosStrip summary={rec.combos} />

                <div className="ri-revamp-two-col">
                  <div className="ri-fav-box">
                    <h4>Strengths</h4>
                    {rec.strengths.length ? (
                      <ul>
                        {rec.strengths.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ri-tiny ri-muted">Balanced all-around structure.</p>
                    )}
                  </div>
                  <div className="ri-fav-box">
                    <h4>Weaknesses &amp; cautions</h4>
                    {rec.weaknesses.length ? (
                      <ul>
                        {rec.weaknesses.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ri-tiny ri-muted">No major structural gaps flagged.</p>
                    )}
                  </div>
                </div>

                <details className="ri-disclosure">
                  <summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true" /> Why these 7 supporting cards</summary>
                  <div className="ri-fav-support-list">
                    {rec.supportingCards.map((item) => (
                      <div className="ri-fav-support-row" key={item.card.id}>
                        <div>
                          <strong>{item.card.name}</strong>{" "}
                          <span className="ri-status">{item.primaryRole}</span>
                        </div>
                        <p>{item.reason}</p>
                      </div>
                    ))}
                  </div>
                </details>

                <details className="ri-disclosure">
                  <summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true" /> How to play</summary>
                  <DeckPlaybookPanel guide={rec.playbook} />
                </details>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
