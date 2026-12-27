"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Droplet,
  Repeat2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from "lucide-react";
import type { Battle, Card } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { key } from "../lib/engine";
import type { ThreatId } from "../lib/deckStrategy";
import {
  buildCoverageDecksAsync,
  COVERAGE_FACTORS,
  COVERAGE_PRESETS,
  type CoverageBuildResult,
  type CoveragePresetId,
  type CoverageSearchProgress,
  type FactorWeightLevel,
  type FactorWeights,
} from "../lib/coverageDeckBuilder";
import {
  fetchSharedFormUsage,
  getCachedFormUsage,
  subscribeFormUsage,
  type FormUsageStats,
} from "../lib/formUsageClient";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import { ElixirIcon } from "./ElixirIcon";
import {
  CardPreferenceChips,
  GraphicalCardSelect,
  GraphicalSelect,
  maxCycleSelectOptions,
  maxElixirSelectOptions,
  minLevelSelectOptions,
  type GraphicalSelectOption,
} from "./GraphicalSelect";

const WEIGHT_LABEL: Record<FactorWeightLevel, string> = {
  1: "Low",
  2: "High",
  3: "Max",
};

const WEIGHT_NEXT: Record<FactorWeightLevel, FactorWeightLevel> = {
  1: 2,
  2: 3,
  3: 1,
};

/**
 * 6-Factor Coverage Deck Builder: choose all options (6 matchup weights, max average elixir,
 * max 4-card cycle, min level, locks/exclusions) and press Generate to run the exhaustive
 * multi-stage 2-opt fortress search across your entire owned collection.
 */
export function CoverageDeckBuilderPanel({
  ownedCards,
  currentDeck,
  playerCap,
  playerTag,
  mechanics,
  battles = [],
  onUseDeck,
}: {
  ownedCards: Card[];
  currentDeck: Card[];
  playerCap: number;
  playerTag?: string;
  mechanics: MechanicsCatalog | null;
  battles?: Battle[];
  onUseDeck: (cards: Card[]) => void;
}) {
  const [presetId, setPresetId] = useState<CoveragePresetId>("all-strong");
  const [weights, setWeights] = useState<FactorWeights>({
    ...COVERAGE_PRESETS[0].weights,
  });
  const [maxElixir, setMaxElixir] = useState<number>(4.2);
  const [maxCycle, setMaxCycle] = useState<number>(11);
  const [minLevel, setMinLevel] = useState<number>(1);
  const [includeIds, setIncludeIds] = useState<number[]>([]);
  const [excludeIds, setExcludeIds] = useState<number[]>([]);
  const [formUsage, setFormUsage] = useState<FormUsageStats | null>(() => getCachedFormUsage());

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CoverageSearchProgress | null>(null);
  const [result, setResult] = useState<CoverageBuildResult | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    runIdRef.current += 1;
    setBusy(false);
    setProgress(null);
    setResult(null);
    setDirty(false);
    setError("");
    setIncludeIds([]);
    setExcludeIds([]);
  }, [playerTag]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeFormUsage(setFormUsage);
    if (!getCachedFormUsage()) {
      void fetchSharedFormUsage({ fresh: false }).then((u) => {
        if (u) setFormUsage(u);
      });
    }
    return unsubscribe;
  }, []);

  const preferenceCards = useMemo(
    () => ownedCards.filter((c) => c.owned && !c.tower),
    [ownedCards],
  );

  const eligibleCount = useMemo(
    () =>
      preferenceCards.filter(
        (c) =>
          c.level != null &&
          c.level >= minLevel &&
          c.elixir != null &&
          !excludeIds.includes(c.id),
      ).length,
    [preferenceCards, minLevel, excludeIds],
  );

  const presetOptions = useMemo<GraphicalSelectOption<CoveragePresetId>[]>(
    () =>
      COVERAGE_PRESETS.map((p) => ({
        value: p.id,
        label: p.label,
        subtitle: p.description,
        icon: <ShieldCheck size={14} />,
      })),
    [],
  );

  function markEdited() {
    if (result) setDirty(true);
    setError("");
  }

  function selectPreset(nextId: CoveragePresetId) {
    setPresetId(nextId);
    const preset = COVERAGE_PRESETS.find((p) => p.id === nextId);
    if (preset) setWeights({ ...preset.weights });
    markEdited();
  }

  function cycleWeight(id: ThreatId) {
    setWeights((prev) => ({
      ...prev,
      [id]: WEIGHT_NEXT[prev[id]],
    }));
    markEdited();
  }

  function cancelSearch() {
    runIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setProgress(null);
  }

  async function runDeepSearch() {
    cancelSearch();
    const runId = ++runIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError("");
    setDirty(false);
    setProgress({
      stage: 1,
      stageLabel: "Starting exhaustive 6-factor scan…",
      percent: 4,
      evaluatedCount: 0,
      bestStrongCount: 0,
      bestScore: 0,
    });

    try {
      const built = await buildCoverageDecksAsync(ownedCards, {
        factorWeights: weights,
        maxElixir,
        maxCycle,
        minLevel,
        includeIds,
        excludeIds,
        cap: playerCap,
        mechanics,
        battles,
        formUsage,
        currentDeck,
        signal: controller.signal,
        onProgress: (p) => {
          if (runId === runIdRef.current && !controller.signal.aborted) {
            setProgress(p);
          }
        },
      });
      if (runId !== runIdRef.current || controller.signal.aborted) return;
      setResult(built);
    } catch (e) {
      if (runId === runIdRef.current && (!e || (e as Error).name !== "AbortError")) {
        setError(e instanceof Error ? e.message : "Deck generation stopped unexpectedly.");
      }
    } finally {
      if (runId === runIdRef.current) {
        setBusy(false);
        abortRef.current = null;
      }
    }
  }

  return (
    <div className="ri-stack ri-cov-panel">
      <div className="ri-section-title">
        <div>
          <h3>
            <ShieldCheck size={18} aria-hidden="true" /> 6-Factor Coverage Deck Builder
          </h3>
          <p>
            Configure your 6 defense &amp; pressure priorities, max average elixir, and max 4-card cycle,
            then press <strong>Generate best 6-factor deck</strong> to search your entire collection.
          </p>
        </div>
        <span className="ri-count-pill">{eligibleCount} eligible</span>
      </div>

      <div className="ri-cov-weights-box" aria-label="6 matchup factor priorities">
        <div className="ri-cov-weights-head">
          <span>
            <SlidersHorizontal size={13} aria-hidden="true" /> Configure 6-Factor Optimization Priorities
          </span>
          <small className="ri-muted">
            Tap any factor to cycle Low / High / Max · 2-card swap escape runs on Generate
          </small>
        </div>
        <div className="ri-cov-weights-grid">
          {COVERAGE_FACTORS.map((factor) => {
            const level = weights[factor.id];
            return (
              <button
                key={factor.id}
                type="button"
                disabled={busy}
                className={`ri-cov-weight-btn is-w-${level}`}
                aria-pressed={level === 3}
                onClick={() => cycleWeight(factor.id)}
              >
                <span className="ri-cov-weight-name">{factor.label}</span>
                <span className={`ri-cov-weight-pill is-w-${level}`}>{WEIGHT_LABEL[level]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="ri-generator-controls ri-lab-global-controls ri-cov-controls">
        <div className="ri-field ri-field-small">
          <span>Factor goal preset</span>
          <GraphicalSelect
            compact
            ariaLabel="Coverage factor preset"
            value={presetId}
            options={presetOptions}
            disabled={busy}
            onChange={selectPreset}
          />
        </div>
        <div className="ri-field ri-field-small">
          <span>Max average elixir</span>
          <GraphicalSelect
            compact
            ariaLabel="Coverage builder max elixir"
            value={maxElixir}
            options={maxElixirSelectOptions()}
            disabled={busy}
            onChange={(val) => {
              setMaxElixir(val);
              markEdited();
            }}
          />
        </div>
        <div className="ri-field ri-field-small">
          <span>Max 4-card cycle</span>
          <GraphicalSelect
            compact
            ariaLabel="Coverage builder max 4-card cycle"
            value={maxCycle}
            options={maxCycleSelectOptions()}
            disabled={busy}
            onChange={(val) => {
              setMaxCycle(val);
              markEdited();
            }}
          />
        </div>
        <div className="ri-field ri-field-small">
          <span>Minimum card level</span>
          <GraphicalSelect
            compact
            ariaLabel="Coverage builder min level"
            value={minLevel}
            options={minLevelSelectOptions(preferenceCards)}
            disabled={busy}
            onChange={(val) => {
              setMinLevel(val);
              markEdited();
            }}
          />
        </div>
        <div className="ri-field ri-field-small">
          <span>Must include</span>
          <GraphicalCardSelect
            compact
            ariaLabel="Coverage builder must include card"
            tone="include"
            placeholder="Any owned card"
            placeholderSubtitle="Tap to lock card"
            cards={preferenceCards.filter(
              (c) => !includeIds.includes(c.id) && !excludeIds.includes(c.id),
            )}
            disabled={busy || includeIds.length >= 8}
            onSelect={(card) => {
              if (!includeIds.includes(card.id) && includeIds.length < 8) {
                setIncludeIds((v) => [...v, card.id]);
                setExcludeIds((v) => v.filter((x) => x !== card.id));
                markEdited();
              }
            }}
          />
        </div>
        <div className="ri-field ri-field-small">
          <span>Avoid</span>
          <GraphicalCardSelect
            compact
            ariaLabel="Coverage builder avoid card"
            tone="avoid"
            placeholder="No exclusions"
            placeholderSubtitle="Tap to exclude card"
            cards={preferenceCards.filter(
              (c) => !excludeIds.includes(c.id) && !includeIds.includes(c.id),
            )}
            disabled={busy}
            onSelect={(card) => {
              if (!excludeIds.includes(card.id)) {
                setExcludeIds((v) => [...v, card.id]);
                setIncludeIds((v) => v.filter((x) => x !== card.id));
                markEdited();
              }
            }}
          />
        </div>

        <div className="ri-cov-action-bar">
          <button
            type="button"
            className="ri-button ri-cov-generate-btn"
            disabled={busy || eligibleCount < 8}
            onClick={() => void runDeepSearch()}
          >
            <Zap size={15} aria-hidden="true" />
            <span>
              {busy
                ? "Running deep 6-factor search…"
                : result
                  ? "Re-generate best 6-factor deck"
                  : "Generate best 6-factor deck"}
            </span>
          </button>
          {busy && (
            <button type="button" className="ri-button-secondary" onClick={cancelSearch}>
              Cancel
            </button>
          )}
          {dirty && !busy && (
            <span className="ri-cov-dirty-note">
              Settings changed — click Generate to run a fresh collection scan.
            </span>
          )}
        </div>
      </div>

      <CardPreferenceChips
        cards={preferenceCards}
        includeIds={includeIds}
        excludeIds={excludeIds}
        ariaLabel="6-Factor deck preferences"
        onRemoveInclude={(id) => {
          setIncludeIds((v) => v.filter((x) => x !== id));
          markEdited();
        }}
        onRemoveExclude={(id) => {
          setExcludeIds((v) => v.filter((x) => x !== id));
          markEdited();
        }}
      />

      {(busy || (progress && result)) && progress && (
        <section className="ri-cov-progress" aria-live="polite" aria-label="6-Factor search progress">
          <div className="ri-cov-progress-head">
            <div className="ri-cov-progress-stage">
              <span className="ri-cov-stage-pill">Stage {progress.stage}/4</span>
              <strong>{progress.stageLabel}</strong>
            </div>
            <div className="ri-cov-progress-stats">
              <span>{progress.evaluatedCount.toLocaleString("en-US")} combinations</span>
              {progress.bestStrongCount > 0 && (
                <span className="ri-cov-best-tag">{progress.bestStrongCount}/6 STRONG found</span>
              )}
            </div>
          </div>
          <div className="ri-cov-progress-track" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.max(4, progress.percent))}%` }} />
          </div>
        </section>
      )}

      {!busy && !result && !error && (
        <div className="ri-cov-idle-callout">
          <Shield size={17} aria-hidden="true" />
          <div>
            <strong>Ready to scan your collection</strong>
            <p>
              Set your 6 factor weights, max average elixir (<strong>{maxElixir}</strong>), and max
              4-card cycle (<strong>{maxCycle >= 90 ? "Any" : maxCycle}</strong>), then press{" "}
              <strong>Generate best 6-factor deck</strong> for a deep multi-pass + 2-card swap search.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="ri-alert" role="alert">
          {error}
        </div>
      )}

      {result?.issues.map((msg, i) => (
        <div className="ri-alert" key={i} role="status">
          {msg}
        </div>
      ))}

      {result && result.candidates.length > 0 && (
        <div className="ri-stack">
          {result.candidates.map((cand, idx) => {
            const isSelected = key(cand.cards) === key(currentDeck);
            const hasEvoChamp = cand.cards.some((c) => c.specialSlot === "Evolved Champion");
            return (
              <article
                className={"ri-candidate ri-cov-candidate" + (isSelected ? " is-selected" : "")}
                key={key(cand.cards)}
              >
                <div className="ri-row ri-space ri-candidate-heading">
                  <div className="ri-candidate-title">
                    <div className="ri-cov-title-row">
                      <strong>
                        {idx === 0 ? "Apex Deck #1" : `Option ${idx + 1}`} ·{" "}
                        {cand.overallScore.toFixed(1)}/100
                      </strong>
                      <span
                        className={`ri-cov-strong-pill ${cand.weakCount === 0 ? "is-perfect" : "is-warn"}`}
                      >
                        {cand.strongCount}/6 STRONG
                        {cand.weakCount > 0 ? ` · ${cand.weakCount} WEAK` : " · 0 WEAK"}
                      </span>
                    </div>
                    <small className="ri-cov-meta-line">
                      {cand.archetypeLabel && (
                        <span className="ri-cov-arch-tag">{cand.archetypeLabel}</span>
                      )}
                      <span className="ri-inline-metric">
                        <Droplet size={11} aria-hidden="true" />
                        {cand.avgElixir != null ? `${cand.avgElixir.toFixed(2)} avg elixir` : "—"}
                      </span>
                      {cand.fourCardCycle != null && (
                        <span className="ri-inline-metric">
                          <Repeat2 size={11} aria-hidden="true" />
                          {cand.fourCardCycle}-elixir cycle
                        </span>
                      )}
                      {cand.avgLevel != null && <span>Avg Lv {cand.avgLevel.toFixed(1)}</span>}
                      <span>Min factor: {cand.lowestFactorScore.toFixed(0)}/100</span>
                    </small>
                  </div>
                  <button
                    type="button"
                    className={"ri-team-select" + (isSelected ? " is-selected" : "")}
                    aria-pressed={isSelected}
                    disabled={isSelected}
                    onClick={() => onUseDeck(cand.cards)}
                  >
                    {isSelected ? (
                      <>
                        <Check size={16} strokeWidth={2.8} /> Selected deck
                      </>
                    ) : (
                      <>
                        <Sparkles size={15} aria-hidden="true" /> Use this deck
                      </>
                    )}
                  </button>
                </div>

                {cand.resilienceTags.length > 0 && (
                  <div className="ri-cov-resilience-row">
                    {cand.resilienceTags.map((tag) => (
                      <span className="ri-cov-resilience-chip" key={tag}>
                        <ShieldCheck size={11} aria-hidden="true" />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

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

                <div className="ri-cov-factor-grid" aria-label="6 matchup factor breakdown">
                  {cand.scenarios.map((scenario) => (
                    <div
                      key={scenario.id}
                      className={`ri-cov-factor-card is-${scenario.status}`}
                    >
                      <div className="ri-cov-factor-head">
                        <strong>{scenario.label}</strong>
                        <span className={`ri-cov-factor-score is-${scenario.status}`}>
                          {scenario.status.toUpperCase()} · {Math.round(scenario.score)}/100
                        </span>
                      </div>
                      <div className="ri-cov-factor-bar" aria-hidden="true">
                        <span
                          className={`is-${scenario.status}`}
                          style={{ width: `${Math.min(100, Math.max(4, scenario.score))}%` }}
                        />
                      </div>
                      <p className="ri-cov-factor-exp">{scenario.explanation}</p>
                      {scenario.caution && (
                        <small className="ri-cov-factor-caution">{scenario.caution}</small>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
