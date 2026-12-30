import { winChance, type EvidenceDeck } from "./deckEvidence";
import { defaults } from "./engine";
import {
  buildAroundFavouriteCard,
  describeSupportCard,
  strategyFor,
  type FavouriteBuildResult,
  type FavouriteStrategyId,
  type FavouriteStrategyOption,
  type SupportingCardExplanation,
} from "./favouriteDeckBuilder";
import type { FormUsageStats } from "./formUsageClient";
import { createDeckFinder, type LiveCandidate, type RankedDeckState } from "./liveDeckLab";
import type { LiveMeta } from "./liveMeta";
import type { MechanicsCatalog } from "./mechanics";
import type { Card } from "./model";

/** What one favourite costs: the best deck when it may leave, against the best deck when it must stay. */
export type FavouriteCost = {
  id: number;
  /** Win points gained by letting it go. 0 when it belongs in the best deck anyway. */
  points: number;
  chance: number;
  /** The cards that come in without it, when at most three do. */
  instead: string[];
};
export type FavouritePartner = {
  id: number;
  /** Real decks with these favourites that hold the card too, as a share of 1. */
  share: number;
  decks: number;
  /** Win points above a middling card from the same collection. */
  points: number;
};
export type FavouriteSupport = SupportingCardExplanation & {
  /** Win points lost if the next best card took its place. */
  worth: number;
  instead: string | null;
};
export type FavouriteDeck = LiveCandidate & { support: FavouriteSupport[] };
export type FavouriteFind = {
  favourites: Card[];
  strategy: FavouriteStrategyOption;
  decks: FavouriteDeck[];
  currentDeckChance: number | null;
  /** The best deck when nothing is locked. */
  freeChance: number | null;
  costs: FavouriteCost[];
  partners: FavouritePartner[];
  /** How many real decks of the scan hold all favourites, or else the most that any deck holds. */
  together: { decks: number; most: number[]; mostDecks: number };
  issues: string[];
};
export type FavouriteOptions = {
  strategy?: FavouriteStrategyId;
  cap?: number;
  mechanics?: MechanicsCatalog | null;
  formUsage?: FormUsageStats | null;
  exclude?: number[];
};
export type FavouriteScan = { meta: LiveMeta; currentDeck: Card[]; catalog: Card[] };

const names = (cards: readonly Card[]) => cards.map((card) => card.name).join(cards.length === 2 ? " and " : ", ");
const isChampion = (card: Card) => card.rarity.toLowerCase() === "champion";
const MAX_CHAMPIONS = 2;
const PARTNERS = 8;

/** Reasons why no deck can hold these cards, each with the way out. */
export function favouriteIssues(favourites: readonly Card[], pool: readonly Card[], strategy: FavouriteStrategyOption): string[] {
  const issues: string[] = [];
  const champions = favourites.filter(isChampion);
  if (champions.length > MAX_CHAMPIONS) issues.push(`A deck holds at most ${MAX_CHAMPIONS} Champions, and you picked ${champions.length}: ${names(champions)}. Take one out.`);
  const free = 8 - favourites.length;
  const others = pool.filter((card) => !favourites.some((other) => other.id === card.id));
  if (others.length < free) issues.push(`You need ${free} more cards to fill the deck, and only ${others.length} are left to choose from.`);
  const cheapest = others.map((card) => card.elixir ?? 9).sort((a, b) => a - b).slice(0, free);
  const least = (favourites.reduce((sum, card) => sum + (card.elixir ?? 0), 0) + cheapest.reduce((sum, cost) => sum + cost, 0)) / 8;
  if (free > 0 && least > strategy.maxElixir) issues.push(`Even with your cheapest cards around them, these favourites average ${least.toFixed(1)} elixir. ${strategy.label} stops at ${strategy.maxElixir}. Choose another strategy or take out an expensive card.`);
  return issues;
}

/**
 * The best decks that hold every favourite, ranked by the same win estimate as the Global Deck Finder,
 * together with what insisting on each favourite costs.
 */
export function findFavouriteDecks(collection: Card[], ids: readonly number[], options: FavouriteOptions, scan: FavouriteScan): FavouriteFind {
  const { cap = 16, mechanics = null, exclude = [] } = options;
  const playable = new Map(collection.filter((card) => card.owned && !card.tower && card.level != null && card.elixir != null).map((card) => [card.id, card]));
  const favourites = [...new Set(ids)].flatMap((id) => playable.get(id) ?? []);
  const lead = favourites.find((card) => card.roles.includes("Win condition")) ?? favourites[0] ?? null;
  const strategy = strategyFor(options.strategy ?? "balanced", lead);
  const locks = new Set(favourites.map((card) => card.id));
  const banned = exclude.filter((id) => !locks.has(id));
  // Eight favourites are a finished deck, whatever they cost to play.
  const maxElixir = favourites.length === 8 ? 10 : strategy.maxElixir;
  const finder = createDeckFinder(
    collection,
    { ...defaults, cap, mode: strategy.engineMode, maxElixir, include: [...locks], exclude: banned },
    scan.meta, mechanics, { focus: strategy.focus }, scan.currentDeck, scan.catalog,
  );
  const { evidence, estimator, pool, quickValue } = finder;
  const issues = favouriteIssues(favourites, pool, strategy);
  const unplaced = [...new Set(ids)].filter((id) => !playable.has(id)).map((id) => collection.find((card) => card.id === id)).filter((card): card is Card => Boolean(card));
  if (unplaced.length) issues.push(`${names(unplaced)} cannot be locked: ${unplaced.length === 1 ? "it has" : "they have"} no fixed elixir cost or level. Take ${unplaced.length === 1 ? "it" : "them"} out.`);
  const chanceOf = (deck: RankedDeckState | undefined) => (deck ? Math.round(winChance(deck.value) * 10) / 10 : null);
  const empty = { favourites, strategy, decks: [], currentDeckChance: finder.currentDeckChance, freeChance: null, costs: [], partners: [], together: { decks: 0, most: [], mostDecks: 0 }, issues };
  if (!favourites.length || issues.length) return empty;

  const ranked = finder.search(locks, true);
  const top = ranked[0];
  const bestOf = (kept: ReadonlySet<number>) => finder.search(kept, true)[0];

  // Without a deck there is no price to compare with.
  const costs = !top ? [] : favourites.map((card): FavouriteCost => {
    const without = bestOf(new Set([...locks].filter((id) => id !== card.id)));
    const gain = without ? winChance(without.value) - winChance(top.value) : 0;
    if (!without || gain < 0.05 || without.ids.includes(card.id)) return { id: card.id, points: 0, chance: chanceOf(top) ?? 0, instead: [] };
    const incoming = without.cards.filter((other) => !top.ids.includes(other.id)).map((other) => other.name);
    return { id: card.id, points: Math.round(gain * 10) / 10, chance: chanceOf(without)!, instead: incoming.length <= 3 ? incoming : [] };
  });
  const free = bestOf(new Set());
  const freeChance = Math.max(chanceOf(free) ?? 0, chanceOf(top) ?? 0, ...costs.map((cost) => cost.chance)) || null;

  if (!top) issues.push(`No sound deck was found around ${names(favourites)}. Take one out, or allow a card you left out.`);
  return {
    favourites, strategy, issues, costs, freeChance,
    currentDeckChance: finder.currentDeckChance,
    decks: ranked.map((deck) => ({ ...finder.explain(deck, locks), support: supportFor(deck) })),
    partners: partnersFor(),
    together: togetherIn(evidence.decks, [...locks]),
  };

  /** Why each of the other cards is there, and what it is worth against the next best choice. */
  function supportFor(deck: RankedDeckState): FavouriteSupport[] {
    const now = finder.describe(deck.ids);
    const value = quickValue(deck.ids);
    const at = estimator.total(deck.cards, deck.changed.length);
    return deck.cards.filter((card) => !locks.has(card.id)).map((card) => {
      let next: Card | null = null;
      let best = -Infinity;
      for (const other of pool) {
        if (deck.ids.includes(other.id)) continue;
        const ids = deck.ids.map((id) => (id === card.id ? other.id : id));
        const then = finder.describe(ids);
        if (then.champions > Math.max(1, now.champions) || then.elixir > maxElixir * 8 || now.covered.some((ok, job) => ok && !then.covered[job])) continue;
        const worth = quickValue(ids);
        if (worth > best) { best = worth; next = other; }
      }
      return {
        ...describeSupportCard(card, lead!, deck.cards, mechanics),
        worth: next ? Math.max(0, Math.round((winChance(at) - winChance(at - (value - best))) * 10) / 10) : 0,
        instead: next?.name ?? null,
      };
    });
  }

  /** Cards that real players put beside these favourites, the most useful for this collection first. */
  function partnersFor(): FavouritePartner[] {
    if (favourites.length === 8) return [];
    const needed = Math.ceil(favourites.length / 2);
    const decks = evidence.decks.filter((deck) => deck.ids.filter((id) => locks.has(id)).length >= needed);
    const kept = [...locks];
    const rows = pool.filter((card) => !locks.has(card.id)).map((card) => ({ card, value: quickValue([...kept, card.id]), decks: decks.filter((deck) => deck.ids.includes(card.id)).length }));
    const middle = [...rows].sort((a, b) => a.value - b.value)[Math.floor(rows.length / 2)]?.value ?? 0;
    const champions = favourites.filter(isChampion).length;
    return rows
      .filter((row) => row.decks >= Math.max(3, decks.length * 0.06) && !(isChampion(row.card) && champions >= MAX_CHAMPIONS))
      .sort((a, b) => b.value - a.value)
      .slice(0, PARTNERS)
      .map((row) => ({ id: row.card.id, decks: row.decks, share: row.decks / decks.length, points: Math.round((winChance(row.value - middle) - 50) * 10) / 10 }));
  }
}

function togetherIn(decks: readonly EvidenceDeck[], ids: number[]): FavouriteFind["together"] {
  const groups = new Map<string, { ids: number[]; decks: number }>();
  for (const deck of decks) {
    const here = ids.filter((id) => deck.ids.includes(id));
    const group = groups.get(here.join()) ?? { ids: here, decks: 0 };
    group.decks++;
    groups.set(here.join(), group);
  }
  const best = [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || b.decks - a.decks)[0] ?? { ids: [], decks: 0 };
  return { decks: best.ids.length === ids.length ? best.decks : 0, most: best.ids, mostDecks: best.decks };
}

/** With a finished scan the decks are ranked by real games. Without one, by the builder's own rules, at once. */
export function favouriteDecks(collection: Card[], ids: readonly number[], options: FavouriteOptions, scan: FavouriteScan | null = null): FavouriteBuildResult | FavouriteFind {
  if (scan) return findFavouriteDecks(collection, ids, options, scan);
  const banned = new Set(options.exclude ?? []);
  return buildAroundFavouriteCard(collection.filter((card) => !banned.has(card.id) || ids.includes(card.id)), ids, options);
}
