import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { forgeCard } from "../src/components/ForgeDecks";
import { MostSyncingDeckBuilderPanel } from "../src/components/MostSyncingDeckBuilderPanel";
import { CARD_FACTS } from "../src/lib/battle/cardFacts";
import { PRINCESS_TOWER, playJob, readDeck, rivalsFrom, type ForgeCard, type ForgeRequest } from "../src/lib/battle/forge";
import { TYPICAL_DECKS } from "../src/lib/battle/learned";
import { pairsOf, partnersIn, syncOf, teamGain, teamOf } from "../src/lib/battle/partners";
import { PARTNER_IDS, PARTNER_ROWS, TEAMWORK_STEPS } from "../src/lib/battle/partnerTable";
import { forge, forgeSwaps } from "../src/lib/battle/search";
import { rolesFor, type Card } from "../src/lib/model";

const idOf = (name: string) => Number(Object.keys(CARD_FACTS).find((id) => CARD_FACTS[Number(id)].name === name));
const ids = (names: string) => names.split(", ").map((name) => ({ id: idOf(name) }));
const GOLEM = ids("Golem, Night Witch, Baby Dragon, Lumberjack, Tornado, Lightning, Barbarian Barrel, Mega Minion");
const MIXED = ids("X-Bow, Golem, Goblin Barrel, Royal Hogs, Rocket, Poison, Barbarian Hut, Lava Hound");

test("the partner table is complete and holds no player", () => {
  assert.equal(PARTNER_ROWS.length, PARTNER_IDS.length);
  PARTNER_ROWS.forEach((row, i) => assert.equal(row.length, i));
  assert.ok(PARTNER_IDS.length >= 115 && PARTNER_IDS.every((id) => CARD_FACTS[id]));
  assert.ok(TEAMWORK_STEPS.every((step, i) => !i || step >= TEAMWORK_STEPS[i - 1]));
});

test("cards that belong together pull each other, and rivals for one job do not", () => {
  const times = (a: string, b: string) => pairsOf(ids(`${a}, ${b}`))[0].times;
  for (const [a, b] of [["Golem", "Night Witch"], ["Lava Hound", "Balloon"], ["Royal Giant", "Fisherman"], ["Goblin Barrel", "Princess"], ["Hog Rider", "Earthquake"]]) assert.ok(times(a, b) > 1.5, `${a} + ${b}: ${times(a, b)}`);
  for (const [a, b] of [["Cannon", "Tesla"], ["Fireball", "Rocket"], ["The Log", "Barbarian Barrel"]]) assert.ok(times(a, b) < 0.5, `${a} + ${b}: ${times(a, b)}`);
  assert.ok(syncOf(GOLEM) > 85 && syncOf(MIXED) < 10);
  assert.equal(partnersIn(GOLEM, idOf("Golem"))[0].id, idOf("Night Witch"));
  assert.equal(pairsOf(GOLEM).length, 28);
  // Adding up what each card brings gives the teamwork of the whole deck.
  assert.ok(Math.abs(GOLEM.reduce((sum, card, i) => sum + teamGain(GOLEM.slice(0, i), card.id), 0) - teamOf(GOLEM)) < 1e-6);
});

const rivals = rivalsFrom([], 6000, 11).rivals.slice(0, 6), play = async (job: Parameters<typeof playJob>[0]) => playJob(job, rivals);
const all = PARTNER_IDS.filter((id) => CARD_FACTS[id].name !== "Mirror"), collection: ForgeCard[] = all.filter((_, i) => i % 4 !== 0).map((id, i) => ({ id, level: 10 + (i % 3), champion: false, evo: false, hero: false }));
const request = (over: Partial<ForgeRequest> = {}): ForgeRequest => ({
  cards: collection, towers: [{ id: PRINCESS_TOWER, level: 11 }], rivals, include: [], exclude: [], maxElixir: 9, minLevel: 1, style: "any",
  current: null, start: [], seed: 1, effort: 0.15, rules: { sync: 70 }, team: 0.3, decks: 20, ...over,
});
const real = TYPICAL_DECKS.flatMap((bracket) => bracket.decks.map((text) => readDeck(text, 1)));

test("synced decks have the teamwork asked for, many choices, and the best win chance first", async () => {
  const result = await forge(request(), real, play), owned = new Set(collection.map((card) => card.id));
  assert.ok(result.decks.length >= 10 && result.decks.length <= 20);
  assert.ok(result.decks.length === 10 || result.decks.every((deck) => deck.chance >= 0.5), "a long list holds no losing deck");
  result.decks.forEach(({ fighter: { cards }, chance }, i) => {
    assert.ok(syncOf(cards) >= 69.9, String(syncOf(cards)));
    assert.ok(cards.every((card) => owned.has(card.id)));
    if (i) assert.ok(result.decks[i - 1].chance >= chance);
    for (const other of result.decks.slice(0, i)) assert.ok(cards.filter((card) => other.fighter.cards.some((mate) => mate.id === card.id)).length <= 6, "two decks differ by two cards or more");
  });
  const [best] = result.decks, out = best.fighter.cards[0].id;
  for (const swap of await forgeSwaps(request(), best.fighter, out, result.skill, play)) assert.ok(syncOf([...best.fighter.cards.filter((card) => card.id !== out), swap]) >= 69);
  const light = await forge(request({ maxElixir: 3.1, decks: 5 }), real, play);
  assert.ok(light.decks.length > 0 && light.decks.every(({ fighter: { cards } }) => cards.reduce((sum, card) => sum + CARD_FACTS[card.id].cost, 0) / 8 <= 3.1));
});

test("a collection without a real team still gets decks, and is told so", async () => {
  const cards = ids("X-Bow, Golem, Goblin Barrel, Royal Hogs, Poison, Zap, Knight, Musketeer, Bats, Cannon").map(({ id }) => ({ id, level: 11, champion: false, evo: false, hero: false }));
  const result = await forge(request({ cards, rules: { sync: 90 }, decks: 5 }), real, play);
  assert.ok(result.decks.length > 0);
  assert.match(result.issues[0], /cannot make a deck with that much teamwork yet/);
});

test("MostSyncingDeckBuilderPanel offers teamwork, card pool and elixir, and counts locked cards", () => {
  const card = (id: number, owned: boolean): Card => ({ id, name: CARD_FACTS[id].name, rarity: "Common", level: owned ? 11 : null, elixir: CARD_FACTS[id].cost, owned, hasEvolution: true, evo: null, hero: null, active: "base", tower: false, roles: rolesFor(CARD_FACTS[id].name) });
  const cards = all.slice(0, 60).map((id) => card(id, true)), catalog = all.map((id) => card(id, id === all[0] || all.indexOf(id) < 60));
  const html = renderToStaticMarkup(React.createElement(MostSyncingDeckBuilderPanel, {
    cards, catalog, towers: [], currentDeck: cards.slice(0, 8), inGameDeck: cards.slice(0, 8), cap: 16, trophies: 6000, playerTag: "#SYNC1", battles: [], onChooseDeck: () => {},
  }));
  assert.match(html, /Most Syncing Decks/);
  assert.match(html, /Unlocked only \(60\)/);
  assert.match(html, new RegExp(`All cards \\(${all.length}\\)`));
  assert.match(html, /aria-label="Teamwork"/);
  assert.match(html, /aria-label="Max average elixir filter"/);
  assert.match(html, /≤ 3\.1/);
  assert.match(html, /Find my best teams/);
  assert.doesNotMatch(html, /<select/);
  // A locked card may use every form it has; an owned one only those that are unlocked.
  assert.equal(forgeCard(card(all[70], false), 11, true).evo, true);
  assert.equal(forgeCard(card(all[0], true), 11).evo, false);
});
