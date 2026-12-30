"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motionAllowed } from "../lib/arenaMoves";
import type { Card } from "../lib/model";
import { applySpecialSlotAssignments } from "../lib/specialDeckSlots";
import { activeCardArt } from "./DeckSlotUI";
import { ElixirIcon } from "./ElixirIcon";
import { Ban, Check, Lock, Plus, Shuffle, Trash2, Undo2, X } from "./GameGlyphs";
import { GraphicalSelect } from "./GraphicalSelect";
import { Button, CardImage, CloseButton, EmptyState, Modal, Pill, SearchField, Segment, Segmented } from "./ui";

/*
 * Choosing cards works one way in the whole app: the same tile, the same full-size
 * picker, and the same tray of cards a builder must use or leave out.
 */

type Mark = "with" | "without" | "picked" | "locked";
const MARKS: Record<Mark, ReactNode> = {
  with: <Check size={15} aria-hidden="true" />,
  picked: <Check size={15} aria-hidden="true" />,
  without: <Ban size={15} aria-hidden="true" />,
  locked: <Lock size={14} aria-hidden="true" />,
};

/** A card you can press. */
export function CardTile({
  card,
  art,
  mark,
  note,
  label,
  className = "",
  onClick,
}: {
  card: Card;
  /** Shows another form of the card. */
  art?: string;
  mark?: Mark | null;
  note?: ReactNode;
  label?: string;
  className?: string;
  onClick: () => void;
}) {
  const image = art ?? activeCardArt(card);
  return (
    <button
      type="button"
      className={"ri-pick " + (mark ? "is-" + mark + " " : "") + className}
      aria-pressed={Boolean(mark)}
      aria-label={label}
      onClick={onClick}
    >
      <span className="ri-pick-art">
        {image && <CardImage src={image} fallback={card.image} alt="" />}
        {!card.tower && card.elixir != null && <span className="ri-cost"><ElixirIcon cost={card.elixir} size={24} decorative /></span>}
        {mark && <span className="ri-pick-mark" aria-hidden="true">{MARKS[mark]}</span>}
      </span>
      <strong>{card.name}</strong>
      <small>{note ?? `Lv ${card.level ?? "?"}`}</small>
    </button>
  );
}

type Kind = "all" | "win" | "building" | "spell" | "evo" | "hero" | "champion";
const KINDS: [Kind, string][] = [
  ["all", "All"], ["win", "Win conditions"], ["building", "Buildings"], ["spell", "Spells"],
  ["evo", "Evolutions"], ["hero", "Heroes"], ["champion", "Champions"],
];
type Sort = "level" | "usage" | "az" | "elixir-asc" | "elixir-desc";
const SORTS: { value: Sort; label: string }[] = [
  { value: "level", label: "Highest level" },
  { value: "az", label: "Name A–Z" },
  { value: "elixir-asc", label: "Cheapest first" },
  { value: "elixir-desc", label: "Costliest first" },
];

function isKind(card: Card, kind: Kind): boolean {
  if (kind === "win") return card.roles.includes("Win condition");
  // Official ids say what a card is: 27 is a building, 28 a spell.
  if (kind === "building") return Math.floor(card.id / 1e6) === 27;
  if (kind === "spell") return Math.floor(card.id / 1e6) === 28;
  if (kind === "evo") return card.evo === true || card.hasEvolution === true;
  if (kind === "hero") return card.hero === true || card.hasHero === true;
  if (kind === "champion") return card.rarity.toLowerCase() === "champion";
  return true;
}

/** Every card on one big sheet, with search, kinds and sorting. */
export function CardPickerSheet({
  title,
  hint,
  cards,
  markFor,
  noteFor,
  onPick,
  onClose,
  usage,
  controls,
  footer,
}: {
  title: string;
  hint?: ReactNode;
  cards: Card[];
  markFor: (card: Card) => Mark | null;
  noteFor?: (card: Card) => ReactNode;
  onPick: (card: Card) => void;
  onClose: () => void;
  /** How often top players use each card, when a scan has been run. */
  usage?: Map<number, number>;
  controls?: ReactNode;
  footer?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [sort, setSort] = useState<Sort>("level");
  const wanted = useDeferredValue(query);
  const shown = useMemo(() => {
    const q = wanted.trim().toLowerCase();
    const byName = (a: Card, b: Card) => a.name.localeCompare(b.name);
    return cards
      .filter((card) => isKind(card, kind) && (!q || card.name.toLowerCase().includes(q) || card.roles.some((role) => role.toLowerCase().includes(q))))
      .sort((a, b) => {
        if (sort === "az") return byName(a, b);
        if (sort === "elixir-asc") return (a.elixir ?? 99) - (b.elixir ?? 99) || byName(a, b);
        if (sort === "elixir-desc") return (b.elixir ?? 0) - (a.elixir ?? 0) || byName(a, b);
        if (sort === "usage") return (usage?.get(b.id) ?? 0) - (usage?.get(a.id) ?? 0) || byName(a, b);
        return (b.level ?? 0) - (a.level ?? 0) || byName(a, b);
      });
  }, [cards, kind, sort, wanted, usage]);
  return (
    <Modal label={title} className="ri-pick-sheet" onClose={onClose}>
      <header className="ri-pick-head">
        <div><h3>{title}</h3>{hint && <p>{hint}</p>}</div>
        <CloseButton onClick={onClose} />
      </header>
      <div className="ri-pick-tools">
        {controls}
        <SearchField label="Search cards" placeholder="Search by name or role…" value={query} onChange={setQuery} />
        <GraphicalSelect
          compact
          ariaLabel="Sort cards"
          value={sort}
          options={usage?.size ? [...SORTS, { value: "usage", label: "Most used by top players" }] : SORTS}
          onChange={setSort}
        />
      </div>
      <div className="ri-pick-kinds" role="group" aria-label="Card kind">
        {KINDS.map(([id, label]) => <Pill key={id} active={kind === id} onClick={() => setKind(id)}>{label}</Pill>)}
      </div>
      {shown.length > 0 ? (
        <div className="ri-pick-grid">
          {shown.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              art={kind === "evo" ? card.evolutionImage : kind === "hero" ? card.heroImage : undefined}
              mark={markFor(card)}
              note={noteFor?.(card)}
              onClick={() => onPick(card)}
            />
          ))}
        </div>
      ) : <EmptyState title="No card matches">Try another name or card kind.</EmptyState>}
      {footer && <footer className="ri-pick-foot">{footer}</footer>}
    </Modal>
  );
}

export type CardWish = { include: number[]; exclude: number[] };
const DECK_SIZE = 8;

/** The cards a builder must use and the ones it must leave out, shown as the eight slots of a deck. */
export function CardWishes({
  cards,
  include,
  exclude,
  onChange,
  usage,
  disabled = false,
  label = "Must have",
  title = "Cards the deck must have",
  hint = "Tap up to eight. The builder fills the rest.",
  noteFor,
}: {
  cards: Card[];
  include: number[];
  exclude: number[];
  onChange: (next: CardWish) => void;
  usage?: Map<number, number>;
  disabled?: boolean;
  /** What the wanted cards are called in this builder. */
  label?: string;
  title?: string;
  hint?: string;
  noteFor?: (card: Card) => ReactNode;
}) {
  const [sheet, setSheet] = useState<"with" | "without" | null>(null);
  const [undo, setUndo] = useState<CardWish | null>(null);
  const pool = useMemo(() => cards.filter((card) => card.owned && !card.tower), [cards]);
  const byId = useMemo(() => new Map(pool.map((card) => [card.id, card])), [pool]);
  const find = (ids: number[]) => ids.map((id) => byId.get(id)).filter((card): card is Card => Boolean(card));
  const wanted = applySpecialSlotAssignments(find(include));
  const avoided = find(exclude);

  function change(next: CardWish) {
    setUndo({ include, exclude });
    onChange(next);
  }
  function toggle(card: Card, list: "with" | "without") {
    const without = (ids: number[]) => ids.filter((id) => id !== card.id);
    if (list === "with") {
      if (include.includes(card.id)) change({ include: without(include), exclude });
      else if (include.length < DECK_SIZE) change({ include: [...include, card.id], exclude: without(exclude) });
    } else if (exclude.includes(card.id)) change({ include, exclude: without(exclude) });
    else change({ include: without(include), exclude: [...exclude, card.id] });
  }
  function surprise() {
    const free = pool.filter((card) => !include.includes(card.id) && !exclude.includes(card.id));
    const winners = free.filter((card) => card.roles.includes("Win condition"));
    const from = winners.length ? winners : free;
    const card = from[Math.floor(Math.random() * from.length)];
    if (card) change({ include: include.length >= DECK_SIZE ? [card.id] : [...include, card.id], exclude });
  }

  const face = (card: Card, list: "with" | "without") => {
    const art = activeCardArt(card);
    return (
      <button key={card.id} type="button" className={"ri-wish is-filled is-" + list} disabled={disabled} title={"Remove " + card.name} aria-label={"Remove " + card.name} onClick={() => toggle(card, list)}>
        {art && <CardImage src={art} alt="" />}
        <i aria-hidden="true"><X size={12} /></i>
      </button>
    );
  };

  return (
    <div className="ri-wishes">
      <div className="ri-wishes-head">
        <span className="ri-choice-label">{label} <b>{wanted.length}/{DECK_SIZE}</b></span>
        <Button variant="text" disabled={disabled} onClick={surprise}><Shuffle size={15} aria-hidden="true" /> Surprise me</Button>
      </div>
      <div className="ri-wish-slots">
        {wanted.map((card) => face(card, "with"))}
        {Array.from({ length: DECK_SIZE - wanted.length }, (_, index) => (
          <button key={"slot-" + index} type="button" className="ri-wish" disabled={disabled} aria-label={`Add a card to slot ${wanted.length + index + 1}`} onClick={() => setSheet("with")}>
            <Plus size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="ri-wishes-avoid">
        <span className="ri-choice-label">Without: {avoided.length === 0 && <small>nothing banned</small>}</span>
        <div>
          {avoided.map((card) => face(card, "without"))}
          <button type="button" className="ri-wish is-ban" disabled={disabled} aria-label="Leave out a card" onClick={() => setSheet("without")}><Ban size={16} aria-hidden="true" /></button>
        </div>
      </div>
      {(include.length > 0 || exclude.length > 0 || undo) && (
        <div className="ri-wishes-more">
          {(include.length > 0 || exclude.length > 0) && <Button variant="text" disabled={disabled} onClick={() => change({ include: [], exclude: [] })}><Trash2 size={15} aria-hidden="true" /> Clear all</Button>}
          {undo && <Button variant="text" disabled={disabled} onClick={() => { onChange(undo); setUndo(null); }}><Undo2 size={15} aria-hidden="true" /> Undo</Button>}
        </div>
      )}

      {sheet && (
        <CardPickerSheet
          title={sheet === "with" ? title : "Cards to leave out"}
          hint={sheet === "with" ? hint : "Tap any card you do not want to play."}
          cards={pool}
          usage={usage}
          markFor={(card) => (include.includes(card.id) ? "with" : exclude.includes(card.id) ? "without" : null)}
          noteFor={noteFor}
          onPick={(card) => toggle(card, sheet)}
          onClose={() => setSheet(null)}
          controls={(
            <Segmented label="What tapping a card does">
              <Segment active={sheet === "with"} onClick={() => setSheet("with")}>{label}</Segment>
              <Segment active={sheet === "without"} onClick={() => setSheet("without")}>Leave out</Segment>
            </Segmented>
          )}
          footer={(
            <>
              <div className="ri-pick-tray" aria-live="polite">
                {(sheet === "with" ? wanted : avoided).map((card) => face(card, sheet))}
                <span>{sheet === "with" ? <>{wanted.length} of {DECK_SIZE}<span className="ri-wide-only"> chosen</span></> : `${avoided.length} left out`}</span>
              </div>
              <Button onClick={() => setSheet(null)}>Done</Button>
            </>
          )}
        />
      )}
    </div>
  );
}

export type SwapChoice = {
  card: Card;
  /** Short verdict beside the name, such as "+2.1" or "Exact fit". */
  badge?: { label: string; tone?: "good" | "warn" };
  reason?: string;
  facts?: string[];
  onPick: () => void;
};

/** Substitutes for one card, opened under the deck it belongs to. */
export function SwapDrawer({
  label,
  card,
  sub,
  choices,
  empty,
  controls,
  onClose,
}: {
  label: string;
  card: Card;
  sub: ReactNode;
  choices: SwapChoice[];
  empty: ReactNode;
  controls?: ReactNode;
  onClose: () => void;
}) {
  const art = activeCardArt(card);
  const panel = useRef<HTMLElement>(null);
  // The panel opens under the board, which can be below the fold.
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest", behavior: motionAllowed() ? "smooth" : "auto" });
  }, [card.id]);
  return (
    <section ref={panel} className="ri-swap" aria-label={label}>
      <header className="ri-swap-head">
        {art && <CardImage src={art} alt="" />}
        <div><strong>{label}</strong><small>{sub}</small></div>
        <CloseButton label={"Close: " + label} onClick={onClose} />
      </header>
      {controls && <div className="ri-swap-tools">{controls}</div>}
      {choices.length > 0 ? (
        <div className="ri-swap-grid">
          {choices.map((choice) => {
            const image = activeCardArt(choice.card);
            // The level and the score change already have their own places on the tile.
            const reason = choice.reason?.split(" · ").filter((part) => !/^Lv \d+$|^[+-]?[\d.]+ pts$/.test(part)).join(" · ");
            return (
              <button key={choice.card.id} type="button" className="ri-swap-choice" onClick={choice.onPick}>
                <span className="ri-pick-art">
                  {image && <CardImage src={image} alt="" />}
                  <span className="ri-cost"><ElixirIcon cost={choice.card.elixir} size={22} decorative /></span>
                </span>
                <span className="ri-swap-copy">
                  <span><strong>{choice.card.name}</strong>{choice.badge && <b className={choice.badge.tone ? "is-" + choice.badge.tone : ""}>{choice.badge.label}</b>}</span>
                  <small>Lv {choice.card.level ?? "?"}{choice.facts?.length ? " · " + choice.facts.join(" · ") : ""}</small>
                  {reason && <em>{reason}</em>}
                </span>
              </button>
            );
          })}
        </div>
      ) : <p className="ri-swap-empty">{empty}</p>}
    </section>
  );
}
