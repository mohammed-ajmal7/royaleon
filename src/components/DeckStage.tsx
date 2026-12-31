"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type TouchEvent } from "react";
import { key } from "../lib/engine";
import type { Card } from "../lib/model";
import { swipeStep } from "../lib/swipeTabs";
import { activeCardArt } from "./DeckSlotUI";
import { Check, ChevronLeft, ChevronRight, Plus } from "./GameGlyphs";
import { CardImage } from "./ui";

export type StageDeck = { id: string; rank: number; title: string; score: number; cards: Card[]; note?: string };

/**
 * Finished decks: a rail to compare them at a glance and one open deck below it.
 * Flip with the arrows, the arrow keys or a swipe.
 */
export function DeckStage({
  decks,
  currentDeck,
  batch,
  label = "Decks",
  busy = false,
  more,
  children,
}: {
  decks: StageDeck[];
  currentDeck: Card[];
  /** A new batch opens on its first deck. */
  batch: unknown;
  label?: string;
  busy?: boolean;
  more?: { label: string; onClick: () => void } | null;
  /** Draws the open deck. */
  children: (index: number) => ReactNode;
}) {
  const [pick, setPick] = useState({ batch, index: 0, step: 0 });
  const index = pick.batch === batch ? Math.max(0, Math.min(pick.index, decks.length - 1)) : 0;
  const rail = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; at: number } | null>(null);
  const current = key(currentDeck);

  function open(next: number, focus = false) {
    if (next < 0 || next >= decks.length || next === index) return;
    setPick({ batch, index: next, step: next > index ? 1 : -1 });
    if (focus) rail.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const row = rail.current;
    const item = row?.querySelectorAll<HTMLElement>('[role="tab"]')[index];
    // Only the rail may move; scrollIntoView would drag the page along.
    if (row && item) row.scrollTo({ left: item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2, behavior: "smooth" });
  }, [index, batch]);

  if (!decks.length) return null;
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    open(index + step, true);
  };
  const onTouchEnd = (event: TouchEvent) => {
    const start = touch.current;
    const end = event.changedTouches[0];
    touch.current = null;
    if (!start || !end) return;
    open(index + swipeStep({ startX: start.x, startY: start.y, endX: end.clientX, endY: end.clientY, elapsedMs: event.timeStamp - start.at, viewportWidth: window.innerWidth }));
  };

  return (
    <div className={"ri-stage" + (busy ? " is-updating" : "")} aria-busy={busy}>
      {decks.length > 1 && (
        <div className="ri-rail">
          <button type="button" className="ri-rail-step" aria-label="Previous deck" disabled={index === 0} onClick={() => open(index - 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
          <div className="ri-rail-row" role="tablist" aria-label={label} ref={rail} onKeyDown={onKeyDown}>
            {decks.map((deck, at) => (
              <button
                key={deck.id}
                type="button"
                role="tab"
                aria-selected={at === index}
                tabIndex={at === index ? 0 : -1}
                className={"ri-rail-deck" + (at === index ? " is-active" : "")}
                aria-label={`Deck ${deck.rank}: ${deck.title}, score ${deck.score.toFixed(0)}`}
                onClick={() => open(at)}
              >
                <span className="ri-rail-top">
                  <i className={deck.rank <= 3 ? "is-top-" + deck.rank : ""}>{deck.rank}</i>
                  <b>{deck.score.toFixed(0)}</b>
                  {key(deck.cards) === current && <Check size={15} className="ri-rail-used" aria-label="Selected" />}
                </span>
                <span className="ri-rail-cards">
                  {deck.cards.map((card) => {
                    const art = activeCardArt(card);
                    return <span key={card.id}>{art && <CardImage src={art} alt="" />}</span>;
                  })}
                </span>
                <strong>{deck.title}</strong>
                {deck.note && <small>{deck.note}</small>}
              </button>
            ))}
            {more && <button type="button" className="ri-rail-deck ri-rail-more" onClick={more.onClick}><Plus size={26} aria-hidden="true" /><strong>{more.label}</strong></button>}
          </div>
          <button type="button" className="ri-rail-step" aria-label="Next deck" disabled={index === decks.length - 1} onClick={() => open(index + 1)}><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
      )}
      <div
        className="ri-stage-deck ri-find-results"
        key={decks[index].id}
        data-step={pick.batch === batch ? pick.step : 0}
        data-no-swipe=""
        onTouchStart={(event) => {
          const target = event.target as Element;
          const point = event.touches[0];
          touch.current = event.touches.length > 1 || target.closest("input, [role='slider'], [role='listbox'], dialog") ? null : { x: point.clientX, y: point.clientY, at: event.timeStamp };
        }}
        onTouchEnd={onTouchEnd}
      >
        {children(index)}
      </div>
    </div>
  );
}
