"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { describe, levelOf, PRINCESS_TOWER, rivalsFrom, STYLE_CARDS, usesOwnCards, type ForgeCard, type ForgeRequest, type Rival } from "../lib/battle/forge";
import { FACTS_DATE } from "../lib/battle/cardFacts";
import { playFor } from "../lib/battle/cards";
import { LEARNED_FROM } from "../lib/battle/learned";
import type { Fighter } from "../lib/battle/match";
import { workOf } from "../lib/battle/report";
import type { ForgeDeck, ForgeResult, SwapOption } from "../lib/battle/search";
import { formAt } from "../lib/battle/rules";
import { useForge } from "../lib/battle/useForge";
import { key } from "../lib/engine";
import type { Battle, Card } from "../lib/model";
import { applySpecialSlotAssignments } from "../lib/specialDeckSlots";
import { deckPoolKey } from "../lib/useDeckJob";
import { ElixirSpinner, InlineLoader } from "./ArenaLoader";
import { SwapDrawer } from "./CardPicker";
import { DeckResultCard, type DeckSection, type DeckStat, type DeckTag } from "./DeckResultCard";
import { DeckStage } from "./DeckStage";
import { FinderIdle } from "./FinderKit";
import { ForgeLive, forgeSections, type FaceOf } from "./ForgeReport";
import { ArrowLeftRight, Bookmark, RotateCcw } from "./GameGlyphs";
import { Button, Notice, Pager, Unfold } from "./ui";
import { useDeckShelf, WinBaseline } from "./WinDecks";

/** What every builder that plays test matches knows about the player. */
export type ForgeBuilderProps = {
  cards: Card[];
  /** Every card in the game, for the art of opponents' cards. */
  catalog: Card[];
  towers: Card[];
  /** The deck selected in the app, and the one used in the game. */
  currentDeck: Card[];
  inGameDeck: Card[];
  cap: number;
  trophies: number | null;
  playerTag: string;
  battles: Battle[];
  onChooseDeck: (cards: Card[]) => void;
};
type Found = { request: ForgeRequest; result: ForgeResult; decks: ForgeDeck[]; met: number; level: number; poolKey: string };
/** What a builder may ask for on top of the cards, the opponents and the deck in use. */
export type ForgeWish = Partial<Pick<ForgeRequest, "include" | "exclude" | "maxElixir" | "minLevel" | "style" | "rules" | "team" | "decks">> & { extra?: ForgeCard[]; /** Select the best deck as soon as it is found. */ select?: boolean };

/** A search takes a while, so its decks are still there when the player comes back to a builder. */
const kept = new Map<string, Found>();
/** The level to expect of a card this player does not have yet: that of their twelve best. */
const bestLevel = (cards: readonly Card[]) => levelOf(cards.filter((card) => card.owned && !card.tower && card.level !== null).map((card) => ({ level: card.level! })).sort((a, b) => b.level - a.level).slice(0, 12));
export const forgeCard = (card: Card, level: number, locked = false): ForgeCard => ({
  id: card.id, level, champion: card.rarity.toLowerCase() === "champion",
  evo: locked ? card.hasEvolution === true : card.evo === true, hero: locked ? card.hasHero === true : card.hero === true,
});

/** Searches, tests and changes the decks of one builder. `id` keeps its decks apart from those of the others. */
export function useForgeDecks(id: string, player: ForgeBuilderProps) {
  const { cards, catalog, towers, currentDeck, inGameDeck, trophies, playerTag, battles, onChooseDeck } = player;
  const place = id + playerTag, poolKey = deckPoolKey(cards);
  const [found, setFound] = useState<Found | null>(() => kept.get(place) ?? null);
  const [swapping, setSwapping] = useState<{ deck: number; cardId: number } | null>(null);
  const [swaps, setSwaps] = useState<SwapOption[] | null>(null);
  const search = useForge<"decks">(true), trial = useForge<"swaps">(), retest = useForge<"one">();
  const { cancel: stopSearch } = search, { cancel: stopTrial } = trial, { cancel: stopRetest } = retest;
  const clear = useCallback(() => { setFound(null); setSwapping(null); kept.delete(place); }, [place]);
  useEffect(() => {
    stopSearch(); stopTrial(); stopRetest();
    setSwapping(null);
    setFound(kept.get(place) ?? null);
  }, [place, stopSearch, stopTrial, stopRetest]);

  const byId = useMemo(() => new Map([...catalog, ...cards].map((card) => [card.id, card])), [catalog, cards]);
  const faceOf = useCallback<FaceOf>((cardId, form) => {
    const card = byId.get(cardId);
    return card && { ...card, active: form === "evolution" ? "evolution" : form === "hero" ? "hero" : "base" };
  }, [byId]);
  /** The deck as the app shows it: only the forms this deck equips, in the slots of the game. */
  const toCards = useCallback((fighter: Fighter) => applySpecialSlotAssignments(fighter.cards.flatMap((item) => {
    const card = byId.get(item.id);
    return card ? [{ ...card, level: item.level, evo: item.form === "evolution", hero: item.form === "hero" }] : [];
  })), [byId]);

  async function find({ extra = [], select = true, ...wish }: ForgeWish = {}) {
    const pool = cards.filter((card) => card.owned && !card.tower && card.level !== null);
    const own = towers.filter((card) => card.owned && card.level !== null).map((card) => ({ id: card.id, level: card.level! })).sort((a, b) => b.level - a.level || a.id - b.id);
    const best = bestLevel(cards), field = rivalsFrom(battles, trophies, best);
    const tower = own[0] ?? { id: PRINCESS_TOWER, level: Math.max(1, Math.round(best)) };
    const levels = new Map(pool.map((card) => [card.id, card.level!]));
    // Seven cards would not be the same deck, so one with a card that cannot be tested is not compared.
    const deck = inGameDeck.filter((card) => !card.tower && levels.has(card.id) && playFor(card.id, levels.get(card.id)!));
    const request: ForgeRequest = {
      include: [], exclude: [], maxElixir: 9, minLevel: 1, style: "any", ...wish,
      cards: [...pool.map((card) => forgeCard(card, card.level!)), ...extra],
      towers: own.length ? own : [tower],
      rivals: field.rivals,
      current: deck.length === 8 ? { cards: deck.map((card, place) => ({ id: card.id, level: levels.get(card.id)!, form: formAt(card, place) })), tower } : null,
      // Searching again starts from the decks already found, with new dice.
      start: found?.result.decks.slice(0, 12).map((entry) => entry.fighter.cards) ?? [],
      seed: found ? found.request.seed + 1 : 1,
      effort: 1,
    };
    setSwapping(null);
    const result = await search.start({ kind: "decks", request });
    if (!result) return;
    const next = { request, result, decks: result.decks, met: field.met, level: field.level, poolKey };
    kept.set(place, next);
    setFound(next);
    if (select && result.decks[0]) onChooseDeck(toCards(result.decks[0].fighter));
  }

  function openSwap(deck: number, cardId: number) {
    if (!found || (swapping?.deck === deck && swapping.cardId === cardId)) { stopTrial(); setSwapping(null); return; }
    setSwapping({ deck, cardId });
    setSwaps(null);
    void trial.start({ kind: "swaps", request: found.request, fighter: found.decks[deck].fighter, cardId, skill: found.result.skill }).then((options) => { if (options) setSwaps(options); });
  }
  function closeSwap() { stopTrial(); setSwapping(null); }
  function setDeck(index: number, deck: ForgeDeck) {
    setFound((now) => {
      if (!now) return now;
      const next = { ...now, decks: now.decks.map((old, i) => (i === index ? deck : old)) };
      kept.set(place, next);
      return next;
    });
  }
  async function swap(index: number, cardId: number, option: SwapOption) {
    if (!found) return;
    const old = found.decks[index], wasSelected = key(toCards(old.fighter)) === key(currentDeck);
    const fighter: Fighter = { ...old.fighter, cards: old.fighter.cards.map((card) => (card.id === cardId ? { id: option.id, level: option.level, form: option.form } : card)) };
    setSwapping(null);
    const deck = await retest.start({ kind: "one", request: found.request, fighter, skill: found.result.skill });
    if (!deck) return;
    setDeck(index, deck);
    if (wasSelected) onChooseDeck(toCards(fighter));
  }
  function reset(index: number) {
    if (!found) return;
    const now = found.decks[index], base = found.result.decks[index];
    setSwapping(null);
    setDeck(index, base);
    if (key(toCards(now.fighter)) === key(currentDeck)) onChooseDeck(toCards(base.fighter));
  }
  return { player, found, search, trial, retest, swapping, swaps, clear, find, openSwap, closeSwap, swap, reset, byId, faceOf, toCards, stale: Boolean(found && found.poolKey !== poolKey) };
}
export type ForgeDecksState = ReturnType<typeof useForgeDecks>;

/** The button that starts the test matches. */
export function ForgeButton({ forge, label, onClick }: { forge: ForgeDecksState; label: string; onClick: () => void }) {
  const { search, found } = forge;
  return (
    <Button className="ri-find-go" disabled={search.busy} onClick={onClick}>
      {search.busy && <ElixirSpinner size={24} />}
      {search.busy ? "Playing test matches…" : found ? "Search deeper" : label}
    </Button>
  );
}

/** What one builder adds to a deck, on top of what all of them show. */
export type ForgeExtras = {
  tags?: DeckTag[]; stats?: DeckStat[]; why?: ReactNode; sections?: DeckSection[]; useLabel?: string;
  tileNote?: (card: Card) => ReactNode; tileTitle?: (card: Card) => string | undefined;
};

/** The decks of a builder that plays test matches: the search while it runs, then every deck with its reports. */
export function ForgeDecks({
  forge, label, idle, again, pageSize, note, info, extras, children,
}: {
  forge: ForgeDecksState;
  label: string;
  idle: { character: string; label: string; hint: string };
  /** Runs the same search again. */
  again: () => void;
  /** Decks per page; all on one page when left out. */
  pageSize?: number;
  /** Shown in the rail under a deck's name. */
  note?: (deck: ForgeDeck) => string;
  /** A line above the decks about how they were tested. */
  info?: ReactNode;
  extras?: (deck: ForgeDeck, context: { shown: Card[]; rivals: Rival[]; level: number; faceOf: FaceOf }) => ForgeExtras;
  /** Explains what is special about this builder, in the notes at the bottom. */
  children?: ReactNode;
}) {
  const { found, search, trial, retest, swapping, swaps, toCards, faceOf, byId, player: { cap, currentDeck, playerTag, battles, onChooseDeck } } = forge;
  const shelf = useDeckShelf(playerTag);
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [found?.result]);
  const { result } = found ?? {}, rivals = found?.request.rivals ?? [];
  const hasMatches = battles.some((battle) => battle.opponent.length === 1 && usesOwnCards(battle));
  const tower = result?.towers[0], nextTower = result?.towers[1];
  // The search returns its decks best first. A deck keeps its place while cards are swapped.
  const decks = found?.decks ?? [], size = pageSize ?? Math.max(1, decks.length), pages = Math.max(1, Math.ceil(decks.length / size)), at = Math.min(page, pages), first = (at - 1) * size;
  const shownDecks = decks.slice(first, first + size);

  return (
    <>
      {search.error && <Notice onRetry={again}>{search.error}</Notice>}
      {retest.error && <Notice>{retest.error}</Notice>}
      {search.busy && <ForgeLive progress={search.progress} faceOf={faceOf} onStop={search.cancel} />}
      {!search.busy && !found && <FinderIdle {...idle} />}
      {!search.busy && result?.issues.map((issue) => <Notice tone="warn" key={issue}>{issue}</Notice>)}
      {!search.busy && found && result && decks.length > 0 && (
        <>
          <p className="ri-find-count">
            <strong>{result.matches.toLocaleString("en-US")} test matches played</strong>
            <span>{result.tried} decks tried from {result.eligible} cards</span>
          </p>
          <WinBaseline current={result.current ? result.current.chance * 100 : null} best={result.decks[0].chance * 100}>
            Against {found.met ? `${found.met} decks you met lately` : "typical decks near your trophies"}{found.met && rivals.length > found.met ? ` and ${rivals.length - found.met} typical ones near your trophies` : ""}, level {found.level.toFixed(1)} on average. When you win more you climb, and opponents get stronger.
          </WinBaseline>
          {forge.stale && <Notice tone="warn" onRetry={again}>Your cards have changed since these decks were tested. Search again to use the new levels.</Notice>}
          {((tower && nextTower) || info) && (
            <p className="ri-find-count">{tower && nextTower && <span>Best tower troop for the first deck: {byId.get(tower.id)?.name ?? "Tower Princess"}, {Math.round(tower.chance * 100)}%. With {byId.get(nextTower.id)?.name} it is {Math.round(nextTower.chance * 100)}%.</span>}{info && <span>{info}</span>}</p>
          )}
          {pages > 1 && <p className="ri-find-count" aria-live="polite">Decks {first + 1}–{first + shownDecks.length} of {decks.length}, best first</p>}
          <DeckStage
            label={label}
            batch={result.decks[first]}
            busy={retest.busy}
            currentDeck={currentDeck}
            decks={shownDecks.map((deck, i) => ({ id: String(first + i), rank: first + i + 1, title: titleOf(deck), score: deck.chance * 100, cards: toCards(deck.fighter), note: note?.(deck) ?? `Level ${levelOf(deck.fighter.cards).toFixed(1)}` }))}
          >
            {(place) => {
              const i = first + place, deck = decks[i], shown = toCards(deck.fighter), edited = result.decks[i] !== deck;
              const costs = shown.map((card) => card.elixir ?? 0).sort((a, b) => a - b), title = titleOf(deck);
              const gain = result.current ? Math.round(deck.chance * 100) - Math.round(result.current.chance * 100) : null;
              const target = swapping?.deck === i ? shown.find((card) => card.id === swapping.cardId) : undefined;
              const saved = shelf.isSaved(shown), ahead = levelOf(deck.fighter.cards) - found.level;
              const more = extras?.(deck, { shown, rivals, level: found.level, faceOf }) ?? {}, own = more.sections ?? [];
              const good = deck.versus.filter((chance) => chance >= 0.5).length;
              return (
                <DeckResultCard
                  rank={i + 1}
                  title={title}
                  score={{ value: deck.chance * 100, label: "Win %" }}
                  why={more.why ?? `Won ${Math.round((100 * deck.tally.won) / deck.tally.games)} of 100 test matches. Real players are harder to predict, so expect about ${Math.round(deck.chance * 100)}. Its cards are ${Math.abs(ahead) < 0.1 ? "level with" : `${Math.abs(ahead).toFixed(1)} levels ${ahead > 0 ? "above" : "below"}`} the decks you meet.`}
                  tags={[
                    ...(gain ? [{ label: `${gain > 0 ? "+" : "−"}${Math.abs(gain)} vs your deck`, tone: gain > 0 ? ("good" as const) : ("warn" as const) }] : []),
                    ...(more.tags ?? [{ label: `${workOf(deck).filter((card) => card.kind !== "spell" && card.targets === "Air & ground").length} cards hit air`, tone: "info" as const }]),
                    ...(edited ? [{ label: "Edited by you" }] : []),
                  ]}
                  stats={[
                    ...(more.stats ?? []),
                    { label: "Avg elixir", value: (costs.reduce((sum, cost) => sum + cost, 0) / 8).toFixed(1) },
                    { label: "4-card cycle", value: String(costs.slice(0, 4).reduce((sum, cost) => sum + cost, 0)) },
                    { label: "Avg level", value: levelOf(deck.fighter.cards).toFixed(1), pct: (levelOf(deck.fighter.cards) / cap) * 100 },
                    { label: "Good matchups", value: `${good}/${deck.versus.length}`, pct: (100 * good) / deck.versus.length },
                  ]}
                  cards={shown}
                  selected={key(shown) === key(currentDeck)}
                  compareTo={currentDeck}
                  useLabel={more.useLabel}
                  onUse={() => onChooseDeck(shown)}
                  actions={(
                    <>
                      {edited && <Button variant="secondary" onClick={() => forge.reset(i)}><RotateCcw size={16} aria-hidden="true" /> Reset</Button>}
                      <Button variant="secondary" className={saved ? "is-active" : ""} aria-pressed={saved} onClick={() => shelf.toggle(title, shown)}><Bookmark size={16} aria-hidden="true" /> {saved ? "Saved" : "Save"}</Button>
                    </>
                  )}
                  tileNote={more.tileNote}
                  tileTitle={more.tileTitle}
                  tileAction={{
                    icon: <ArrowLeftRight size={14} aria-hidden="true" />,
                    label: "Replace",
                    activeLabel: "Close",
                    activeId: target?.id ?? null,
                    onToggle: (card) => forge.openSwap(i, card.id),
                  }}
                  drawer={target && (
                    <SwapDrawer
                      label={`Replace ${target.name}`}
                      card={target}
                      sub="Each of these cards played test matches in this deck. The number is the change in win points."
                      onClose={forge.closeSwap}
                      empty={trial.error || (swaps ? "No other card keeps this deck legal." : <InlineLoader>Testing your other cards in this deck</InlineLoader>)}
                      choices={(swaps ?? []).slice(0, 10).flatMap((option) => {
                        const card = faceOf(option.id, option.form), points = option.gain * 100;
                        return card ? [{
                          card: { ...card, level: option.level },
                          badge: { label: `${points >= 0 ? "+" : "−"}${Math.abs(points).toFixed(1)}`, tone: points >= 0 ? ("good" as const) : ("warn" as const) },
                          facts: [`${Math.round(option.chance * 100)}% to win`, `${card.elixir ?? "?"} elixir`, ...(option.form === "base" ? [] : [option.form === "hero" ? "Hero" : "Evolution"])],
                          onPick: () => void forge.swap(i, target.id, option),
                        }] : [];
                      })}
                    />
                  )}
                  sections={[...own, ...forgeSections(deck, rivals, faceOf).filter((section) => own.every((other) => other.id !== section.id))]}
                />
              );
            }}
          </DeckStage>
          <Pager label={`${label} pagination`} page={at} pages={pages} onChange={setPage} />
        </>
      )}
      <Unfold className="ri-disclosure" summary="How the test matches work">
        {() => (
          <>
            {children}
            <p>Every deck plays complete matches on a simulated arena: two lanes, a river, six towers, 1× elixir for two minutes, then 2×, sudden death with 2× and 3×, and the tiebreaker. Troops use their real hit points, damage, hit speed, range, speed and targets at your levels, with Evolutions and Heroes.</p>
            <p>{hasMatches ? "Your opponents are the decks in your own battle log, at the levels you met them." : "Your battle log has no 1v1 matches yet, so the opponents are typical decks near your trophies."} The best decks then play again in new matches, and only those count.</p>
            <p>The win chance is not the share of test matches won. It is what {LEARNED_FROM.matches.toLocaleString("en-US")} real matches say such a result is worth. Two people never play alike, so no deck wins every match.</p>
            <p>Mirror is left out, because a test match cannot copy the last card the way you would. Card numbers from {FACTS_DATE}.</p>
          </>
        )}
      </Unfold>
    </>
  );
}

/** Named after its win condition, the card that hurts towers most, and how the deck plays. */
function titleOf(deck: ForgeDeck): string {
  const work = workOf(deck), plays = deck.fighter.cards.map((card) => playFor(card.id, card.level, card.form)!);
  const order = work.map((card, i) => ({ card, attacker: describe(plays[i]).attacker })).filter(({ card }) => card.kind !== "spell" || card.hp > 0).sort((a, b) => b.card.work - a.card.work);
  const main = order[0]?.card ?? work[0], partner = (order.find(({ card, attacker }) => attacker && card !== main) ?? order[1])?.card;
  const cost = work.reduce((sum, card) => sum + card.cost, 0) / 8, names = work.map((card) => card.name);
  const some = (set: Set<string>) => names.filter((name) => set.has(name)).length;
  const kind = some(STYLE_CARDS.siege) ? "siege" : some(STYLE_CARDS.bait) >= 3 ? "bait" : cost <= 3.1 ? "cycle"
    : cost >= 3.8 && some(STYLE_CARDS.tank) ? "beatdown" : some(STYLE_CARDS.bridge) >= 2 ? "bridge pressure" : "control";
  return `${main.name}${partner ? ` & ${partner.name}` : ""} ${kind}`;
}
