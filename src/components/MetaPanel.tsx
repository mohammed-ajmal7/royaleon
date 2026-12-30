"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readApiJson } from "../lib/safeFetchJson";
import {
  ArrowUpRight,
  Calendar,
  Droplet,
  Flame,
  Heart,
  Layers,
  RefreshCw,
  Sparkles,
} from "./GameGlyphs";
import { ARCHER_QUEEN_EVOLUTION_IMAGE, type Battle, type Card } from "../lib/model";
import {
  fetchSharedFormUsage,
  getCachedFormUsage,
  subscribeFormUsage,
  type FormUsageStats,
} from "../lib/formUsageClient";
import type { PublicPlayerProfile } from "../lib/playerComparison";
import { usePlayerFavourites } from "../lib/playerFavourites";
import { CardFormIcon } from "./CardFormIcon";
import { ArenaLoader, BusyIcon, InlineLoader, ShapeLoader, SyncStrip } from "./ArenaLoader";
import { CharacterArt, FavouritePortrait } from "./CharacterArt";
import {
  GameBattleIcon,
  GameCardsIcon,
  GameClanShieldIcon,
  GameRankedIcon,
  GameTournamentIcon,
  GameTrophyIcon,
} from "./GameIcons";
import { PhoneMore, PhonePage } from "./PhoneKit";
import { Button, CardImage, CloseButton, EmptyState, Fill, Notice, PanelHead, SearchField, Segment, Segmented } from "./ui";
import { KeepButton } from "./VaultKit";
import { useLiveData } from "../lib/useLiveData";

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
  onShowAll,
  onUseDeck,
  initialUsage = null,
}: {
  battles: Battle[];
  catalog?: Card[];
  onInspectPlayer: (tag: string) => void;
  /** Opens the whole Ranked leaderboard. */
  onShowAll?: () => void;
  onUseDeck?: (cards: Card[]) => void;
  initialUsage?: FormUsageStats | null;
}) {
  const { data, loading, refreshing, error, reload: loadRankings } = useLiveData<RankingsPayload>(
    "rankings",
    () => fetch("/api/rankings").then((res) => readApiJson<RankingsPayload>(res, "Unable to load global rankings.")),
  );
  const syncing = loading || refreshing;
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

  /** Only the player asked for last is shown, whichever answer comes in last. */
  const scoutTurn = useRef(0);
  async function handleScoutPlayer(tag: string) {
    if (scoutTag === tag && scoutProfile) {
      setScoutTag(null);
      return;
    }
    const turn = ++scoutTurn.current;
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
      if (turn === scoutTurn.current) setScoutProfile(profile);
    } catch (err) {
      if (turn === scoutTurn.current) setScoutError(err instanceof Error ? err.message : "Unable to load player deck.");
    } finally {
      if (turn === scoutTurn.current) setScoutLoading(false);
    }
  }

  useEffect(() => {
    const unsubscribe = subscribeFormUsage((next) => {
      if (mountedRef.current && !initialUsage) setUsage(next);
    });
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
  // The podium already shows the top three, so the list carries on from fourth.
  const listedLeaders = filteredLeaders.slice(podium.length);
  const favourites = usePlayerFavourites(useMemo(() => filteredLeaders.map((entry) => entry.tag), [filteredLeaders]));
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
      <PhonePage on="now">
      <section className="ri-panel ri-meta-telemetry" aria-label="Meta telemetry overview">
        <SyncStrip active={refreshing || (usageLoading && !!usage)} />
        <div className="ri-meta-tele-head">
          <div className="ri-meta-tele-title">
            <span className="ri-meta-live-pill">
              <span className="ri-meta-live-dot" aria-hidden="true" />
              LIVE TELEMETRY
            </span>
            <h2>Global Meta Command</h2>
          </div>
          <Button
            variant="secondary"
            className="ri-meta-refresh-btn"
            disabled={syncing || usageLoading}
            onClick={() => {
              void loadRankings();
              void loadUsage(true);
            }}
          >
            <BusyIcon busy={syncing || usageLoading} size={18}><RefreshCw size={13} aria-hidden="true" /></BusyIcon>
            <span>Sync telemetry</span>
          </Button>
        </div>

        <div className="ri-meta-kpi-grid">
          <div className="ri-meta-kpi is-gold">
            <span className="ri-meta-kpi-label"><GameRankedIcon size={15} /> #1 Ranked</span>
            {rankedLeaderOne && favourites.get(rankedLeaderOne.tag) && <CharacterArt className="ri-kpi-character" name={favourites.get(rankedLeaderOne.tag)!.name} image={favourites.get(rankedLeaderOne.tag)!.image} />}
            <strong>{rankedLeaderOne ? rankedLeaderOne.name : loading ? <InlineLoader>Loading</InlineLoader> : "—"}</strong>
            <small>
              {rankedLeaderOne
                ? `${fmt(num(rankedLeaderOne, "eloRating") ?? num(rankedLeaderOne, "trophies"))} medals`
                : "Global PoL ladder"}
            </small>
          </div>

          <div className="ri-meta-kpi is-blue">
            <span className="ri-meta-kpi-label"><GameTrophyIcon size={15} /> #1 Trophy Road</span>
            <strong>{trophyLeaderOne ? trophyLeaderOne.name : loading ? <InlineLoader>Loading</InlineLoader> : "—"}</strong>
            <small>
              {trophyLeaderOne ? `${fmt(num(trophyLeaderOne, "trophies"))} trophies` : loading ? "Global trophy ladder" : "No leader published right now"}
            </small>
          </div>

          <div className="ri-meta-kpi is-violet">
            <span className="ri-meta-kpi-label"><GameCardsIcon size={15} /> Global Card Sample</span>
            <strong>
              {usage ? fmt(usage.matchSampleSize ?? usage.sampleSize) : usageLoading ? <InlineLoader>Scanning</InlineLoader> : "—"}
            </strong>
            <small>
              {usage
                ? `${fmt(usage.sampleSize)} ranked decks indexed`
                : "Live Evo, Hero & Card rates"}
            </small>
          </div>

          <div className="ri-meta-kpi is-emerald">
            <span className="ri-meta-kpi-label"><GameBattleIcon size={15} /> Top Foe Threat</span>
            {topThreat && <CharacterArt className="ri-kpi-character" name={topThreat.name} image={topThreat.image} />}
            <strong>{topThreat ? topThreat.name : "No battle data"}</strong>
            <small>
              {topThreat
                ? `${topThreat.count}/${battles.length} matches (${Math.round((topThreat.count / Math.max(1, battles.length)) * 100)}%)`
                : `${data?.events.length ?? 0} active events`}
            </small>
          </div>
        </div>
      </section>
      </PhonePage>

      {/* Global Card, Evolution & Hero Power Rankings */}
      <PhonePage on="cards">
      <section className="ri-panel ri-meta-cards-panel" aria-label="Global Card Meta">
        <PanelHead
          className="ri-meta-cards-head"
          title={<><Flame size={18} aria-hidden="true" /> Global Card &amp; Form Meta{" "}
              {globalCards.length > 0 && <span className="ri-count-pill">Top {globalCards.length}</span>}</>}
          sub="Live win rates and pick shares across ranked top-ladder matches."
        >
          <div className="ri-meta-card-controls">
            <Segmented label="Card form meta category">
              <Segment active={cardCategory === "all"} onClick={() => setCardCategory("all")}>
                All Cards
              </Segment>
              <Segment active={cardCategory === "evolution"} onClick={() => setCardCategory("evolution")}>
                Evolutions
              </Segment>
              <Segment active={cardCategory === "hero"} onClick={() => setCardCategory("hero")}>
                Heroes
              </Segment>
            </Segmented>
            <Segmented label="Card meta metric">
              <Segment active={cardSort === "winRate"} onClick={() => setCardSort("winRate")}>
                Win %
              </Segment>
              <Segment active={cardSort === "wins"} onClick={() => setCardSort("wins")}>
                Most Wins
              </Segment>
              <Segment active={cardSort === "usage"} onClick={() => setCardSort("usage")}>
                Most Used
              </Segment>
            </Segmented>
          </div>
        </PanelHead>

        {usageLoading && !usage ? (
          <ShapeLoader shape="tiles" count={12} label="Scanning ranked decks from the top players" />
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
                        <CardImage src={item.image} fallback={item.fallbackImage} alt={item.name} />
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
                        <Fill pct={Math.max(8, item.pickPct)} />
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
                <Button variant="secondary" onClick={() => setCardLimit((n) => (n === 12 ? 24 : 12))}>
                  {cardLimit === 12 ? "Show top 24 cards" : "Show top 12 cards"}
                </Button>
              </div>
            )}
          </>
        ) : (
          <EmptyState character="Goblins">Live card telemetry will populate automatically when ranked stats are available.</EmptyState>
        )}
      </section>
      </PhonePage>

      {/* Global Leaderboards + Top-3 Podium + Inline Deck Scout */}
      <PhonePage on="players">
      <section className="ri-panel ri-meta-board-panel">
        <PanelHead
          title={<><GameTournamentIcon size={20} /> Global Leaderboards{" "}
              {filteredLeaders.length > 0 && <span className="ri-count-pill">Top {filteredLeaders.length}</span>}</>}
          sub="Scout any pro’s live deck or open their full profile."
        >
          <div className="ri-row ri-revamp-meta-controls">
            <Segmented label="Leaderboard mode">
              <Segment active={board === "ranked"} onClick={() => setBoard("ranked")}>
                <GameRankedIcon size={15} /> Ranked
              </Segment>
              <Segment active={board === "trophyRoad"} onClick={() => setBoard("trophyRoad")}>
                <GameTrophyIcon size={15} /> Trophy Road
              </Segment>
            </Segmented>
            <Button
              variant="plain"
              className="ri-refresh"
              aria-label="Refresh rankings"
              disabled={syncing}
              onClick={() => void loadRankings()}
            >
              <BusyIcon busy={syncing} size={20}><RefreshCw size={14} aria-hidden="true" /></BusyIcon>
            </Button>
            {onShowAll && <Button variant="secondary" className="is-small" aria-label="Show all: Top players" onClick={onShowAll}>Show all</Button>}
          </div>
        </PanelHead>

        {rawLeaders.length > 0 && (
          <div className="ri-meta-leader-toolbar">
            <SearchField label="Filter global leaderboard" placeholder="Search player, #tag, or clan…" value={leaderQuery} onChange={setLeaderQuery} />
            <Segmented label="Leaderboard display limit">
              {[20, 50, 100].map((lim) => (
                <Segment active={leaderLimit === lim} key={lim} onClick={() => setLeaderLimit(lim)}>
                  Top {lim}
                </Segment>
              ))}
            </Segmented>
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
                  <CharacterArt className="ri-podium-character" name={favourites.get(entry.tag)?.name ?? ["Prince", "Knight", "Bandit"][idx]} image={favourites.get(entry.tag)?.image} />
                  <div className="ri-meta-podium-body">
                    <strong>{entry.name}</strong>
                    <small className="ri-muted">
                      {entry.clan?.name ? entry.clan.name : entry.tag}
                    </small>
                    {favourites.get(entry.tag) && <small className="ri-podium-favourite"><Heart size={13} aria-hidden="true" /> {favourites.get(entry.tag)!.name}</small>}
                  </div>
                  <div className="ri-meta-podium-actions">
                    <Button
                      variant="secondary"
                      className={"is-small" + (isScouting ? " is-active" : "")}
                      busy={isScouting && scoutLoading}
                      onClick={() => void handleScoutPlayer(entry.tag)}
                    >
                      <Layers size={12} aria-hidden="true" />
                      <span>{isScouting ? "Hide deck" : "Deck"}</span>
                    </Button>
                    <KeepButton compact player={{ tag: entry.tag, name: entry.name }} />
                    <Button variant="text" onClick={() => onInspectPlayer(entry.tag)}>
                      Profile <ArrowUpRight size={13} aria-hidden="true" />
                    </Button>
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
                  <Button className="ri-meta-use-deck-btn" onClick={() => onUseDeck(scoutProfile.deck)}>
                    <Layers size={13} aria-hidden="true" />
                    <span>Load in Decks</span>
                  </Button>
                )}
                {scoutProfile && <KeepButton player={scoutProfile} />}
                {scoutProfile && (
                  <Button variant="secondary" onClick={() => onInspectPlayer(scoutProfile.tag)}>
                    Inspect profile
                  </Button>
                )}
                <CloseButton label="Close scouted deck" onClick={() => setScoutTag(null)} />
              </div>
            </div>

            {scoutLoading && <ArenaLoader variant="deck" label="Scouting their deck" />}
            {scoutError && !scoutLoading && <Notice onRetry={() => { const tag = scoutTag; setScoutTag(null); if (tag) void handleScoutPlayer(tag); }}>{scoutError}</Notice>}

            {scoutProfile && scoutProfile.deck.length > 0 && (
              <div className="ri-meta-scout-deck">
                {scoutProfile.deck.map((c, i) => (
                  <div className="ri-bi-card-mini ri-meta-scout-card" key={`${c.id}-${i}`} title={`${c.name}${c.level != null ? ` · Lv ${c.level}` : ""}`}>
                    {c.image ? <CardImage src={c.image} alt={c.name} /> : <span>{c.name.slice(0, 3)}</span>}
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

        {loading && !data && <ShapeLoader count={10} label="Loading global standings" />}
        {error && <Notice title="The standings could not be loaded" retrying={syncing} onRetry={() => void loadRankings()}>{error}</Notice>}

        {filteredLeaders.length > 0 ? (
          <PhoneMore first={7} total={listedLeaders.length} what="players">
          <div className="ri-revamp-leader-list ri-pm-list">
            {listedLeaders.map((entry, idx) => {
              const rank = num(entry, "rank") ?? podium.length + idx + 1;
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
                  <FavouritePortrait favourite={favourites.get(entry.tag)} size={42} />
                  <div className="ri-revamp-leader-info">
                    <strong>{entry.name}</strong>
                    <small className="ri-muted ri-inline-metric">
                      <span className="ri-hide-phone">{entry.tag}</span>
                      {entry.clan?.name && (
                        <>
                          <span className="ri-hide-phone">·</span>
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
                    <Button
                      variant="secondary"
                      className={"is-small ri-icon-phone" + (isScouting ? " is-active" : "")}
                      aria-label={(isScouting ? "Hide deck of " : "Show deck of ") + entry.name}
                      busy={isScouting && scoutLoading}
                      onClick={() => void handleScoutPlayer(entry.tag)}
                    >
                      <Layers size={12} aria-hidden="true" />
                      <span>{isScouting ? "Hide" : "Deck"}</span>
                    </Button>
                    <KeepButton compact player={{ tag: entry.tag, name: entry.name }} />
                    <Button variant="text" className="ri-icon-phone" aria-label={"Inspect " + entry.name} onClick={() => onInspectPlayer(entry.tag)}>
                      <span>Inspect</span> <ArrowUpRight size={14} aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          </PhoneMore>
        ) : (
          data && !loading && (
            <EmptyState title={queryNorm ? "No player matches" : "No standings right now"}>
              {queryNorm ? "Try another name, tag or clan." : "The game has not published this board. Try the other one."}
            </EmptyState>
          )
        )}
      </section>
      </PhonePage>

      <PhonePage on="now">
      <div className="ri-revamp-two-col">
        <section className="ri-panel">
          <PanelHead
            title={<><Calendar size={17} aria-hidden="true" /> Active Events</>}
            sub={<>Live challenges &amp; tournament modes.</>}
          >
            {data?.events.length ? <span className="ri-count-pill">{data.events.length}</span> : null}
          </PanelHead>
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
          ) : loading ? (
            <ShapeLoader count={5} label="Loading events" />
          ) : (
            <EmptyState character="Goblins">No active events returned.</EmptyState>
          )}
        </section>

        <section className="ri-panel">
          <PanelHead
            title={<><GameBattleIcon size={19} /> Opponent Meta</>}
            sub={<>Most-faced cards ({battles.length} {battles.length === 1 ? "battle" : "battles"}).</>}
          />
          {encountered.length > 0 ? (
            <div className="ri-meta-freq-list">
              {encountered.map((item) => {
                const pct = battles.length > 0 ? Math.round((item.count / battles.length) * 100) : 0;
                const decided = item.wins + item.losses;
                const wr = decided > 0 ? Math.round((item.wins / decided) * 100) : null;
                return (
                  <div className="ri-meta-freq-row ri-meta-opp-row" key={item.name}>
                    <div className="ri-meta-opp-art">
                      <CharacterArt name={item.name} image={item.image} />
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
                        <Fill pct={Math.max(4, pct)} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState character="Goblins">Load a player with battles to track encountered cards.</EmptyState>
          )}
        </section>
      </div>
      </PhonePage>
    </div>
  );
}
