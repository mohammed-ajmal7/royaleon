"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Handshake,
  Lock,
  Sparkles,
  Unlock,
} from "lucide-react";
import type { Card } from "../lib/model";
import { deckLink, key } from "../lib/engine";
import type { MechanicsCatalog } from "../lib/mechanics";
import {
  MOST_SYNCING_ELIXIR_OPTIONS,
  MOST_SYNCING_MAX_DECKS,
  MOST_SYNCING_PAGE_SIZE,
  generateMostSyncingDecks,
  type SyncPoolFilter,
} from "../lib/mostSyncingDeckBuilder";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import { ElixirIcon } from "./ElixirIcon";

type Props = {
  cards: Card[];
  catalog: Card[];
  currentDeck: Card[];
  playerTag: string;
  mechanics: MechanicsCatalog | null;
  onChooseDeck: (cards: Card[]) => void;
};

/**
 * Most Syncing Decks finder:
 * Pure combinational synergy selector showing up to 50 highest-syncing 8-card
 * teams with a top All / Unlocked Only filter and 5-per-page pagination.
 */
export function MostSyncingDeckBuilderPanel({
  cards,
  catalog,
  currentDeck,
  playerTag,
  mechanics,
  onChooseDeck,
}: Props) {
  const [poolFilter, setPoolFilter] = useState<SyncPoolFilter>("all");
  const [maxAvgElixir, setMaxAvgElixir] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [playerTag, poolFilter, maxAvgElixir]);

  const result = useMemo(
    () =>
      generateMostSyncingDecks(
        cards,
        catalog,
        poolFilter,
        mechanics,
        MOST_SYNCING_MAX_DECKS,
        maxAvgElixir,
      ),
    [cards, catalog, poolFilter, mechanics, maxAvgElixir],
  );

  const totalDecks = result.decks.length;
  const totalPages = Math.max(1, Math.ceil(totalDecks / MOST_SYNCING_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * MOST_SYNCING_PAGE_SIZE;
  const pageDecks = result.decks.slice(startIndex, startIndex + MOST_SYNCING_PAGE_SIZE);
  const pageNumbers = Array.from({ length: totalPages }, (_, idx) => idx + 1);

  return (
    <section className="ri-stack ri-sync-panel" aria-label="Most Syncing Decks">
      <div className="ri-sync-topbar">
        <div className="ri-sync-heading">
          <h3>
            <Handshake size={18} aria-hidden="true" /> Most Syncing Decks
          </h3>
          <p>
            Combinational 8-card teams ranked purely by mutual support, card chemistry, and
            Evolution / Hero synergy.
          </p>
        </div>

        <div className="ri-sync-filter-wrap">
          <div
            className="ri-ownership-toggle ri-sync-filter-toggle"
            role="group"
            aria-label="Card pool filter"
          >
            <button
              type="button"
              aria-pressed={poolFilter === "all"}
              className={poolFilter === "all" ? "is-active" : ""}
              onClick={() => {
                setPoolFilter("all");
                setPage(1);
              }}
            >
              <Sparkles size={13} aria-hidden="true" /> All cards ({result.unlockedCardCount + (poolFilter === "all" ? result.lockedIncludedCount : 0)})
            </button>
            <button
              type="button"
              aria-pressed={poolFilter === "unlocked"}
              className={poolFilter === "unlocked" ? "is-active" : ""}
              onClick={() => {
                setPoolFilter("unlocked");
                setPage(1);
              }}
            >
              <Unlock size={13} aria-hidden="true" /> Unlocked only ({result.unlockedCardCount})
            </button>
          </div>
          <div className="ri-sync-elixir-filter" role="group" aria-label="Max average elixir filter">
            <span className="ri-sync-elixir-label">
              <ElixirIcon cost={maxAvgElixir == null ? null : Math.round(maxAvgElixir)} size={18} decorative />
              Avg Elixir
            </span>
            <div className="ri-sync-elixir-pills">
              {MOST_SYNCING_ELIXIR_OPTIONS.map((opt) => {
                const active = maxAvgElixir === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={active}
                    className={"ri-sync-elixir-pill" + (active ? " is-active" : "")}
                    onClick={() => {
                      setMaxAvgElixir(opt.value);
                      setPage(1);
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <small className="ri-sync-filter-meta" aria-live="polite">
            {totalDecks > 0
              ? `Showing ${startIndex + 1}–${startIndex + pageDecks.length} of ${totalDecks} top-synced decks · ${result.evaluatedCount} combinations checked`
              : `${result.eligibleCardCount} eligible cards`}
          </small>
        </div>
      </div>

      {result.issues.map((issue, idx) => (
        <p className="ri-alert" key={idx}>
          {issue}
        </p>
      ))}

      {pageDecks.length > 0 && (
        <div className="ri-generated ri-sync-list">
          {pageDecks.map((cand) => {
            const isSelected = key(cand.cards) === key(currentDeck);
            const hasEvoChamp = cand.cards.some((c) => c.specialSlot === "Evolved Champion");

            return (
              <article
                key={cand.rank + "-" + key(cand.cards)}
                className={"ri-candidate ri-sync-card" + (isSelected ? " is-selected" : "")}
              >
                <div className="ri-row ri-space ri-candidate-heading ri-sync-card-head">
                  <div className="ri-sync-title-wrap">
                    <div className="ri-sync-title-row">
                      <span className="ri-sync-rank-badge">#{cand.rank}</span>
                      <strong>{cand.title}</strong>
                      <span className="ri-sync-score-badge">
                        <Handshake size={12} aria-hidden="true" />
                        {cand.syncScore.toFixed(1)}% Sync
                      </span>
                      {cand.lockedCount > 0 ? (
                        <span className="ri-sync-lock-pill is-locked">
                          <Lock size={11} aria-hidden="true" /> {cand.lockedCount} locked
                        </span>
                      ) : (
                        <span className="ri-sync-lock-pill is-owned">
                          <Unlock size={11} aria-hidden="true" /> All unlocked
                        </span>
                      )}
                    </div>
                    <small className="ri-sync-subtitle">
                      {cand.activePairsCount}/28 synced card pairs &middot;{" "}
                      {cand.strongLinksCount} pro combos
                      {cand.avgElixir != null ? ` · ${cand.avgElixir.toFixed(2)} avg elixir` : ""}
                      {cand.fourCardCycle != null ? ` · ${cand.fourCardCycle} cycle` : ""}
                    </small>
                  </div>

                  <div className="ri-sync-actions">
                    <a
                      href={deckLink(cand.cards)}
                      className="ri-button-secondary ri-sync-link-btn"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in game <ExternalLink size={13} aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      className={"ri-team-select" + (isSelected ? " is-selected" : "")}
                      aria-pressed={isSelected}
                      disabled={isSelected}
                      onClick={() => onChooseDeck(cand.cards)}
                    >
                      {isSelected ? (
                        <>
                          <Check size={16} strokeWidth={2.8} /> Selected deck
                        </>
                      ) : (
                        <>
                          {cand.lockedCount > 0 ? "Preview deck" : "Use this deck"}{" "}
                          <ChevronRight size={16} />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="ri-deck-grid ri-sync-deck-grid">
                  {cand.cards.map((card, slotIdx) => {
                    const slotInfo = resolveDeckSlot(card, slotIdx, hasEvoChamp);
                    const art = activeCardArt(card);
                    const contribution = cand.cardLinks[card.id];
                    const linkTitle = contribution?.partners.length
                      ? `${card.name} syncs with ${contribution.partners.join(", ")}`
                      : slotInfo.tooltip || card.name;

                    return (
                      <div
                        key={card.id}
                        className={
                          "ri-deck-tile ri-sync-tile" +
                          deckSlotStateClasses(slotInfo) +
                          (!card.owned ? " is-card-locked" : "")
                        }
                        title={linkTitle}
                      >
                        <DeckTileHead
                          slotInfo={slotInfo}
                          boost={card.boost}
                          levelLabel={card.owned ? "Lv " + (card.level ?? "?") : "Locked"}
                        />
                        <div className="ri-art">
                          {art && <img src={art} alt="" loading="lazy" />}
                          {!card.tower && (
                            <span className="ri-cost">
                              <ElixirIcon cost={card.elixir} size={24} decorative />
                            </span>
                          )}
                          {!card.owned && (
                            <span className="ri-sync-tile-locked" aria-label="Locked card">
                              <Lock size={10} aria-hidden="true" />
                            </span>
                          )}
                        </div>
                        <strong>{card.name}</strong>
                        <small className="ri-sync-tile-links">
                          {contribution?.linksCount ?? 0} synced links
                        </small>
                      </div>
                    );
                  })}
                </div>

                <div className="ri-sync-pairs-strip" aria-label="Top synced pairs in this deck">
                  {cand.topPairs.slice(0, 6).map((pair) => (
                    <span
                      key={pair.cardA + "-" + pair.cardB}
                      className="ri-sync-pair-pill"
                      title={pair.reason}
                    >
                      <b>{pair.category}</b>
                      <span>
                        {pair.cardA} + {pair.cardB}
                      </span>
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <nav className="ri-sync-pagination" aria-label="Most Syncing Decks pagination">
          <button
            type="button"
            className="ri-button-secondary ri-sync-page-nav"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft size={15} aria-hidden="true" /> Prev
          </button>

          <div className="ri-sync-page-numbers" role="group" aria-label="Pages">
            {pageNumbers.map((num) => (
              <button
                key={num}
                type="button"
                className={"ri-sync-page-btn" + (safePage === num ? " is-active" : "")}
                aria-current={safePage === num ? "page" : undefined}
                onClick={() => setPage(num)}
              >
                {num}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="ri-button-secondary ri-sync-page-nav"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next <ChevronRight size={15} aria-hidden="true" />
          </button>
        </nav>
      )}
    </section>
  );
}
