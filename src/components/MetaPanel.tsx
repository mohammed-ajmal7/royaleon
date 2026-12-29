"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readApiJson } from "../lib/safeFetchJson";
import {
  Activity,
  ArrowUpRight,
  Calendar,
  Droplet,
  Flame,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Swords,
  X,
} from "lucide-react";
import { ARCHER_QUEEN_EVOLUTION_IMAGE, type Battle, type Card } from "../lib/model";
import {
  fetchSharedFormUsage,
  getCachedFormUsage,
  subscribeFormUsage,
  type FormUsageStats,
} from "../lib/formUsageClient";
import type { PublicPlayerProfile } from "../lib/playerComparison";
import { CardFormIcon } from "./CardFormIcon";
import {
  GameBattleIcon,
  GameCardsIcon,
  GameClanShieldIcon,
  GameRankedIcon,
  GameTournamentIcon,
  GameTrophyIcon,
} from "./GameIcons";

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

type MetaCardCategory = "all" | "evolution" | "hero";
type MetaCardSort = "winRate" | "wins" | "usage";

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

interface EncounteredCardMeta {
  name: string;
  count: number;
  wins: number;
  losses: number;
  image?: string;
  elixir: number | null;
}

function summarizeEncounteredWithStats(
  battles: Battle[],
  catalogByName: Map<string, Card>,
  limit = 10,
): EncounteredCardMeta[] {
  const map = new Map<string, EncounteredCardMeta>();
  for (const battle of battles) {
    const unique = new Map<string, Card>();
    for (const opp of battle.opponent) {
      for (const card of opp.cards) {
        if (!unique.has(card.name)) unique.set(card.name, card);
      }
    }
    for (const [name, card] of unique.entries()) {
      const cat = catalogByName.get(name.toLowerCase());
      const entry = map.get(name) ?? {
        name,
        count: 0,
        wins: 0,
        losses: 0,
        image: card.image ?? cat?.image,
        elixir: card.elixir ?? cat?.elixir ?? null,
      };
      entry.count += 1;
      if (battle.outcome === "win") entry.wins += 1;
      else if (battle.outcome === "loss") entry.losses += 1;
      if (!entry.image) entry.image = card.image ?? cat?.image;
      if (entry.elixir == null) entry.elixir = card.elixir ?? cat?.elixir ?? null;
      map.set(name, entry);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

interface GlobalCardRank {
  id: number;
  name: string;
  image?: string;
  fallbackImage?: string;
  elixir: number | null;
  rarity?: string;
  matches: number;
  wins: number;
  winRate: number | null;
  pickPct: number;
  category: MetaCardCategory;
}

export function buildGlobalCardLeaderboard(
  usage: FormUsageStats | null,
  catalog: Card[],
  category: MetaCardCategory,
  sortBy: MetaCardSort,
  limit = 12,
): GlobalCardRank[] {
  if (!usage) return [];
  const byId = new Map<number, Card>();
  for (const c of catalog) byId.set(c.id, c);

  const matchMap =
    category === "evolution"
      ? usage.evoMatches ?? usage.evolution
      : category === "hero"
        ? usage.heroMatches ?? usage.hero
        : usage.cardMatches ?? usage.cards ?? {};

  const winMap =
    category === "evolution"
      ? usage.evoWins
      : category === "hero"
        ? usage.heroWins
        : usage.cardWins;

  const pickBaseMap =
    category === "evolution"
      ? usage.evolution
      : category === "hero"
        ? usage.hero
        : usage.cards ?? matchMap;

  const denominator =
    category === "all"
      ? Math.max(1, usage.matchSampleSize ?? usage.sampleSize ?? 1)
      : Math.max(1, usage.matchSampleSize ?? usage.sampleSize ?? 1);

  const ids = new Set<number>([
    ...Object.keys(matchMap ?? {}).map(Number),
    ...Object.keys(pickBaseMap ?? {}).map(Number),
  ]);

  const rows: GlobalCardRank[] = [];
  for (const id of ids) {
    if (!Number.isFinite(id) || id <= 0) continue;
    const card = byId.get(id);
    const matches = Number(matchMap?.[id] ?? 0);
    const picks = Number(pickBaseMap?.[id] ?? matches);
    if (matches <= 0 && picks <= 0) continue;

    const wins = Number(winMap?.[id] ?? 0);
    const hasWinStats = Boolean(winMap && matches > 0);
    const winRate = hasWinStats ? (wins / matches) * 100 : null;
    const countForPct = matches > 0 ? matches : picks;
    const pickPct = Math.min(100, (countForPct / denominator) * 100);
    const isArcherQueenEvo =
      category === "evolution" && (id === 26000072 || card?.name === "Archer Queen");
    const image =
      category === "evolution"
        ? (isArcherQueenEvo
            ? card?.evolutionImage ?? ARCHER_QUEEN_EVOLUTION_IMAGE
            : card?.evolutionImage ?? card?.image)
        : category === "hero"
          ? card?.heroImage ?? card?.image
          : card?.image;
    const fallbackImage = isArcherQueenEvo ? ARCHER_QUEEN_EVOLUTION_IMAGE : card?.image;

    rows.push({
      id,
      name: card?.name ?? `Card #${id}`,
      image,
      fallbackImage,
      elixir: card?.elixir ?? null,
      rarity: card?.rarity,
      matches: countForPct,
      wins,
      winRate,
      pickPct,
      category,
    });
  }

  return rows
    .sort((a, b) => {
      if (sortBy === "winRate") {
        return (
          (b.winRate ?? -1) - (a.winRate ?? -1) ||
          b.wins - a.wins ||
          b.matches - a.matches ||
          a.name.localeCompare(b.name)
        );
      }
      if (sortBy === "wins") {
        return (
          b.wins - a.wins ||
          (b.winRate ?? -1) - (a.winRate ?? -1) ||
          b.matches - a.matches ||
          a.name.localeCompare(b.name)
        );
      }
      return (
        b.matches - a.matches ||
        b.wins - a.wins ||
        (b.winRate ?? -1) - (a.winRate ?? -1) ||
        a.name.localeCompare(b.name)
      );
    })
    .slice(0, limit);
}

/** Futuristic live global Ranked & Trophy Road command center, card/form power meta, deck scouting, events, and opponent radar. */
export function MetaPanel({
  battles,
  catalog = [],
  onInspectPlayer,
  onUseDeck,
  initialUsage = null,
}: {
  battles: Battle[];
  catalog?: Card[];
  onInspectPlayer: (tag: string) => void;
  onUseDeck?: (cards: Card[]) => void;
  initialUsage?: FormUsageStats | null;
}) {
  const [data, setData] = useState<RankingsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [board, setBoard] = useState<"ranked" | "trophyRoad">("ranked");
  const [leaderQuery, setLeaderQuery] = useState("");
  const [leaderLimit, setLeaderLimit] = useState<number>(20);

  const [usage, setUsage] = useState<FormUsageStats | null>(
    () => initialUsage ?? getCachedFormUsage(),
  );
  const [usageLoading, setUsageLoading] = useState(false);
  const [cardCategory, setCardCategory] = useState<MetaCardCategory>("all");
  const [cardSort, setCardSort] = useState<MetaCardSort>("winRate");
  const [cardLimit, setCardLimit] = useState<number>(12);

  const [scoutTag, setScoutTag] = useState<string | null>(null);
  const [scoutProfile, setScoutProfile] = useState<PublicPlayerProfile | null>(null);
  const [scoutLoading, setScoutLoading] = useState(false);
  const [scoutError, setScoutError] = useState("");

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function loadRankings() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/rankings");
      const json = await readApiJson<RankingsPayload>(res, "Unable to load global rankings.");
      if (mountedRef.current) setData(json);
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Unable to load global rankings.");
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }

  async function loadUsage(fresh = false) {
    setUsageLoading(true);
    try {
      const json = await fetchSharedFormUsage({ fresh });
      if (mountedRef.current && json) {
        setUsage(json);
      }
    } catch {
      // Optional live telemetry; failure leaves the panel functional.
    } finally {
      if (mountedRef.current) setUsageLoading(false);
    }
  }

  async function handleScoutPlayer(tag: string) {
    if (scoutTag === tag && scoutProfile) {
      setScoutTag(null);
      return;
    }
    setScoutTag(tag);
    setScoutProfile(null);
    setScoutError("");
    setScoutLoading(true);
    try {
      const res = await fetch("/api/scout", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: tag.trim() }),
      });
      const profile = await readApiJson<PublicPlayerProfile>(res, "Unable to load player deck.");
      setScoutProfile(profile);
    } catch (err) {
      setScoutError(err instanceof Error ? err.message : "Unable to load player deck.");
    } finally {
      setScoutLoading(false);
    }
  }

  useEffect(() => {
    const unsubscribe = subscribeFormUsage((next) => {
      if (mountedRef.current && !initialUsage) setUsage(next);
    });
    void loadRankings();
    if (!initialUsage) void loadUsage(false);
    return unsubscribe;
  }, [initialUsage]);

  const catalogByName = useMemo(() => {
    const map = new Map<string, Card>();
    for (const c of catalog) map.set(c.name.toLowerCase(), c);
    return map;
  }, [catalog]);

  const ownedIdSet = useMemo(() => {
    const set = new Set<number>();
    for (const c of catalog) {
      if (c.owned) set.add(c.id);
    }
    return set;
  }, [catalog]);

  const encountered = useMemo(
    () => summarizeEncounteredWithStats(battles, catalogByName, 10),
    [battles, catalogByName],
  );

  const globalCards = useMemo(
    () => buildGlobalCardLeaderboard(usage, catalog, cardCategory, cardSort, cardLimit),
    [usage, catalog, cardCategory, cardSort, cardLimit],
  );

  const rawLeaders = data ? (board === "ranked" ? data.ranked : data.trophyRoad) : [];
  const queryNorm = leaderQuery.trim().toLowerCase();
  const filteredLeaders = useMemo(() => {
    const list = queryNorm
      ? rawLeaders.filter(
          (e) =>
            e.name.toLowerCase().includes(queryNorm) ||
            e.tag.toLowerCase().includes(queryNorm) ||
            (e.clan?.name ?? "").toLowerCase().includes(queryNorm),
        )
      : rawLeaders;
    return list.slice(0, leaderLimit);
  }, [rawLeaders, queryNorm, leaderLimit]);

  const podium = !queryNorm && filteredLeaders.length >= 3 ? filteredLeaders.slice(0, 3) : [];
  const rankedLeaderOne = data?.ranked[0];
  const trophyLeaderOne = data?.trophyRoad[0];
  const topThreat = encountered[0];

  const avgScoutElixir = useMemo(() => {
    if (!scoutProfile?.deck.length) return null;
    const costs = scoutProfile.deck
      .map((c) => c.elixir)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    if (!costs.length) return null;
    return (costs.reduce((s, v) => s + v, 0) / costs.length).toFixed(2);
  }, [scoutProfile]);

  return (
    <div className="ri-stack">
      {/* Futuristic Telemetry Command Strip */}
      <section className="ri-panel ri-meta-telemetry" aria-label="Meta telemetry overview">
        <div className="ri-meta-tele-head">
          <div className="ri-meta-tele-title">
            <span className="ri-meta-live-pill">
              <span className="ri-meta-live-dot" aria-hidden="true" />
              LIVE TELEMETRY
            </span>
            <h2>Global Meta Command</h2>
          </div>
          <button
            type="button"
            className="ri-button-secondary ri-meta-refresh-btn"
            disabled={loading || usageLoading}
            onClick={() => {
              void loadRankings();
              void loadUsage(true);
            }}
          >
            <RefreshCw size={13} className={loading || usageLoading ? "ri-spin" : ""} aria-hidden="true" />
            <span>Sync telemetry</span>
          </button>
        </div>

        <div className="ri-meta-kpi-grid">
          <div className="ri-meta-kpi is-gold">
            <span className="ri-meta-kpi-label"><GameRankedIcon size={15} /> #1 Ranked</span>
            <strong>{rankedLeaderOne ? rankedLeaderOne.name : loading ? "Loading…" : "—"}</strong>
            <small>
              {rankedLeaderOne
                ? `${fmt(num(rankedLeaderOne, "eloRating") ?? num(rankedLeaderOne, "trophies"))} medals`
                : "Global PoL ladder"}
            </small>
          </div>

          <div className="ri-meta-kpi is-blue">
            <span className="ri-meta-kpi-label"><GameTrophyIcon size={15} /> #1 Trophy Road</span>
            <strong>{trophyLeaderOne ? trophyLeaderOne.name : loading ? "Loading…" : "—"}</strong>
            <small>
              {trophyLeaderOne ? `${fmt(num(trophyLeaderOne, "trophies"))} trophies` : "Global trophy cap"}
            </small>
          </div>

          <div className="ri-meta-kpi is-violet">
            <span className="ri-meta-kpi-label"><GameCardsIcon size={15} /> Global Card Sample</span>
            <strong>
              {usage ? fmt(usage.matchSampleSize ?? usage.sampleSize) : usageLoading ? "Scanning…" : "—"}
            </strong>
            <small>
              {usage
                ? `${fmt(usage.sampleSize)} ranked decks indexed`
                : "Live Evo, Hero & Card rates"}
            </small>
          </div>

          <div className="ri-meta-kpi is-emerald">
            <span className="ri-meta-kpi-label"><GameBattleIcon size={15} /> Top Foe Threat</span>
            <strong>{topThreat ? topThreat.name : "No battle data"}</strong>
            <small>
              {topThreat
                ? `${topThreat.count}/${battles.length} matches (${Math.round((topThreat.count / Math.max(1, battles.length)) * 100)}%)`
                : `${data?.events.length ?? 0} active events`}
            </small>
          </div>
        </div>
      </section>

      {/* Global Card, Evolution & Hero Power Rankings */}
      <section className="ri-panel ri-meta-cards-panel" aria-label="Global Card Meta">
        <div className="ri-section-title ri-meta-cards-head">
          <div>
            <h2>
              <Flame size={18} aria-hidden="true" /> Global Card &amp; Form Meta{" "}
              {globalCards.length > 0 && <span className="ri-count-pill">Top {globalCards.length}</span>}
            </h2>
            <p>Live win rates and pick shares across ranked top-ladder matches.</p>
          </div>
          <div className="ri-meta-card-controls">
            <div className="ri-ownership-toggle" role="group" aria-label="Card form meta category">
              <button
                type="button"
                aria-pressed={cardCategory === "all"}
                className={cardCategory === "all" ? "is-active" : ""}
                onClick={() => setCardCategory("all")}
              >
                All Cards
              </button>
              <button
                type="button"
                aria-pressed={cardCategory === "evolution"}
                className={cardCategory === "evolution" ? "is-active" : ""}
                onClick={() => setCardCategory("evolution")}
              >
                Evolutions
              </button>
              <button
                type="button"
                aria-pressed={cardCategory === "hero"}
                className={cardCategory === "hero" ? "is-active" : ""}
                onClick={() => setCardCategory("hero")}
              >
                Heroes
              </button>
            </div>
            <div className="ri-ownership-toggle" role="group" aria-label="Card meta metric">
              <button
                type="button"
                aria-pressed={cardSort === "winRate"}
                className={cardSort === "winRate" ? "is-active" : ""}
                onClick={() => setCardSort("winRate")}
              >
                Win %
              </button>
              <button
                type="button"
                aria-pressed={cardSort === "wins"}
                className={cardSort === "wins" ? "is-active" : ""}
                onClick={() => setCardSort("wins")}
              >
                Most Wins
              </button>
              <button
                type="button"
                aria-pressed={cardSort === "usage"}
                className={cardSort === "usage" ? "is-active" : ""}
                onClick={() => setCardSort("usage")}
              >
                Most Used
              </button>
            </div>
          </div>
        </div>

        {usageLoading && !usage ? (
          <p className="ri-muted">Scanning global ranked card telemetry…</p>
        ) : globalCards.length > 0 ? (
          <>
            <div className="ri-meta-card-grid">
              {globalCards.map((item, idx) => {
                const wrTone =
                  item.winRate == null ? "" : item.winRate >= 50 ? "is-win" : "is-loss";
                return (
                  <div className="ri-meta-card-tile" key={`${item.category}-${item.id}`}>
                    <span className={"ri-rank-badge ri-meta-card-rank" + (idx < 3 ? ` is-top-${idx + 1}` : "")}>
                      #{idx + 1}
                    </span>
                    <div className="ri-meta-card-art">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          loading="lazy"
                          onError={(e) => {
                            const el = e.currentTarget;
                            if (
                              item.fallbackImage &&
                              item.fallbackImage !== item.image &&
                              el.dataset.fb !== "1"
                            ) {
                              el.dataset.fb = "1";
                              el.src = item.fallbackImage;
                            }
                          }}
                        />
                      ) : (
                        <Sparkles size={16} aria-hidden="true" />
                      )}
                      {item.elixir != null && <span className="ri-threat-elixir">{item.elixir}</span>}
                      {item.category !== "all" && (
                        <span className="ri-meta-card-form-tag">
                          <CardFormIcon form={item.category} decorative />
                        </span>
                      )}
                    </div>
                    <div className="ri-meta-card-body">
                      <div className="ri-meta-card-top">
                        <strong>{item.name}</strong>
                        {item.winRate != null && (
                          <span className={`ri-bi-wr-pill ${wrTone}`}>
                            {item.winRate.toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <div className="ri-meta-freq-bar" aria-hidden="true">
                        <span style={{ width: `${Math.min(100, Math.max(8, item.pickPct))}%` }} />
                      </div>
                      <div className="ri-meta-card-sub">
                        <span>{item.pickPct.toFixed(1)}% pick</span>
                        <span>n={fmt(item.matches)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {globalCards.length >= 12 && (
              <div className="ri-meta-more-row">
                <button
                  type="button"
                  className="ri-button-secondary"
                  onClick={() => setCardLimit((n) => (n === 12 ? 24 : 12))}
                >
                  {cardLimit === 12 ? "Show top 24 cards" : "Show top 12 cards"}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="ri-empty-inline">
            <Activity size={16} aria-hidden="true" />
            <span>Live card telemetry will populate automatically when ranked stats are available.</span>
          </div>
        )}
      </section>

      {/* Global Leaderboards + Top-3 Podium + Inline Deck Scout */}
      <section className="ri-panel ri-meta-board-panel">
        <div className="ri-section-title">
          <div>
            <h2>
              <GameTournamentIcon size={20} /> Global Leaderboards{" "}
              {filteredLeaders.length > 0 && <span className="ri-count-pill">Top {filteredLeaders.length}</span>}
            </h2>
            <p>Scout any pro’s live deck or open their full profile.</p>
          </div>
          <div className="ri-row ri-revamp-meta-controls">
            <div className="ri-ownership-toggle" role="group" aria-label="Leaderboard mode">
              <button
                type="button"
                aria-pressed={board === "ranked"}
                className={board === "ranked" ? "is-active" : ""}
                onClick={() => setBoard("ranked")}
              >
                <GameRankedIcon size={15} /> Ranked
              </button>
              <button
                type="button"
                aria-pressed={board === "trophyRoad"}
                className={board === "trophyRoad" ? "is-active" : ""}
                onClick={() => setBoard("trophyRoad")}
              >
                <GameTrophyIcon size={15} /> Trophy Road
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

        {rawLeaders.length > 0 && (
          <div className="ri-meta-leader-toolbar">
            <label className="ri-meta-search-box">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter global leaderboard"
                placeholder="Search player, #tag, or clan…"
                value={leaderQuery}
                onChange={(e) => setLeaderQuery(e.target.value)}
              />
              {leaderQuery && (
                <button
                  type="button"
                  className="ri-meta-search-clear"
                  aria-label="Clear search"
                  onClick={() => setLeaderQuery("")}
                >
                  <X size={13} />
                </button>
              )}
            </label>
            <div className="ri-ownership-toggle" role="group" aria-label="Leaderboard display limit">
              {[20, 50, 100].map((lim) => (
                <button
                  key={lim}
                  type="button"
                  aria-pressed={leaderLimit === lim}
                  className={leaderLimit === lim ? "is-active" : ""}
                  onClick={() => setLeaderLimit(lim)}
                >
                  Top {lim}
                </button>
              ))}
            </div>
          </div>
        )}

        {podium.length === 3 && (
          <div className="ri-meta-podium" aria-label="Top 3 global podium">
            {podium.map((entry, idx) => {
              const rank = num(entry, "rank") ?? idx + 1;
              const score =
                board === "ranked"
                  ? num(entry, "eloRating") ?? num(entry, "trophies")
                  : num(entry, "trophies");
              const isScouting = scoutTag === entry.tag;
              return (
                <article className={`ri-meta-podium-card is-rank-${rank}`} key={entry.tag}>
                  <div className="ri-meta-podium-head">
                    <span className={`ri-rank-badge is-top-${rank}`}>#{rank}</span>
                    <strong className="ri-meta-podium-score ri-inline-metric">
                      {board === "ranked" ? <GameRankedIcon size={15} /> : <GameTrophyIcon size={15} />}
                      {fmt(score)}
                    </strong>
                  </div>
                  <div className="ri-meta-podium-body">
                    <strong>{entry.name}</strong>
                    <small className="ri-muted">
                      {entry.clan?.name ? entry.clan.name : entry.tag}
                    </small>
                  </div>
                  <div className="ri-meta-podium-actions">
                    <button
                      type="button"
                      className={"ri-bi-use-btn" + (isScouting ? " is-active" : "")}
                      onClick={() => void handleScoutPlayer(entry.tag)}
                    >
                      <Layers size={12} aria-hidden="true" />
                      <span>{isScouting ? "Hide deck" : "Deck"}</span>
                    </button>
                    <button
                      type="button"
                      className="ri-text-button"
                      onClick={() => onInspectPlayer(entry.tag)}
                    >
                      Profile <ArrowUpRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {scoutTag && (
          <div className="ri-meta-scout-drawer" aria-label="Scouted player deck">
            <div className="ri-meta-scout-head">
              <div>
                <strong>
                  {scoutProfile ? `${scoutProfile.name}’s Live Deck` : `Scouting ${scoutTag}…`}
                </strong>
                {scoutProfile && (
                  <small className="ri-muted">
                    {scoutProfile.tag}
                    {scoutProfile.clan ? ` · ${scoutProfile.clan}` : ""}
                    {avgScoutElixir ? ` · ${avgScoutElixir} elixir` : ""}
                    {ownedIdSet.size > 0
                      ? ` · ${scoutProfile.deck.filter((c) => ownedIdSet.has(c.id)).length}/8 owned`
                      : ""}
                  </small>
                )}
              </div>
              <div className="ri-meta-scout-actions">
                {onUseDeck && scoutProfile?.deck.length === 8 && (
                  <button
                    type="button"
                    className="ri-button ri-meta-use-deck-btn"
                    onClick={() => onUseDeck(scoutProfile.deck)}
                  >
                    <Layers size={13} aria-hidden="true" />
                    <span>Load in Decks</span>
                  </button>
                )}
                {scoutProfile && (
                  <button
                    type="button"
                    className="ri-button-secondary"
                    onClick={() => onInspectPlayer(scoutProfile.tag)}
                  >
                    Inspect profile
                  </button>
                )}
                <button
                  type="button"
                  className="ri-close"
                  aria-label="Close scouted deck"
                  onClick={() => setScoutTag(null)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {scoutLoading && <p className="ri-muted ri-tiny">Fetching player’s active 8-card deck…</p>}
            {scoutError && <div className="ri-alert" role="alert">{scoutError}</div>}

            {scoutProfile && scoutProfile.deck.length > 0 && (
              <div className="ri-meta-scout-deck">
                {scoutProfile.deck.map((c, i) => (
                  <div className="ri-bi-card-mini ri-meta-scout-card" key={`${c.id}-${i}`} title={`${c.name}${c.level != null ? ` · Lv ${c.level}` : ""}`}>
                    {c.image ? <img src={c.image} alt={c.name} loading="lazy" /> : <span>{c.name.slice(0, 3)}</span>}
                    {c.elixir != null && (
                      <span className="ri-meta-scout-cost">
                        <Droplet size={9} aria-hidden="true" />
                        {c.elixir}
                      </span>
                    )}
                    {c.level != null && <span className="ri-bi-card-lv">Lv {c.level}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {loading && !data && <p className="ri-muted">Loading global standings…</p>}
        {error && <div className="ri-alert" role="alert">{error}</div>}

        {filteredLeaders.length > 0 ? (
          <div className="ri-revamp-leader-list">
            {filteredLeaders.map((entry, idx) => {
              const rank = num(entry, "rank") ?? idx + 1;
              const score =
                board === "ranked"
                  ? num(entry, "eloRating") ?? num(entry, "trophies")
                  : num(entry, "trophies");
              const isScouting = scoutTag === entry.tag;
              return (
                <div className="ri-revamp-leader-row ri-meta-leader-row-pro" key={entry.tag}>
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
                          <GameClanShieldIcon size={13} />
                          <span>{entry.clan.name}</span>
                        </>
                      )}
                    </small>
                  </div>
                  <div className="ri-revamp-score-col">
                    <strong className="ri-revamp-score ri-inline-metric">
                      {board === "ranked" ? (
                        <GameRankedIcon size={15} />
                      ) : (
                        <GameTrophyIcon size={15} />
                      )}
                      {fmt(score)}
                    </strong>
                    <small className="ri-muted ri-tiny">
                      {board === "ranked" ? "medals" : "trophies"}
                    </small>
                  </div>
                  <div className="ri-meta-leader-actions">
                    <button
                      type="button"
                      className={"ri-bi-use-btn" + (isScouting ? " is-active" : "")}
                      onClick={() => void handleScoutPlayer(entry.tag)}
                    >
                      <Layers size={12} aria-hidden="true" />
                      <span>{isScouting ? "Hide" : "Deck"}</span>
                    </button>
                    <button
                      type="button"
                      className="ri-text-button"
                      onClick={() => onInspectPlayer(entry.tag)}
                    >
                      Inspect <ArrowUpRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          data && !loading && (
            <p className="ri-muted">
              {queryNorm ? "No ranked players match your search." : "No standings returned for this mode."}
            </p>
          )
        )}
      </section>

      <div className="ri-revamp-two-col">
        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><Calendar size={17} aria-hidden="true" /> Active Events</h2>
              <p>Live challenges &amp; tournament modes.</p>
            </div>
            {data?.events.length ? <span className="ri-count-pill">{data.events.length}</span> : null}
          </div>
          {data?.events.length ? (
            <div className="ri-revamp-facts">
              {data.events.map((event, idx) => {
                const gameMode = event.gameMode as { name?: string } | undefined;
                const title = String(event.title ?? event.name ?? gameMode?.name ?? "In-game event");
                const modeLabel = String(gameMode?.name ?? "Event");
                const maxLosses = num(event, "maxLosses");
                return (
                  <div className="ri-revamp-fact ri-meta-event-card" key={String(event.eventTag ?? event.id ?? idx)}>
                    <div>
                      <strong>{title}</strong>
                      {maxLosses != null && <small className="ri-muted"> · {maxLosses} loss limit</small>}
                    </div>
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
              <h2><GameBattleIcon size={19} /> Opponent Meta</h2>
              <p>Most-faced cards ({battles.length} {battles.length === 1 ? "battle" : "battles"}).</p>
            </div>
          </div>
          {encountered.length > 0 ? (
            <div className="ri-meta-freq-list">
              {encountered.map((item) => {
                const pct = battles.length > 0 ? Math.round((item.count / battles.length) * 100) : 0;
                const decided = item.wins + item.losses;
                const wr = decided > 0 ? Math.round((item.wins / decided) * 100) : null;
                return (
                  <div className="ri-meta-freq-row ri-meta-opp-row" key={item.name}>
                    <div className="ri-meta-opp-art">
                      {item.image ? <img src={item.image} alt={item.name} loading="lazy" /> : <Swords size={14} aria-hidden="true" />}
                    </div>
                    <div className="ri-meta-opp-body">
                      <div className="ri-meta-freq-head">
                        <strong>{item.name}</strong>
                        <span className="ri-inline-metric">
                          <span>{item.count}/{battles.length} ({pct}%)</span>
                          {wr != null && (
                            <span className={`ri-threat-wr ${wr >= 50 ? "is-win" : "is-loss"}`}>
                              · {wr}% vs
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="ri-meta-freq-bar" aria-hidden="true">
                        <span style={{ width: `${Math.min(100, Math.max(4, pct))}%` }} />
                      </div>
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
