"use client";

import { useState } from "react";
import { BookOpen, BrainCircuit, Swords } from "./GameGlyphs";
import type { Card, Snapshot } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { assessStrategy, focusChoices, type StrategyFocus } from "../lib/deckStrategy";
import { buildDeckPlaybook } from "../lib/deckPlaybook";
import { DeckStrategyPanel } from "./DeckStrategyPanel";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { MatchupPanel } from "./MatchupPanel";
import { EmptyState, PanelHead, Pill, Segment, Segmented } from "./ui";

type AnalysisTab = "strategy" | "playbook" | "matchup";

/** Selected-deck diagnostics (Strategy, Playbook, Matchup Lab) placed directly under the deck editor. */
export function DeckAnalysisSection({
  player,
  deck,
  mechanics,
  battles,
}: {
  player: Snapshot;
  deck: Card[];
  mechanics: MechanicsCatalog | null;
  battles: Snapshot["battles"];
}) {
  const [tab, setTab] = useState<AnalysisTab>("strategy");
  const [focus, setFocus] = useState<StrategyFocus>("balanced");

  const strategy = deck.length === 8 ? assessStrategy(deck, mechanics, { focus, battles }) : null;
  const playbook = deck.length === 8 ? buildDeckPlaybook(deck, mechanics, focus) : null;

  return (
    <section className="ri-panel ri-deck-analysis" aria-labelledby="ri-deck-analysis-heading">
      <PanelHead
        className="ri-deck-analysis-head"
        id="ri-deck-analysis-heading"
        title={<><BrainCircuit size={18} aria-hidden="true" /> Deck Analysis</>}
        sub="Inspect strategy, game plan, and opponent matchups for your active deck."
      >
        {deck.length === 8 && (
          <div className="ri-lab-context-pills">
            {playbook?.title && <span className="ri-status">{playbook.title}</span>}
            {strategy && <span>Coverage {strategy.score.toFixed(0)}/100</span>}
            <span>{deck.filter((c) => c.specialSlot).length}/3 special slots</span>
          </div>
        )}
      </PanelHead>

      <Segmented bare label="Selected deck analysis" role="tablist" className="ri-analysis-tabs">
        <Segment tab active={tab === "strategy"} onClick={() => setTab("strategy")}
        >
          <BrainCircuit size={15} aria-hidden="true" />
          <span>Strategy</span>
        </Segment>
        <Segment tab active={tab === "playbook"} onClick={() => setTab("playbook")}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>Playbook</span>
        </Segment>
        <Segment tab active={tab === "matchup"} onClick={() => setTab("matchup")}
        >
          <Swords size={15} aria-hidden="true" />
          <span>Matchup Lab</span>
        </Segment>
      </Segmented>

      {tab === "strategy" && (
        <div className="ri-lab-analysis">
          {strategy ? (
            <DeckStrategyPanel report={strategy} showCards />
          ) : (
            <EmptyState title="Your deck is not complete">Choose eight cards above to see a strategy assessment.</EmptyState>
          )}
        </div>
      )}

      {tab === "playbook" && (
        <div className="ri-lab-analysis">
          <div className="ri-analysis-focus-row">
            <span className="ri-tiny ri-muted">Game plan focus:</span>
            <div className="ri-chip-row" role="group" aria-label="Playbook focus">
              {focusChoices.map(({ value, label }) => (
                <Pill
                  key={value}
                  active={focus === value}
                  onClick={() => setFocus(value)}
                >
                  {label}
                </Pill>
              ))}
            </div>
          </div>
          <DeckPlaybookPanel guide={playbook} />
        </div>
      )}

      {tab === "matchup" && (
        <div className="ri-lab-analysis">
          <MatchupPanel
            deck={deck}
            catalog={player.catalog}
            cap={player.cap}
            mechanics={mechanics}
            battles={battles}
          />
        </div>
      )}
    </section>
  );
}
