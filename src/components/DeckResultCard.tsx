"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { deckLink } from "../lib/engine";
import type { Card } from "../lib/model";
import { activeCardArt, DeckTile } from "./DeckSlotUI";
import { ArrowRight, Check, ExternalLink } from "./GameGlyphs";
import { Button, ButtonLink, CardImage } from "./ui";

export type DeckStat = { label: string; value: string; /** Fills a bar, for numbers out of 100. */ pct?: number };
export type DeckSection = {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Longer wording for the tooltip. */
  hint?: string;
  /** Runs only when the section is opened, so long lists stay quick. */
  render: () => ReactNode;
};
export type DeckTag = { label: string; tone?: "good" | "warn" | "info"; icon?: ReactNode };

const COSTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** How many cards the deck has at each elixir cost. */
export function ElixirCurve({ cards }: { cards: Card[] }) {
  const counts = COSTS.map((cost) => cards.filter((card) => card.elixir === cost).length);
  const last = Math.max(6, ...COSTS.filter((_, index) => counts[index]));
  const most = Math.max(1, ...counts);
  return (
    <div className="ri-curve" role="img" aria-label={"Cards by elixir cost: " + COSTS.filter((_, index) => counts[index]).map((cost) => `${counts[cost - 1]} at ${cost}`).join(", ")}>
      {COSTS.slice(0, last).map((cost, index) => (
        <span key={cost}><i style={{ "--h": counts[index] / most } as CSSProperties}>{counts[index] > 0 && <b>{counts[index]}</b>}</i><em>{cost}</em></span>
      ))}
    </div>
  );
}

/** The cards that leave and join when this deck replaces the selected one. */
function DeckChange({ from, to }: { from: Card[]; to: Card[] }) {
  const out = from.filter((card) => !to.some((other) => other.id === card.id));
  const into = to.filter((card) => !from.some((other) => other.id === card.id));
  if (from.length !== 8 || !into.length) return null;
  const faces = (cards: Card[]) => cards.map((card) => {
    const art = activeCardArt(card);
    return <span key={card.id} title={card.name}>{art ? <CardImage src={art} alt={card.name} /> : card.name.slice(0, 2)}</span>;
  });
  return (
    <div className="ri-change">
      <strong>{into.length === 8 ? "All eight cards change" : `Changes ${into.length} of your 8 cards`}</strong>
      {into.length <= 4 && <div><span className="is-out">{faces(out)}</span><ArrowRight size={15} aria-label="become" /><span className="is-in">{faces(into)}</span></div>}
    </div>
  );
}

/**
 * One deck, the same way in every finder: what it is, how good it is, the eight cards on a
 * 4 × 2 board like the game's own, and the button. Reasoning sits behind tabs.
 */
export function DeckResultCard({
  rank,
  title,
  why,
  score,
  tags = [],
  stats,
  cards,
  selected,
  compareTo,
  useLabel = "Use this deck",
  onUse,
  linkLabel = "Open in game",
  actions,
  sections = [],
  tileNote,
  tileOverlay,
  tileClass,
  tileTitle,
  tileAction,
  drawer,
}: {
  rank: number;
  title: string;
  /** The single best reason to pick this deck. */
  why?: ReactNode;
  score: { value: number; label: string };
  tags?: DeckTag[];
  stats: DeckStat[];
  cards: Card[];
  selected: boolean;
  /** The deck in use now, to show which cards would change. */
  compareTo?: Card[];
  useLabel?: string;
  onUse: () => void;
  linkLabel?: string;
  actions?: ReactNode;
  sections?: DeckSection[];
  tileNote?: (card: Card) => ReactNode;
  tileOverlay?: (card: Card) => ReactNode;
  tileClass?: (card: Card) => string;
  tileTitle?: (card: Card) => string | undefined;
  tileAction?: { icon: ReactNode; label: string; activeLabel: string; activeId: number | null; /** Cards without the button, such as locked ones. */ skip?: (card: Card) => boolean; onToggle: (card: Card) => void };
  /** Card swapping, opened directly under the deck it changes. */
  drawer?: ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const panelId = useId();
  const open = sections.find((section) => section.id === openId);
  const hasEvoChamp = cards.some((card) => card.specialSlot === "Evolved Champion");
  const percent = Math.max(0, Math.min(100, score.value));

  return (
    <article className={"ri-find-card" + (selected ? " is-selected" : "")} aria-label={`${title}, ${score.label} ${percent.toFixed(0)} of 100`}>
      <header className="ri-find-head">
        <span className={"ri-find-rank" + (rank <= 3 ? " is-top-" + rank : "")} aria-label={"Rank " + rank}>{rank}</span>
        <div className="ri-find-title">
          <h4>{title}</h4>
          {tags.length > 0 && (
            <div className="ri-find-tags">
              {tags.map((tag) => <span key={tag.label} className={tag.tone ? "is-" + tag.tone : ""}>{tag.icon}{tag.label}</span>)}
            </div>
          )}
        </div>
        <span className="ri-find-score" style={{ "--score": percent } as CSSProperties}>
          <b>{percent.toFixed(0)}</b>
          <small>{score.label}</small>
        </span>
      </header>

      <div className="ri-find-main">
        <div className="ri-find-deck">
          {cards.map((card, index) => {
            const active = tileAction?.activeId === card.id;
            return (
              <DeckTile
                key={card.id}
                card={card}
                index={index}
                evoChamp={hasEvoChamp}
                className={(active ? "is-replacing " : "") + (tileClass?.(card) ?? "")}
                title={tileTitle?.(card)}
                note={tileNote?.(card)}
                overlay={tileOverlay?.(card)}
                action={tileAction && !tileAction.skip?.(card) && (
                  <button
                    type="button"
                    className={"ri-find-swap" + (active ? " is-active" : "")}
                    aria-pressed={active}
                    aria-label={`${tileAction.label} ${card.name}`}
                    onClick={() => tileAction.onToggle(card)}
                  >
                    {tileAction.icon}<span>{active ? tileAction.activeLabel : tileAction.label}</span>
                  </button>
                )}
              />
            );
          })}
        </div>

        <div className="ri-find-side">
          {why && <p className="ri-find-why">{why}</p>}
          <dl className="ri-find-stats">
            {stats.map((stat) => (
              <div key={stat.label}>
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
                {stat.pct != null && <i aria-hidden="true" style={{ "--score": Math.max(0, Math.min(100, stat.pct)) } as CSSProperties} />}
              </div>
            ))}
          </dl>
          <ElixirCurve cards={cards} />
          {compareTo && !selected && <DeckChange from={compareTo} to={cards} />}
          <div className="ri-find-actions">
            <Button className={"ri-find-use" + (selected ? " is-selected" : "")} aria-pressed={selected} disabled={selected} onClick={onUse}>
              {selected ? <><Check size={18} aria-hidden="true" /> Selected deck</> : useLabel}
            </Button>
            <ButtonLink href={deckLink(cards)} target="_blank" rel="noreferrer">{linkLabel} <ExternalLink size={16} aria-hidden="true" /></ButtonLink>
            {actions}
          </div>
        </div>
      </div>

      {drawer}

      {sections.length > 0 && (
        <div className="ri-find-more">
          <div className="ri-find-more-tabs">
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                title={section.hint}
                aria-expanded={openId === section.id}
                aria-controls={openId === section.id ? panelId : undefined}
                className={openId === section.id ? "is-active" : ""}
                onClick={() => setOpenId(openId === section.id ? null : section.id)}
              >
                {section.icon}<span>{section.label}</span>
              </button>
            ))}
          </div>
          {open && <div className="ri-find-panel" id={panelId}>{open.render()}</div>}
        </div>
      )}
    </article>
  );
}

/** Two short lists side by side: what a deck is good at, and what to watch for. */
export function ProsCons({ pros, cons, prosTitle = "Strengths", consTitle = "Watch out for", noCons = "No major gaps flagged." }: {
  pros: ReactNode[]; cons: ReactNode[]; prosTitle?: string; consTitle?: string; noCons?: string;
}) {
  return (
    <div className="ri-find-proscons">
      <div className="is-pro"><h5>{prosTitle}</h5><ul>{pros.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
      <div className="is-con"><h5>{consTitle}</h5>{cons.length ? <ul>{cons.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>{noCons}</p>}</div>
    </div>
  );
}

/** Labelled bars for scores out of 100. */
export function ScoreBars({ items }: { items: { label: string; score: number; detail?: string }[] }) {
  return (
    <ul className="ri-find-bars">
      {items.map((item) => (
        <li key={item.label} style={{ "--score": Math.max(0, Math.min(100, item.score)) } as CSSProperties}>
          <span>{item.label}</span><b>{item.score.toFixed(0)}</b><i aria-hidden="true" />
          {item.detail && <small>{item.detail}</small>}
        </li>
      ))}
    </ul>
  );
}
