"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Droplet,
  Flame,
  Layers,
  Lightbulb,
  ShieldAlert,
  Swords,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { MechanicsCatalog } from "../lib/mechanics";
import type { Battle, Card } from "../lib/model";
import { analyzeBattleIntelligence, compareBattleTimeDesc } from "../lib/battleIntelligence";
import { formatBattleDate } from "../lib/battlePresentation";
import { GameBattleIcon, GameCrownIcon, GameTrophyIcon } from "./GameIcons";

const WINDOW_OPTIONS = [
  { value: 0, label: "All observed" },
  { value: 25, label: "Last 25" },
  { value: 10, label: "Last 10" },
] as const;

type DeckSortId = "recent" | "most-wins" | "most-losses" | "best-winrate" | "most-played";

const DECK_SORT_OPTIONS: readonly { id: DeckSortId; label: string }[] = [
  { id: "recent", label: "Most recent" },
  { id: "most-wins", label: "Most wins" },
  { id: "most-losses", label: "Most losses" },
  { id: "best-winrate", label: "Best win %" },
  { id: "most-played", label: "Most played" },
];

function sortModeDecks<
  T extends {
    wins: number;
    losses: number;
    battles: number;
    winRate: number | null;
    lastPlayedAt: string;
  },
>(decks: T[], sortId: DeckSortId): T[] {
  if (sortId === "recent") return decks;
  return [...decks].sort((a, b) => {
    if (sortId === "most-wins") {
      return b.wins - a.wins || (b.winRate ?? -1) - (a.winRate ?? -1) || b.battles - a.battles;
    }
    if (sortId === "most-losses") {
      return b.losses - a.losses || (a.winRate ?? 101) - (b.winRate ?? 101) || b.battles - a.battles;
    }
    if (sortId === "best-winrate") {
      return (b.winRate ?? -1) - (a.winRate ?? -1) || b.wins - a.wins || b.battles - a.battles;
    }
    return b.battles - a.battles || b.wins - a.wins || (b.winRate ?? -1) - (a.winRate ?? -1);
  });
}

function calcAvgElixir(cards: Card[]): number | null {
  const costs = cards
    .map((c) => c.elixir)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (!costs.length) return null;
  return costs.reduce((sum, v) => sum + v, 0) / costs.length;
}

function cardKey(c: Card): string {
  return c.id > 0 ? String(c.id) : c.name.toLowerCase();
}

function describeCardDiff(current: Card[], previous?: Card[]): string | null {
  if (!previous?.length) return null;
  const prevKeys = new Map(previous.map((c) => [cardKey(c), c.name]));
  const currKeys = new Map(current.map((c) => [cardKey(c), c.name]));
  const added = [...currKeys.entries()]
    .filter(([k]) => !prevKeys.has(k))
    .map(([, name]) => name);
  const removed = [...prevKeys.entries()]
    .filter(([k]) => !currKeys.has(k))
    .map(([, name]) => name);
  if (added.length === 0 && removed.length === 0) return null;
  if (added.length === 1 && removed.length === 1) {
    return `1-card change: +${added[0]} · -${removed[0]}`;
  }
  if (added.length <= 2 && added.length === removed.length) {
    return `${added.length}-card change: +${added.join(", ")}`;
  }
  return null;
}

/**
 * Compact analytics panel summarizing win/loss rate, streaks, recent trend,
 * crown averages, game-mode splits, and per-mode recent-first battle decks.
 */
export function BattleIntelligencePanel({
  battles,
  playerTag,
  mechanics = null,
  onUseDeck,
}: {
  battles: Battle[];
  playerTag?: string;
  mechanics?: MechanicsCatalog | null;
  onUseDeck?: (cards: Card[]) => void;
}) {
  const [windowLimit, setWindowLimit] = useState<number>(0);
  const [selectedMode, setSelectedMode] = useState<string>("ALL");
  const [deckSort, setDeckSort] = useState<DeckSortId>("recent");

  const sortedBattles = useMemo(
    () => [...battles].sort((a, b) => compareBattleTimeDesc(a.time, b.time)),
    [battles],
  );

  const scopedBattles = useMemo(
    () => (windowLimit > 0 ? sortedBattles.slice(0, windowLimit) : sortedBattles),
    [sortedBattles, windowLimit],
  );

  const report = useMemo(
    () => analyzeBattleIntelligence(scopedBattles, playerTag, { mechanics }),
    [scopedBattles, playerTag, mechanics],
  );

  const activeModeFilter =
    selectedMode === "ALL" || report.decksByMode.some((g) => g.mode === selectedMode)
      ? selectedMode
      : "ALL";

  const visibleModeGroups = useMemo(
    () =>
      activeModeFilter === "ALL"
        ? report.decksByMode
        : report.decksByMode.filter((g) => g.mode === activeModeFilter),
    [report.decksByMode, activeModeFilter],
  );

  if (!battles.length) {
    return (
      <section className="ri-panel ri-bi-panel" aria-label="Personal Battle Intelligence">
        <div className="ri-section-title ri-bi-head">
          <div className="ri-bi-title-wrap">
            <span className="ri-bi-title-icon" aria-hidden="true">
              <Activity size={17} />
            </span>
            <div>
              <h2>Personal Battle Intelligence</h2>
              <p>Load a live player with recent battles to analyze streaks, crowns, modes, and decks.</p>
            </div>
          </div>
        </div>
        <div className="ri-empty-inline">
          <Swords size={15} aria-hidden="true" />
          <span>No battle records are available yet (n = 0).</span>
        </div>
      </section>
    );
  }

  const streakText =
    report.currentStreak.type === "win"
      ? `${report.currentStreak.count}W streak`
      : report.currentStreak.type === "loss"
        ? `${report.currentStreak.count}L streak`
        : "No streak";

  const streakTone =
    report.currentStreak.type === "win"
      ? "is-win"
      : report.currentStreak.type === "loss"
        ? "is-loss"
        : "";

  const winRateTone =
    report.winRate == null ? "" : report.winRate >= 50 ? "is-win" : "is-loss";

  const trendTone =
    report.trend.direction === "up"
      ? "is-win"
      : report.trend.direction === "down"
        ? "is-loss"
        : "";

  const trendDeltaText =
    report.trend.deltaPct == null
      ? "Need more decided matches"
      : `${report.trend.deltaPct >= 0 ? "+" : ""}${report.trend.deltaPct.toFixed(1)} pts vs prior`;

  const recentWinsCount = report.trend.recentForm.filter((x) => x === "win").length;
  const recentLossesCount = report.trend.recentForm.filter((x) => x === "loss").length;
  const totalModeDeckEntries = report.decksByMode.reduce((acc, g) => acc + g.decks.length, 0);

  return (
    <section className="ri-panel ri-bi-panel" aria-label="Personal Battle Intelligence">
      <div className="ri-section-title ri-bi-head">
        <div className="ri-bi-title-wrap">
          <span className="ri-bi-title-icon" aria-hidden="true">
            <GameBattleIcon size={20} />
          </span>
          <div>
            <h2>Personal Battle Intelligence</h2>
            <p>
              {report.total} {report.total === 1 ? "battle" : "battles"}
              {report.unknown > 0 ? ` · ${report.unknown} uncounted` : ""}
              {report.decided > 0 ? ` · ${report.wins}W–${report.losses}L decided` : ""}
            </p>
          </div>
        </div>
        <div className="ri-ownership-toggle" role="group" aria-label="Battle sample window">
          {WINDOW_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={windowLimit === opt.value}
              className={windowLimit === opt.value ? "is-active" : ""}
              onClick={() => setWindowLimit(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="ri-bi-kpis">
        <div className={`ri-bi-kpi ${winRateTone}`}>
          <span className="ri-bi-kpi-label">
            <span className="ri-bi-kpi-icon" aria-hidden="true"><GameBattleIcon size={15} /></span>
            Win rate
          </span>
          <strong>{report.winRate != null ? `${report.winRate.toFixed(1)}%` : "—"}</strong>
          {report.winRate != null && (
            <div className="ri-bi-meter" aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.max(0, report.winRate))}%` }} />
            </div>
          )}
          <small>{report.wins}W – {report.losses}L (n={report.decided})</small>
        </div>

        <div className={`ri-bi-kpi ${streakTone}`}>
          <span className="ri-bi-kpi-label">
            <span className="ri-bi-kpi-icon" aria-hidden="true"><Flame size={13} /></span>
            Streak
          </span>
          <strong>{streakText}</strong>
          <small>Best: {report.longestWinStreak}W · Worst: {report.longestLossStreak}L</small>
        </div>

        <div className="ri-bi-kpi is-crown">
          <span className="ri-bi-kpi-label">
            <span className="ri-bi-kpi-icon" aria-hidden="true"><GameCrownIcon size={15} /></span>
            Avg crowns
          </span>
          <strong>
            {report.crowns.avgCrownsFor != null && report.crowns.avgCrownsAgainst != null
              ? `${report.crowns.avgCrownsFor.toFixed(2)} – ${report.crowns.avgCrownsAgainst.toFixed(2)}`
              : "—"}
          </strong>
          <small>
            {report.crowns.sampleSize > 0
              ? `${report.crowns.threeCrownWins} 3-crown wins (n=${report.crowns.sampleSize})`
              : "Crown counts unavailable"}
          </small>
        </div>

        <div className={`ri-bi-kpi ${trendTone}`}>
          <span className="ri-bi-kpi-label">
            <span className="ri-bi-kpi-icon" aria-hidden="true">
              {report.trend.direction === "down" ? (
                <TrendingDown size={13} />
              ) : (
                <TrendingUp size={13} />
              )}
            </span>
            Recent trend
          </span>
          <strong>
            {report.trend.recentWinRate != null
              ? `${report.trend.recentWinRate.toFixed(0)}% (last ${report.trend.recentDecided})`
              : "—"}
          </strong>
          <small className="ri-bi-kpi-sub">
            {report.netTrophies != null ? (
              <>
                {trendDeltaText} ·{" "}
                <span className="ri-inline-metric">
                  <GameTrophyIcon size={13} />
                  {report.netTrophies > 0 ? "+" : ""}
                  {report.netTrophies} (n={report.trophySampleSize})
                </span>
              </>
            ) : (
              trendDeltaText
            )}
          </small>
        </div>
      </div>

      {report.trend.recentForm.length > 0 && (
        <div className="ri-bi-form-strip" aria-label="Latest 10 match form">
          <div className="ri-bi-form-lead">
            <span className="ri-tiny ri-muted">Recent form</span>
            <span className="ri-bi-form-record">
              {recentWinsCount}W–{recentLossesCount}L
            </span>
          </div>
          <div className="ri-bi-form-pills">
            {report.trend.recentForm.map((outcome, idx) => {
              const battle = report.total > 0 ? scopedBattles[idx] : undefined;
              const opp = battle?.opponent[0]?.name;
              const title = opp ? `${outcome.toUpperCase()} vs ${opp}` : outcome.toUpperCase();
              return (
                <span
                  key={idx}
                  className={
                    "ri-bi-form-dot " +
                    (outcome === "win" ? "is-win" : outcome === "loss" ? "is-loss" : "is-unknown")
                  }
                  title={title}
                >
                  {outcome === "win" ? "W" : outcome === "loss" ? "L" : "?"}
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="ri-revamp-two-col">
        <div className="ri-bi-subpanel">
          <div className="ri-bi-subhead">
            <h3>Game-mode performance</h3>
            <span className="ri-count-pill">{report.modes.length}</span>
          </div>
          {report.modes.length > 0 ? (
            <div className="ri-bi-mode-list">
              {report.modes.map((m) => {
                const wr = m.winRate;
                const wrClass = wr == null ? "" : wr >= 50 ? "is-win" : "is-loss";
                const isSelected = activeModeFilter === m.mode;
                const hasDecks = report.decksByMode.some((g) => g.mode === m.mode);
                return (
                  <button
                    type="button"
                    className={`ri-bi-mode-row${isSelected ? " is-selected" : ""}`}
                    key={m.mode}
                    disabled={!hasDecks}
                    aria-pressed={hasDecks ? isSelected : undefined}
                    onClick={() =>
                      setSelectedMode((prev) => (prev === m.mode ? "ALL" : m.mode))
                    }
                  >
                    <div className="ri-bi-mode-top">
                      <strong className="ri-bi-mode-name">{m.mode}</strong>
                      <span className={`ri-bi-wr-pill ${wrClass}`}>
                        {wr != null ? `${wr.toFixed(0)}%` : "—"}
                      </span>
                    </div>
                    <div className="ri-bi-mode-bar" aria-hidden="true">
                      <span
                        className={wrClass}
                        style={{ width: `${wr != null ? Math.min(100, Math.max(4, wr)) : 0}%` }}
                      />
                    </div>
                    <div className="ri-bi-mode-meta">
                      <span>{m.wins}W–{m.losses}L <small className="ri-muted">(n={m.battles})</small></span>
                      <div className="ri-bi-mode-nums">
                        {m.avgCrownsFor != null && (
                          <span className="ri-inline-metric">
                            <GameCrownIcon size={13} />
                            {m.avgCrownsFor.toFixed(1)}
                          </span>
                        )}
                        {m.netTrophies != null && (
                          <span className={`ri-inline-metric ${m.netTrophies >= 0 ? "is-pos" : "is-neg"}`}>
                            <GameTrophyIcon size={13} />
                            {m.netTrophies > 0 ? "+" : ""}
                            {m.netTrophies}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="ri-muted ri-tiny">No mode data in this window.</p>
          )}
        </div>

        <div className="ri-bi-subpanel">
          <div className="ri-bi-subhead">
            <div>
              <h3>Decks played in battles</h3>
              <p className="ri-tiny ri-muted">
                All {totalModeDeckEntries} lineups by mode ·{" "}
                {(DECK_SORT_OPTIONS.find((o) => o.id === deckSort)?.label ?? "Most recent").toLowerCase()}
              </p>
            </div>
            <span className="ri-count-pill">{totalModeDeckEntries}</span>
          </div>

          {report.decksByMode.length > 1 && (
            <div className="ri-bi-mode-chips" role="group" aria-label="Filter battle decks by game mode">
              <button
                type="button"
                className={`ri-bi-mode-chip${activeModeFilter === "ALL" ? " is-active" : ""}`}
                aria-pressed={activeModeFilter === "ALL"}
                onClick={() => setSelectedMode("ALL")}
              >
                All modes ({totalModeDeckEntries})
              </button>
              {report.decksByMode.map((g) => (
                <button
                  key={g.mode}
                  type="button"
                  className={`ri-bi-mode-chip${activeModeFilter === g.mode ? " is-active" : ""}`}
                  aria-pressed={activeModeFilter === g.mode}
                  onClick={() =>
                    setSelectedMode((prev) => (prev === g.mode ? "ALL" : g.mode))
                  }
                >
                  {g.mode} ({g.decks.length})
                </button>
              ))}
            </div>
          )}

          {visibleModeGroups.length > 0 && (
            <div className="ri-bi-sort-bar" role="group" aria-label="Sort battle decks">
              <span className="ri-bi-sort-label">Sort</span>
              <div className="ri-bi-sort-chips">
                {DECK_SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`ri-bi-sort-chip${deckSort === opt.id ? " is-active" : ""}`}
                    aria-pressed={deckSort === opt.id}
                    onClick={() => setDeckSort(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {visibleModeGroups.length > 0 ? (
            <div className="ri-bi-mode-groups">
              {visibleModeGroups.map((group) => {
                const groupWrClass =
                  group.winRate == null ? "" : group.winRate >= 50 ? "is-win" : "is-loss";
                const orderedDecks = sortModeDecks(group.decks, deckSort);
                return (
                  <section
                    key={group.mode}
                    className="ri-bi-mode-group"
                    aria-label={`${group.mode} decks`}
                  >
                    <header className="ri-bi-mode-group-head">
                      <div className="ri-bi-mode-group-title">
                        <strong>{group.mode}</strong>
                        <span className="ri-count-pill">
                          {group.decks.length} {group.decks.length === 1 ? "deck" : "decks"}
                        </span>
                      </div>
                      <span className="ri-bi-mode-group-rec">
                        <span>{group.wins}W–{group.losses}L</span>
                        {group.winRate != null && (
                          <span className={`ri-bi-wr-pill ${groupWrClass}`}>
                            {group.winRate.toFixed(0)}%
                          </span>
                        )}
                      </span>
                    </header>

                    <div className="ri-bi-deck-list">
                      {orderedDecks.map((d, idx) => {
                        const avgElixir = calcAvgElixir(d.cards);
                        const isNewestInMode = d.lastPlayedAt === group.lastPlayedAt && d.lastPlayedAt !== "";
                        const diffLabel =
                          deckSort === "recent"
                            ? describeCardDiff(d.cards, group.decks[idx + 1]?.cards)
                            : null;
                        return (
                          <div className="ri-bi-deck-row" key={`${group.mode}::${d.deckKey}`}>
                            <div className="ri-bi-deck-top">
                              <div className="ri-bi-deck-title">
                                {deckSort !== "recent" && (
                                  <span className="ri-bi-rank-pill">#{idx + 1}</span>
                                )}
                                {isNewestInMode && <span className="ri-bi-latest-pill">Latest</span>}
                                <strong>{d.label}</strong>
                                {avgElixir != null && (
                                  <span className="ri-bi-elixir-pill" title="Average elixir">
                                    <Droplet size={11} aria-hidden="true" />
                                    {avgElixir.toFixed(1)}
                                  </span>
                                )}
                              </div>
                              {onUseDeck && (
                                <button
                                  type="button"
                                  className="ri-bi-use-btn"
                                  onClick={() => onUseDeck(d.cards)}
                                >
                                  <Layers size={12} aria-hidden="true" />
                                  <span>Use deck</span>
                                  <ArrowUpRight size={12} aria-hidden="true" />
                                </button>
                              )}
                            </div>

                            {diffLabel && (
                              <span className="ri-bi-diff-pill">{diffLabel}</span>
                            )}

                            <div className="ri-bi-deck-strip" aria-label={d.cards.map((c) => c.name).join(", ")}>
                              {d.cards.map((card, i) => (
                                <div
                                  key={`${card.id}-${i}`}
                                  className="ri-bi-card-mini"
                                  title={`${card.name}${card.level ? ` · Lv ${card.level}` : ""}${card.elixir != null ? ` · ${card.elixir} elixir` : ""}`}
                                >
                                  {card.image ? (
                                    <img src={card.image} alt={card.name} loading="lazy" />
                                  ) : (
                                    <span className="ri-bi-card-fallback">{card.name.slice(0, 3)}</span>
                                  )}
                                  {card.level != null && <span className="ri-bi-card-lv">{card.level}</span>}
                                </div>
                              ))}
                            </div>

                            <small className="ri-bi-deck-stats">
                              <span
                                className={
                                  "ri-bi-wr-pill " +
                                  (d.winRate == null ? "" : d.winRate >= 50 ? "is-win" : "is-loss")
                                }
                              >
                                {d.winRate != null ? `${d.winRate.toFixed(0)}% win` : "—"}
                              </span>
                              <span>{d.wins}W–{d.losses}L (n={d.battles})</span>
                              {d.avgCrownsFor != null && (
                                <span className="ri-inline-metric">
                                  <GameCrownIcon size={13} />
                                  {d.avgCrownsFor.toFixed(1)}
                                </span>
                              )}
                              {d.netTrophies != null && (
                                <span className="ri-inline-metric">
                                  <GameTrophyIcon size={13} />
                                  {d.netTrophies > 0 ? "+" : ""}
                                  {d.netTrophies}
                                </span>
                              )}
                              {d.lastPlayedAt && (
                                <span className="ri-inline-metric ri-muted">
                                  <Clock size={11} aria-hidden="true" />
                                  {formatBattleDate(d.lastPlayedAt)}
                                </span>
                              )}
                            </small>

                            <details className="ri-bi-deck-coach">
                              <summary className="ri-bi-deck-coach-summary">
                                <span className="ri-bi-deck-coach-label">
                                  <ShieldAlert size={13} aria-hidden="true" />
                                  <span>Why it failed &amp; how to win</span>
                                </span>
                                <span className="ri-bi-deck-coach-right">
                                  <span className="ri-bi-coach-count">
                                    {d.weaknesses.length} {d.weaknesses.length === 1 ? "risk" : "risks"} · {d.winTips.length} {d.winTips.length === 1 ? "tip" : "tips"}
                                  </span>
                                  <ChevronRight size={14} className="ri-bi-coach-chev" aria-hidden="true" />
                                </span>
                              </summary>
                              <div className="ri-bi-deck-coach-body">
                                <div className="ri-dc-weakness-list">
                                  <span className="ri-dc-guidance-title is-risk">
                                    <ShieldAlert size={12} aria-hidden="true" /> Weaknesses &amp; risks
                                  </span>
                                  {d.weaknesses.length ? (
                                    <ul>
                                      {d.weaknesses.map((w) => (
                                        <li key={w}>{w}</li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="ri-tiny ri-muted">No recurring weakness observed in this sample.</p>
                                  )}
                                </div>
                                <div className="ri-dc-win-plan">
                                  <span className="ri-dc-guidance-title is-win">
                                    <Lightbulb size={12} aria-hidden="true" /> How to tackle &amp; win next time
                                  </span>
                                  {d.winTips.length ? (
                                    <ul>
                                      {d.winTips.map((tip) => (
                                        <li key={tip}>{tip}</li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="ri-tiny ri-muted">Play a few more matches with this deck to unlock counter tips.</p>
                                  )}
                                </div>
                              </div>
                            </details>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
              {report.skippedDecksCount > 0 && (
                <p className="ri-tiny ri-muted">
                  {report.skippedDecksCount} match(es) excluded from deck grouping (incomplete 8-card log).
                </p>
              )}
            </div>
          ) : (
            <p className="ri-muted ri-tiny">No complete 8-card decks found in this battle window.</p>
          )}
        </div>
      </div>
    </section>
  );
}
