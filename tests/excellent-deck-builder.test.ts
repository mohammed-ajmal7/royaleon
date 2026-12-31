import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EXCELLENT, ExcellentDeckBuilderPanel } from "../src/components/ExcellentDeckBuilderPanel";
import { CARD_FACTS } from "../src/lib/battle/cardFacts";
import { towerFor } from "../src/lib/battle/cards";
import { JOBS, coverOf } from "../src/lib/battle/cover";
import { PRINCESS_TOWER, playJob, readDeck, rivalsFrom, type ForgeCard, type ForgeRequest } from "../src/lib/battle/forge";
import { TYPICAL_DECKS } from "../src/lib/battle/learned";
import type { FighterCard } from "../src/lib/battle/match";
import { forge, forgeSwaps } from "../src/lib/battle/search";
import { rolesFor, type Card } from "../src/lib/model";

const idOf = (name: string) => Number(Object.keys(CARD_FACTS).find((id) => CARD_FACTS[Number(id)].name === name));
const owned = (names: string, level = 11): ForgeCard[] => names.split(", ").map((name) => ({ id: idOf(name), level, champion: ["Mighty Miner", "Archer Queen"].includes(name), evo: ["Knight", "Skeletons", "Firecracker"].includes(name), hero: false }));
const COLLECTION = "Hog Rider, Miner, Wall Breakers, Firecracker, Musketeer, Archers, Valkyrie, Knight, Ice Golem, Mighty Miner, Cannon, Bomb Tower, Tesla, Skeletons, Ice Spirit, Electro Spirit, The Log, Earthquake, Poison, Fireball, Arrows, Zap, Golem, P.E.K.K.A, Baby Dragon, Mega Minion";
const rivals = rivalsFrom([], 6000, 11).rivals.slice(0, 6), tower = towerFor(PRINCESS_TOWER, 11);
const request = (over: Partial<ForgeRequest> = {}): ForgeRequest => ({
  cards: owned(COLLECTION), towers: [{ id: PRINCESS_TOWER, level: 11 }], rivals, include: [], exclude: [], maxElixir: 9, minLevel: 1, style: "any",
  current: null, start: [], seed: 1, effort: 0.15, rules: EXCELLENT, ...over,
});
const real = TYPICAL_DECKS[2].decks.map((text) => readDeck(text, 1)), play = async (job: Parameters<typeof playJob>[0]) => playJob(job, rivals);
const keepsTheRules = (cards: FighterCard[]) => {
  const costs = cards.map((card) => CARD_FACTS[card.id].cost).sort((a, b) => a - b), average = costs.reduce((sum, cost) => sum + cost, 0) / 8, cycle = costs.slice(0, 4).reduce((sum, cost) => sum + cost, 0);
  return average >= EXCELLENT.cost[0] && average <= EXCELLENT.cost[1] && cycle >= EXCELLENT.cycle[0] && cycle <= EXCELLENT.cycle[1];
};

test("excellent decks cost 3.0 to 3.4, cycle in 10 or 11, and have a card for every job", async () => {
  const result = await forge(request(), real, play);
  assert.ok(result.decks.length >= 2);
  assert.deepEqual(result.issues, []);
  for (const { fighter, chance } of result.decks) {
    assert.ok(keepsTheRules(fighter.cards));
    assert.deepEqual(coverOf(fighter.cards, 11, tower).filter((job) => !job.met).map((job) => job.label), []);
    assert.ok(chance > 0 && chance < 1);
  }
  // A swap may not break what makes the deck excellent.
  const [best] = result.decks, out = best.fighter.cards[3].id, swaps = await forgeSwaps(request(), best.fighter, out, result.skill, play);
  for (const swap of swaps) {
    const cards = best.fighter.cards.map((card) => (card.id === out ? { id: swap.id, level: swap.level, form: swap.form } : card));
    assert.ok(keepsTheRules(cards) && coverOf(cards, 11, tower).every((job) => job.met), CARD_FACTS[swap.id].name);
  }
});

test("a job is done in a test fight, not by being on a list", () => {
  const cover = (names: string, level = 11) => new Map(coverOf(owned(names, level).map(({ id }) => ({ id, level, form: "base" as const })), 11, tower).map((job) => [job.id, job]));
  const deck = cover("Hog Rider, Musketeer, Ice Golem, Cannon, Fireball, The Log, Skeletons, Ice Spirit");
  assert.equal(deck.size, JOBS.length);
  for (const [job, name] of [["win", "Hog Rider"], ["front", "Ice Golem"], ["air", "Musketeer"], ["flock", "Fireball"], ["light", "The Log"], ["heavy", "Fireball"], ["rush", "Cannon"]] as const) {
    assert.ok(deck.get(job)!.cards.some((card) => card.name === name), `${name}: ${job}`);
  }
  assert.ok(!cover("Knight, Valkyrie, Goblins, Cannon, Hog Rider, The Log, Barbarians, Prince").get("air")!.met, "nothing here reaches a Balloon");
  assert.ok(cover("Musketeer", 7).get("air")!.score < cover("Musketeer", 13).get("air")!.score, "levels decide too");
});

test("a job nobody in the collection can do is named, and the decks do without it", async () => {
  const ground = owned("Hog Rider, Wall Breakers, Valkyrie, Knight, Ice Golem, Cannon, Bomb Tower, Skeletons, Goblins, The Log, Zap, Barbarian Barrel, Guards, Mini P.E.K.K.A, Dart Goblin, Bats, Spear Goblins");
  const result = await forge(request({ cards: ground }), real, play);
  assert.match(result.issues.join(" "), /None of your cards is a heavy spell/);
  assert.ok(result.decks.length > 0 && result.decks.every((deck) => keepsTheRules(deck.fighter.cards)));
});

test("ExcellentDeckBuilderPanel shows its fixed rules and one button", () => {
  const cards = owned(COLLECTION).map(({ id, level }): Card => ({ id, name: CARD_FACTS[id].name, rarity: "Common", level, elixir: CARD_FACTS[id].cost, owned: true, evo: null, hero: null, active: "base", tower: false, roles: rolesFor(CARD_FACTS[id].name) }));
  const html = renderToStaticMarkup(React.createElement(ExcellentDeckBuilderPanel, {
    cards, catalog: cards, towers: [], currentDeck: cards.slice(0, 8), inGameDeck: cards.slice(0, 8), cap: 15, trophies: 6000, playerTag: "#TEST", battles: [], onChooseDeck: () => {},
  }));
  assert.match(html, /Excellent Deck Builder/);
  assert.match(html, /Fixed Playstyle: Excellent All-Range Cycle/);
  assert.match(html, /3\.0–3\.4 elixir/);
  assert.match(html, /10–11 cycle/);
  assert.match(html, /Build Excellent Decks/);
  assert.doesNotMatch(html, /<select/);
});
