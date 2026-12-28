"use client";

import { useId, useMemo } from "react";
import { BarChart3, Gauge, History, TrendingUp } from "lucide-react";
import type { PlayerHistory } from "../lib/localHistory";
import type { Battle, Snapshot } from "../lib/model";
import { analyzePlayerProgress } from "../lib/progressTracker";
import { CardFormIcon } from "./CardFormIcon";
import {
  GameBattleIcon,
  GameCardsIcon,
  GameCrownIcon,
  GameRankedIcon,
  GameTrophyIcon,
} from "./GameIcons";

function Sparkline({
  values,
  label,
}: {
  values: number[];
  label: string;
}) {
  const gradId = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const width = 260;
  const height = 46;
  const padX = 5;
  const padTop = 6;
  const padBot = 6;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = values.map((val, idx) => {
    const x = (idx / (values.length - 1)) * (width - padX * 2) + padX;
    const y = height - padBot - ((val - min) / span) * (height - padTop - padBot);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });
  const linePoints = coords.map((p) => `${p.x},${p.y}`).join(" ");
  const areaPoints = `${coords[0].x},${height} ${linePoints} ${coords[coords.length - 1].x},${height}`;
  const last = coords[coords.length - 1];

  return (
    <div className="ri-pt-spark-wrap">
      <svg
        className="ri-pt-sparkline"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.26" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon fill={`url(#${gradId})`} points={areaPoints} />
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={linePoints}
        />
        <circle cx={last.x} cy={last.y} r="3.2" fill="currentColor" />
      </svg>
      <div className="ri-pt-spark-range">
        <span>Low {min.toLocaleString("en-IN")}</span>
        <span>High {max.toLocaleString("en-IN")}</span>
      </div>
    </div>
  );
}

const fmtDelta = (val: number | null, suffix = "") => {
  if (val == null) return null;
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toLocaleString("en-IN")}${suffix} since 1st sync`;
};

const winToneClass = (rate: number) =>
  rate >= 60 ? "is-good" : rate >= 45 ? "is-mid" : "is-low";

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
      <div className="ri-section-title ri-pt-header">
        <div>
          <h2><TrendingUp size={18} aria-hidden="true" /> Player Progress Tracker</h2>
          <p>
            {report.snapshotCount < 2
              ? "Load this player again later to track trophy and collection changes over time."
              : "Latest profile sync compared against your earliest saved snapshot."}
          </p>
        </div>
        <span className="ri-pt-sync-pill">{report.snapshotCount} {report.snapshotCount === 1 ? "sync" : "syncs"}</span>
      </div>

      <div className="ri-pt-grid">
        <div className="ri-pt-card">
          <div className="ri-pt-card-head">
            <span><GameTrophyIcon size={16} /> Trophy progression</span>
            <strong>{player.trophies != null ? player.trophies.toLocaleString("en-IN") : "—"}</strong>
          </div>
          <Sparkline
            values={report.trophySeries.map((p) => p.trophies)}
            label="Trophy progression sparkline"
          />
          <div className="ri-pt-card-foot">
            {report.trophyDelta != null ? (
              <span className={"ri-pt-delta-pill " + (report.trophyDelta > 0 ? "is-good" : report.trophyDelta < 0 ? "is-low" : "")}>
                {fmtDelta(report.trophyDelta, " trophies")}
              </span>
            ) : report.recentTrophyNet != null ? (
              <span className="ri-pt-foot-note">
                Recent log net: {report.recentTrophyNet > 0 ? "+" : ""}{report.recentTrophyNet} (n={report.recentTrophySample})
              </span>
            ) : (
              <span className="ri-pt-foot-note">
                Personal best: {player.bestTrophies != null ? player.bestTrophies.toLocaleString("en-IN") : "—"}
              </span>
            )}
          </div>
        </div>

        <div className="ri-pt-card">
          <div className="ri-pt-card-head">
            <span><GameRankedIcon size={16} /> Ranked (Path of Legend)</span>
            <strong className={report.ranked.currentRating == null && report.ranked.currentLeague == null ? "is-muted-val" : undefined}>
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
          <div className="ri-pt-card-foot">
            <span className="ri-pt-foot-note">
              {report.ranked.currentRank != null
                ? `Global #${report.ranked.currentRank.toLocaleString("en-IN")}`
                : report.ranked.bestRating != null
                  ? `Best: ${report.ranked.bestRating.toLocaleString("en-IN")} medals`
                  : "No ranked placement reported in this snapshot"}
              {report.rankedDelta != null ? ` · ${fmtDelta(report.rankedDelta)}` : ""}
            </span>
          </div>
        </div>

        <div className="ri-pt-card">
          <div className="ri-pt-card-head">
            <span><GameCardsIcon size={16} /> Collection growth</span>
            <strong>
              {report.collection.ownedCount}/{report.collection.catalogCount} ({report.collection.collectionPct}%)
            </strong>
          </div>
          <div className="ri-pt-collection-track" aria-hidden="true">
            <span style={{ width: `${Math.max(4, Math.min(100, report.collection.collectionPct))}%` }} />
          </div>
          <div className="ri-pt-pills">
            <span><Gauge size={12} aria-hidden="true" /> Avg Lv {report.collection.avgLevel?.toFixed(2) ?? "—"}</span>
            <span><GameCrownIcon size={14} /> {report.collection.atCapCount} at Lv {player.cap}</span>
            <span>
              <CardFormIcon form="evolution" className="ri-pt-form-icon" decorative /> {report.collection.evoCount} Evo
            </span>
            <span>
              <CardFormIcon form="hero" className="ri-pt-form-icon" decorative /> {report.collection.heroCount} Hero
            </span>
          </div>
          <div className="ri-pt-card-foot">
            {report.collection.ownedDelta != null ? (
              <span className={"ri-pt-delta-pill " + (report.collection.ownedDelta > 0 ? "is-good" : "")}>
                {fmtDelta(report.collection.ownedDelta, " cards")}
                {report.collection.avgLevelDelta != null
                  ? ` · ${report.collection.avgLevelDelta >= 0 ? "+" : ""}${report.collection.avgLevelDelta} avg lv`
                  : ""}
              </span>
            ) : (
              <span className="ri-pt-foot-note">
                {report.collection.nearCapCount} cards within 2 levels of cap
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="ri-revamp-two-col">
        <div className="ri-pt-subpanel">
          <div className="ri-pt-subpanel-head">
            <h3><BarChart3 size={15} aria-hidden="true" /> Card levels by rarity</h3>
            <span className="ri-pt-subpanel-hint">Cap Lv {player.cap}</span>
          </div>
          <div className="ri-pt-table-wrap">
            <table className="ri-pt-table">
              <thead>
                <tr>
                  <th>Rarity</th>
                  <th>Owned</th>
                  <th>Avg Lv</th>
                  <th>Lv {player.cap}</th>
                </tr>
              </thead>
              <tbody>
                {report.collection.rarityBreakdown.map((r) => (
                  <tr key={r.rarity}>
                    <td>
                      <span className="ri-pt-rarity-cell">
                        <span className={"ri-pt-rarity-swatch is-" + r.rarity.toLowerCase()} aria-hidden="true" />
                        <span>{r.rarity}</span>
                      </span>
                    </td>
                    <td className="ri-pt-num">{r.owned}/{r.total}</td>
                    <td className="ri-pt-num">{r.avgLevel != null ? r.avgLevel.toFixed(2) : "—"}</td>
                    <td className="ri-pt-num">{r.atCap}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {report.collection.levelDistribution.length > 0 && (
            <div className="ri-pt-level-dist">
              <div className="ri-pt-sublabel">Owned level spread</div>
              <div className="ri-pt-bars" aria-label="Owned card level distribution">
                {report.collection.levelDistribution.slice(0, 6).map((b) => (
                  <div className="ri-pt-bar-row is-level" key={b.level}>
                    <span className="ri-pt-bar-key">Lv {b.level}</span>
                    <div className="ri-pt-bar-track">
                      <i
                        className={b.count === maxLevelBucket ? "is-peak" : undefined}
                        style={{ width: `${Math.round((b.count / maxLevelBucket) * 100)}%` }}
                      />
                    </div>
                    <strong className="ri-pt-bar-val">{b.count}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="ri-pt-subpanel">
          <div className="ri-pt-subpanel-head">
            <h3><History size={15} aria-hidden="true" /> Win-rate history</h3>
            {report.winRateHistory.length > 0 && (
              <span className="ri-pt-subpanel-hint">5-battle windows</span>
            )}
          </div>
          {report.lifetime.wins != null && report.lifetime.losses != null && (
            <div className="ri-pt-career-pills">
              <span>
                <GameBattleIcon size={14} />
                <b>{report.lifetime.wins.toLocaleString("en-IN")}W–{report.lifetime.losses.toLocaleString("en-IN")}L</b>
              </span>
              {report.lifetime.lifetimeWinRate != null && (
                <span>
                  Career WR <b>{report.lifetime.lifetimeWinRate}%</b>
                </span>
              )}
              {report.lifetime.threeCrownWins != null && (
                <span>
                  <GameCrownIcon size={14} />
                  <b>{report.lifetime.threeCrownWins.toLocaleString("en-IN")}</b> 3-crown
                </span>
              )}
            </div>
          )}
          {report.winRateHistory.length > 0 ? (
            <div className="ri-pt-bars" aria-label="Chronological battle win-rate windows">
              {report.winRateHistory.map((bucket) => {
                const tone = winToneClass(bucket.winRate);
                return (
                  <div className="ri-pt-bar-row is-win" key={bucket.label}>
                    <span className="ri-pt-bar-key">{bucket.label}</span>
                    <div className="ri-pt-bar-track">
                      <i className={`is-winrate ${tone}`} style={{ width: `${bucket.winRate}%` }} />
                    </div>
                    <strong className={`ri-pt-bar-val ${tone}`}>{bucket.winRate}% ({bucket.wins}-{bucket.losses})</strong>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="ri-muted ri-tiny">No decided battle history recorded yet (n = 0).</p>
          )}
        </div>
      </div>
    </section>
  );
}
