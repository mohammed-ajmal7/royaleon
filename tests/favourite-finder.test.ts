import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FavouriteCardBuilderPanel } from "../src/components/FavouriteCardBuilderPanel";
import { evidenceWithoutResults, pairKey, type GlobalEvidence } from "../src/lib/deckEvidence";
import { deckAudit, key, legal } from "../src/lib/engine";
import { buildAroundFavouriteCard, FAVOURITE_STRATEGIES } from "../src/lib/favouriteDeckBuilder";
import { favouriteDecks, favouriteIssues, findFavouriteDecks, type FavouriteFind } from "../src/lib/favouriteFinder";
import { readFavouriteChoice, sameCards, writeFavouriteChoice } from "../src/lib/favouriteSets";
import type { LiveMeta } from "../src/lib/liveMeta";
import { rolesFor, type Card } from "../src/lib/model";

const NAMES: [number, string, number, string?][] = [
  [26000021, "Hog Rider", 4], [28000000, "Fireball", 4], [28000011, "The Log", 2], [26000014, "Musketeer", 4],
  [26000000, "Knight", 3], [27000000, "Cannon", 3], [26000010, "Skeletons", 1], [26000030, "Ice Spirit", 1],
  [26000009, "Golem", 8], [26000048, "Night Witch", 4], [26000015, "Baby Dragon", 4], [28000007, "Lightning", 6],
  [26000018, "Mini P.E.K.K.A", 4], [28000008, "Zap", 2], [26000001, "Archers", 3], [26000011, "Valkyrie", 4],
  [27000006, "Tesla", 4], [28000001, "Arrows", 3], [26000004, "P.E.K.K.A", 7], [26000055, "Mega Knight", 7],
  [26000072, "Archer Queen", 5, "champion"], [26000074, "Golden Knight", 4, "champion"], [26000065, "Mighty Miner", 4, "champion"],
];
const card = (id: number, level: number | null = 11, owned = true): Card => {
  const [, name, elixir, rarity = "common"] = NAMES.find((row) => row[0] === id)!;
  return { id, name, rarity, level, elixir, owned, evo: false, hero: false, active: "base", tower: false, roles: rolesFor(name) };
};
const idOf = (name: string) => NAMES.find((row) => row[1] === name)![0];
const HOG = NAMES.slice(0, 8).map((row) => row[0]);
const GOLEM = NAMES.slice(8, 16).map((row) => row[0]);
const FULL = NAMES.map((row) => card(row[0]));

function scan(evidence: Partial<GlobalEvidence> = {}, currentDeck = HOG.map((id) => card(id))) {
  const now = new Date().toISOString();
  const players = [HOG, GOLEM].map((ids, index) => ({
    rank: index + 1, tag: "#PRO" + index, name: "Pro" + index, rating: 3000, battleTime: now, fetchedAt: now, towerNames: [], cards: ids.map((id) => card(id, 16)),
  }));
  const meta: LiveMeta = {
    id: "scan", startedAt: now, leaderboardAt: now, completedAt: now, source: "https://example.com", requestedCount: 100, leaderboardCount: 100, sampleSize: 2,
    unavailable: [], leaderboardWarning: null, changedRanks: null, roleVersion: "test", players, usage: [], roleUsage: [], warnings: [],
    evidence: { ...evidenceWithoutResults(players), ...evidence },
  };
  return { meta, currentDeck, catalog: NAMES.map((row) => card(row[0], null, false)) };
}
const find = (names: string[], options = {}, collection = FULL, from = scan()) => findFavouriteDecks(collection, names.map(idOf), options, from);
const holds = (result: FavouriteFind, names: string[]) => result.decks.every((deck) => names.every((name) => deck.cards.some((item) => item.name === name)));

test("any number of favourites, from one to eight, is locked in every deck", () => {
  const names = ["Hog Rider", "Knight", "Tesla", "Zap", "Baby Dragon", "Mini P.E.K.K.A", "Skeletons", "Archers"];
  for (let count = 1; count <= 8; count++) {
    const wanted = names.slice(0, count), result = find(wanted);
    assert.ok(result.decks.length > 0, count + " favourites");
    assert.ok(holds(result, wanted), count + " favourites are all there");
    assert.ok(result.decks.every((deck) => legal(deck.cards) && deck.support.length === 8 - count));
    assert.equal(new Set(result.decks.map((deck) => key(deck.cards))).size, result.decks.length);
    assert.deepEqual(result.costs.map((cost) => cost.id).sort(), wanted.map(idOf).sort());
    for (let index = 1; index < result.decks.length; index++) assert.ok(result.decks[index].estimate.chance <= result.decks[index - 1].estimate.chance + 0.1);
  }
  assert.equal(find(names).decks.length, 1, "eight favourites are the whole deck");
});

test("a real deck that holds the favourites is offered as it was played", () => {
  const result = find(["Golem", "Night Witch"], { strategy: "aggressive" });
  const real = result.decks.find((deck) => deck.evidence.origin === "global" && deck.evidence.sharedCards === 8)!;
  assert.deepEqual(real.cards.map((item) => item.id).sort(), [...GOLEM].sort());
  assert.deepEqual(result.together, { decks: 1, most: [idOf("Golem"), idOf("Night Witch")], mostDecks: 1 });
});

test("favourites nobody plays together get a deck built for them, with the basic jobs done", () => {
  const strangers = { decks: evidenceWithoutResults([]).decks };
  const from = scan();
  // Everything else has been seen with everything, so only the three strangers are unusual.
  const ids = NAMES.map((row) => row[0]).filter((id) => ![idOf("Golem"), idOf("Hog Rider")].includes(id));
  for (let shift = 0; shift < ids.length; shift++) for (const step of [1, 2, 3, 5])
    strangers.decks.push({ origin: "global", ids: Array.from({ length: 8 }, (_, index) => ids[(shift + index * step) % ids.length]), games: 0, wins: 0, players: 1, rank: 9, name: "Seen", tag: "#SEEN", lastPlayed: "" });
  strangers.decks = strangers.decks.filter((deck) => new Set(deck.ids).size === 8);
  from.meta.evidence!.decks.push(...strangers.decks);
  const result = findFavouriteDecks(FULL, ["Hog Rider", "Golem", "Archers"].map(idOf), {}, from);
  assert.ok(holds(result, ["Hog Rider", "Golem", "Archers"]));
  const built = result.decks.find((deck) => deck.evidence.origin === "built")!;
  assert.ok(built, "a built deck is on offer");
  assert.equal(result.together.decks, 0);
  assert.deepEqual(deckAudit(built.cards).missing.filter((label) => !/Heavy spell/.test(label)), []);
  assert.ok(built.cards.filter((item) => item.roles.includes("Spell")).length <= 2, "three spells cost real players games");
  assert.equal(built.evidence.substitutions.length, 0);
});

test("a favourite shows what it costs, and one that belongs is free", () => {
  const collection = FULL.map((item) => (item.name === "Cannon" ? { ...item, level: 6 } : item));
  const swaps = { [pairKey(idOf("Cannon"), idOf("Tesla"))]: 9 };
  const result = findFavouriteDecks(collection, [idOf("Cannon"), idOf("Hog Rider")], {}, scan({ swaps, topSwaps: swaps }));
  const cost = Object.fromEntries(result.costs.map((item) => [NAMES.find((row) => row[0] === item.id)![1], item]));
  assert.ok(cost.Cannon.points > 8, "five levels missing on one card");
  assert.ok(cost.Cannon.points > cost["Hog Rider"].points);
  assert.ok(cost.Cannon.chance <= result.freeChance!);
  assert.ok(result.decks[0].estimate.chance + cost.Cannon.points <= cost.Cannon.chance + 0.2);
  const more = findFavouriteDecks(collection, [idOf("Cannon"), idOf("Hog Rider"), idOf("Golem")], { strategy: "aggressive" }, scan({ swaps, topSwaps: swaps }));
  assert.ok(more.decks[0].estimate.chance <= result.decks[0].estimate.chance + 0.1, "asking for more never gives a better deck");
});

test("wishes that no deck can meet are explained, with the way out", () => {
  const champions = find(["Archer Queen", "Golden Knight", "Mighty Miner"]);
  assert.equal(champions.decks.length, 0);
  assert.match(champions.issues[0], /at most 2 Champions, and you picked 3: Archer Queen, Golden Knight, Mighty Miner/);
  const heavy = find(["Golem", "P.E.K.K.A", "Mega Knight", "Lightning"], { strategy: "fast-cycle" });
  assert.match(heavy.issues[0], /Fast Cycle stops at 3\.5/);
  assert.deepEqual(favouriteIssues([card(idOf("Knight"))], FULL, FAVOURITE_STRATEGIES[0]), []);
  assert.deepEqual(find([]).decks, []);
  const mirror: Card = { ...card(idOf("Zap")), id: 28000006, name: "Mirror", elixir: null };
  const withMirror = findFavouriteDecks([...FULL, mirror], [mirror.id, idOf("Hog Rider")], {}, scan());
  assert.deepEqual([withMirror.decks.length, withMirror.issues.length], [0, 1]);
  assert.match(withMirror.issues[0], /Mirror cannot be locked: it has no fixed elixir cost/);
});

test("cards the player left out stay out, also of the partners", () => {
  const plain = find(["Hog Rider"]);
  assert.ok(plain.partners.length === 0 || plain.partners.every((partner) => partner.id !== idOf("Hog Rider")));
  const without = find(["Hog Rider"], { exclude: [idOf("Fireball"), idOf("Hog Rider")] });
  assert.ok(without.decks.length > 0, "a favourite cannot be left out as well");
  assert.ok(without.decks.every((deck) => deck.cards.every((item) => item.name !== "Fireball")));
});

test("quick drafts without a scan lock several favourites too", () => {
  const picks = ["Knight", "Musketeer", "Tesla"].map(idOf);
  const drafts = buildAroundFavouriteCard(FULL, picks, { cap: 16 });
  assert.ok(drafts.recommendations.length > 0);
  assert.deepEqual(drafts.anchors.map((item) => item.id), picks);
  for (const deck of drafts.recommendations) {
    assert.ok(picks.every((id) => deck.cards.some((item) => item.id === id)));
    assert.equal(deck.supportingCards.length, 5);
  }
  const eight = buildAroundFavouriteCard(FULL, GOLEM, { cap: 16 });
  assert.deepEqual(eight.recommendations.map((deck) => key(deck.cards)), [key(GOLEM.map((id) => card(id)))]);
  const banned = favouriteDecks(FULL, picks, { cap: 16, exclude: [idOf("Hog Rider")] });
  assert.ok("recommendations" in banned && banned.recommendations.every((deck) => deck.cards.every((item) => item.name !== "Hog Rider")));
});

test("the panel shows the win chance, the price of each favourite and the locks", () => {
  const from = scan(), collection = FULL.map((item) => (item.name === "Cannon" ? { ...item, level: 6 } : item));
  const picks = [idOf("Cannon"), idOf("Hog Rider")];
  const initialResult = findFavouriteDecks(collection, picks, { cap: 16 }, from);
  const html = renderToStaticMarkup(createElement(FavouriteCardBuilderPanel, {
    ownedCards: collection, currentDeck: from.currentDeck, playerCap: 16, playerTag: "#TEST", mechanics: null, onUseDeck: () => {},
    scan: { meta: from.meta, cards: collection, deck: from.currentDeck, catalog: from.catalog, cap: 16 }, onScan: () => {}, initialResult,
  }));
  assert.match(html, /With your favourites <b>\d+%<\/b>/);
  assert.match(html, /What each favourite costs/);
  assert.match(html, /Unlock Cannon/);
  assert.match(html, /2\/8|2 of 8/);
  assert.match(html, /Win %/);
  assert.match(html, /Read new games/);
  assert.match(html, /How to play/);
  assert.match(html, /Upgrade first/);
  assert.equal(html.match(/title="Locked favourite card"/g)?.length, 2);
  assert.doesNotMatch(html, /aria-label="Swap (Cannon|Hog Rider)"/, "a locked card has no swap button");
  assert.match(html, /aria-label="Swap [A-Z]/);
  assert.doesNotMatch(html, /These are quick drafts/);
});

test("a favourite that makes the deck worse than the current one is said plainly", () => {
  const from = scan(), collection = FULL.map((item) => (item.name === "Golem" ? { ...item, level: 3 } : item));
  const initialResult = findFavouriteDecks(collection, [idOf("Golem")], { cap: 16, strategy: "aggressive" }, from);
  assert.ok(initialResult.decks[0].estimate.chance < initialResult.currentDeckChance!);
  const html = renderToStaticMarkup(createElement(FavouriteCardBuilderPanel, {
    ownedCards: collection, currentDeck: from.currentDeck, playerCap: 16, playerTag: "#TEST", mechanics: null, onUseDeck: () => {},
    scan: { meta: from.meta, cards: collection, deck: from.currentDeck, catalog: from.catalog, cap: 16 }, onScan: () => {}, initialResult,
  }));
  assert.match(html, /class="is-worse">With your favourite/);
  assert.match(html, /The deck you use now wins more often than any deck with this favourite/);
});

test("favourites are remembered per player, and damaged data is ignored", () => {
  const store = new Map<string, string>();
  const scope = globalThis as { window?: unknown };
  scope.window = { localStorage: { getItem: (name: string) => store.get(name) ?? null, setItem: (name: string, value: string) => void store.set(name, value) } };
  try {
    assert.equal(readFavouriteChoice("#ABC"), null);
    writeFavouriteChoice("#ABC", { picks: [1, 2], banned: [3], sets: [[1, 2], [4]] });
    assert.deepEqual(readFavouriteChoice("#ABC"), { picks: [1, 2], banned: [3], sets: [[1, 2], [4]] });
    assert.equal(readFavouriteChoice("#XYZ"), null, "another player has their own");
    store.set("royaleon:favourite-cards:#BAD", '{"picks":[1,1,"x",2,3,4,5,6,7,8,9],"sets":[[],"no",[5]]}');
    assert.deepEqual(readFavouriteChoice("#BAD"), { picks: [1, 2, 3, 4, 5, 6, 7, 8], banned: [], sets: [[5]] });
    store.set("royaleon:favourite-cards:#BAD", "{{");
    assert.equal(readFavouriteChoice("#BAD"), null);
  } finally {
    delete scope.window;
  }
  assert.ok(sameCards([1, 2], [2, 1]) && !sameCards([1], [1, 2]));
});
