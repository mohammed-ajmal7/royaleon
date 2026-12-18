"use client";

import { useMemo } from "react";
import { Award, BarChart3, Crown, Gauge, History, Layers3, Sparkles, Swords, TrendingUp, Trophy } from "lucide-react";
import type { PlayerHistory } from "../lib/localHistory";
import type { Battle, Snapshot } from "../lib/model";
import { analyzePlayerProgress } from "../lib/progressTracker";
import { CardFormIcon } from "./CardFormIcon";

function Sparkline({
  values,
  label,
}: {
  values: number[];
  label: string;
}) {
  if (values.length < 2) return null;
  const width = 180;
  const height = 40;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((val, idx) => {
      const x = (idx / (values.length - 1)) * (width - 8) + 4;
      const y = height - 6 - ((val - min) / span) * (height - 12);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      className="ri-pt-sparkline"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

const fmtDelta = (val: number | null, suffix = "") => {
  if (val == null) return null;
  const sign = val > 0 ? "+" : "";
  return `${sign}${val}${suffix} since 1st sync`;
};

/**
 * Displays player trophy/ranked progression, collection growth, card level tiers,
 * and chronological win-rate history using saved snapshots and observed battles.
 */
export function PlayerProgressPanel({
  player,
  history,
  battles,
}: {
  player: Snapshot;
  history: PlayerHistory;
  battles: Battle[];
}) {
  const report = useMemo(
    () => analyzePlayerProgress(player, history, battles),
    [player, history, battles],
  );

  const maxLevelBucket = Math.max(
    1,
    ...report.collection.levelDistribution.map((b) => b.count),
  );

  return (
    <section className="ri-panel ri-pt-panel" aria-label="Player Progress Tracker">
      <div className="ri-section-title">
        <div>
          <h2><TrendingUp size={18} aria-hidden="true" /> Player Progress Tracker</h2>
          <p>
            Tracked snapshots: {report.snapshotCount} ·{" "}
            {report.snapshotCount < 2
              ? "Load this player again later to build multi-day trophy and collection deltas."
              : "Comparing latest profile against earliest saved sync."}
          </p>
        </div>
      </div>

      <div className="ri-pt-grid">
        <div className="ri-pt-card">
          <div className="ri-pt-card-head">
            <span><Trophy size={14} aria-hidden="true" /> Trophy progression</span>
            <strong>{player.trophies != null ? player.trophies.toLocaleString("en-IN") : "—"}</strong>
          </div>
          <Sparkline
            values={report.trophySeries.map((p) => p.trophies)}
            label="Trophy progression sparkline"
          />
          <small className="ri-muted">
            {fmtDelta(report.trophyDelta, " trophies") ??
              (report.recentTrophyNet != null
                ? `Recent log net: ${report.recentTrophyNet > 0 ? "+" : ""}${report.recentTrophyNet} (n=${report.recentTrophySample})`
                : `Personal best: ${player.bestTrophies != null ? player.bestTrophies.toLocaleString("en-IN") : "—"}`)}
          </small>
        </div>

        <div className="ri-pt-card">
          <div className="ri-pt-card-head">
            <span><Award size={14} aria-hidden="true" /> Ranked (Path of Legend)</span>
            <strong>
              {report.ranked.currentRating != null
                ? `${report.ranked.currentRating.toLocaleString("en-IN")} medals`
                : report.ranked.currentLeague != null
                  ? `League ${report.ranked.currentLeague}`
                  : "Unranked"}
            </strong>
          </div>
          <Sparkline
            values={report.rankedSeries.map((p) => p.rating)}
            label="Ranked rating sparkline"
          />
          <small className="ri-muted">
            {report.ranked.currentRank != null
              ? `Global #${report.ranked.currentRank.toLocaleString("en-IN")}`
              : report.ranked.bestRating != null
                ? `Best: ${report.ranked.bestRating.toLocaleString("en-IN")} medals`
                : "No ranked placement reported in this snapshot"}
            {report.rankedDelta != null ? ` · ${fmtDelta(report.rankedDelta)}` : ""}
          </small>
        </div>

        <div className="ri-pt-card">
          <div className="ri-pt-card-head">
            <span><Layers3 size={14} aria-hidden="true" /> Collection growth</span>
            <strong>
              {report.collection.ownedCount}/{report.collection.catalogCount} ({report.collection.collectionPct}%)
            </strong>
          </div>
          <div className="ri-pt-pills">
            <span><Gauge size={12} aria-hidden="true" /> Avg Lv {report.collection.avgLevel?.toFixed(2) ?? "—"}</span>
            <span><Crown size={12} aria-hidden="true" /> {report.collection.atCapCount} at Lv {player.cap}</span>
            <span>
              <CardFormIcon form="evolution" className="ri-pt-form-icon" decorative /> {report.collection.evoCount} Evo ·{" "}
              <CardFormIcon form="hero" className="ri-pt-form-icon" decorative /> {report.collection.heroCount} Hero
            </span>
          </div>
          <small className="ri-muted">
            {fmtDelta(report.collection.ownedDelta, " cards") ??
              `${report.collection.nearCapCount} cards within 2 levels of cap`}
            {report.collection.avgLevelDelta != null
              ? ` · ${report.collection.avgLevelDelta >= 0 ? "+" : ""}${report.collection.avgLevelDelta} avg lv`
              : ""}
          </small>
        </div>
      </div>

      <div className="ri-revamp-two-col">
        <div className="ri-pt-subpanel">
          <h3><BarChart3 size={15} aria-hidden="true" /> Card levels by rarity</h3>
          <div className="ri-pt-table-wrap">
            <table className="ri-pt-table">
              <thead>
                <tr>
                  <th>Rarity</th>
                  <th>Owned</th>
                  <th>Avg level</th>
                  <th>At Lv {player.cap}</th>
                </tr>
              </thead>
              <tbody>
                {report.collection.rarityBreakdown.map((r) => (
                  <tr key={r.rarity}>
                    <td>
                      <span className="ri-pt-rarity-cell">
                        <Sparkles size={12} className={"ri-pt-rarity-dot is-" + r.rarity.toLowerCase()} aria-hidden="true" />
                        <span>{r.rarity}</span>
                      </span>
                    </td>
                    <td>{r.owned}/{r.total}</td>
                    <td>{r.avgLevel != null ? r.avgLevel.toFixed(2) : "—"}</td>
                    <td>{r.atCap}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {report.collection.levelDistribution.length > 0 && (
            <div className="ri-pt-bars" aria-label="Owned card level distribution">
              {report.collection.levelDistribution.slice(0, 6).map((b) => (
                <div className="ri-pt-bar-row" key={b.level}>
                  <span>Lv {b.level}</span>
                  <div className="ri-pt-bar-track">
                    <i style={{ width: `${Math.round((b.count / maxLevelBucket) * 100)}%` }} />
                  </div>
                  <strong>{b.count}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="ri-pt-subpanel">
          <h3><History size={15} aria-hidden="true" /> Win-rate history</h3>
          {report.lifetime.wins != null && report.lifetime.losses != null && (
            <p className="ri-tiny ri-muted ri-pt-career">
              <Swords size={12} aria-hidden="true" />
              <span>
                Career record: <strong>{report.lifetime.wins.toLocaleString("en-IN")}W</strong> –{" "}
                <strong>{report.lifetime.losses.toLocaleString("en-IN")}L</strong>
                {report.lifetime.lifetimeWinRate != null ? ` (${report.lifetime.lifetimeWinRate}%)` : ""}
                {report.lifetime.threeCrownWins != null
                  ? ` · ${report.lifetime.threeCrownWins.toLocaleString("en-IN")} 3-crown wins`
                  : ""}
              </span>
            </p>
          )}
          {report.winRateHistory.length > 0 ? (
            <div className="ri-pt-bars" aria-label="Chronological battle win-rate windows">
              {report.winRateHistory.map((bucket) => (
                <div className="ri-pt-bar-row" key={bucket.label}>
                  <span>{bucket.label}</span>
                  <div className="ri-pt-bar-track">
                    <i className="is-winrate" style={{ width: `${bucket.winRate}%` }} />
                  </div>
                  <strong>{bucket.winRate}% ({bucket.wins}-{bucket.losses})</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="ri-muted ri-tiny">No decided battle history recorded yet (n = 0).</p>
          )}
        </div>
      </div>
    </section>
  );
}
