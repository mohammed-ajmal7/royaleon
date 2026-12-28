"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Check, ChevronRight, Flame, RotateCcw, Sparkles, Swords, X } from "lucide-react";
import type { Battle, Card } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { defaults, key } from "../lib/engine";
import type { StrategyFocus } from "../lib/deckStrategy";
import {
  applySlotReplacementToCandidate,
  generateSelfMadeDecks,
  getExactSlotReplacements,
  type ExactSlotReplacement,
  type SelfMadeCandidate,
  type SelfMadeResult,
} from "../lib/selfMadeDeckLab";
import { DeckCandidateAnalysis } from "./DeckCandidateAnalysis";
import { DeckCombosStrip } from "./DeckCombosStrip";
import { DeckGeneratorPreferences } from "./DeckGeneratorPreferences";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import { ElixirIcon } from "./ElixirIcon";
import {
  GraphicalSelect,
  maxElixirSelectOptions,
  minLevelSelectOptions,
  playstyleSelectOptions,
} from "./GraphicalSelect";

type MechanicsStatus = "idle" | "loading" | "ready" | "unavailable";

type Props = {
  cards: Card[];
  currentDeck: Card[];
  cap: number;
  playerTag: string;
  mechanics: MechanicsCatalog | null;
  mechanicsStatus: MechanicsStatus;
  battles: Battle[];
  onChooseDeck: (cards: Card[]) => void;
};

type ReplacingTarget = {
  candidateIndex: number;
  cardId: number;
};

/**
 * Collection Deck Builder with per-card Exact Top-5 Replacement picker.
 * Pressing Replace on any single card reveals only that card's 5 exact
 * role-matching, legality-verified owned replacements.
 */
export function CollectionDeckBuilderPanel({
  cards,
  currentDeck,
  cap,
  playerTag,
  mechanics,
  mechanicsStatus,
  battles,
  onChooseDeck,
}: Props) {
  const [focus, setFocus] = useState<StrategyFocus>("balanced");
  const [maxElixir, setMaxElixir] = useState(5);
  const [minLevel, setMinLevel] = useState(1);
  const [includeIds, setIncludeIds] = useState<number[]>([]);
  const [excludeIds, setExcludeIds] = useState<number[]>([]);
  const [result, setResult] = useState<SelfMadeResult | null>(null);
  const [baselineCandidates, setBaselineCandidates] = useState<SelfMadeCandidate[] | null>(null);
  const [replacing, setReplacing] = useState<ReplacingTarget | null>(null);

  useEffect(() => {
    setIncludeIds([]);
    setExcludeIds([]);
    setResult(null);
    setBaselineCandidates(null);
    setReplacing(null);
  }, [playerTag]);

  const constraints = useMemo(
    () => ({
      ...defaults,
      maxElixir,
      minLevel,
      include: includeIds,
      exclude: excludeIds,
      cap,
    }),
    [maxElixir, minLevel, includeIds, excludeIds, cap],
  );

  function resetGenerated() {
    setResult(null);
    setBaselineCandidates(null);
    setReplacing(null);
  }

  function handleGenerate() {
    const res = generateSelfMadeDecks(cards, constraints, mechanics, focus, battles);
    setResult(res);
    setBaselineCandidates(res.candidates);
    setReplacing(null);
    if (res.candidates[0]) onChooseDeck(res.candidates[0].cards);
  }

  const activeReplacementOptions: ExactSlotReplacement[] = useMemo(() => {
    if (!result || !replacing) return [];
    const cand = result.candidates[replacing.candidateIndex];
    if (!cand) return [];
    return getExactSlotReplacements(
      cand,
      replacing.cardId,
      cards,
      constraints,
      mechanics,
      focus,
      battles,
      5,
    );
  }, [result, replacing, cards, constraints, mechanics, focus, battles]);

  function handleApplyReplacement(candidateIndex: number, targetCardId: number, rep: ExactSlotReplacement) {
    if (!result) return;
    const prevCand = result.candidates[candidateIndex];
    if (!prevCand) return;

    const wasSelected = key(prevCand.cards) === key(currentDeck);
    const nextIncludeIds = includeIds.filter((id) => id !== targetCardId);
    const localConstraints = { ...constraints, include: nextIncludeIds };

    const updated = applySlotReplacementToCandidate(
      prevCand,
      targetCardId,
      rep.candidate.card.id,
      cards,
      localConstraints,
      mechanics,
      focus,
      battles,
    );
    if (!updated) return;

    if (nextIncludeIds.length !== includeIds.length) {
      setIncludeIds(nextIncludeIds);
    }
    setResult({
      ...result,
      candidates: result.candidates.map((c, idx) => (idx === candidateIndex ? updated : c)),
    });
    setReplacing(null);
    if (wasSelected) {
      onChooseDeck(updated.cards);
    }
  }

  function handleResetCandidate(candidateIndex: number) {
    if (!result || !baselineCandidates?.[candidateIndex]) return;
    const prevCand = result.candidates[candidateIndex];
    const baseCand = baselineCandidates[candidateIndex];
    const wasSelected = prevCand && key(prevCand.cards) === key(currentDeck);
    setResult({
      ...result,
      candidates: result.candidates.map((c, idx) => (idx === candidateIndex ? baseCand : c)),
    });
    setReplacing(null);
    if (wasSelected) {
      onChooseDeck(baseCand.cards);
    }
  }

  return (
    <section className="ri-panel">
      <div className="ri-section-title">
        <div>
          <h2>Collection deck builder</h2>
          <p>
            Build the top 10 deck combinations from your collection using Card Level, Hit Damage, Hit
            Speed, Hitpoints, and Ground / Air targeting — with top 5 exact replacements per card.
          </p>
        </div>
      </div>

      <div className="ri-generator-form">
        <p className="ri-generator-hint">Ranks eligible owned cards by stats, roles, and playstyle.</p>
        <div className="ri-generator-controls">
          <div className="ri-field ri-generator-control">
            <span>
              <Swords size={15} aria-hidden="true" /> Playstyle
            </span>
            <GraphicalSelect
              compact
              ariaLabel="Collection deck playstyle"
              value={focus}
              options={playstyleSelectOptions()}
              onChange={(v) => {
                setFocus(v);
                resetGenerated();
              }}
            />
          </div>
          <div className="ri-field ri-field-small ri-generator-control">
            <span>
              <Flame size={15} aria-hidden="true" /> Max elixir
            </span>
            <GraphicalSelect
              compact
              ariaLabel="Collection max elixir"
              value={maxElixir}
              options={maxElixirSelectOptions()}
              onChange={(v) => {
                setMaxElixir(v);
                resetGenerated();
              }}
            />
          </div>
          <div className="ri-field ri-field-small ri-generator-control">
            <span>Minimum card level</span>
            <GraphicalSelect
              compact
              ariaLabel="Collection minimum card level"
              value={minLevel}
              options={minLevelSelectOptions(cards)}
              onChange={(v) => {
                setMinLevel(v);
                resetGenerated();
              }}
            />
          </div>
          <button
            type="button"
            className="ri-button ri-generator-submit"
            disabled={mechanicsStatus === "loading" || mechanicsStatus === "idle"}
            onClick={handleGenerate}
          >
            {mechanicsStatus === "loading" || mechanicsStatus === "idle"
              ? "Loading card stats…"
              : "Generate best deck"}
          </button>
        </div>
      </div>

      <DeckGeneratorPreferences
        cards={cards}
        includeIds={includeIds}
        excludeIds={excludeIds}
        onInclude={(id) => {
          if (!includeIds.includes(id) && includeIds.length < 8) {
            setIncludeIds((v) => [...v, id]);
            setExcludeIds((v) => v.filter((x) => x !== id));
            resetGenerated();
          }
        }}
        onExclude={(id) => {
          if (!excludeIds.includes(id)) {
            setExcludeIds((v) => [...v, id]);
            setIncludeIds((v) => v.filter((x) => x !== id));
            resetGenerated();
          }
        }}
        onRemoveInclude={(id) => {
          setIncludeIds((v) => v.filter((x) => x !== id));
          resetGenerated();
        }}
        onRemoveExclude={(id) => {
          setExcludeIds((v) => v.filter((x) => x !== id));
          resetGenerated();
        }}
      />

      {mechanicsStatus === "unavailable" && (
        <p className="ri-alert">
          The external combat reference is unavailable. Only your owned level, costs and classified
          roles can be compared.
        </p>
      )}

      <details className="ri-disclosure">
        <summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true" /> How recommendations work</summary>
        <p>
          Ranks eligible owned cards at current/boosted levels using Hitpoints, Hit Damage, Hit
          Speed (faster attacks score higher), Ground/Air/Both targeting, range, splash, roles,
          and elixir efficiency (no DPS). Searches up to 10 diverse top combinations, and pressing
          Replace on any card shows only its top 5 exact substitutes.
        </p>
        {mechanics && (
          <p className="ri-muted ri-tiny">
            Combat source: {mechanics.source} · {mechanics.sourceUpdatedAt ?? mechanics.fetchedAt}
          </p>
        )}
      </details>

      {result && (
        <div className="ri-generated">
          {result.issues.map((s, i) => (
            <div className="ri-alert" key={i}>
              {s}
            </div>
          ))}
          <p className="ri-muted ri-tiny">
            {result.eligibleCardCount} eligible cards · {result.candidates.length} teams · Tap
            Replace on any card for its top 5 exact substitutes
          </p>

          {result.candidates.map((cand, i) => {
            const isSelected = key(cand.cards) === key(currentDeck);
            const hasEvoChamp = cand.cards.some((c) => c.specialSlot === "Evolved Champion");
            const isEdited = Boolean(
              baselineCandidates?.[i] && key(baselineCandidates[i].cards) !== key(cand.cards),
            );
            const activeCardInThisTeam =
              replacing?.candidateIndex === i
                ? cand.cards.find((c) => c.id === replacing.cardId) ?? null
                : null;
            const activeSlotInThisTeam = activeCardInThisTeam
              ? cand.slots.find((s) => s.chosen.card.id === activeCardInThisTeam.id) ?? null
              : null;

            return (
              <div className={"ri-candidate" + (isSelected ? " is-selected" : "")} key={i}>
                <div className="ri-row ri-space ri-candidate-heading">
                  <div className="ri-candidate-title">
                    <strong>
                      Team {i + 1} · {cand.score.toFixed(1)}/100 suitability
                      {isEdited ? " · Customized" : ""}
                    </strong>
                    <small>
                      {cand.playstyle.archetype} · {cand.combos.comboScore.toFixed(0)}/100 combo teamwork ·{" "}
                      {cand.playstyle.score.toFixed(1)}/100 playstyle fit
                      {cand.evaluation.avg != null ? ` · ${cand.evaluation.avg.toFixed(2)} elixir` : ""}
                    </small>
                  </div>
                  <div className="ri-col-actions">
                    {isEdited && (
                      <button
                        type="button"
                        className="ri-button-secondary ri-col-reset-btn"
                        onClick={() => handleResetCandidate(i)}
                      >
                        <RotateCcw size={13} aria-hidden="true" /> Reset
                      </button>
                    )}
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
                          Choose this deck <ChevronRight size={17} />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="ri-deck-grid ri-col-deck-grid">
                  {cand.cards.map((card, slotIdx) => {
                    const slotInfo = resolveDeckSlot(card, slotIdx, hasEvoChamp);
                    const art = activeCardArt(card);
                    const slotMeta = cand.slots.find((s) => s.chosen.card.id === card.id);
                    const isReplacingThis =
                      replacing?.candidateIndex === i && replacing?.cardId === card.id;

                    return (
                      <div
                        className={
                          "ri-deck-tile ri-col-tile" +
                          deckSlotStateClasses(slotInfo) +
                          (isReplacingThis ? " is-replacing" : "")
                        }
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
                        <small>{slotMeta?.label ?? slotInfo.subLabel}</small>
                        <button
                          type="button"
                          className={"ri-tile-replace-btn" + (isReplacingThis ? " is-active" : "")}
                          aria-pressed={isReplacingThis}
                          aria-label={`Replace ${card.name}`}
                          onClick={() =>
                            setReplacing(
                              isReplacingThis ? null : { candidateIndex: i, cardId: card.id },
                            )
                          }
                        >
                          <ArrowLeftRight size={12} aria-hidden="true" />
                          <span>{isReplacingThis ? "Replacing" : "Replace"}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>

                <DeckCombosStrip summary={cand.combos} />

                {activeCardInThisTeam && (
                  <section
                    className="ri-replace-drawer"
                    aria-label={`Exact replacements for ${activeCardInThisTeam.name}`}
                  >
                    <header className="ri-replace-drawer-head">
                      <div>
                        <strong>
                          <ArrowLeftRight size={14} aria-hidden="true" /> Exact replacements for{" "}
                          {activeCardInThisTeam.name}
                        </strong>
                        <small>
                          Role: {activeSlotInThisTeam?.label ?? "Deck slot"} · Top{" "}
                          {activeReplacementOptions.length}/5 verified substitutes
                        </small>
                      </div>
                      <button
                        type="button"
                        className="ri-replace-close-btn"
                        aria-label={`Close replacements for ${activeCardInThisTeam.name}`}
                        onClick={() => setReplacing(null)}
                      >
                        <X size={14} aria-hidden="true" /> Close
                      </button>
                    </header>

                    {activeReplacementOptions.length > 0 ? (
                      <div className="ri-replace-grid">
                        {activeReplacementOptions.map((rep) => {
                          const repCard = rep.candidate.card;
                          const repArt = activeCardArt(repCard);
                          const deltaPositive = rep.scoreDelta >= 0;
                          return (
                            <button
                              type="button"
                              key={repCard.id}
                              className="ri-replace-option"
                              onClick={() => handleApplyReplacement(i, activeCardInThisTeam.id, rep)}
                            >
                              <div className="ri-replace-option-top">
                                <span className="ri-replace-rank">#{rep.rank}</span>
                                <span
                                  className={`ri-replace-delta ${deltaPositive ? "is-pos" : "is-neg"}`}
                                >
                                  {rep.scoreDelta >= 0 ? "+" : ""}
                                  {rep.scoreDelta.toFixed(1)} pts
                                </span>
                              </div>
                              <div className="ri-replace-option-media">
                                <div className="ri-replace-art">
                                  {repArt && <img src={repArt} alt="" loading="lazy" />}
                                  <span className="ri-cost">
                                    <ElixirIcon cost={repCard.elixir} size={22} decorative />
                                  </span>
                                </div>
                                <div className="ri-replace-meta">
                                  <strong>{repCard.name}</strong>
                                  <span>
                                    Lv {repCard.level ?? "?"}
                                    {repCard.evo ? " · Evo" : ""}
                                    {repCard.hero ? " · Hero" : ""}
                                    {rep.exactRoleMatch ? "" : " · Flexible"}
                                  </span>
                                  <small>
                                    {rep.newDeckScore.toFixed(1)}/100 deck
                                    {rep.newAvgElixir != null
                                      ? ` · ${rep.newAvgElixir.toFixed(2)} elixir`
                                      : ""}
                                  </small>
                                </div>
                              </div>
                              <div className="ri-replace-combat-pills">
                                {rep.candidate.damage != null && (
                                  <span>Dmg {Math.round(rep.candidate.damage)}</span>
                                )}
                                {rep.candidate.hitSpeed != null && (
                                  <span>Hit {rep.candidate.hitSpeed}s</span>
                                )}
                                {rep.candidate.hp != null && (
                                  <span>HP {Math.round(rep.candidate.hp).toLocaleString("en-US")}</span>
                                )}
                                {rep.candidate.target !== "Unknown" && (
                                  <span>{rep.candidate.target}</span>
                                )}
                                {rep.comboPartners.length > 0 && (
                                  <span className="ri-replace-combo-tag">
                                    Combo: {rep.comboPartners.slice(0, 2).join(" + ")}
                                  </span>
                                )}
                              </div>
                              <p className="ri-replace-reason">{rep.reason}</p>
                              <span className="ri-replace-cta">
                                <Sparkles size={12} aria-hidden="true" /> Use replacement
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="ri-replace-empty">
                        No other owned {activeSlotInThisTeam?.label ?? "card"} meets your current
                        max elixir ({maxElixir}), minimum level (Lv {minLevel}), or exclusion
                        filters.
                      </p>
                    )}
                  </section>
                )}

                <DeckCandidateAnalysis candidate={cand} focus={focus} mechanics={mechanics} />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
