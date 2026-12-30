"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bookmark, Sparkles } from "./GameGlyphs";
import type { Card, Snapshot } from "../lib/model";
import type { LiveCandidate } from "../lib/liveDeckLab";
import type { LiveMeta } from "../lib/liveMeta";
import type { MechanicsCatalog } from "../lib/mechanics";
import {
  computeEvoHeroUnlockImpact,
  sortAndFilterGlobalCandidates,
  type DeckArchetypeFilter,
  type DeckReadinessFilter,
  type DeckSortMode,
} from "../lib/globalFinderEnhancements";
import { CardWishes } from "./CardPicker";
import { BuilderLayout, FinderIdle, FinderIntro } from "./FinderKit";
import { Button, EmptyState, Pill, Segment, Segmented } from "./ui";
import { useDeckShelf, WinBaseline, WinDecks } from "./WinDecks";

const NO_DECK: Card[] = [];

type Props = {
  player: Snapshot;
  deck: Card[];
  /** Every owned card, to choose wishes from. */
  preferenceCards: Card[];
  /** Cards a deck may be changed with: none that is ruled out, and none below the minimum level. */
  swapPool: Card[];
  maxElixir: number;
  includeIds: number[];
  excludeIds: number[];
  onIncludeChange: (next: number[]) => void;
  onExcludeChange: (next: number[]) => void;
  meta: LiveMeta | null;
  candidates: LiveCandidate[];
  /** The deck this player uses in the game, at its real levels. The estimates are compared with it. */
  ownDeck?: Card[];
  mechanics: MechanicsCatalog | null;
  busy: boolean;
  onChoose: (cards: Card[]) => void;
  /** Search settings, under the card picker. */
  controls?: ReactNode;
  /** The search settings in a few words. */
  summary?: string;
  /** The button that starts the scan. */
  action?: ReactNode;
  /** Scan progress, or what went wrong. Replaces the decks. */
  status?: ReactNode;
  /** The sample behind the decks, under them. */
  report?: ReactNode;
  /** What the empty page says about the next step. */
  idleHint?: string;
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
  swapPool,
  maxElixir,
  includeIds,
  excludeIds,
  onIncludeChange,
  onExcludeChange,
  meta,
  candidates,
  ownDeck = NO_DECK,
  mechanics,
  busy,
  onChoose,
  controls,
  summary = "",
  action,
  status,
  report,
  idleHint = "Pick any cards you want, then press the button to scan the leaderboard.",
}: Props) {
  const [sortMode, setSortMode] = useState<DeckSortMode>("ready");
  const [archetypeFilter, setArchetypeFilter] = useState<DeckArchetypeFilter>("all");
  const [readinessFilter, setReadinessFilter] = useState<DeckReadinessFilter>("all");
  const [source, setSource] = useState<"all" | LiveCandidate["evidence"]["origin"]>("all");
  const [visibleLimit, setVisibleLimit] = useState(6);

  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const shelf = useDeckShelf(player.tag, candidates);

  useEffect(() => {
    setVisibleLimit(6);
  }, [candidates, archetypeFilter, readinessFilter, sortMode, showSavedOnly, source, player.tag]);

  const usage = useMemo(() => new Map((meta?.usage ?? []).map((entry) => [entry.id, entry.count])), [meta?.usage]);

  const unlockImpact = useMemo(
    () => computeEvoHeroUnlockImpact(meta, player.cards, 5),
    [meta, player.cards],
  );

  const filteredCandidates = useMemo(
    () =>
      sortAndFilterGlobalCandidates(source === "all" ? candidates : candidates.filter((item) => item.evidence.origin === source), player.cards, player.cap, {
        sortMode,
        archetype: archetypeFilter,
        readiness: readinessFilter,
      }),
    [candidates, player.cards, player.cap, sortMode, archetypeFilter, readinessFilter, source],
  );

  /** Filters and sorting deal the decks again, so the rail starts from the first one. */
  const batch = useMemo(() => ({ candidates, archetypeFilter, readinessFilter, sortMode, showSavedOnly, source }), [candidates, archetypeFilter, readinessFilter, sortMode, showSavedOnly, source]);
  const shownCandidates = showSavedOnly
    ? filteredCandidates.filter((item) => shelf.isSaved(shelf.cardsOf(item.candidate)))
    : filteredCandidates;

  const visibleCandidates = shownCandidates.slice(0, visibleLimit);

  const currentChance = candidates[0]?.currentDeckChance ?? null;
  const bestChance = Math.max(0, ...candidates.map((candidate) => candidate.estimate.chance));

  return (
    <BuilderLayout
      name="Global Deck Finder"
      className="ri-rt-studio"
      batch={candidates.length ? candidates : null}
      summary={summary}
      intro={<FinderIntro star={0} fallback="Mega Knight" title="Global Deck Finder" blurb="Learns what wins from thousands of real games, at the top and near your rating, then fits the best decks to your cards and levels." />}
      action={action}
      stage={(
        <>
          {status}
          {!status && candidates.length === 0 && <FinderIdle character="Mega Knight" label="Top players' decks land here" hint={idleHint} />}
          {candidates.length > 0 && (
            <div className="ri-rt-results-toolbar">
              <Segmented bare label="Sort global decks" role="group" className="ri-rt-sort-tabs">
                {([
                  ["ready", "Best win chance"],
                  ["sync", "Best sync"],
                  ["played", "Most played"],
                ] as const).map(([val, label]) => (
                  <Segment key={val} active={sortMode === val} onClick={() => setSortMode(val)}
                  >
                    {label}
                  </Segment>
                ))}
              </Segmented>

              <Segmented label="Where the decks come from" className="ri-rt-source">
                {([
                  ["all", "All"],
                  ["global", "Top players"],
                  ["nearby", "Near you"],
                  ["yours", "Yours"],
                  ...(candidates.some((item) => item.evidence.origin === "built") ? [["built", "Built"] as const] : []),
                ] as const).map(([val, label]) => (
                  <Segment active={source === val} key={val} onClick={() => setSource(val)}>{label}</Segment>
                ))}
              </Segmented>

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
                  <Pill active={archetypeFilter === val} key={val} onClick={() => setArchetypeFilter(val)}>
                    {label}
                  </Pill>
                ))}
              </div>

              <div className="ri-rt-right-toggles">
                <Segmented label="Readiness filter">
                  {([
                    ["all", "All"],
                    ["ready", "Ready now"],
                    ["budget", "≤12 upgrades"],
                  ] as const).map(([val, label]) => (
                    <Segment active={readinessFilter === val} key={val} onClick={() => setReadinessFilter(val)}>
                      {label}
                    </Segment>
                  ))}
                </Segmented>
                <Button
                  variant="secondary"
                  className={"ri-rt-compact-btn" + (showSavedOnly ? " is-active" : "")}
                  aria-pressed={showSavedOnly}
                  onClick={() => setShowSavedOnly((v) => !v)}
                >
                  <Bookmark size={13} aria-hidden="true" /> Saved ({shelf.saved.length})
                </Button>
              </div>
            </div>
          )}

          {candidates.length > 0 && <WinBaseline current={currentChance} best={bestChance} />}

          {candidates.length > 0 && shownCandidates.length === 0 && (
            <EmptyState title="No deck passes these filters">No scanned decks match your filters. Clear a filter above to see all {candidates.length} adapted decks.</EmptyState>
          )}

          <WinDecks
            label="Global decks"
            batch={batch}
            candidates={visibleCandidates.map((item) => item.candidate)}
            player={player}
            deck={deck}
            ownDeck={ownDeck}
            meta={meta}
            mechanics={mechanics}
            swapPool={swapPool}
            maxElixir={maxElixir}
            asked={includeIds}
            shelf={shelf}
            onChoose={onChoose}
            more={shownCandidates.length > visibleCandidates.length
              ? { label: `Show more (${visibleCandidates.length} of ${shownCandidates.length})`, onClick: () => setVisibleLimit((n) => n + 6) }
              : null}
          />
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

          {report}
        </>
      )}
    >
      <CardWishes
        cards={preferenceCards}
        include={includeIds}
        exclude={excludeIds}
        usage={usage}
        disabled={busy}
        onChange={(next) => {
          onIncludeChange(next.include);
          onExcludeChange(next.exclude);
        }}
      />
      {controls}
    </BuilderLayout>
  );
}
