"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Calendar, Crown, Globe2, RefreshCw } from "lucide-react";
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Unable to load global rankings.");
      setData(json as RankingsPayload);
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
            <h2><Globe2 size={18} aria-hidden="true" /> Global Leaderboards</h2>
            <p>Inspect top ladder players and load any profile or deck directly.</p>
          </div>
          <div className="ri-row ri-revamp-meta-controls">
            <div className="ri-ownership-toggle" role="group" aria-label="Leaderboard mode">
              <button
                type="button"
                aria-pressed={board === "ranked"}
                className={board === "ranked" ? "is-active" : ""}
                onClick={() => setBoard("ranked")}
              >
                Ranked
              </button>
              <button
                type="button"
                aria-pressed={board === "trophyRoad"}
                className={board === "trophyRoad" ? "is-active" : ""}
                onClick={() => setBoard("trophyRoad")}
              >
                Trophy Road
              </button>
            </div>
            <button
              type="button"
              className="ri-refresh"
              aria-label="Refresh rankings"
              disabled={loading}
              onClick={() => void loadRankings()}
            >
              <RefreshCw size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        {loading && !data && <p className="ri-muted">Loading official global rankings…</p>}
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
                  <span className="ri-revamp-rank">#{rank}</span>
                  <div className="ri-revamp-leader-info">
                    <strong>{entry.name}</strong>
                    <small className="ri-muted">
                      {entry.tag}
                      {entry.clan?.name ? " · " + entry.clan.name : ""}
                    </small>
                  </div>
                  <strong className="ri-revamp-score">{fmt(score)}</strong>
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
          data && !loading && <p className="ri-muted">No current standings were returned for this mode.</p>
        )}
      </section>

      <div className="ri-revamp-two-col">
        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><Calendar size={17} aria-hidden="true" /> Active In-Game Events</h2>
              <p>Official challenges & special events live right now.</p>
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
                    <strong>{modeLabel}</strong>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="ri-muted">
              {loading ? "Loading active events…" : "No active events were returned by the API."}
            </p>
          )}
        </section>

        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><Crown size={17} aria-hidden="true" /> Your Encountered Meta</h2>
              <p>Most frequent opponent cards across {battles.length} observed battles.</p>
            </div>
          </div>
          {encountered.length > 0 ? (
            <div className="ri-revamp-facts">
              {encountered.map(([cardName, count]) => (
                <div className="ri-revamp-fact" key={cardName}>
                  <span>{cardName}</span>
                  <strong>{count}/{battles.length} games</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="ri-muted">Load a player with recent battles to see opponent card frequency.</p>
          )}
        </section>
      </div>
    </div>
  );
}
