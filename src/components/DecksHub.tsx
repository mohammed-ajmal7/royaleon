"use client";

import { useEffect, useState, type ReactNode } from "react";
import { onDeckBuilder } from "../lib/deckBuilderNav";
import { deckLink, key } from "../lib/engine";
import type { Card } from "../lib/model";
import { activeCardArt } from "./DeckSlotUI";
import { ExternalLink, RotateCcw, Search, Swords } from "./GameGlyphs";
import { GameDeckIcon } from "./GameIcons";
import { Button, ButtonLink, CardImage, Segment, Segmented } from "./ui";

type Pane = "find" | "mine";
/** Kept outside React so leaving for the Cards section and coming back lands on the same pane. */
let lastPane: Pane = "find";

/** Splits the Decks section in two, so finding a deck no longer sits below a full analysis. */
export function DecksHub({
  deck,
  inGameDeck,
  summary,
  onRestore,
  finder,
  children,
}: {
  deck: Card[];
  /** The deck equipped in the game right now. */
  inGameDeck: Card[];
  summary: { avg?: number | null; cycle?: number | null } | null;
  onRestore: () => void;
  finder: ReactNode;
  /** The selected deck and its analysis. */
  children: ReactNode;
}) {
  const [pane, setPane] = useState<Pane>(lastPane);
  const show = (next: Pane) => {
    lastPane = next;
    setPane(next);
  };

  useEffect(() => onDeckBuilder(() => show("find")), []);

  const changed = inGameDeck.length === 8 && deck.length === 8 && key(deck) !== key(inGameDeck);

  return (
    <div className="ri-decks-hub">
      <Segmented bare label="Decks" role="tablist" className="ri-decks-switch">
        <Segment tab active={pane === "find"} onClick={() => show("find")}>
          <Search size={26} aria-hidden="true" /> <span>Find a deck</span>
        </Segment>
        <Segment tab active={pane === "mine"} onClick={() => show("mine")}>
          <GameDeckIcon size={28} /> <span>My deck</span>
        </Segment>
      </Segmented>

      <div className="ri-decks-pane" hidden={pane !== "find"}>
        {deck.length > 0 && (
          <section className={"ri-tray" + (changed ? " is-changed" : "")} aria-label="Selected deck">
            <div className="ri-tray-title">
              <strong>Selected deck</strong>
              <small role="status">{changed ? "Different from your in-game deck" : "Equipped in game"}</small>
            </div>
            {/* Remounting on every new deck replays the deal-in. */}
            <div className="ri-tray-cards" key={key(deck)}>
              {deck.map((card) => {
                const art = activeCardArt(card);
                return <span key={card.id} title={`${card.name}, level ${card.level ?? "unknown"}`}>{art && <CardImage src={art} alt={card.name} />}</span>;
              })}
            </div>
            <div className="ri-tray-facts">
              <span>Elixir <b>{summary?.avg?.toFixed(2) ?? "—"}</b></span>
              <span>Cycle <b>{summary?.cycle ?? "—"}</b></span>
            </div>
            <div className="ri-tray-actions">
              {changed && <Button variant="secondary" title="Go back to the deck equipped in game" onClick={onRestore}><RotateCcw size={18} aria-hidden="true" /> Restore</Button>}
              <Button variant="secondary" onClick={() => show("mine")}><Swords size={18} aria-hidden="true" /> Analyze</Button>
              {deck.length === 8 && <ButtonLink href={deckLink(deck)} target="_blank" rel="noreferrer">Open in game <ExternalLink size={16} aria-hidden="true" /></ButtonLink>}
            </div>
          </section>
        )}
        {finder}
      </div>
      <div className="ri-decks-pane" hidden={pane !== "mine"}>{children}</div>
    </div>
  );
}
