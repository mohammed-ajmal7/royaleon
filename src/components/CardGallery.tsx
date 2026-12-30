"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { GALLERY_FILTERS, galleryCards, type GalleryFilter } from "../lib/gameHome";
import type { Card } from "../lib/model";
import { CardFormIcon } from "./CardFormIcon";
import { ElixirIcon } from "./ElixirIcon";
import { cardFrameClass } from "./GameIcons";
import { Button, CardImage, EmptyState, PanelHead, Pill, SearchField } from "./ui";

const FIRST = 24;
type Form = "base" | "evolution" | "hero";

/** Every card in the game, whoever owns it. */
export function CardGallery({ cards, onSelect }: { cards: Card[]; onSelect: (card: Card, form: Form) => void }) {
  const [filter, setFilter] = useState<GalleryFilter>("All");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wanted = useDeferredValue(query);
  const found = useMemo(() => galleryCards(cards, filter, wanted), [cards, filter, wanted]);
  const shown = open || wanted ? found : found.slice(0, FIRST);
  const form: Form = filter === "Evolutions" ? "evolution" : filter === "Heroes" ? "hero" : "base";
  return (
    <section className="ri-panel ri-gallery" aria-label="Every card">
      <PanelHead title={<>Every card <span className="ri-count-pill">{found.length}</span></>} sub="Tap a card for its stats at every level.">
        <SearchField label="Search every card" placeholder="Search a card…" value={query} onChange={setQuery} />
      </PanelHead>
      <div className="ri-gallery-filters" role="group" aria-label="Card kind">
        {GALLERY_FILTERS.map((name) => <Pill key={name} active={filter === name} onClick={() => setFilter(name)}>{name}</Pill>)}
      </div>
      {found.length ? (
        <div className={"ri-cards" + (open || wanted ? "" : " is-short")}>
          {shown.map((card) => {
            const image = form === "evolution" ? card.evolutionImage : form === "hero" ? card.heroImage : card.image;
            return (
              <button type="button" key={card.id} className={"ri-card " + cardFrameClass({ ...card, active: form })} aria-haspopup="dialog" onClick={() => onSelect(card, form)}>
                <span className="ri-art">
                  <CardImage src={image ?? card.image ?? ""} fallback={card.image} />
                  {!card.tower && card.elixir != null && <span className="ri-cost" aria-label={card.elixir + " elixir"}><ElixirIcon cost={card.elixir} size={28} decorative /></span>}
                  {(card.hasEvolution || card.hasHero) && (
                    <span className="ri-card-form-badges">
                      {card.hasEvolution && <span className="ri-card-form-badge is-evolution is-unlocked" title="Has an Evolution"><CardFormIcon form="evolution" className="ri-card-form-badge-icon" decorative /></span>}
                      {card.hasHero && <span className="ri-card-form-badge is-hero is-unlocked" title="Has a Hero form"><CardFormIcon form="hero" className="ri-card-form-badge-icon" decorative /></span>}
                    </span>
                  )}
                </span>
                <strong>{card.name}</strong>
                <small>{card.rarity}</small>
              </button>
            );
          })}
        </div>
      ) : <EmptyState title="No card matches">Try another name or card kind.</EmptyState>}
      {shown.length < found.length && <Button variant="secondary" className="ri-gallery-more" onClick={() => setOpen(true)}>Show all {found.length} cards</Button>}
    </section>
  );
}
