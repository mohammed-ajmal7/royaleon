"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Handshake,
  Layers3,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { Card, Snapshot } from "../lib/model";
import { deckLink, key } from "../lib/engine";
import type { LiveCandidate } from "../lib/liveDeckLab";
import type { LiveMeta } from "../lib/liveMeta";
import type { MechanicsCatalog } from "../lib/mechanics";
import { applySpecialSlotAssignments } from "../lib/specialDeckSlots";
import {
  archetypeDisplayLabel,
  classifyDeckArchetype,
  computeDeckReadiness,
  computeEvoHeroUnlockImpact,
  findSmartDeckSwaps,
  formatDeckShareSummary,
  sortAndFilterGlobalCandidates,
  type DeckArchetypeFilter,
  type DeckReadinessFilter,
  type DeckSortMode,
} from "../lib/globalFinderEnhancements";
import { DeckCombosStrip } from "./DeckCombosStrip";
import { LiveCandidateEvidence } from "./LiveMetaPanel";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import { ElixirIcon } from "./ElixirIcon";

type CardTypeTab = "all" | "win" | "evo" | "hero" | "champion";
type CardSortBy = "level" | "usage" | "az" | "elixir-asc" | "elixir-desc";

type SavedDeckBookmark = {
  id: string;
  title: string;
  cards: Card[];
  savedAt: string;
};

const BOOKMARK_STORAGE_PREFIX = "royaleon:global-bookmarks:";

function readBookmarks(playerTag: string): SavedDeckBookmark[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BOOKMARK_STORAGE_PREFIX + playerTag);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeBookmarks(playerTag: string, items: SavedDeckBookmark[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BOOKMARK_STORAGE_PREFIX + playerTag, JSON.stringify(items.slice(0, 24)));
  } catch {
    // Ignore quota errors
  }
}

type Props = {
  player: Snapshot;
  deck: Card[];
  preferenceCards: Card[];
  includeIds: number[];
  excludeIds: number[];
  onIncludeChange: (next: number[]) => void;
  onExcludeChange: (next: number[]) => void;
  meta: LiveMeta | null;
  candidates: LiveCandidate[];
  mechanics: MechanicsCatalog | null;
  busy: boolean;
  onChoose: (cards: Card[]) => void;
};

/**
 * Cosmic Deck Finder Studio combining RoyaleTools-inspired UX (8-slot With/Without
 * drawer, Ready Now / Upgrade badges, interactive card swap, shareable card preview,
 * bookmarks) while fixing RoyaleTools' UX faults (no SSR reload, inline filters,
 * role/synergy-ranked swaps, Evo/Hero unlock impact, unlimited Show More).
 */
export function GlobalDeckFinderStudio({
  player,
  deck,
  preferenceCards,
  includeIds,
  excludeIds,
  onIncludeChange,
  onExcludeChange,
  meta,
  candidates,
  mechanics,
  busy,
  onChoose,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pickMode, setPickMode] = useState<"with" | "without">("with");
  const [cardType, setCardType] = useState<CardTypeTab>("all");
  const [cardSort, setCardSort] = useState<CardSortBy>("level");
  const [cardQuery, setCardQuery] = useState("");
  const [undoState, setUndoState] = useState<{ include: number[]; exclude: number[]; label: string } | null>(null);

  const [sortMode, setSortMode] = useState<DeckSortMode>("ready");
  const [archetypeFilter, setArchetypeFilter] = useState<DeckArchetypeFilter>("all");
  const [readinessFilter, setReadinessFilter] = useState<DeckReadinessFilter>("all");
  const [visibleLimit, setVisibleLimit] = useState(6);

  const [swapping, setSwapping] = useState<{ deckKey: string; cardId: number } | null>(null);
  const [swapQuery, setSwapQuery] = useState("");
  const [swapSort, setSwapSort] = useState<"smart" | "level" | "az">("smart");
  const [editedDecks, setEditedDecks] = useState<Record<string, Card[]>>({});

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{ title: string; cards: Card[] } | null>(null);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [bookmarks, setBookmarks] = useState<SavedDeckBookmark[]>([]);

  useEffect(() => {
    setBookmarks(readBookmarks(player.tag));
    setEditedDecks({});
    setSwapping(null);
    setVisibleLimit(6);
  }, [player.tag]);

  useEffect(() => {
    setVisibleLimit(6);
  }, [candidates, archetypeFilter, readinessFilter, sortMode, showSavedOnly]);

  const cardById = useMemo(
    () => new Map(preferenceCards.map((c) => [c.id, c])),
    [preferenceCards],
  );
  const usageById = useMemo(
    () => new Map((meta?.usage ?? []).map((u) => [u.id, u.count])),
    [meta?.usage],
  );

  const includedCards = useMemo(
    () =>
      applySpecialSlotAssignments(
        includeIds.map((id) => cardById.get(id)).filter((c): c is Card => Boolean(c)),
      ),
    [includeIds, cardById],
  );
  const excludedCards = useMemo(
    () => excludeIds.map((id) => cardById.get(id)).filter((c): c is Card => Boolean(c)),
    [excludeIds, cardById],
  );

  const specialSelectedCount = includedCards.filter(
    (c) => c.evo === true || c.hero === true || c.rarity.toLowerCase() === "champion",
  ).length;

  const pickerCards = useMemo(() => {
    const q = cardQuery.trim().toLowerCase();
    return preferenceCards
      .filter((c) => {
        if (q && !c.name.toLowerCase().includes(q)) return false;
        if (cardType === "win") return c.roles.includes("Win condition");
        if (cardType === "evo") return c.evo === true || c.hasEvolution === true;
        if (cardType === "hero") return c.hero === true || c.hasHero === true;
        if (cardType === "champion") return c.rarity.toLowerCase() === "champion";
        return true;
      })
      .sort((a, b) => {
        if (cardSort === "az") return a.name.localeCompare(b.name);
        if (cardSort === "elixir-asc") return (a.elixir ?? 99) - (b.elixir ?? 99) || a.name.localeCompare(b.name);
        if (cardSort === "elixir-desc") return (b.elixir ?? 0) - (a.elixir ?? 0) || a.name.localeCompare(b.name);
        if (cardSort === "usage") {
          return (
            (usageById.get(b.id) ?? 0) - (usageById.get(a.id) ?? 0) ||
            (b.level ?? 0) - (a.level ?? 0) ||
            a.name.localeCompare(b.name)
          );
        }
        return (
          (b.level ?? 0) - (a.level ?? 0) ||
          (usageById.get(b.id) ?? 0) - (usageById.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name)
        );
      });
  }, [preferenceCards, cardQuery, cardType, cardSort, usageById]);

  function saveUndo(label: string) {
    setUndoState({ include: [...includeIds], exclude: [...excludeIds], label });
  }

  function handlePickCard(card: Card) {
    if (pickMode === "with") {
      if (includeIds.includes(card.id)) {
        saveUndo(`Removed ${card.name}`);
        onIncludeChange(includeIds.filter((id) => id !== card.id));
        return;
      }
      if (includeIds.length >= 8) return;
      saveUndo(`Added ${card.name}`);
      onIncludeChange([...includeIds, card.id]);
      if (excludeIds.includes(card.id)) {
        onExcludeChange(excludeIds.filter((id) => id !== card.id));
      }
    } else {
      if (excludeIds.includes(card.id)) {
        saveUndo(`Included ${card.name} back`);
        onExcludeChange(excludeIds.filter((id) => id !== card.id));
        return;
      }
      saveUndo(`Excluded ${card.name}`);
      onExcludeChange([...excludeIds, card.id]);
      if (includeIds.includes(card.id)) {
        onIncludeChange(includeIds.filter((id) => id !== card.id));
      }
    }
  }

  function handleClearAllFilters() {
    if (includeIds.length === 0 && excludeIds.length === 0) return;
    saveUndo(`Cleared ${includeIds.length} With + ${excludeIds.length} Without`);
    onIncludeChange([]);
    onExcludeChange([]);
  }

  function handleUndo() {
    if (!undoState) return;
    onIncludeChange(undoState.include);
    onExcludeChange(undoState.exclude);
    setUndoState(null);
  }

  function handleSurpriseMe() {
    const winCons = preferenceCards.filter(
      (c) => c.roles.includes("Win condition") && !excludeIds.includes(c.id),
    );
    const pool = winCons.length > 0 ? winCons : preferenceCards.filter((c) => !excludeIds.includes(c.id));
    if (!pool.length) return;
    const nextCard = pool.find((c) => !includeIds.includes(c.id)) ?? pool[0];
    if (!nextCard || includeIds.includes(nextCard.id)) return;
    saveUndo(`Surprise pick: ${nextCard.name}`);
    onIncludeChange(includeIds.length >= 8 ? [nextCard.id] : [...includeIds, nextCard.id]);
  }

  const unlockImpact = useMemo(
    () => computeEvoHeroUnlockImpact(meta, player.cards, 5),
    [meta, player.cards],
  );

  const filteredCandidates = useMemo(
    () =>
      sortAndFilterGlobalCandidates(candidates, player.cards, player.cap, {
        sortMode,
        archetype: archetypeFilter,
        readiness: readinessFilter,
      }),
    [candidates, player.cards, player.cap, sortMode, archetypeFilter, readinessFilter],
  );

  const bookmarkSet = useMemo(() => new Set(bookmarks.map((b) => b.id)), [bookmarks]);

  function toggleBookmark(title: string, cards: Card[]) {
    const id = key(cards);
    const exists = bookmarks.some((b) => b.id === id);
    const next = exists
      ? bookmarks.filter((b) => b.id !== id)
      : [{ id, title, cards, savedAt: new Date().toISOString() }, ...bookmarks];
    setBookmarks(next);
    writeBookmarks(player.tag, next);
  }

  async function copyShareText(copyKey: string, title: string, cards: Card[]) {
    const readiness = computeDeckReadiness(cards, player.cards, player.cap);
    const payload = `${formatDeckShareSummary(title, cards, readiness)}\n${deckLink(cards)}`;
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      // Clipboard API may not exist in headless/SSR tests
    }
    setCopiedId(copyKey);
    window.setTimeout(() => setCopiedId((prev) => (prev === copyKey ? null : prev)), 2000);
  }

  const shownCandidates = showSavedOnly
    ? filteredCandidates.filter((item) => {
        const baseKey = key(item.candidate.cards);
        const liveCards = editedDecks[baseKey] ?? item.candidate.cards;
        return bookmarkSet.has(key(liveCards));
      })
    : filteredCandidates;

  const visibleCandidates = shownCandidates.slice(0, visibleLimit);

  return (
    <div className="ri-rt-studio">
      {/* 8-Slot Visual Deck Builder + With / Without Picker (Fixes RoyaleTools Faults #1, #2, #3, #11) */}
      <section className="ri-rt-picker-shell" aria-label="Visual card filter studio">
        <div className="ri-rt-picker-head">
          <div className="ri-rt-slot-strip" aria-label="Selected deck filter slots">
            {Array.from({ length: 8 }, (_, slotIdx) => {
              const picked = includedCards[slotIdx];
              const art = picked ? activeCardArt(picked) : undefined;
              const isEvo = picked?.specialSlot === "Evolution";
              const isHero = picked?.specialSlot === "Hero" || picked?.rarity.toLowerCase() === "champion";
              const isWild = picked?.specialSlot === "Wild";
              return (
                <button
                  key={slotIdx}
                  type="button"
                  className={
                    "ri-rt-slot-box" +
                    (picked ? " is-filled" : "") +
                    (isEvo ? " is-evo" : isHero ? " is-hero" : isWild ? " is-wild" : "")
                  }
                  title={picked ? `Remove ${picked.name} from With filter` : `Slot ${slotIdx + 1} (tap Pick cards)`}
                  onClick={() => {
                    if (picked) {
                      saveUndo(`Removed ${picked.name}`);
                      onIncludeChange(includeIds.filter((id) => id !== picked.id));
                    } else {
                      setPickMode("with");
                      setDrawerOpen(true);
                    }
                  }}
                >
                  {picked ? (
                    <>
                      {art && <img src={art} alt="" />}
                      <span className="ri-rt-slot-remove" aria-hidden="true">
                        ×
                      </span>
                    </>
                  ) : (
                    <span>{slotIdx + 1}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="ri-rt-picker-actions">
            <span className="ri-rt-special-counter">
              EVO / Hero {Math.min(3, specialSelectedCount)} of 3
            </span>
            <button
              type="button"
              className="ri-button-secondary ri-rt-compact-btn"
              disabled={busy}
              onClick={handleSurpriseMe}
            >
              <Shuffle size={13} aria-hidden="true" /> Surprise me
            </button>
            <button
              type="button"
              className={"ri-button-secondary ri-rt-compact-btn" + (drawerOpen ? " is-active" : "")}
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen((v) => !v)}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>
                {drawerOpen
                  ? "Hide catalog"
                  : includeIds.length || excludeIds.length
                    ? `${includeIds.length} With · ${excludeIds.length} Without`
                    : "Pick cards"}
              </span>
              {drawerOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {(includeIds.length > 0 || excludeIds.length > 0) && (
              <button
                type="button"
                className="ri-text-button ri-rt-clear-btn"
                onClick={handleClearAllFilters}
              >
                <Trash2 size={13} aria-hidden="true" /> Clear all
              </button>
            )}
            {undoState && (
              <button
                type="button"
                className="ri-text-button ri-rt-undo-btn"
                onClick={handleUndo}
              >
                <Undo2 size={13} aria-hidden="true" /> Undo
              </button>
            )}
          </div>
        </div>

        {/* Clean single-line Excluded Chips (Fixes RoyaleTools Fault #1 broken multi-line chip) */}
        {excludedCards.length > 0 && (
          <div className="ri-rt-excluded-bar" aria-label="Excluded cards">
            <span className="ri-rt-excluded-label">Without:</span>
            {excludedCards.map((card) => (
              <button
                key={card.id}
                type="button"
                className="ri-rt-excluded-pill"
                onClick={() => {
                  saveUndo(`Restored ${card.name}`);
                  onExcludeChange(excludeIds.filter((id) => id !== card.id));
                }}
              >
                {card.image && <img src={card.image} alt="" />}
                <span>{card.name}</span>
                <X size={12} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        {/* Expandable Catalog Picker */}
        {drawerOpen && (
          <div className="ri-rt-drawer">
            <div className="ri-rt-drawer-toolbar">
              <div className="ri-ownership-toggle" role="group" aria-label="Filter action mode">
                <button
                  type="button"
                  aria-pressed={pickMode === "with"}
                  className={pickMode === "with" ? "is-active" : ""}
                  onClick={() => setPickMode("with")}
                >
                  With (Include)
                </button>
                <button
                  type="button"
                  aria-pressed={pickMode === "without"}
                  className={pickMode === "without" ? "is-active" : ""}
                  onClick={() => setPickMode("without")}
                >
                  Without (Exclude)
                </button>
              </div>

              <label className="ri-rt-search-input">
                <Search size={14} aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Filter catalog cards"
                  placeholder="Search catalog cards…"
                  value={cardQuery}
                  onChange={(e) => setCardQuery(e.target.value)}
                />
              </label>

              <div className="ri-ownership-toggle" role="group" aria-label="Catalog sort order">
                {([
                  ["level", "Level"],
                  ["usage", "Most used"],
                  ["az", "A–Z"],
                  ["elixir-asc", "Elixir ↑"],
                  ["elixir-desc", "Elixir ↓"],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={cardSort === val}
                    className={cardSort === val ? "is-active" : ""}
                    onClick={() => setCardSort(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ri-rt-type-row" role="group" aria-label="Catalog card type filter">
              {([
                ["all", "All cards"],
                ["win", "Win conditions"],
                ["evo", "Evolutions"],
                ["hero", "Heroes"],
                ["champion", "Champions"],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={cardType === val}
                  className={"ri-rt-type-pill" + (cardType === val ? " is-active" : "")}
                  onClick={() => setCardType(val)}
                >
                  {label}
                </button>
              ))}
            </div>

            {(cardType === "evo" || cardType === "hero") && (
              <p className="ri-rt-filter-note">
                <Sparkles size={13} aria-hidden="true" />
                <span>
                  Showing {cardType === "evo" ? "Evolution" : "Hero"}-capable cards — tapping a card{" "}
                  {pickMode === "with" ? "pins it into your deck (Evo/Hero slot auto-assigned)" : "excludes it from results"}.
                </span>
              </p>
            )}

            <div className="ri-rt-catalog-grid">
              {pickerCards.map((card) => {
                const isIncluded = includeIds.includes(card.id);
                const isExcluded = excludeIds.includes(card.id);
                const art =
                  cardType === "evo" && card.evolutionImage
                    ? card.evolutionImage
                    : cardType === "hero" && card.heroImage
                      ? card.heroImage
                      : activeCardArt(card);
                return (
                  <button
                    key={card.id}
                    type="button"
                    className={
                      "ri-rt-catalog-card" +
                      (isIncluded ? " is-included" : "") +
                      (isExcluded ? " is-excluded" : "")
                    }
                    onClick={() => handlePickCard(card)}
                  >
                    <div className="ri-rt-catalog-art">
                      {art && <img src={art} alt="" loading="lazy" />}
                      <span className="ri-rt-catalog-cost">{card.elixir ?? "?"}</span>
                      {(isIncluded || isExcluded) && (
                        <span className="ri-rt-catalog-state">
                          {isIncluded ? "WITH" : "NO"}
                        </span>
                      )}
                    </div>
                    <strong>{card.name}</strong>
                    <small>Lv {card.level ?? "?"}</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Evo / Hero Unlock Impact Banner (Fixes RoyaleTools Fault #9) */}
      {meta && unlockImpact.length > 0 && (
        <section className="ri-rt-unlock-impact" aria-label="Evolution and Hero unlock impact">
          <div className="ri-rt-unlock-head">
            <strong>
              <Sparkles size={14} aria-hidden="true" /> Evolution &amp; Hero Unlock Impact
            </strong>
            <small>
              Locked forms appearing most frequently across today’s top {meta.sampleSize} Ranked decks:
            </small>
          </div>
          <div className="ri-rt-unlock-pills">
            {unlockImpact.map((entry) => (
              <span
                key={entry.cardId + "-" + entry.form}
                className={"ri-rt-unlock-pill " + (entry.form === "evolution" ? "is-evo" : "is-hero")}
              >
                <b>{entry.form === "evolution" ? "EVO" : "HERO"}</b>
                <span>{entry.cardName}</span>
                <small>
                  {entry.decksCount}/{meta.sampleSize} decks (#{entry.bestRank})
                </small>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Always-Live Inline Filters & Sort Tabs (Fixes RoyaleTools Faults #4 & #7) */}
      {candidates.length > 0 && (
        <div className="ri-rt-results-toolbar">
          <div className="ri-rt-sort-tabs" role="group" aria-label="Sort global decks">
            {([
              ["ready", "Ready for you"],
              ["sync", "Best sync"],
              ["played", "Most played"],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={sortMode === val}
                className={sortMode === val ? "is-active" : ""}
                onClick={() => setSortMode(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ri-rt-filter-pills" role="group" aria-label="Archetype filter">
            {([
              ["all", "All archetypes"],
              ["cycle", "Cycle"],
              ["beatdown", "Beatdown"],
              ["control", "Control"],
              ["bait", "Bait"],
              ["bridge-spam", "Bridge Spam"],
              ["siege", "Siege"],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={archetypeFilter === val}
                className={"ri-rt-type-pill" + (archetypeFilter === val ? " is-active" : "")}
                onClick={() => setArchetypeFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ri-rt-right-toggles">
            <div className="ri-ownership-toggle" role="group" aria-label="Readiness filter">
              {([
                ["all", "All"],
                ["ready", "Ready now"],
                ["budget", "≤12 upgrades"],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={readinessFilter === val}
                  className={readinessFilter === val ? "is-active" : ""}
                  onClick={() => setReadinessFilter(val)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={"ri-button-secondary ri-rt-compact-btn" + (showSavedOnly ? " is-active" : "")}
              aria-pressed={showSavedOnly}
              onClick={() => setShowSavedOnly((v) => !v)}
            >
              <Bookmark size={13} aria-hidden="true" /> Saved ({bookmarks.length})
            </button>
          </div>
        </div>
      )}

      {/* Results List */}
      {candidates.length > 0 && shownCandidates.length === 0 && (
        <p className="ri-empty">
          No scanned decks match your active Archetype / Readiness / Saved filter. Clear a filter above to see all {candidates.length} adapted decks.
        </p>
      )}

      <div className="ri-rt-results-grid">
        {visibleCandidates.map(({ candidate }, idx) => {
          const baseKey = key(candidate.cards);
          const activeCards = applySpecialSlotAssignments(editedDecks[baseKey] ?? candidate.cards);
          const isEdited = Boolean(editedDecks[baseKey]);
          const readiness = computeDeckReadiness(activeCards, player.cards, player.cap);
          const archetype = archetypeDisplayLabel(classifyDeckArchetype(activeCards));
          const hasEvoChamp = activeCards.some((c) => c.specialSlot === "Evolved Champion");
          const winCard = activeCards.find((c) => c.roles.includes("Win condition"));
          const deckTitle = `${winCard?.name ?? activeCards[0]?.name ?? "Global"} · ${archetype}`;
          const activeKey = key(activeCards);
          const isSelected = activeKey === key(deck);
          const isBookmarked = bookmarkSet.has(activeKey);
          const swappingHere = swapping?.deckKey === baseKey ? activeCards.find((c) => c.id === swapping.cardId) : null;
          const swapOptions = swappingHere
            ? findSmartDeckSwaps(activeCards, swappingHere.id, preferenceCards, mechanics, swapQuery, swapSort)
            : [];

          return (
            <article
              key={candidate.evidence.scanId + ":" + candidate.evidence.sourceRank + ":" + idx}
              className={"ri-candidate ri-rt-deck-card" + (isSelected ? " is-selected" : "")}
            >
              <div className="ri-rt-deck-head">
                <div className="ri-rt-deck-meta">
                  <div className="ri-rt-deck-title-row">
                    <strong>{deckTitle}</strong>
                    <span className="ri-rt-rank-pill">Global #{candidate.evidence.sourceRank}</span>
                    <span className="ri-rt-match-pill">
                      {candidate.recommendationScore.toFixed(1)}/100 Match
                    </span>
                    <span
                      className={
                        "ri-rt-readiness-pill " + (readiness.readyNow ? "is-ready" : "is-upgrades")
                      }
                    >
                      {readiness.readyNow
                        ? "Ready now"
                        : `${readiness.totalUpgradesNeeded} upgrades`}
                    </span>
                    {readiness.boostedCardNames.length > 0 && (
                      <span className="ri-rt-boosted-pill">
                        {readiness.boostedCardNames.length} Boosted
                      </span>
                    )}
                    {isEdited && <span className="ri-rt-edited-pill">Edited by you</span>}
                  </div>
                  <small className="ri-rt-deck-sub">
                    Source: {candidate.evidence.sourceName} ({candidate.evidence.sourceTag}) &middot;{" "}
                    Observed in {candidate.evidence.exactBaseDeckAccounts}/{candidate.evidence.observedCount}{" "}
                    Ranked decks &middot; Owned {readiness.ownedCount}/8 &middot;{" "}
                    {readiness.avgElixir != null ? `${readiness.avgElixir.toFixed(2)} avg elixir` : ""}
                    {readiness.fourCardCycle != null ? ` · ${readiness.fourCardCycle} cycle` : ""}
                  </small>
                </div>

                <div className="ri-rt-card-actions">
                  {isEdited && (
                    <button
                      type="button"
                      className="ri-button-secondary ri-rt-icon-action"
                      onClick={() =>
                        setEditedDecks((prev) => {
                          const next = { ...prev };
                          delete next[baseKey];
                          return next;
                        })
                      }
                    >
                      <RotateCcw size={13} aria-hidden="true" /> Reset
                    </button>
                  )}
                  <button
                    type="button"
                    className={"ri-button-secondary ri-rt-icon-action" + (isBookmarked ? " is-active" : "")}
                    aria-pressed={isBookmarked}
                    onClick={() => toggleBookmark(deckTitle, activeCards)}
                  >
                    <Bookmark size={13} aria-hidden="true" /> {isBookmarked ? "Saved" : "Save"}
                  </button>
                  <button
                    type="button"
                    className="ri-button-secondary ri-rt-icon-action"
                    onClick={() => void copyShareText(activeKey, deckTitle, activeCards)}
                  >
                    <Copy size={13} aria-hidden="true" /> {copiedId === activeKey ? "Copied!" : "Copy deck"}
                  </button>
                  <button
                    type="button"
                    className="ri-button-secondary ri-rt-icon-action"
                    onClick={() => setPreviewModal({ title: deckTitle, cards: activeCards })}
                  >
                    <Share2 size={13} aria-hidden="true" /> Share view
                  </button>
                  <a
                    href={deckLink(activeCards)}
                    className="ri-button-secondary ri-rt-icon-action"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={13} aria-hidden="true" /> Open in CR
                  </a>
                  <button
                    type="button"
                    className={"ri-team-select" + (isSelected ? " is-selected" : "")}
                    onClick={() => onChoose(activeCards)}
                    disabled={isSelected}
                  >
                    {isSelected ? (
                      <>
                        <Check size={15} /> Selected deck
                      </>
                    ) : (
                      "Use this deck"
                    )}
                  </button>
                </div>
              </div>

              {candidate.evidence.formDifferences.length > 0 && !isEdited && (
                <p className="ri-rt-fallback-banner">
                  <Layers3 size={13} aria-hidden="true" />
                  <span>{candidate.evidence.formDifferences[0]}</span>
                </p>
              )}

              <div className="ri-deck-grid ri-rt-deck-grid">
                {activeCards.map((card, slotIdx) => {
                  const slotInfo = resolveDeckSlot(card, slotIdx, hasEvoChamp);
                  const art = activeCardArt(card);
                  const isIncluded = includeIds.includes(card.id);
                  const isSwappingTile = swappingHere?.id === card.id;
                  return (
                    <div
                      key={card.id}
                      className={
                        "ri-deck-tile ri-rt-tile" +
                        deckSlotStateClasses(slotInfo) +
                        (isSwappingTile ? " is-replacing" : "")
                      }
                      title={slotInfo.tooltip || card.name}
                    >
                      <DeckTileHead
                        slotInfo={slotInfo}
                        boost={card.boost}
                        levelLabel={"Lv " + (card.level ?? "?")}
                      />
                      <div className="ri-art">
                        {art && <img src={art} alt="" loading="lazy" />}
                        {!card.tower && (
                          <span className="ri-cost">
                            <ElixirIcon cost={card.elixir} size={24} decorative />
                          </span>
                        )}
                        {isIncluded && (
                          <span className="ri-rt-included-check" title="Included via With filter">
                            <Check size={10} strokeWidth={3} aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <strong>{card.name}</strong>
                      <small>
                        {card.specialSlot
                          ? slotInfo.subLabel
                          : card.evo
                            ? "Evo unlocked"
                            : card.hero
                              ? "Hero unlocked"
                              : slotInfo.subLabel}
                      </small>
                      <button
                        type="button"
                        className={"ri-tile-replace-btn" + (isSwappingTile ? " is-active" : "")}
                        aria-pressed={isSwappingTile}
                        onClick={() => {
                          setSwapQuery("");
                          setSwapping(isSwappingTile ? null : { deckKey: baseKey, cardId: card.id });
                        }}
                      >
                        <ArrowLeftRight size={11} aria-hidden="true" />
                        <span>{isSwappingTile ? "Close" : "Swap"}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Interactive Role/Synergy Swap Drawer (Fixes RoyaleTools Fault #8 dumb A-Z swap) */}
              {swappingHere && (
                <section className="ri-rt-swap-drawer" aria-label={`Swap ${swappingHere.name}`}>
                  <header className="ri-rt-swap-head">
                    <div>
                      <strong>
                        <Handshake size={14} aria-hidden="true" /> Smart Swap for {swappingHere.name}
                      </strong>
                      <small>
                        Ranked by role match, 7-card teamwork sync, elixir closeness &amp; your owned levels
                      </small>
                    </div>
                    <div className="ri-rt-swap-controls">
                      <label className="ri-rt-search-input">
                        <Search size={13} aria-hidden="true" />
                        <input
                          type="text"
                          aria-label="Filter replacement cards"
                          placeholder="Search owned cards…"
                          value={swapQuery}
                          onChange={(e) => setSwapQuery(e.target.value)}
                        />
                      </label>
                      <div className="ri-ownership-toggle" role="group" aria-label="Swap sort">
                        {([
                          ["smart", "Smart match"],
                          ["level", "Level"],
                          ["az", "A–Z"],
                        ] as const).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={swapSort === val}
                            className={swapSort === val ? "is-active" : ""}
                            onClick={() => setSwapSort(val)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="ri-replace-close-btn"
                        onClick={() => setSwapping(null)}
                      >
                        <X size={13} aria-hidden="true" /> Close
                      </button>
                    </div>
                  </header>

                  <div className="ri-rt-swap-list">
                    {swapOptions.slice(0, 12).map((opt) => {
                      const optArt = activeCardArt(opt.card);
                      return (
                        <button
                          key={opt.card.id}
                          type="button"
                          className="ri-rt-swap-item"
                          onClick={() => {
                            const updated = activeCards.map((c) =>
                              c.id === swappingHere.id ? opt.card : c,
                            );
                            setEditedDecks((prev) => ({
                              ...prev,
                              [baseKey]: applySpecialSlotAssignments(updated),
                            }));
                            setSwapping(null);
                          }}
                        >
                          <div className="ri-rt-swap-art">
                            {optArt && <img src={optArt} alt="" loading="lazy" />}
                            <span>{opt.card.elixir ?? "?"}</span>
                          </div>
                          <div className="ri-rt-swap-info">
                            <strong>
                              {opt.card.name} <small>Lv {opt.card.level ?? "?"}</small>
                            </strong>
                            <span>{opt.reason}</span>
                          </div>
                          {opt.exactRoleMatch && <b className="ri-rt-swap-badge">Exact fit</b>}
                        </button>
                      );
                    })}
                    {swapOptions.length === 0 && (
                      <p className="ri-muted ri-tiny">No matching owned substitute found.</p>
                    )}
                  </div>
                </section>
              )}

              <DeckCombosStrip summary={candidate.combos} />
              <LiveCandidateEvidence candidate={candidate} />
            </article>
          );
        })}
      </div>

      {/* Show More Pagination (Fixes RoyaleTools Fault #5 hard 12-deck limit) */}
      {shownCandidates.length > visibleCandidates.length && (
        <div className="ri-rt-show-more-wrap">
          <button
            type="button"
            className="ri-button-secondary"
            onClick={() => setVisibleLimit((n) => n + 6)}
          >
            Show more decks ({visibleCandidates.length} of {shownCandidates.length})
          </button>
        </div>
      )}

      {/* Clean Shareable 4x2 Card Preview Modal (replaces buggy ad-wrapped screenshot mode) */}
      {previewModal && (
        <div
          className="ri-rt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={previewModal.title + " preview card"}
        >
          <div className="ri-rt-modal-card">
            <header className="ri-rt-modal-head">
              <div>
                <strong>{previewModal.title}</strong>
                <small>
                  Royaleon Deck Share Card ·{" "}
                  {computeDeckReadiness(previewModal.cards, player.cards, player.cap).avgElixir?.toFixed(2) ?? "—"} avg
                  elixir ·{" "}
                  {computeDeckReadiness(previewModal.cards, player.cards, player.cap).fourCardCycle ?? "—"} cycle
                </small>
              </div>
              <button
                type="button"
                className="ri-replace-close-btn"
                onClick={() => setPreviewModal(null)}
              >
                <X size={14} aria-hidden="true" /> Close
              </button>
            </header>
            <div className="ri-deck-grid ri-rt-preview-grid">
              {previewModal.cards.map((card, i) => {
                const slotInfo = resolveDeckSlot(
                  card,
                  i,
                  previewModal.cards.some((c) => c.specialSlot === "Evolved Champion"),
                );
                const art = activeCardArt(card);
                return (
                  <div
                    key={card.id}
                    className={"ri-deck-tile" + deckSlotStateClasses(slotInfo)}
                  >
                    <DeckTileHead slotInfo={slotInfo} boost={card.boost} levelLabel={"Lv " + (card.level ?? "?")} />
                    <div className="ri-art">
                      {art && <img src={art} alt="" />}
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
            <footer className="ri-rt-modal-foot">
              <button
                type="button"
                className="ri-button"
                onClick={() => void copyShareText("modal", previewModal.title, previewModal.cards)}
              >
                <Copy size={14} aria-hidden="true" />{" "}
                {copiedId === "modal" ? "Copied summary & CR link!" : "Copy deck summary & link"}
              </button>
              <a
                href={deckLink(previewModal.cards)}
                className="ri-button-secondary"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} aria-hidden="true" /> Open in Clash Royale
              </a>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
