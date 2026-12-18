"use client";

import { useState } from "react";
import { BookOpen, BrainCircuit, Swords } from "lucide-react";
import type { Card, Snapshot } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { assessStrategy, focusChoices, type StrategyFocus } from "../lib/deckStrategy";
import { buildDeckPlaybook } from "../lib/deckPlaybook";
import { DeckStrategyPanel } from "./DeckStrategyPanel";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { MatchupPanel } from "./MatchupPanel";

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
      <div className="ri-section-title ri-deck-analysis-head">
        <div>
          <h2 id="ri-deck-analysis-heading">
            <BrainCircuit size={18} aria-hidden="true" /> Deck Analysis
          </h2>
          <p>Inspect strategy, game plan, and opponent matchups for your active deck.</p>
        </div>

        {deck.length === 8 && (
          <div className="ri-lab-context-pills">
            {playbook?.title && <span className="ri-status">{playbook.title}</span>}
            {strategy && <span>Coverage {strategy.score.toFixed(0)}/100</span>}
            <span>{deck.filter((c) => c.specialSlot).length}/3 special slots</span>
          </div>
        )}
      </div>

      <div className="ri-analysis-tabs" role="tablist" aria-label="Selected deck analysis">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "strategy"}
          className={tab === "strategy" ? "is-active" : ""}
          onClick={() => setTab("strategy")}
        >
          <BrainCircuit size={15} aria-hidden="true" />
          <span>Strategy</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "playbook"}
          className={tab === "playbook" ? "is-active" : ""}
          onClick={() => setTab("playbook")}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>Playbook</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "matchup"}
          className={tab === "matchup" ? "is-active" : ""}
          onClick={() => setTab("matchup")}
        >
          <Swords size={15} aria-hidden="true" />
          <span>Matchup Lab</span>
        </button>
      </div>

      {tab === "strategy" && (
        <div className="ri-lab-analysis">
          {strategy ? (
            <DeckStrategyPanel report={strategy} showCards />
          ) : (
            <p className="ri-muted">Choose eight cards above to see a strategy assessment.</p>
          )}
        </div>
      )}

      {tab === "playbook" && (
        <div className="ri-lab-analysis">
          <div className="ri-analysis-focus-row">
            <span className="ri-tiny ri-muted">Game plan focus:</span>
            <div className="ri-chip-row" role="group" aria-label="Playbook focus">
              {focusChoices.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className={"ri-chip" + (focus === value ? " is-active" : "")}
                  aria-pressed={focus === value}
                  onClick={() => setFocus(value)}
                >
                  {label}
                </button>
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
