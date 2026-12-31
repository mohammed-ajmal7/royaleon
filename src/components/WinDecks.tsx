"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { averageLevel, EVIDENCE_WEIGHTS, winChance } from "../lib/deckEvidence";
import { deckLink, key } from "../lib/engine";
import {
  archetypeDisplayLabel,
  classifyDeckArchetype,
  computeDeckReadiness,
  findSmartDeckSwaps,
  formatDeckShareSummary,
} from "../lib/globalFinderEnhancements";
import { createDeckEstimator, type LiveCandidate } from "../lib/liveDeckLab";
import type { LiveMeta } from "../lib/liveMeta";
import type { MechanicsCatalog } from "../lib/mechanics";
import type { Card, Snapshot } from "../lib/model";
import { applySpecialSlotAssignments } from "../lib/specialDeckSlots";
import { goldForNextLevel } from "../lib/upgradeResources";
import { SwapDrawer } from "./CardPicker";
import { DeckCombosStrip } from "./DeckCombosStrip";
import { DeckResultCard, type DeckSection } from "./DeckResultCard";
import { DeckTile } from "./DeckSlotUI";
import { DeckStage } from "./DeckStage";
import { ArrowLeftRight, Bookmark, Check, ArrowUpCircle, Copy, ExternalLink, Handshake, Lock, RotateCcw, Search, Share2 } from "./GameGlyphs";
import { LiveCandidateEvidence } from "./LiveMetaPanel";
import { Button, ButtonLink, CloseButton, Modal, SearchField, Segment, Segmented } from "./ui";

/*
 * Decks ranked by their win estimate look and work the same in every builder: the same card,
 * the same swaps with a live new estimate, the same saved decks and the same evidence.
 */

type SavedDeck = { id: string; title: string; cards: Card[]; savedAt: string };
const SAVED_PREFIX = "royaleon:global-bookmarks:";
const NO_DECK: Card[] = [];
type Owner = Pick<Snapshot, "tag" | "cards" | "cap">;

function readSaved(tag: string): SavedDeck[] {
  if (typeof window === "undefined" || !tag) return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SAVED_PREFIX + tag) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const NO_SWAPS: Record<string, Card[]> = {};
/** The decks a player saved and the swaps they made. One shelf for all builders. Swaps belong to the decks that were `dealt`: new decks start without them. */
export function useDeckShelf(tag: string, dealt?: unknown) {
  const [saved, setSaved] = useState<SavedDeck[]>([]);
  const [swaps, setSwaps] = useState<{ dealt: unknown; edited: Record<string, Card[]> }>({ dealt, edited: NO_SWAPS });
  const edited = swaps.dealt === dealt ? swaps.edited : NO_SWAPS;
  useEffect(() => {
    setSaved(readSaved(tag));
    setSwaps({ dealt: undefined, edited: NO_SWAPS });
  }, [tag]);
  const savedIds = useMemo(() => new Set(saved.map((deck) => deck.id)), [saved]);
  /** The deck as the player sees it, with their swaps applied. */
  const cardsOf = (candidate: LiveCandidate) => edited[key(candidate.cards)] ?? candidate.cards;
  return {
    saved,
    edited,
    cardsOf,
    isSaved: (cards: Card[]) => savedIds.has(key(cards)),
    edit: (baseKey: string, cards: Card[] | null) => {
      const next = { ...edited };
      if (cards) next[baseKey] = cards;
      else delete next[baseKey];
      setSwaps({ dealt, edited: next });
    },
    toggle: (title: string, cards: Card[]) => {
      const id = key(cards);
      const next = savedIds.has(id) ? saved.filter((deck) => deck.id !== id) : [{ id, title, cards, savedAt: new Date().toISOString() }, ...saved];
      setSaved(next);
      try {
        window.localStorage.setItem(SAVED_PREFIX + tag, JSON.stringify(next.slice(0, 24)));
      } catch {
        // Ignore quota errors
      }
    },
  };
}
export type DeckShelf = ReturnType<typeof useDeckShelf>;

const ORIGIN_TAG = (evidence: LiveCandidate["evidence"]) =>
  evidence.origin === "global" ? `Global #${evidence.sourceRank}`
    : evidence.origin === "nearby" ? "Wins near you"
      : evidence.origin === "built" ? "Built for you"
        : evidence.sharedCards === 8 ? "Your deck now" : "Your deck, improved";

/** One sentence on where a deck comes from. */
function originText(evidence: LiveCandidate["evidence"], swapped: boolean): string {
  const changed = 8 - evidence.sharedCards;
  const cards = `${changed} ${changed === 1 ? "card" : "cards"}`;
  if (evidence.origin === "built") {
    const closest = evidence.sourceName === "you" ? "the deck you use now" : evidence.sourceRank ? `${evidence.sourceName}'s deck` : "a deck played near your rating";
    return `Put together from the cards that win for you. No player in this scan runs all eight. ${evidence.sharedCards} of them are also in ${closest}.`;
  }
  if (evidence.origin === "yours") return evidence.sharedCards === 8 ? "The deck you use now." : `Your own deck with ${cards} changed.`;
  return `${evidence.origin === "global" ? `${evidence.sourceName}'s deck` : "A deck played near your rating"}${evidence.sharedCards === 8 ? "" : `, with ${cards} changed to suit yours`}.${
    evidence.sourceGames > 0 ? ` The original won ${evidence.sourceWins} of ${evidence.sourceGames} games in this scan.` : ""}${
    evidence.formDifferences.length > 0 && !swapped ? " " + evidence.formDifferences[0] : ""}`;
}

/** Every level counts the same on every card, so the cheapest upgrade is the best one. */
function UpgradeFirst({ cards, chance, cap }: { cards: Card[]; chance: number; cap: number }) {
  const gain = winChance(Math.log(chance / (100 - chance)) + EVIDENCE_WEIGHTS.level / 8) - chance;
  const steps = cards
    .filter((card) => !card.boost)
    .flatMap((card) => {
      const gold = goldForNextLevel(card.rarity, card.level, cap);
      return gold === null ? [] : [{ card, gold }];
    })
    .sort((a, b) => a.gold - b.gold)
    .slice(0, 4);
  if (!steps.length) return <p className="ri-muted">Every card here is at its top level, or boosted for now.</p>;
  return (
    <>
      <p>One more level on any single card adds about <b>{gain.toFixed(1)}</b> win points, whichever card it is. So the cheapest upgrade is the best one:</p>
      <ul className="ri-find-pairs">
        {steps.map(({ card, gold }) => (
          <li key={card.id}><strong>{card.name}</strong><b>{gold.toLocaleString("en-US")} gold</b><p>Level {card.level} to {(card.level ?? 0) + 1}, if you have the cards for it.</p></li>
        ))}
      </ul>
    </>
  );
}

export function WinDecks<T extends LiveCandidate>({
  label,
  candidates,
  batch,
  player,
  deck,
  ownDeck = NO_DECK,
  meta,
  mechanics,
  swapPool,
  maxElixir = Infinity,
  asked,
  locked = false,
  shelf,
  busy = false,
  more,
  onChoose,
  sections,
}: {
  label: string;
  candidates: T[];
  /** Changes when the decks are dealt again. */
  batch: unknown;
  player: Owner;
  /** The deck selected in the app. */
  deck: Card[];
  /** The deck this player uses in the game, at its real levels. The estimates are compared with it. */
  ownDeck?: Card[];
  meta: LiveMeta | null;
  mechanics: MechanicsCatalog | null;
  /** Cards that may be swapped in. */
  swapPool: Card[];
  /** Highest average elixir a swap may lead to. */
  maxElixir?: number;
  /** Cards the player asked for. */
  asked: number[];
  /** Whether those stay locked, so they cannot be swapped out. */
  locked?: boolean;
  shelf: DeckShelf;
  busy?: boolean;
  more?: { label: string; onClick: () => void } | null;
  onChoose: (cards: Card[]) => void;
  /** Tabs of this builder, after the shared ones. */
  sections?: (candidate: T, cards: Card[]) => DeckSection[];
}) {
  const [swapping, setSwapping] = useState<{ deckKey: string; cardId: number } | null>(null);
  const [swapQuery, setSwapQuery] = useState("");
  const [swapSort, setSwapSort] = useState<"smart" | "level" | "az">("smart");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; cards: Card[] } | null>(null);
  useEffect(() => setSwapping(null), [player.tag]);

  /** The estimator behind the ranking, so a deck the player edits gets an honest new number. */
  const askedKey = asked.join();
  const estimator = useMemo(
    () => (meta?.evidence ? createDeckEstimator(meta.evidence, ownDeck, ownDeck.length === 8 ? averageLevel(ownDeck) : 0, player.cap, askedKey ? askedKey.split(",").map(Number) : []) : null),
    [meta?.evidence, ownDeck, player.cap, askedKey],
  );

  async function copyShareText(copyKey: string, title: string, cards: Card[]) {
    const readiness = computeDeckReadiness(cards, player.cards, player.cap);
    try {
      await navigator.clipboard.writeText(`${formatDeckShareSummary(title, cards, readiness)}\n${deckLink(cards)}`);
    } catch {
      // Clipboard API may not exist in headless/SSR tests
    }
    setCopiedId(copyKey);
    window.setTimeout(() => setCopiedId((now) => (now === copyKey ? null : now)), 2000);
  }

  /** What the rail and the open deck both need to know about a candidate, with the player's swaps applied. */
  const decks = candidates.map((candidate) => {
    const baseKey = key(candidate.cards);
    const isEdited = Boolean(shelf.edited[baseKey]);
    const cards = applySpecialSlotAssignments(shelf.cardsOf(candidate));
    const win = cards.find((card) => card.roles.includes("Win condition"));
    const changed = 8 - candidate.evidence.sharedCards;
    return {
      candidate, baseKey, isEdited, cards, changed,
      chance: isEdited && estimator ? estimator.estimate(cards, changed).chance : candidate.estimate.chance,
      readiness: computeDeckReadiness(cards, player.cards, player.cap),
      title: `${win?.name ?? cards[0]?.name ?? "Global"} · ${archetypeDisplayLabel(classifyDeckArchetype(cards))}`,
    };
  });

  return (
    <>
      <DeckStage
        label={label}
        batch={batch}
        busy={busy}
        currentDeck={deck}
        decks={decks.map((item, index) => ({
          id: item.candidate.evidence.scanId + ":" + item.candidate.evidence.sourceRank + ":" + index,
          rank: index + 1,
          title: item.title,
          score: item.chance,
          cards: item.cards,
          note: item.candidate.evidence.origin === "built" ? "Built for you" : item.readiness.readyNow ? "Ready now" : `${item.readiness.totalUpgradesNeeded} upgrades`,
        }))}
        more={more}
      >
        {(index) => {
          const { candidate, baseKey, isEdited, cards, changed, chance, readiness, title } = decks[index];
          const { evidence } = candidate;
          const gain = candidate.currentDeckChance === null ? null : Math.round(chance) - Math.round(candidate.currentDeckChance);
          const activeKey = key(cards);
          const isSaved = shelf.isSaved(cards);
          const swappingHere = swapping?.deckKey === baseKey ? cards.find((card) => card.id === swapping.cardId) : null;
          const swapOptions = swappingHere
            ? findSmartDeckSwaps(cards, swappingHere.id, swapPool, mechanics, swapQuery, swapSort)
                .filter(({ card }) => {
                  const cost = cards.reduce((sum, other) => sum + (other.elixir ?? 0), 0), next = cost - (swappingHere.elixir ?? 0) + (card.elixir ?? 0);
                  return next <= Math.max(cost, maxElixir * 8);
                })
                .map((option) => ({
                  ...option,
                  points: estimator
                    ? estimator.estimate(applySpecialSlotAssignments(cards.map((card) => (card.id === swappingHere.id ? option.card : card))), changed).chance - chance
                    : null,
                }))
            : [];
          if (swapSort === "smart") swapOptions.sort((a, b) => Number(b.exactRoleMatch) - Number(a.exactRoleMatch) || (b.points ?? 0) - (a.points ?? 0));

          return (
            <DeckResultCard
              rank={index + 1}
              title={title}
              score={{ value: chance, label: "Win %" }}
              tags={[
                ...(gain !== null && gain !== 0 ? [{ label: `${gain > 0 ? "+" : "−"}${Math.abs(gain)} vs your deck`, tone: gain > 0 ? ("good" as const) : ("warn" as const) }] : []),
                readiness.readyNow
                  ? { label: "Ready now", tone: "good" }
                  : { label: `${readiness.totalUpgradesNeeded} upgrades`, tone: "warn" },
                { label: ORIGIN_TAG(evidence), tone: "info" },
                ...(readiness.boostedCardNames.length > 0 ? [{ label: `${readiness.boostedCardNames.length} Boosted` }] : []),
                ...(isEdited ? [{ label: "Edited by you" }] : []),
              ]}
              why={originText(evidence, isEdited)}
              stats={[
                { label: "Avg elixir", value: readiness.avgElixir?.toFixed(2) ?? "—" },
                { label: "4-card cycle", value: String(readiness.fourCardCycle ?? "—") },
                { label: "Owned", value: `${readiness.ownedCount}/8`, pct: (readiness.ownedCount / 8) * 100 },
                { label: "Avg level", value: averageLevel(cards).toFixed(1), pct: (averageLevel(cards) / player.cap) * 100 },
              ]}
              cards={cards}
              selected={activeKey === key(deck)}
              compareTo={deck}
              onUse={() => onChoose(cards)}
              linkLabel="Open in CR"
              actions={
                <>
                  {isEdited && (
                    <Button variant="secondary" onClick={() => shelf.edit(baseKey, null)}>
                      <RotateCcw size={16} aria-hidden="true" /> Reset
                    </Button>
                  )}
                  <Button variant="secondary" className={isSaved ? "is-active" : ""} aria-pressed={isSaved} onClick={() => shelf.toggle(title, cards)}>
                    <Bookmark size={16} aria-hidden="true" /> {isSaved ? "Saved" : "Save"}
                  </Button>
                  <Button variant="secondary" onClick={() => void copyShareText(activeKey, title, cards)}>
                    <Copy size={16} aria-hidden="true" /> {copiedId === activeKey ? "Copied!" : "Copy deck"}
                  </Button>
                  <Button variant="secondary" onClick={() => setPreview({ title, cards })}>
                    <Share2 size={16} aria-hidden="true" /> Share view
                  </Button>
                </>
              }
              tileClass={(card) => (locked && asked.includes(card.id) ? "is-fav-anchor" : "")}
              tileOverlay={(card) =>
                asked.includes(card.id) && (locked
                  ? <span className="ri-fav-lock-badge" title="Locked favourite card"><Lock size={12} aria-hidden="true" /></span>
                  : <span className="ri-rt-included-check" title="You asked for this card"><Check size={10} strokeWidth={3} aria-hidden="true" /></span>)
              }
              tileAction={{
                icon: <ArrowLeftRight size={14} aria-hidden="true" />,
                label: "Swap",
                activeLabel: "Close",
                activeId: swappingHere?.id ?? null,
                skip: (card) => locked && asked.includes(card.id),
                onToggle: (card) => {
                  setSwapQuery("");
                  setSwapping(swappingHere?.id === card.id ? null : { deckKey: baseKey, cardId: card.id });
                },
              }}
              drawer={swappingHere && (
                <SwapDrawer
                  label={`Swap ${swappingHere.name}`}
                  card={swappingHere}
                  sub="Cards that do the same job come first, then the change in your win estimate."
                  onClose={() => setSwapping(null)}
                  empty="No matching owned substitute found."
                  controls={(
                    <>
                      <SearchField label="Filter replacement cards" placeholder="Search owned cards…" value={swapQuery} onChange={setSwapQuery} />
                      <Segmented label="Swap sort">
                        {([
                          ["smart", "Smart match"],
                          ["level", "Level"],
                          ["az", "A–Z"],
                        ] as const).map(([value, text]) => (
                          <Segment active={swapSort === value} key={value} onClick={() => setSwapSort(value)}>{text}</Segment>
                        ))}
                      </Segmented>
                    </>
                  )}
                  choices={swapOptions.slice(0, 12).map((option) => ({
                    card: option.card,
                    badge: option.exactRoleMatch ? { label: "Exact fit", tone: "good" } : undefined,
                    reason: (option.points === null ? "" : `${option.points >= 0 ? "+" : "−"}${Math.abs(option.points).toFixed(1)} win points · `) + option.reason,
                    onPick: () => {
                      shelf.edit(baseKey, applySpecialSlotAssignments(cards.map((card) => (card.id === swappingHere.id ? option.card : card))));
                      setSwapping(null);
                    },
                  }))}
                />
              )}
              sections={[
                { id: "combos", label: "Combos", icon: <Handshake size={18} aria-hidden="true" />, render: () => <DeckCombosStrip summary={candidate.combos} /> },
                { id: "evidence", label: "Why this deck", icon: <Search size={18} aria-hidden="true" />, render: () => <LiveCandidateEvidence candidate={candidate} open /> },
                { id: "upgrade", label: "Upgrade first", icon: <ArrowUpCircle size={18} aria-hidden="true" />, render: () => <UpgradeFirst cards={cards} chance={chance} cap={player.cap} /> },
                ...(sections?.(candidate, cards) ?? []),
              ]}
            />
          );
        }}
      </DeckStage>

      {/* Clean Shareable 4x2 Card Preview Modal (replaces buggy ad-wrapped screenshot mode) */}
      {preview && (
        <Modal label={preview.title + " preview card"} className="ri-rt-modal-card" onClose={() => setPreview(null)}>
          <header className="ri-rt-modal-head">
            <div>
              <strong>{preview.title}</strong>
              <small>
                Royaleon Deck Share Card ·{" "}
                {computeDeckReadiness(preview.cards, player.cards, player.cap).avgElixir?.toFixed(2) ?? "—"} avg elixir ·{" "}
                {computeDeckReadiness(preview.cards, player.cards, player.cap).fourCardCycle ?? "—"} cycle
              </small>
            </div>
            <CloseButton onClick={() => setPreview(null)} />
          </header>
          <div className="ri-find-deck">
            {preview.cards.map((card, index) => (
              <DeckTile key={card.id} card={card} index={index} evoChamp={preview.cards.some((other) => other.specialSlot === "Evolved Champion")} />
            ))}
          </div>
          <footer className="ri-rt-modal-foot">
            <Button onClick={() => void copyShareText("modal", preview.title, preview.cards)}>
              <Copy size={14} aria-hidden="true" /> {copiedId === "modal" ? "Copied summary & CR link!" : "Copy deck summary & link"}
            </Button>
            <ButtonLink href={deckLink(preview.cards)} target="_blank" rel="noreferrer">
              <ExternalLink size={14} aria-hidden="true" /> Open in Clash Royale
            </ButtonLink>
          </footer>
        </Modal>
      )}
    </>
  );
}

/** Your deck now, the best one found, and what the difference means over a hundred games. */
export function WinBaseline({ current, best, bestLabel = "Best found", extra, children }: {
  current: number | null;
  best: number;
  bestLabel?: string;
  extra?: ReactNode;
  /** Replaces the usual explanation. */
  children?: ReactNode;
}) {
  if (current === null && !children) return null;
  const now = current ?? 0;
  return (
    <p className="ri-rt-baseline">
      {current !== null && <span>Your deck now <b>{current.toFixed(0)}%</b></span>}
      <span className={Math.round(best) >= Math.round(now) ? "is-best" : "is-worse"}>{bestLabel} <b>{best.toFixed(0)}%</b></span>
      {extra}
      <small>{children ?? (best - now < 1.5
        ? "Your deck already suits your cards as well as anything in this scan. Upgrading it will help more than switching."
        : `About ${Math.round(best) - Math.round(now)} more wins in every 100 games, against players of your skill.`)}</small>
    </p>
  );
}
