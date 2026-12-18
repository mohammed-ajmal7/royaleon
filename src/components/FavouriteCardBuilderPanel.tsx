"use client";

import { useMemo, useState } from "react";
import { Check, Lock, Search, Sparkles } from "lucide-react";
import type { Card } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { key } from "../lib/engine";
import {
  buildAroundFavouriteCard,
  FAVOURITE_STRATEGIES,
  type FavouriteStrategyId,
} from "../lib/favouriteDeckBuilder";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { ElixirIcon } from "./ElixirIcon";

/**
 * Lets players lock any owned card as their primary anchor and generates up to 5
 * complete, composition-balanced 8-card decks with supporting-card reasoning and playbooks.
 */
export function FavouriteCardBuilderPanel({
  ownedCards,
  currentDeck,
  playerCap,
  mechanics,
  onUseDeck,
}: {
  ownedCards: Card[];
  currentDeck: Card[];
  playerCap: number;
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

  const defaultCardId = useMemo(() => {
    const winFromDeck = currentDeck.find((c) => c.owned && !c.tower && c.roles.includes("Win condition"));
    return winFromDeck?.id ?? currentDeck.find((c) => c.owned && !c.tower)?.id ?? selectableCards[0]?.id ?? 0;
  }, [currentDeck, selectableCards]);

  const [selectedId, setSelectedId] = useState<number>(defaultCardId);
  const [strategyId, setStrategyId] = useState<FavouriteStrategyId>("balanced");
  const [searchQuery, setSearchQuery] = useState("");

  const activeAnchorId = useMemo(() => {
    if (selectableCards.some((c) => c.id === selectedId)) return selectedId;
    return defaultCardId;
  }, [selectableCards, selectedId, defaultCardId]);

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return selectableCards;
    return selectableCards.filter((c) => c.name.toLowerCase().includes(q));
  }, [selectableCards, searchQuery]);

  const result = useMemo(
    () =>
      buildAroundFavouriteCard(ownedCards, activeAnchorId, {
        strategy: strategyId,
        cap: playerCap,
        mechanics,
        currentDeck,
      }),
    [ownedCards, activeAnchorId, strategyId, playerCap, mechanics, currentDeck],
  );

  return (
    <div className="ri-stack ri-fav-panel">
      <div className="ri-section-title">
        <div>
          <h3><Sparkles size={18} aria-hidden="true" /> Build Around Your Favourite Card</h3>
          <p>
            Lock any owned card into all 8-card recommendations and score complete synergy, defense,
            tank answers, spells, cycle, and real combat stats.
          </p>
        </div>
      </div>

      <div className="ri-fav-controls">
        <label className="ri-field">
          <span>Filter owned cards</span>
          <div className="ri-revamp-input-row">
            <input
              aria-label="Filter owned cards"
              placeholder="Search owned card name…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </label>

        <label className="ri-field">
          <span>Favourite card (locked in all decks)</span>
          <select
            aria-label="Favourite owned card"
            value={activeAnchorId || ""}
            onChange={(e) => setSelectedId(Number(e.target.value))}
          >
            {filteredOptions.length === 0 ? (
              <option value="">No owned cards match filter</option>
            ) : (
              filteredOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (Lv {c.level ?? "?"} · {c.elixir ?? "?"} elixir)
                </option>
              ))
            )}
          </select>
        </label>
      </div>

      {currentDeck.some((c) => c.owned && !c.tower) && (
        <div className="ri-revamp-quick-picks">
          <span className="ri-tiny ri-muted"><Search size={12} aria-hidden="true" /> Quick pick from active deck:</span>
          {currentDeck
            .filter((c) => c.owned && !c.tower)
            .map((c) => (
              <button
                key={c.id}
                type="button"
                className={"ri-chip " + (activeAnchorId === c.id ? "is-active" : "")}
                aria-pressed={activeAnchorId === c.id}
                onClick={() => {
                  setSelectedId(c.id);
                  setSearchQuery("");
                }}
              >
                {c.name}
              </button>
            ))}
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
              onClick={() => setStrategyId(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <small className="ri-muted">{result.strategy.description}</small>
      </div>

      {result.issues.length > 0 && (
        <div className="ri-alert" role="alert">
          <strong>Unable to build viable decks with current selection:</strong>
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
            return (
              <article className="ri-candidate ri-fav-candidate" key={key(rec.cards)}>
                <div className="ri-row ri-space">
                  <div>
                    <strong>
                      Option #{rec.rank} · {rec.score.toFixed(1)}/100 · {rec.playstyle.archetype}
                    </strong>
                    <div className="ri-tiny ri-muted">
                      Avg elixir {rec.avgElixir?.toFixed(2) ?? "—"} · 4-card cycle {rec.fourCardCycle ?? "—"}
                      {rec.specialSlots.length > 0
                        ? " · Slots: " + rec.specialSlots.map((s) => `${s.slot} (${s.card})`).join(", ")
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
                  {rec.cards.map((card) => {
                    const isAnchor = card.id === rec.anchor.id;
                    return (
                      <div
                        className={"ri-deck-tile " + (isAnchor ? "is-fav-anchor" : "")}
                        key={card.id}
                      >
                        <div className="ri-art">
                          {card.image && <img src={card.image} alt="" loading="lazy" />}
                          {!card.tower && (
                            <span className="ri-cost">
                              <ElixirIcon cost={card.elixir} size={24} decorative />
                            </span>
                          )}
                          {isAnchor && (
                            <span className="ri-fav-lock-badge" title="Locked favourite card">
                              <Lock size={11} aria-hidden="true" /> Locked
                            </span>
                          )}
                        </div>
                        <strong>{card.name}</strong>
                        <small>
                          Lv {card.level ?? "?"}
                          {card.specialSlot ? ` · ${card.specialSlot} slot` : ""}
                        </small>
                      </div>
                    );
                  })}
                </div>

                <div className="ri-fav-metrics" aria-label="Deck composition scores">
                  <span>Synergy {rec.composition.synergy.toFixed(0)}</span>
                  <span>Defense {rec.composition.defense.toFixed(0)}</span>
                  <span>Tank stops {rec.composition.tankCounters.toFixed(0)}</span>
                  <span>Win support {rec.composition.winSupport.toFixed(0)}</span>
                  <span>Spells {rec.composition.spellCoverage.toFixed(0)}</span>
                  <span>Cycle {rec.composition.elixirCycle.toFixed(0)}</span>
                  <span>Stats/Lv {rec.composition.levelsAndStats.toFixed(0)}</span>
                </div>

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
                  <summary>Why each of the 7 supporting cards was selected</summary>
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
                  <summary>How-to-play guide for this deck</summary>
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
