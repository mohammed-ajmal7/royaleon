"use client";

import { useMemo, useState } from "react";
import { Activity, Crown, Flame, Swords, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import type { Battle, Card } from "../lib/model";
import { analyzeBattleIntelligence } from "../lib/battleIntelligence";

const WINDOW_OPTIONS = [
  { value: 0, label: "All observed" },
  { value: 25, label: "Last 25" },
  { value: 10, label: "Last 10" },
] as const;

/**
 * Compact analytics panel summarizing win/loss rate, streaks, recent trend,
 * crown averages, game-mode splits, and per-deck battle results.
 */
export function BattleIntelligencePanel({
  battles,
  playerTag,
  onUseDeck,
}: {
  battles: Battle[];
  playerTag?: string;
  onUseDeck?: (cards: Card[]) => void;
}) {
  const [windowLimit, setWindowLimit] = useState<number>(0);

  const scopedBattles = useMemo(() => {
    const sorted = [...battles].sort((a, b) => b.time.localeCompare(a.time));
    return windowLimit > 0 ? sorted.slice(0, windowLimit) : sorted;
  }, [battles, windowLimit]);

  const report = useMemo(
    () => analyzeBattleIntelligence(scopedBattles, playerTag),
    [scopedBattles, playerTag],
  );

  if (!battles.length) {
    return (
      <section className="ri-panel ri-bi-panel" aria-label="Personal Battle Intelligence">
        <div className="ri-section-title">
          <div>
            <h2><Activity size={18} aria-hidden="true" /> Personal Battle Intelligence</h2>
            <p>Load a live player with recent battles to analyze streaks, crowns, modes, and decks.</p>
          </div>
        </div>
        <p className="ri-muted ri-tiny">No battle records are available yet (n = 0).</p>
      </section>
    );
  }

  const streakText =
    report.currentStreak.type === "win"
      ? `${report.currentStreak.count}W streak`
      : report.currentStreak.type === "loss"
        ? `${report.currentStreak.count}L streak`
        : "No streak";

  const trendDeltaText =
    report.trend.deltaPct == null
      ? "Need more decided matches"
      : `${report.trend.deltaPct >= 0 ? "+" : ""}${report.trend.deltaPct.toFixed(1)} pts vs prior`;

  return (
    <section className="ri-panel ri-bi-panel" aria-label="Personal Battle Intelligence">
      <div className="ri-section-title">
        <div>
          <h2><Activity size={18} aria-hidden="true" /> Personal Battle Intelligence</h2>
          <p>
            {report.total} {report.total === 1 ? "battle" : "battles"}
            {report.unknown > 0 ? ` · ${report.unknown} uncounted` : ""}
          </p>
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
        <div className="ri-bi-kpi">
          <span className="ri-bi-kpi-label"><Swords size={14} aria-hidden="true" /> Win rate</span>
          <strong>{report.winRate != null ? `${report.winRate.toFixed(1)}%` : "—"}</strong>
          <small>{report.wins}W – {report.losses}L (n={report.decided})</small>
        </div>

        <div className="ri-bi-kpi">
          <span className="ri-bi-kpi-label"><Flame size={14} aria-hidden="true" /> Streak</span>
          <strong>{streakText}</strong>
          <small>Best: {report.longestWinStreak}W · Worst: {report.longestLossStreak}L</small>
        </div>

        <div className="ri-bi-kpi">
          <span className="ri-bi-kpi-label"><Crown size={14} aria-hidden="true" /> Avg crowns</span>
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

        <div className="ri-bi-kpi">
          <span className="ri-bi-kpi-label">
            {report.trend.direction === "down" ? (
              <TrendingDown size={14} aria-hidden="true" />
            ) : (
              <TrendingUp size={14} aria-hidden="true" />
            )}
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
                  <Trophy size={11} aria-hidden="true" />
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
          <span className="ri-tiny ri-muted">Recent form</span>
          <div className="ri-bi-form-pills">
            {report.trend.recentForm.map((outcome, idx) => (
              <span
                key={idx}
                className={
                  "ri-bi-form-dot " +
                  (outcome === "win" ? "is-win" : outcome === "loss" ? "is-loss" : "is-unknown")
                }
                title={outcome.toUpperCase()}
              >
                {outcome === "win" ? "W" : outcome === "loss" ? "L" : "?"}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="ri-revamp-two-col">
        <div className="ri-bi-subpanel">
          <h3>Game-mode performance</h3>
          {report.modes.length > 0 ? (
            <div className="ri-bi-table-wrap">
              <table className="ri-bi-table">
                <thead>
                  <tr>
                    <th>Mode</th>
                    <th>Record</th>
                    <th>Win %</th>
                    <th>Crowns</th>
                    <th>Trophies</th>
                  </tr>
                </thead>
                <tbody>
                  {report.modes.map((m) => (
                    <tr key={m.mode}>
                      <td>{m.mode}</td>
                      <td>{m.wins}W–{m.losses}L <span className="ri-muted">(n={m.battles})</span></td>
                      <td>{m.winRate != null ? `${m.winRate.toFixed(0)}%` : "—"}</td>
                      <td>{m.avgCrownsFor != null ? m.avgCrownsFor.toFixed(1) : "—"}</td>
                      <td>
                        {m.netTrophies != null
                          ? `${m.netTrophies > 0 ? "+" : ""}${m.netTrophies}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ri-muted ri-tiny">No mode data in this window.</p>
          )}
        </div>

        <div className="ri-bi-subpanel">
          <h3>Decks played in battles</h3>
          {report.decks.length > 0 ? (
            <div className="ri-bi-deck-list">
              {report.decks.slice(0, 6).map((d) => (
                <div className="ri-bi-deck-row" key={d.deckKey}>
                  <div className="ri-bi-deck-info">
                    <strong>{d.label}</strong>
                    <small className="ri-muted">
                      {d.cards.map((c) => c.name).join(" · ")}
                    </small>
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
                          <Crown size={11} aria-hidden="true" />
                          {d.avgCrownsFor.toFixed(1)}
                        </span>
                      )}
                      {d.netTrophies != null && (
                        <span className="ri-inline-metric">
                          <Trophy size={11} aria-hidden="true" />
                          {d.netTrophies > 0 ? "+" : ""}
                          {d.netTrophies}
                        </span>
                      )}
                    </small>
                  </div>
                  {onUseDeck && (
                    <button
                      type="button"
                      className="ri-text-button"
                      onClick={() => onUseDeck(d.cards)}
                    >
                      Use deck
                    </button>
                  )}
                </div>
              ))}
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
