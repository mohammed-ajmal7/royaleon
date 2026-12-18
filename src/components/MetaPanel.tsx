"use client";

import { useEffect, useState } from "react";
import { readApiJson } from "../lib/safeFetchJson";
import { ArrowUpRight, Calendar, Crown, Globe2, RefreshCw, Shield, Swords, Trophy } from "lucide-react";
import type { Battle } from "../lib/model";

type RankingEntry = {
  tag: string;
  name: string;
  rank?: number;
  eloRating?: number;
  trophies?: number;
  clan?: { name?: string };
  [key: string]: unknown;
};

type RankingsPayload = {
  ranked: RankingEntry[];
  trophyRoad: RankingEntry[];
  events: Record<string, unknown>[];
  warnings: string[];
};

function num(source: unknown, key: string): number | null {
  if (!source || typeof source !== "object") return null;
  const val = (source as Record<string, unknown>)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

const fmt = (n: number | null) => (n == null ? "—" : n.toLocaleString("en-IN"));

/** Summarizes the opponent cards most frequently encountered in recent battles. */
export function summarizeEncounteredCards(battles: Battle[], limit = 10) {
  const counts = new Map<string, number>();
  for (const battle of battles) {
    const uniqueInMatch = new Set(battle.opponent.flatMap((p) => p.cards.map((c) => c.name)));
    for (const cardName of uniqueInMatch) {
      counts.set(cardName, (counts.get(cardName) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

/** Live global Ranked & Trophy Road leaderboards, current events, and encounter trends. */
export function MetaPanel({
  battles,
  onInspectPlayer,
}: {
  battles: Battle[];
  onInspectPlayer: (tag: string) => void;
}) {
  const [data, setData] = useState<RankingsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [board, setBoard] = useState<"ranked" | "trophyRoad">("ranked");

  async function loadRankings() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/rankings");
      const json = await readApiJson<RankingsPayload>(res, "Unable to load global rankings.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load global rankings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRankings();
  }, []);

  const encountered = summarizeEncounteredCards(battles, 10);
  const leaders = data ? (board === "ranked" ? data.ranked : data.trophyRoad).slice(0, 20) : [];

  return (
    <div className="ri-stack">
      <section className="ri-panel">
        <div className="ri-section-title">
          <div>
            <h2>
              <Globe2 size={18} aria-hidden="true" /> Global Leaderboards{" "}
              {leaders.length > 0 && <span className="ri-count-pill">Top {leaders.length}</span>}
            </h2>
            <p>Live global standings — tap any player to inspect.</p>
          </div>
          <div className="ri-row ri-revamp-meta-controls">
            <div className="ri-ownership-toggle" role="group" aria-label="Leaderboard mode">
              <button
                type="button"
                aria-pressed={board === "ranked"}
                className={board === "ranked" ? "is-active" : ""}
                onClick={() => setBoard("ranked")}
              >
                <Crown size={13} aria-hidden="true" /> Ranked
              </button>
              <button
                type="button"
                aria-pressed={board === "trophyRoad"}
                className={board === "trophyRoad" ? "is-active" : ""}
                onClick={() => setBoard("trophyRoad")}
              >
                <Trophy size={13} aria-hidden="true" /> Trophy Road
              </button>
            </div>
            <button
              type="button"
              className="ri-refresh"
              aria-label="Refresh rankings"
              disabled={loading}
              onClick={() => void loadRankings()}
            >
              <RefreshCw size={14} className={loading ? "ri-spin" : ""} aria-hidden="true" />
            </button>
          </div>
        </div>

        {loading && !data && <p className="ri-muted">Loading global standings…</p>}
        {error && <div className="ri-alert" role="alert">{error}</div>}

        {leaders.length > 0 ? (
          <div className="ri-revamp-leader-list">
            {leaders.map((entry, idx) => {
              const rank = num(entry, "rank") ?? idx + 1;
              const score = board === "ranked"
                ? (num(entry, "eloRating") ?? num(entry, "trophies"))
                : num(entry, "trophies");
              return (
                <div className="ri-revamp-leader-row" key={entry.tag}>
                  <span className={"ri-rank-badge" + (rank <= 3 ? ` is-top-${rank}` : "")}>
                    #{rank}
                  </span>
                  <div className="ri-revamp-leader-info">
                    <strong>{entry.name}</strong>
                    <small className="ri-muted ri-inline-metric">
                      <span>{entry.tag}</span>
                      {entry.clan?.name && (
                        <>
                          <span>·</span>
                          <Shield size={11} aria-hidden="true" />
                          <span>{entry.clan.name}</span>
                        </>
                      )}
                    </small>
                  </div>
                  <div className="ri-revamp-score-col">
                    <strong className="ri-revamp-score ri-inline-metric">
                      {board === "ranked" ? (
                        <Crown size={13} aria-hidden="true" />
                      ) : (
                        <Trophy size={13} aria-hidden="true" />
                      )}
                      {fmt(score)}
                    </strong>
                    <small className="ri-muted ri-tiny">
                      {board === "ranked" ? "medals" : "trophies"}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="ri-text-button"
                    onClick={() => onInspectPlayer(entry.tag)}
                  >
                    Inspect <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          data && !loading && <p className="ri-muted">No standings returned for this mode.</p>
        )}
      </section>

      <div className="ri-revamp-two-col">
        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><Calendar size={17} aria-hidden="true" /> Active Events</h2>
              <p>Live challenges &amp; tournament modes.</p>
            </div>
          </div>
          {data?.events.length ? (
            <div className="ri-revamp-facts">
              {data.events.map((event, idx) => {
                const gameMode = event.gameMode as { name?: string } | undefined;
                const title = String(event.title ?? event.name ?? gameMode?.name ?? "In-game event");
                const modeLabel = String(gameMode?.name ?? "Event");
                return (
                  <div className="ri-revamp-fact" key={String(event.eventTag ?? event.id ?? idx)}>
                    <span>{title}</span>
                    <strong className="ri-status">{modeLabel}</strong>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ri-empty-inline">
              <Calendar size={16} aria-hidden="true" />
              <span>{loading ? "Loading events…" : "No active events returned."}</span>
            </div>
          )}
        </section>

        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><Swords size={17} aria-hidden="true" /> Opponent Meta</h2>
              <p>Most-faced cards ({battles.length} {battles.length === 1 ? "battle" : "battles"}).</p>
            </div>
          </div>
          {encountered.length > 0 ? (
            <div className="ri-meta-freq-list">
              {encountered.map(([cardName, count]) => {
                const pct = battles.length > 0 ? Math.round((count / battles.length) * 100) : 0;
                return (
                  <div className="ri-meta-freq-row" key={cardName}>
                    <div className="ri-meta-freq-head">
                      <strong>{cardName}</strong>
                      <span>{count}/{battles.length} ({pct}%)</span>
                    </div>
                    <div className="ri-meta-freq-bar" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, Math.max(4, pct))}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ri-empty-inline">
              <Swords size={16} aria-hidden="true" />
              <span>Load a player with battles to track encountered cards.</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
