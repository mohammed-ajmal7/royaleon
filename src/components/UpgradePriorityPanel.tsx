"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpCircle,
  ArrowUpRight,
  Award,
  BookmarkCheck,
  Coins,
  Crosshair,
  Crown,
  Filter,
  Flame,
  Gauge,
  Layers,
  ListOrdered,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import type { Battle, Card } from "../lib/model";
import { computeBattleUpgradeBonus, summarizeCardBattleTelemetry } from "../lib/upgradeIntelligence";
import { CardFormIcon } from "./CardFormIcon";
import { ElixirIcon } from "./ElixirIcon";

export type UpgradePriorityScope = "collection" | "deck";

export type UpgradeCandidate = {
  card: Card;
  score: number;
  inSelectedDeck: boolean;
  reason: string;
  battleAppearances: number;
  battleWinRate: number | null;
};

export type RankUpgradeOptions = {
  scope?: UpgradePriorityScope;
  battles?: Battle[];
  playerTag?: string;
  useBattleSignals?: boolean;
};

const ROLE_PRIORITY_WEIGHTS: Record<string, number> = {
  "Win condition": 20,
  Spell: 16,
  "Heavy spell": 14,
  "Small spell": 14,
  "Tank killer": 11,
  "Air defense": 11,
  Building: 8,
  "Ground defense": 8,
  "Swarm control": 8,
  "Mini tank": 4,
  Support: 4,
  Pressure: 4,
  Cycle: 4,
};

function scoreGameplayValue(roles: string[]): { score: number; topRoles: string[] } {
  const valuedRoles = Array.from(new Set(roles))
    .filter((role) => (ROLE_PRIORITY_WEIGHTS[role] ?? 0) > 0)
    .sort((a, b) => (ROLE_PRIORITY_WEIGHTS[b] ?? 0) - (ROLE_PRIORITY_WEIGHTS[a] ?? 0));

  if (!valuedRoles.length) return { score: 0, topRoles: [] };
  const primary = ROLE_PRIORITY_WEIGHTS[valuedRoles[0]] ?? 0;
  const versatility = Math.min(4, (valuedRoles.length - 1) * 2);
  return { score: primary + versatility, topRoles: valuedRoles.slice(0, 2) };
}

/**
 * Ranks owned under-cap cards by potential level improvement, current level readiness,
 * and gameplay role value without giving automatic score priority for deck membership.
 */
export function rankUpgradePriorities(
  cards: Card[],
  deck: Card[],
  cap: number,
  options: RankUpgradeOptions = {},
): UpgradeCandidate[] {
  const scope = options.scope ?? "collection";
  const useBattleSignals = options.useBattleSignals ?? true;
  const safeCap = Math.max(1, cap);
  const deckIds = new Set(deck.map((d) => d.id));
  const seenIds = new Set<number>();
  const telemetrySummary =
    useBattleSignals && options.battles?.length
      ? summarizeCardBattleTelemetry(options.battles, options.playerTag)
      : null;

  return cards
    .filter((c) => {
      if (!c.owned || c.tower || c.level == null || !Number.isFinite(c.level) || c.level >= cap) {
        return false;
      }
      if (scope === "deck" && !deckIds.has(c.id)) return false;
      if (seenIds.has(c.id)) return false;
      seenIds.add(c.id);
      return true;
    })
    .map((card) => {
      const level = card.level as number;
      const gap = cap - level;
      const inSelectedDeck = deckIds.has(card.id);
      const improvementScore = Math.min(gap, 6) * 3;
      const levelReadiness = Math.round((Math.max(0, level) / safeCap) * 8);
      const { score: gameplayScore, topRoles } = scoreGameplayValue(card.roles ?? []);
      const telemetry = telemetrySummary?.byCardId.get(card.id);
      const battleBonus = computeBattleUpgradeBonus(telemetry, (card.roles ?? []).length);
      const score = improvementScore + levelReadiness + gameplayScore + battleBonus.score;

      const tags = [...topRoles, `${gap} ${gap === 1 ? "lvl" : "lvls"} below cap`];
      if (battleBonus.summary) tags.push(battleBonus.summary);
      if (inSelectedDeck) tags.push("Active deck");

      return {
        card,
        score,
        inSelectedDeck,
        reason: tags.join(" · "),
        battleAppearances: telemetry?.appearances ?? 0,
        battleWinRate: telemetry?.winRate ?? null,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.card.level ?? 0) - (b.card.level ?? 0) ||
        a.card.name.localeCompare(b.card.name),
    );
}

type SavedResources = {
  gold: number;
  wildCards: number;
  shards: number;
};

const RARITY_ORDER = ["Common", "Rare", "Epic", "Legendary", "Champion"];

function rarityKey(rarity?: string): string {
  const norm = (rarity ?? "").trim().toLowerCase();
  return RARITY_ORDER.find((r) => r.toLowerCase() === norm)?.toLowerCase() ?? "common";
}

function classifyTagTone(tag: string): string {
  if (tag === "Active deck") return "is-deck";
  if (tag.startsWith("Used ") || tag.endsWith("% WR") || tag.includes("decks")) return "is-battle";
  if (tag.includes("below cap")) return "is-gap";
  return "is-role";
}

function TagIcon({ tag }: { tag: string }) {
  if (tag === "Active deck") return <Swords size={11} aria-hidden="true" />;
  if (tag.startsWith("Used ") || tag.endsWith("% WR") || tag.includes("decks")) {
    return <TrendingUp size={11} aria-hidden="true" />;
  }
  if (tag.includes("below cap")) return <ArrowUpCircle size={11} aria-hidden="true" />;
  if (tag === "Win condition") return <Crown size={11} aria-hidden="true" />;
  if (tag.includes("Spell") || tag.includes("spell")) return <Flame size={11} aria-hidden="true" />;
  if (tag === "Tank killer" || tag === "Pressure") return <Crosshair size={11} aria-hidden="true" />;
  if (tag.includes("defense") || tag === "Building" || tag === "Mini tank") {
    return <Shield size={11} aria-hidden="true" />;
  }
  return <Zap size={11} aria-hidden="true" />;
}

function fmtCompact(n: number): string {
  return new Intl.NumberFormat("en-US", { notation: n >= 10000 ? "compact" : "standard" }).format(n);
}

type PlayerInventorySummary = {
  starPoints: number | null;
  totalDonations: number | null;
  totalCardCopies: number;
  unlockedEvos: number;
  unlockedHeroes: number;
  copiesByCardId: Map<number, number>;
};

function extractPlayerInventory(
  rawProfile: unknown,
  ownedNonTower: Card[],
): PlayerInventorySummary {
  const rawObj =
    rawProfile && typeof rawProfile === "object" && !Array.isArray(rawProfile)
      ? (rawProfile as Record<string, unknown>)
      : null;

  const numOrNull = (val: unknown): number | null =>
    typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : null;

  const copiesByCardId = new Map<number, number>();
  let totalCardCopies = 0;
  if (rawObj && Array.isArray(rawObj.cards)) {
    for (const entry of rawObj.cards) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const id = numOrNull(item.id);
      const count = numOrNull(item.count);
      if (id != null && count != null) {
        copiesByCardId.set(id, count);
        totalCardCopies += count;
      }
    }
  }

  return {
    starPoints: numOrNull(rawObj?.starPoints),
    totalDonations: numOrNull(rawObj?.totalDonations),
    totalCardCopies,
    unlockedEvos: ownedNonTower.filter((c) => c.evo === true).length,
    unlockedHeroes: ownedNonTower.filter((c) => c.hero === true).length,
    copiesByCardId,
  };
}

/** Upgrade planner prioritizing owned cards and live player inventory details. */
export function UpgradePriorityPanel({
  playerTag,
  cards,
  deck,
  cap,
  battles = [],
  rawProfile,
  onSelectCard,
}: {
  playerTag: string;
  cards: Card[];
  deck: Card[];
  cap: number;
  battles?: Battle[];
  rawProfile?: unknown;
  onSelectCard: (card: Card) => void;
}) {
  const [resource, setResource] = useState<SavedResources>({ gold: 0, wildCards: 0, shards: 0 });
  const [savedNotice, setSavedNotice] = useState("");
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [scope, setScope] = useState<UpgradePriorityScope>("collection");
  const [useBattleSignals, setUseBattleSignals] = useState(true);
  const [query, setQuery] = useState("");
  const [rarityFilter, setRarityFilter] = useState("All");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setSavedNotice("");
    setShowAll(false);
    try {
      const raw = window.localStorage.getItem("ri-preferences:" + playerTag);
      if (!raw) {
        setResource({ gold: 0, wildCards: 0, shards: 0 });
        return;
      }
      const parsed = JSON.parse(raw) as { resource?: Partial<SavedResources> };
      if (parsed?.resource) {
        setResource({
          gold: Math.max(0, Number(parsed.resource.gold) || 0),
          wildCards: Math.max(0, Number(parsed.resource.wildCards) || 0),
          shards: Math.max(0, Number(parsed.resource.shards) || 0),
        });
      } else {
        setResource({ gold: 0, wildCards: 0, shards: 0 });
      }
    } catch {
      setResource({ gold: 0, wildCards: 0, shards: 0 });
    }
  }, [playerTag]);

  function saveResources() {
    try {
      window.localStorage.setItem("ri-preferences:" + playerTag, JSON.stringify({ version: 1, resource }));
      setSavedNotice("Saved on device");
    } catch {
      setSavedNotice("Storage unavailable");
    }
  }

  const ranked = rankUpgradePriorities(cards, deck, cap, {
    scope,
    battles,
    playerTag,
    useBattleSignals,
  });

  const safeCap = Math.max(1, cap);
  const ownedNonTower = cards.filter((c) => c.owned && !c.tower && c.level != null);
  const maxedCount = ownedNonTower.filter((c) => (c.level ?? 0) >= cap).length;
  const deckNonTower = deck.filter((c) => !c.tower);
  const deckNeedCount = deckNonTower.filter((c) => c.level != null && c.level < cap).length;
  const inventory = extractPlayerInventory(rawProfile, ownedNonTower);

  const availableRarities = [
    "All",
    ...RARITY_ORDER.filter((r) => ranked.some((item) => rarityKey(item.card.rarity) === r.toLowerCase())),
  ];

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = ranked.filter((item) => {
    if (rarityFilter !== "All" && rarityKey(item.card.rarity) !== rarityFilter.toLowerCase()) {
      return false;
    }
    if (
      normalizedQuery &&
      !item.card.name.toLowerCase().includes(normalizedQuery) &&
      !item.reason.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  const isUnfiltered = rarityFilter === "All" && !normalizedQuery;
  const spotlight = isUnfiltered ? filtered.slice(0, 3) : [];
  const queueItems = isUnfiltered ? filtered.slice(3) : filtered;
  const visibleQueue = showAll ? queueItems : queueItems.slice(0, 27);
  const topPick = ranked[0];
  const hasVaultNotes = resource.gold > 0 || resource.wildCards > 0 || resource.shards > 0;

  return (
    <div className="ri-stack ri-up-shell">
      <section className="ri-panel ri-up-header-panel">
        <div className="ri-up-header">
          <div className="ri-up-title-block">
            <div className="ri-up-title-row">
              <h2><Sparkles size={17} aria-hidden="true" /> Upgrade Priority</h2>
              {battles.length > 0 && useBattleSignals && (
                <span className="ri-up-sample-pill">
                  <Swords size={12} aria-hidden="true" />
                  Sample: n={battles.length} battles
                </span>
              )}
            </div>
            <p>
              {scope === "deck"
                ? "Ranks under-cap deck cards by level, usage & role."
                : "Ranks owned under-cap cards by level, usage & role."}
            </p>
          </div>

          <div className="ri-up-controls">
            <div className="ri-up-control-group">
              <span className="ri-up-control-label">
                <Filter size={11} aria-hidden="true" /> Priority based on
              </span>
              <div className="ri-ownership-toggle" role="group" aria-label="Priority based on">
                <button
                  type="button"
                  className={scope === "collection" ? "is-active" : ""}
                  aria-pressed={scope === "collection"}
                  onClick={() => setScope("collection")}
                >
                  <Layers size={13} aria-hidden="true" /> Entire Collection
                </button>
                <button
                  type="button"
                  className={scope === "deck" ? "is-active" : ""}
                  aria-pressed={scope === "deck"}
                  onClick={() => setScope("deck")}
                >
                  <Swords size={13} aria-hidden="true" /> Current Deck Only
                </button>
              </div>
            </div>

            <div className="ri-up-control-group">
              <span className="ri-up-control-label">
                <Gauge size={11} aria-hidden="true" /> Ranking mode
              </span>
              <div className="ri-ownership-toggle" role="group" aria-label="Ranking mode">
                <button
                  type="button"
                  className={useBattleSignals ? "is-active" : ""}
                  aria-pressed={useBattleSignals}
                  onClick={() => setUseBattleSignals(true)}
                >
                  <TrendingUp size={13} aria-hidden="true" /> Battle Intelligence
                </button>
                <button
                  type="button"
                  className={!useBattleSignals ? "is-active" : ""}
                  aria-pressed={!useBattleSignals}
                  onClick={() => setUseBattleSignals(false)}
                >
                  <SlidersHorizontal size={13} aria-hidden="true" /> Level &amp; Role Only
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="ri-up-kpis">
          <div className="ri-up-kpi">
            <span className="ri-up-kpi-label"><Layers size={13} aria-hidden="true" /> Upgrade queue</span>
            <strong>{ranked.length}</strong>
            <small>{maxedCount} maxed at Lv {cap}</small>
          </div>

          <div className="ri-up-kpi">
            <span className="ri-up-kpi-label"><Swords size={13} aria-hidden="true" /> Active deck</span>
            <strong>{deckNeedCount} / {deckNonTower.length || 8}</strong>
            <small>{deckNeedCount === 0 ? "Deck at cap" : "Need upgrades"}</small>
          </div>

          <button
            type="button"
            className="ri-up-kpi is-interactive"
            disabled={!topPick}
            onClick={() => topPick && onSelectCard(topPick.card)}
          >
            <span className="ri-up-kpi-label"><Trophy size={13} aria-hidden="true" /> Next upgrade</span>
            <strong className="ri-up-kpi-card">
              {topPick?.card.image && (
                <img src={topPick.card.image} alt="" className="ri-up-kpi-mini-img" loading="lazy" />
              )}
              <span>{topPick ? topPick.card.name : "All maxed"}</span>
            </strong>
            <small>
              {topPick
                ? `Lv ${topPick.card.level} → ${(topPick.card.level ?? 0) + 1} · ${Math.round(topPick.score)} pts`
                : `Cap Lv ${cap} reached`}
            </small>
          </button>

          <button
            type="button"
            className={"ri-up-kpi is-interactive" + (resourcesOpen ? " is-open" : "")}
            aria-expanded={resourcesOpen}
            onClick={() => setResourcesOpen((prev) => !prev)}
          >
            <span className="ri-up-kpi-label">
              <img src="/game-icons/stats/star-level.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
              Player inventory
            </span>
            <strong>
              {inventory.starPoints != null
                ? `${fmtCompact(inventory.starPoints)} Star Pts`
                : inventory.totalCardCopies > 0
                  ? `${fmtCompact(inventory.totalCardCopies)} copies`
                  : hasVaultNotes
                    ? `${fmtCompact(resource.gold)} Gold`
                    : `${inventory.unlockedEvos} Evos`}
            </strong>
            <small>
              {inventory.totalCardCopies > 0
                ? `${fmtCompact(inventory.totalCardCopies)} card copies · ${inventory.unlockedEvos} Evos`
                : hasVaultNotes
                  ? `${resource.wildCards} Wild · ${resource.shards} Shards`
                  : `${inventory.unlockedEvos} Evos · ${inventory.unlockedHeroes} Heroes · Budget notes`}
            </small>
          </button>
        </div>

        {resourcesOpen && (
          <div className="ri-up-vault">
            <div className="ri-up-api-stats" aria-label="Fetched Clash Royale user details">
              {inventory.starPoints != null && (
                <span className="ri-up-api-pill">
                  <img src="/game-icons/stats/star-level.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
                  <span>Star Points: <strong>{fmtCompact(inventory.starPoints)}</strong></span>
                </span>
              )}
              {inventory.totalCardCopies > 0 && (
                <span className="ri-up-api-pill">
                  <img src="/game-icons/stats/count.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
                  <span>Card Copies: <strong>{fmtCompact(inventory.totalCardCopies)}</strong></span>
                </span>
              )}
              <span className="ri-up-api-pill">
                <CardFormIcon form="evolution" className="ri-up-inline-icon" decorative />
                <span>Evos Unlocked: <strong>{inventory.unlockedEvos}</strong></span>
              </span>
              <span className="ri-up-api-pill">
                <img src="/game-icons/card-forms/hero-coin.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
                <span>Heroes Unlocked: <strong>{inventory.unlockedHeroes}</strong></span>
              </span>
              {inventory.totalDonations != null && (
                <span className="ri-up-api-pill">
                  <Trophy size={12} aria-hidden="true" />
                  <span>Donations: <strong>{fmtCompact(inventory.totalDonations)}</strong></span>
                </span>
              )}
            </div>

            <p className="ri-up-api-note">
              Gold, Wild Cards, and Evolution Shards are private account balances not exposed by Clash Royale&apos;s public API. Track them optionally on this device:
            </p>

            <div className="ri-revamp-resource-bar">
              {(["gold", "wildCards", "shards"] as const).map((key) => (
                <label key={key} className="ri-field ri-field-small">
                  <span className="ri-up-vault-label">
                    {key === "gold" ? (
                      <Coins size={12} aria-hidden="true" />
                    ) : key === "wildCards" ? (
                      <img src="/game-icons/stats/count.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
                    ) : (
                      <CardFormIcon form="evolution" className="ri-up-inline-icon" decorative />
                    )}
                    {key === "wildCards" ? "Wild cards" : key === "shards" ? "Evo shards" : "Gold"}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={resource[key]}
                    onChange={(e) => {
                      setSavedNotice("");
                      setResource((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value) || 0) }));
                    }}
                  />
                </label>
              ))}
              <button type="button" className="ri-button-secondary" onClick={saveResources}>
                <BookmarkCheck size={14} aria-hidden="true" /> Save resources
              </button>
              {savedNotice && <span className="ri-tiny ri-muted">{savedNotice}</span>}
            </div>
          </div>
        )}
      </section>

      {ranked.length > 0 && (
        <div className="ri-up-toolbar">
          <label className="ri-up-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search card or role..."
              aria-label="Search upgrade candidates"
            />
            {query && (
              <button
                type="button"
                className="ri-up-search-clear"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </label>

          <div className="ri-up-rarity-pills" role="group" aria-label="Filter by rarity">
            {availableRarities.map((rarity) => (
              <button
                key={rarity}
                type="button"
                className={"ri-up-filter-pill" + (rarityFilter === rarity ? " is-active" : "")}
                onClick={() => setRarityFilter(rarity)}
              >
                {rarity !== "All" && (
                  <i className={"ri-up-rarity-dot is-" + rarity.toLowerCase()} aria-hidden="true" />
                )}
                <span>{rarity}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {spotlight.length > 0 && (
        <section className="ri-up-spotlight" aria-label="Top priority upgrades">
          {spotlight.map((item, idx) => {
            const level = item.card.level ?? 0;
            const pct = Math.min(100, Math.max(4, Math.round((level / safeCap) * 100)));
            const tags = Array.from(new Set(item.reason.split(" · ").filter(Boolean)));
            const copyCount = inventory.copiesByCardId.get(item.card.id);
            return (
              <article
                key={item.card.id}
                className={"ri-panel ri-up-spot-card" + (idx === 0 ? " is-top" : "")}
              >
                <div className="ri-up-spot-head">
                  <span className={"ri-up-rank-pill" + (idx === 0 ? " is-first" : "")}>
                    {idx === 0 ? <Crown size={12} aria-hidden="true" /> : <Award size={12} aria-hidden="true" />}
                    #{idx + 1} {idx === 0 ? "Top Pick" : "Priority"}
                  </span>
                  <div className="ri-up-spot-badges">
                    {item.inSelectedDeck && (
                      <span className="ri-up-deck-badge">
                        <Swords size={11} aria-hidden="true" /> Active Deck
                      </span>
                    )}
                    <span className="ri-up-score-pill">
                      <Gauge size={11} aria-hidden="true" /> {Math.round(item.score)} pts
                    </span>
                  </div>
                </div>

                <div className="ri-up-spot-main">
                  <div className="ri-up-thumb">
                    {item.card.image ? (
                      <img src={item.card.image} alt={item.card.name} className="ri-up-card-img" loading="lazy" />
                    ) : (
                      <span>{item.card.name.slice(0, 2)}</span>
                    )}
                    {!item.card.tower && (
                      <span className="ri-up-elixir">
                        <ElixirIcon cost={item.card.elixir} size={18} decorative />
                      </span>
                    )}
                  </div>

                  <div className="ri-up-spot-copy">
                    <div className="ri-up-name-line">
                      <strong>{item.card.name}</strong>
                      {item.card.evo === true && (
                        <CardFormIcon form="evolution" className="ri-up-form-icon" decorative />
                      )}
                      {item.card.hero === true && (
                        <CardFormIcon form="hero" className="ri-up-form-icon" decorative />
                      )}
                    </div>

                    <div className="ri-up-level-line">
                      <span className="ri-up-level-jump">
                        Lv {level} → <strong>{level + 1}</strong>
                      </span>
                      <span className={"ri-up-rarity-tag is-" + rarityKey(item.card.rarity)}>
                        <i className={"ri-up-rarity-dot is-" + rarityKey(item.card.rarity)} aria-hidden="true" />
                        {item.card.rarity}
                      </span>
                    </div>

                    <div className="ri-up-progress-track" aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="ri-up-tags">
                  {copyCount != null && (
                    <span className="ri-up-tag is-copies">
                      <img src="/game-icons/stats/count.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
                      <span>{fmtCompact(copyCount)} copies</span>
                    </span>
                  )}
                  {tags.map((tag) => (
                    <span key={tag} className={"ri-up-tag " + classifyTagTone(tag)}>
                      <TagIcon tag={tag} />
                      <span>{tag}</span>
                    </span>
                  ))}
                </div>

                <div className="ri-up-spot-foot">
                  <span className="ri-up-cap-caption">
                    <Target size={12} aria-hidden="true" /> Target cap: Lv {cap}
                  </span>
                  <button
                    type="button"
                    className="ri-text-button"
                    onClick={() => onSelectCard(item.card)}
                  >
                    Inspect <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      <section className="ri-panel ri-up-list-panel">
        {filtered.length ? (
          <>
            {queueItems.length > 0 && (
              <>
                <div className="ri-up-list-head">
                  <h3>
                    <ListOrdered size={15} aria-hidden="true" />
                    {isUnfiltered ? `Next in queue (${queueItems.length})` : `Matching cards (${filtered.length})`}
                  </h3>
                  {queueItems.length > 27 && (
                    <button
                      type="button"
                      className="ri-text-button"
                      onClick={() => setShowAll((prev) => !prev)}
                    >
                      {showAll ? "Show top 30" : `Show all ${filtered.length}`}
                    </button>
                  )}
                </div>

                <div className="ri-up-list">
                  {visibleQueue.map((item, i) => {
                    const rank = isUnfiltered ? i + 4 : i + 1;
                    const level = item.card.level ?? 0;
                    const pct = Math.min(100, Math.max(4, Math.round((level / safeCap) * 100)));
                    const tags = Array.from(new Set(item.reason.split(" · ").filter(Boolean)));
                    const copyCount = inventory.copiesByCardId.get(item.card.id);

                    return (
                      <div key={item.card.id} className="ri-up-row">
                        <span className="ri-up-row-rank">#{rank}</span>

                        <div className="ri-up-thumb is-sm">
                          {item.card.image ? (
                            <img src={item.card.image} alt={item.card.name} className="ri-up-card-img" loading="lazy" />
                          ) : (
                            <span>{item.card.name.slice(0, 2)}</span>
                          )}
                          {!item.card.tower && (
                            <span className="ri-up-elixir">
                              <ElixirIcon cost={item.card.elixir} size={15} decorative />
                            </span>
                          )}
                        </div>

                        <div className="ri-up-row-info">
                          <div className="ri-up-name-line">
                            <strong>{item.card.name}</strong>
                            {item.card.evo === true && (
                              <CardFormIcon form="evolution" className="ri-up-form-icon" decorative />
                            )}
                            {item.card.hero === true && (
                              <CardFormIcon form="hero" className="ri-up-form-icon" decorative />
                            )}
                            {item.inSelectedDeck && (
                              <span className="ri-up-deck-badge">
                                <Swords size={11} aria-hidden="true" /> Active Deck
                              </span>
                            )}
                          </div>

                          <div className="ri-up-tags">
                            {copyCount != null && (
                              <span className="ri-up-tag is-copies">
                                <img src="/game-icons/stats/count.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
                                <span>{fmtCompact(copyCount)} copies</span>
                              </span>
                            )}
                            {tags.map((tag) => (
                              <span key={tag} className={"ri-up-tag " + classifyTagTone(tag)}>
                                <TagIcon tag={tag} />
                                <span>{tag}</span>
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="ri-up-row-progress">
                          <span className="ri-up-level-jump">
                            Lv {level} → <strong>{level + 1}</strong>
                          </span>
                          <div className="ri-up-progress-track" aria-hidden="true">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                        </div>

                        <div className="ri-up-row-actions">
                          <span className="ri-up-score-pill">
                            <Gauge size={11} aria-hidden="true" /> {Math.round(item.score)} pts
                          </span>
                          <button
                            type="button"
                            className="ri-text-button"
                            onClick={() => onSelectCard(item.card)}
                          >
                            Inspect <ArrowUpRight size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {isUnfiltered && queueItems.length === 0 && (
              <p className="ri-muted ri-tiny" style={{ margin: 0 }}>
                Showing all {filtered.length} under-cap {filtered.length === 1 ? "card" : "cards"} in your current selection.
              </p>
            )}
          </>
        ) : ranked.length > 0 ? (
          <div className="ri-up-empty-filter">
            <p className="ri-muted">No ranked cards match your current search or rarity filter.</p>
            <button
              type="button"
              className="ri-button-secondary"
              onClick={() => {
                setQuery("");
                setRarityFilter("All");
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <p className="ri-muted">All matching cards are already at level cap ({cap}).</p>
        )}
      </section>
    </div>
  );
}
