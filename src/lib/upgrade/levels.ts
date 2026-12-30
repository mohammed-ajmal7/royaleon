import { formAt, usesOwnCards } from "../battle/rules";
import type { Battle, Card } from "../model";
import { emptyResources, goldForNextLevel, KING_TOWER_NEEDS, rarityWildCardKey, requiredCardsForNextLevel, type SavedResources } from "../upgradeResources";
import { KING_TOWER_GAIN, levelWorth } from "./levelWorth";

/*
 * Which card to level up next.
 *
 * A level is worth something only in matches where the card is played, so everything starts with
 * the decks this player really uses. For each card: how much more often the deck wins with one
 * more level, times how often the card is played, plus its share of the next King Tower level.
 * The list is ordered by what that costs in gold, because gold is what every card competes for.
 */

export type LevelWhen =
  /** Enough cards for the next level, and it helps the decks this player uses. */
  | "now"
  /** Helps just as much, but cards are missing. */
  | "collect"
  /** The cards are there, but the same gold wins far more with other cards of the deck. */
  | "save"
  /** Costs next to nothing and still counts for the Collection Level. */
  | "cheap"
  /** Not in the decks this player uses. */
  | "later"
  | "max" | "locked";

export type LevelPick = {
  card: Card;
  from: number; to: number;
  when: LevelWhen;
  inDeck: boolean;
  /** How many of 100 recent matches it is played in. The deck in use counts more than old ones. */
  share: number;
  /** Matches won more, of 100 matches with this card. */
  gain: number;
  /** Tested in simulated matches with this deck, or estimated from real matches of other players. */
  tested: boolean;
  /** Matches won more, of 100 matches this player plays, with its part of the next King Tower. */
  value: number;
  /** Brings the next King Tower level closer. */
  king: boolean;
  gold: number;
  /** Cards for the next level: needed, owned, covered by Wild Cards, and still missing. */
  need: number; have: number; wild: number; missing: number;
};

/** A card played less often than this is not part of the player's decks. */
const PLAYED = 25;
/** After this many matches, a match counts half. */
const FADE = 12;
/** A card of the deck that wins less than this part of what the others win for the gold should wait. */
const POOR = 0.5;
/** What the deck in use counts for next to the match history. */
const DECK_IN_USE = 0.6;

/** How many of 100 matches each card is played in, from the deck in use and the latest matches. */
export function playShares(deck: readonly Card[], battles: readonly Battle[] = [], playerTag = ""): Map<number, number> {
  const shares = new Map<number, number>(), history = new Map<number, number>();
  const games = battles.filter((battle) => usesOwnCards(battle)).sort((a, b) => b.time.localeCompare(a.time)).flatMap((battle) => {
    const own = battle.team.find((person) => person.tag === playerTag) ?? (battle.team.length === 1 ? battle.team[0] : undefined);
    return own && own.cards.length ? [own.cards] : [];
  });
  let all = 0;
  games.forEach((cards, i) => {
    const weight = 0.5 ** (i / FADE);
    all += weight;
    for (const card of new Set(cards.map((item) => item.id))) history.set(card, (history.get(card) ?? 0) + weight);
  });
  // A handful of matches says little about habits: the deck in use then counts for more.
  const trust = deck.length ? (1 - DECK_IN_USE) * Math.min(1, games.length / 8) : 1;
  for (const card of deck) if (!card.tower) shares.set(card.id, 100 * (1 - trust));
  if (all) for (const [id, weight] of history) shares.set(id, (shares.get(id) ?? 0) + (100 * trust * weight) / all);
  return shares;
}

/* ---------- King Tower ---------- */

export type KingPath = {
  /** The King Tower level to reach, and what it asks for. */
  level: number; cards: number; at: number;
  /** Cards already there, and how many are missing. */
  done: number; short: number;
  /** The cheapest cards to finish it with, and the gold for all of their upgrades. */
  picks: { card: Card; levels: number; gold: number; ready: boolean }[];
  gold: number;
};
export function kingPath(cards: readonly Card[], kingLevel: number | null | undefined, cap: number, copies: ReadonlyMap<number, number>, favoured: ReadonlyMap<number, number> = new Map()): KingPath | null {
  const needs = kingLevel ? KING_TOWER_NEEDS[kingLevel + 1] : undefined;
  if (!kingLevel || !needs || kingLevel >= cap) return null;
  const owned = cards.filter((card) => card.owned && !card.tower && card.level !== null);
  const done = owned.filter((card) => card.level! >= needs.level).length, short = Math.max(0, needs.cards - done);
  const picks = owned.filter((card) => card.level! < needs.level).map((card) => {
    let gold = 0, wanted = 0;
    for (let level = card.level!; level < needs.level; level++) {
      gold += goldForNextLevel(card.rarity, level, cap) ?? Infinity;
      wanted += requiredCardsForNextLevel(card.rarity, level, cap) ?? Infinity;
    }
    return { card, levels: needs.level - card.level!, gold, ready: (copies.get(card.id) ?? 0) >= wanted };
  }).filter((pick) => Number.isFinite(pick.gold))
    // Cards that can be finished today first, then the cheap ones, then those that are played anyway.
    .sort((a, b) => Number(b.ready) - Number(a.ready) || a.gold - b.gold || (favoured.get(b.card.id) ?? 0) - (favoured.get(a.card.id) ?? 0) || a.card.name.localeCompare(b.card.name))
    .slice(0, short);
  return { level: kingLevel + 1, cards: needs.cards, at: needs.level, done: Math.min(done, needs.cards), short, picks, gold: picks.reduce((sum, pick) => sum + pick.gold, 0) };
}

/* ---------- The list ---------- */

export type LevelInput = {
  cards: readonly Card[];
  /** Cards of the game that are not in the collection, to show them as locked. */
  catalog?: readonly Card[];
  deck: readonly Card[];
  cap: number;
  battles?: readonly Battle[];
  playerTag?: string;
  kingLevel?: number | null;
  /** Cards collected towards the next level. */
  copies?: ReadonlyMap<number, number>;
  resource?: SavedResources;
  /** Matches won more of 100, from test matches with the deck in use. */
  tested?: ReadonlyMap<number, number>;
  /** How good a card is at the same level, for cards that are not played yet. */
  strength?: (id: number) => number;
};

const ORDER: Record<LevelWhen, number> = { now: 0, collect: 1, save: 2, cheap: 3, later: 4, max: 5, locked: 6 };
const middle = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b); return sorted.length ? sorted[sorted.length >> 1] : 0; };

export function rankLevels({ cards, catalog = [], deck, cap, battles = [], playerTag, kingLevel, copies = new Map(), resource = emptyResources(), tested, strength = () => 0 }: LevelInput): { picks: LevelPick[]; king: KingPath | null } {
  const shares = playShares(deck, battles, playerTag), king = kingPath(cards, kingLevel, cap, copies, shares), inDeck = new Set(deck.map((card) => card.id)), special = new Set(deck.filter((card, place) => formAt(card, place) !== "base").map((card) => card.id));
  const owned = new Map(cards.filter((card) => !card.tower).map((card) => [card.id, card]));
  const everything = [...owned.values(), ...catalog.filter((card) => !card.tower && !owned.has(card.id))];
  const picks = everything.map((card): LevelPick & { rate: number } => {
    const base = { card, inDeck: inDeck.has(card.id), share: Math.round(shares.get(card.id) ?? 0), rate: 0, gain: 0, tested: false, value: 0, king: false, gold: 0, need: 0, have: copies.get(card.id) ?? 0, wild: 0, missing: 0 };
    if (!card.owned || card.level === null) return { ...base, from: 0, to: 0, when: "locked" };
    const gold = goldForNextLevel(card.rarity, card.level, cap), need = requiredCardsForNextLevel(card.rarity, card.level, cap);
    if (gold === null || need === null) return { ...base, from: card.level, to: card.level, when: "max" };
    const short = Math.max(0, need - base.have), wild = Math.min(short, resource[rarityWildCardKey(card.rarity)]);
    const measured = tested?.get(card.id), gain = measured ?? levelWorth(card, special.has(card.id)), closer = Boolean(king?.short && card.level === king.at - 1);
    // A card on the bench is worth a little: it may be played one day, a strong one sooner.
    const played = Math.max(base.share, 4 + 20 * Math.max(-0.15, Math.min(0.25, strength(card.id)))) / 100;
    return { ...base, from: card.level, to: card.level + 1, when: "later", gain, tested: measured !== undefined, value: gain * played + (closer ? KING_TOWER_GAIN / king!.short : 0), king: closer, gold, need, wild, missing: short - wild };
  });
  const played = picks.filter((pick) => pick.when === "later" && (pick.inDeck || pick.share >= PLAYED)), usual = middle(played.map((pick) => pick.gold)) || 1000;
  // Without a floor, a level for 5 gold would beat everything.
  for (const pick of picks) pick.rate = pick.value / (pick.gold + usual * 0.1);
  const fair = middle(played.map((pick) => pick.rate));
  for (const pick of picks) {
    if (pick.when !== "later") continue;
    if (played.includes(pick)) pick.when = pick.rate < fair * POOR ? "save" : pick.missing ? "collect" : "now";
    else if (pick.king && !pick.missing && pick.rate >= fair * 0.5 && fair > 0) pick.when = "now";
    else if (!pick.missing && pick.gold <= Math.max(500, usual * 0.05)) pick.when = "cheap";
  }
  // Of two cards that are waiting, the one closer to its next level can be used sooner.
  const closeness = (pick: LevelPick) => (pick.when === "collect" ? 0.4 + (0.6 * (pick.need - pick.missing)) / Math.max(1, pick.need) : 1);
  picks.sort((a, b) => ORDER[a.when] - ORDER[b.when]
    || (a.when === "cheap" ? a.gold - b.gold : 0)
    || b.rate * closeness(b) - a.rate * closeness(a)
    || a.card.name.localeCompare(b.card.name));
  return { picks: picks.map(({ rate: _, ...pick }) => pick), king };
}
