"use client";

import { useEffect, useState } from "react";
import { Award, Check, CheckCircle2, ChevronRight, ShieldAlert, Zap } from "lucide-react";
import type { Battle, Card } from "../lib/model";
import { key } from "../lib/engine";
import type { MechanicsCatalog } from "../lib/mechanics";
import {
  EXCELLENT_MAX_AVG_ELIXIR,
  EXCELLENT_MAX_CYCLE,
  EXCELLENT_MIN_AVG_ELIXIR,
  EXCELLENT_MIN_CYCLE,
  generateExcellentDecks,
  type ExcellentDeckResult,
} from "../lib/excellentDeckBuilder";
import { DeckCombosStrip } from "./DeckCombosStrip";
import { DeckGeneratorPreferences } from "./DeckGeneratorPreferences";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import { ElixirIcon } from "./ElixirIcon";
import { GraphicalSelect, minLevelSelectOptions } from "./GraphicalSelect";

type Props = {
  cards: Card[];
  currentDeck: Card[];
  cap: number;
  playerTag: string;
  mechanics: MechanicsCatalog | null;
  battles: Battle[];
  onChooseDeck: (cards: Card[]) => void;
};

/**
 * Single-playstyle Excellent Deck Builder: enforces <= 3.30 Avg Elixir,
 * <= 10 4-Card Cycle, Mini Tank, Win Condition, Air (Splash + Normal),
 * Ground (Splash + Normal), and multi-card Championship combo synergies.
 */
export function ExcellentDeckBuilderPanel({
  cards,
  currentDeck,
  cap,
  playerTag,
  mechanics,
  battles,
  onChooseDeck,
}: Props) {
  const [minLevel, setMinLevel] = useState(1);
  const [includeIds, setIncludeIds] = useState<number[]>([]);
  const [excludeIds, setExcludeIds] = useState<number[]>([]);
  const [result, setResult] = useState<ExcellentDeckResult | null>(null);

  useEffect(() => {
    setIncludeIds([]);
    setExcludeIds([]);
    setResult(null);
  }, [playerTag]);

  function handleBuild() {
    const built = generateExcellentDecks(cards, {
      cap,
      minLevel,
      includeIds,
      excludeIds,
      mechanics,
      battles,
    });
    setResult(built);
    if (built.candidates[0]) {
      onChooseDeck(built.candidates[0].cards);
    }
  }

  return (
    <section className="ri-stack ri-exc-panel" aria-label="Excellent Deck Builder">
      <div className="ri-section-title">
        <div>
          <h3>
            <Award size={18} aria-hidden="true" /> Excellent Deck Builder
          </h3>
          <p>
            Fixed championship formula: {EXCELLENT_MIN_AVG_ELIXIR.toFixed(2)}–{EXCELLENT_MAX_AVG_ELIXIR.toFixed(2)} avg elixir &middot;{" "}
            {EXCELLENT_MIN_CYCLE}–{EXCELLENT_MAX_CYCLE} 4-card cycle &middot; Card levels, hit speed, total HP &amp; abilities &middot; Air &amp; Ground (Splash + Normal) &middot; top win-probability combos.
          </p>
        </div>
      </div>

      <div className="ri-exc-blueprint-bar" aria-label="Locked playstyle formula">
        <span>Fixed Playstyle: Excellent All-Range Cycle</span>
        <span>{EXCELLENT_MIN_AVG_ELIXIR.toFixed(2)}–{EXCELLENT_MAX_AVG_ELIXIR.toFixed(2)} Elixir</span>
        <span>{EXCELLENT_MIN_CYCLE}–{EXCELLENT_MAX_CYCLE} Cycle</span>
        <span>Air Splash + Normal</span>
        <span>Ground Splash + Normal</span>
        <span>Levels + HP + Hit Speed + Abilities</span>
      </div>

      <div className="ri-lab-controls ri-exc-controls">
        <div className="ri-field">
          <span>Minimum card level</span>
          <GraphicalSelect
            compact
            ariaLabel="Excellent deck minimum card level"
            value={minLevel}
            options={minLevelSelectOptions(cards)}
            onChange={(value) => {
              setMinLevel(value);
              setResult(null);
            }}
          />
        </div>
        <button type="button" className="ri-button" onClick={handleBuild}>
          <Zap size={15} aria-hidden="true" /> Build Excellent Decks
        </button>
      </div>

      <DeckGeneratorPreferences
        cards={cards}
        includeIds={includeIds}
        excludeIds={excludeIds}
        onInclude={(id) => {
          if (!includeIds.includes(id) && includeIds.length < 8) {
            setIncludeIds((v) => [...v, id]);
            setExcludeIds((v) => v.filter((x) => x !== id));
            setResult(null);
          }
        }}
        onExclude={(id) => {
          if (!excludeIds.includes(id)) {
            setExcludeIds((v) => [...v, id]);
            setIncludeIds((v) => v.filter((x) => x !== id));
            setResult(null);
          }
        }}
        onRemoveInclude={(id) => {
          setIncludeIds((v) => v.filter((x) => x !== id));
          setResult(null);
        }}
        onRemoveExclude={(id) => {
          setExcludeIds((v) => v.filter((x) => x !== id));
          setResult(null);
        }}
      />

      {result && (
        <div className="ri-generated">
          {result.issues.map((issue, idx) => (
            <div className="ri-alert" key={idx}>
              {issue}
            </div>
          ))}
          <p className="ri-muted ri-tiny">
            {result.eligibleCount} eligible owned cards &middot; {result.evaluatedDeckCount} deck combinations
            searched &middot; Top {result.candidates.length} Excellent builds
          </p>

          {result.candidates.map((cand) => {
            const isSelected = key(cand.cards) === key(currentDeck);
            const hasEvoChamp = cand.cards.some((c) => c.specialSlot === "Evolved Champion");
            return (
              <article
                className={"ri-candidate ri-exc-candidate" + (isSelected ? " is-selected" : "")}
                key={key(cand.cards)}
              >
                <div className="ri-row ri-space ri-candidate-heading">
                  <div className="ri-candidate-title">
                    <div className="ri-exc-title-row">
                      <strong>
                        Excellent Deck #{cand.rank} &middot; {cand.score.toFixed(1)}/100
                        {cand.coreMatch ? ` · ${cand.coreMatch.archetype}` : ""}
                      </strong>
                      <span
                        className="ri-exc-win-pill"
                        title="Estimated win likelihood from your card levels, combat HP/speed/damage, abilities, combos, and full coverage"
                      >
                        Est. Win {cand.winProbability.toFixed(1)}%
                      </span>
                    </div>
                    <small>
                      {cand.avgElixir.toFixed(2)} avg elixir ({cand.avgElixir >= EXCELLENT_MIN_AVG_ELIXIR - 1e-6 && cand.avgElixir <= EXCELLENT_MAX_AVG_ELIXIR + 1e-6 ? "In 3.00–3.40 target" : "Closest"}) &middot;{" "}
                      {cand.fourCardCycle} cycle ({cand.fourCardCycle >= EXCELLENT_MIN_CYCLE && cand.fourCardCycle <= EXCELLENT_MAX_CYCLE ? "In 10–11 target" : "Adjusted"}) &middot;{" "}
                      {cand.combos.comboScore.toFixed(0)}/100 combos
                      {cand.hasChampionCycle ? " · Champion 3-card cycle" : ""}
                    </small>
                    <div className="ri-exc-combat-row" aria-label="Deck combat and level profile">
                      <span>Avg Lv {cand.combatSummary.avgLevel} (min Lv {cand.combatSummary.minCardLevel})</span>
                      {cand.combatSummary.totalHitpoints > 0 && (
                        <span>Total HP {cand.combatSummary.totalHitpoints.toLocaleString("en-US")}</span>
                      )}
                      {cand.combatSummary.avgHitSpeedSeconds != null && (
                        <span>Avg Hit {cand.combatSummary.avgHitSpeedSeconds}s</span>
                      )}
                      {cand.combatSummary.avgHitDamage > 0 && (
                        <span>Avg Dmg {cand.combatSummary.avgHitDamage}</span>
                      )}
                      <span>{cand.combatSummary.abilityCount} ability/evo cards</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={"ri-team-select" + (isSelected ? " is-selected" : "")}
                    disabled={isSelected}
                    onClick={() => onChooseDeck(cand.cards)}
                  >
                    {isSelected ? (
                      <>
                        <Check size={16} strokeWidth={2.8} /> Selected deck
                      </>
                    ) : (
                      <>
                        Use this deck <ChevronRight size={17} />
                      </>
                    )}
                  </button>
                </div>

                <div className="ri-deck-grid">
                  {cand.cards.map((card, slotIdx) => {
                    const slotInfo = resolveDeckSlot(card, slotIdx, hasEvoChamp);
                    const art = activeCardArt(card);
                    return (
                      <div
                        className={"ri-deck-tile" + deckSlotStateClasses(slotInfo)}
                        title={slotInfo.tooltip || undefined}
                        key={card.id}
                      >
                        <DeckTileHead slotInfo={slotInfo} levelLabel={"Lv " + (card.level ?? "?")} />
                        <div className="ri-art">
                          {art && <img src={art} alt="" loading="lazy" />}
                          {!card.tower && (
                            <span className="ri-cost">
                              <ElixirIcon cost={card.elixir} size={24} decorative />
                            </span>
                          )}
                        </div>
                        <strong>{card.name}</strong>
                        <small>{slotInfo.subLabel}</small>
                      </div>
                    );
                  })}
                </div>

                <div className="ri-exc-pillars" aria-label="Coverage and tempo pillars">
                  {cand.pillars.map((pillar) => (
                    <div
                      key={pillar.key}
                      className={"ri-exc-pillar " + (pillar.met ? "is-met" : "is-warn")}
                    >
                      <div className="ri-exc-pillar-head">
                        <span>
                          {pillar.met ? (
                            <CheckCircle2 size={13} aria-hidden="true" />
                          ) : (
                            <ShieldAlert size={13} aria-hidden="true" />
                          )}{" "}
                          {pillar.label}
                        </span>
                        <b>{pillar.score.toFixed(0)}</b>
                      </div>
                      <small>{pillar.detail}</small>
                    </div>
                  ))}
                </div>

                <DeckCombosStrip summary={cand.combos} />

                <div className="ri-revamp-two-col">
                  <div className="ri-fav-box">
                    <h4>Matchup Defense Answers</h4>
                    <ul>
                      {cand.matchupChecklist.map((row) => (
                        <li key={row.threat}>
                          <strong>{row.threat}:</strong> {row.answer}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="ri-fav-box">
                    <h4>Why This Wins</h4>
                    <ul>
                      {cand.strengths.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    {cand.cautions.length > 0 && (
                      <p className="ri-tiny ri-muted">{cand.cautions[0]}</p>
                    )}
                  </div>
                </div>

                {cand.playbook && (
                  <details className="ri-disclosure">
                    <summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true" /> How to play &amp; win matchups</summary>
                    <DeckPlaybookPanel guide={cand.playbook} />
                  </details>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
