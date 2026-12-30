import assert from "node:assert/strict";
import test from "node:test";
import { CARD_FACTS } from "../src/lib/battle/cardFacts";
import { playFor, towerFor } from "../src/lib/battle/cards";
import { Arena } from "../src/lib/battle/arena";
import {
  FIELD, Pool, PRINCESS_TOWER, chancesAgainst, fighterOf, fitsStyle, playJob, readDeck, rivalsFrom, skillOf, slotsAllow,
  type ForgeCard, type ForgeRequest, type PlayMatches, type Rival,
} from "../src/lib/battle/forge";
import { CARD_WORTH, FORM_WORTH, TYPICAL_DECKS, WIN_WEIGHTS } from "../src/lib/battle/learned";
import { answerTo, playMatch, threatOf, type Fighter } from "../src/lib/battle/match";
import { levelChecks, momentsOf, planFor, threatsTo, workOf } from "../src/lib/battle/report";
import { forge, forgeOne, forgeSwaps } from "../src/lib/battle/search";
import type { Battle, Card } from "../src/lib/model";

const idOf = (name: string) => Number(Object.keys(CARD_FACTS).find((id) => CARD_FACTS[Number(id)].name === name));
const tower = { id: PRINCESS_TOWER, level: 11 };
const fighter = (names: string, level = 11): Fighter => ({
  tower: { ...tower, level },
  cards: names.split(", ").map((name) => ({ id: idOf(name.replace(/[*^]$/, "")), level, form: name.endsWith("*") ? "evolution" as const : name.endsWith("^") ? "hero" as const : "base" as const })),
});
const HOG = "Musketeer*, Ice Golem, Skeletons*, Hog Rider, Cannon, Ice Spirit, The Log, Fireball";
const GOLEM = "Baby Dragon*, Golem, Night Witch, Lumberjack, Mega Minion, Tornado, Lightning, Barbarian Barrel";
const troopIds = Object.keys(CARD_FACTS).map(Number).filter((id) => Math.floor(id / 1e6) !== 159);

test("every card has fighting numbers at every level, and gets stronger with each", () => {
  let checked = 0;
  for (const id of troopIds) {
    const { name } = CARD_FACTS[id], low = playFor(id, 9), high = playFor(id, 14);
    if (name === "Mirror") { assert.equal(low, null); continue; }
    assert.ok(low && high, name);
    const strength = (play: NonNullable<typeof low>) => play.units.reduce((sum, { unit }) => sum + unit.hp + unit.dmg, 0) + (play.spell ? play.spell.dmg + play.spell.towerDmg + play.spell.units.reduce((sum, { unit }) => sum + unit.hp, 0) : 0);
    for (const { unit } of low.units) assert.ok(unit.hp > 0 && Number.isFinite(unit.dmg) && (unit.dmg === 0 || unit.hit > 0), name);
    if (strength(low) > 0) assert.ok(strength(high) > strength(low) * 1.3, name);
    checked++;
  }
  assert.ok(checked >= 120);
});

test("known duels end the way they do in the game", () => {
  const at = (name: string, level = 11) => playFor(idOf(name), level)!, home = towerFor(tower.id, 11);
  // Ground troops cannot touch air, and buildings pull tanks.
  assert.ok(answerTo(at("Knight"), at("Balloon"), home) < 0.05);
  assert.ok(answerTo(at("Musketeer"), at("Balloon"), home) > 0.5);
  assert.ok(answerTo(at("Cannon"), at("Hog Rider"), home) > 0.6);
  assert.ok(answerTo(at("Inferno Tower"), at("Golem"), home) > answerTo(at("Archers"), at("Golem"), home));
  assert.ok(threatOf(at("Hog Rider"), home) > threatOf(at("Skeletons"), home));
});

test("a match follows the clock of the game", () => {
  const specs = towerFor(tower.id, 11), arena = new Arena([specs, specs]);
  assert.equal(arena.elixir[0], 5);
  const paces = new Set<string>();
  while (!arena.finished()) { arena.step(); paces.add(`${arena.pace()}@${arena.now < 119.9 ? "a" : arena.now > 120.1 && arena.now < 239.9 ? "b" : arena.now > 240.1 ? "c" : "-"}`); }
  assert.ok(["1@a", "2@b", "3@c"].every((pace) => paces.has(pace)) && !paces.has("2@a") && !paces.has("1@b"));
  assert.ok(arena.now >= 300 && arena.now < 300.5, "nobody attacks, so it lasts until the tiebreaker");
  // A tower that falls in sudden death ends the match; one that falls early does not.
  const early = new Arena([specs, specs]);
  early.kill(early.ents[1][0]);
  assert.equal(early.finished(), false);
  const late = new Arena([specs, specs]);
  late.now = 200;
  late.kill(late.ents[1][0]);
  assert.equal(late.finished(), true);
  assert.equal(late.outcome().winner, 0);
});

test("matches repeat exactly, treat both sides alike and reward levels", () => {
  const hog = fighter(HOG), golem = fighter(GOLEM);
  assert.deepEqual(playMatch(hog, golem, 7), playMatch(hog, golem, 7));
  let first = 0, strong = 0;
  for (let seed = 0; seed < 60; seed++) {
    if (playMatch(hog, hog, seed).winner === 0) first++;
    if (playMatch(fighter(HOG, 13), hog, seed).winner === 0) strong++;
  }
  assert.ok(first > 15 && first < 45, "neither side has an advantage: " + first);
  assert.ok(strong > 50, "two levels more should nearly always win: " + strong);
});

/* ---------- Opponents ---------- */

const card = (id: number, level: number, extra: Partial<Card> = {}): Card => ({ id, name: CARD_FACTS[id].name, rarity: "common", level, elixir: CARD_FACTS[id].cost, owned: true, evo: null, hero: null, active: "base", tower: false, roles: [], ...extra });
const deckCards = (names: string, level: number) => fighter(names, level).cards.map((item) => card(item.id, level, { active: item.form }));
const battle = (names: string, level: number, over: Partial<Battle> = {}): Battle => ({
  id: names + level, time: "2026-12-30T10:00:00Z", mode: "Ladder", battleType: "PvP", outcome: "win",
  team: [{ tag: "#ME", name: "Me", crowns: 1, cards: deckCards(HOG, 11) }], opponent: [{ tag: "#A", name: "Rival", crowns: 0, cards: deckCards(names, level) }], ...over,
} as Battle);

test("opponents are the decks really met, then typical ones at the same level", () => {
  const { rivals, met, level } = rivalsFrom([battle(GOLEM, 12), battle(GOLEM, 12, { id: "again" }), battle(HOG, 5, { battleType: "challenge" })], 6000, 10);
  assert.equal(met, 1, "the same deck counts once, and challenges with set levels do not count");
  assert.equal(rivals.length, FIELD);
  assert.deepEqual(rivals[0].match?.won, true);
  assert.equal(rivals[0].fighter.cards.find((item) => item.id === idOf("Baby Dragon"))?.form, "evolution");
  assert.equal(level, 10, "one match is too few to know the opponents' level");
  assert.ok(rivals.slice(1).every((rival) => !rival.met && rival.fighter.cards.every((item) => item.level === 10)));
  assert.equal(fighterOf({ tag: "#A", name: "Rival", crowns: 0, cards: deckCards(HOG, 11).slice(1) } as Battle["opponent"][number]), null);
  // Mirror has no fight of its own, so a deck with it cannot be tested fairly and is left out.
  assert.equal(fighterOf({ tag: "#A", name: "Rival", crowns: 0, cards: deckCards(HOG.replace("Fireball", "Mirror"), 11) } as Battle["opponent"][number]), null);
});

test("typical decks are complete, real and carry no player", () => {
  assert.ok(TYPICAL_DECKS.length >= 5);
  for (const { decks } of TYPICAL_DECKS) {
    assert.ok(decks.length >= 30);
    for (const text of decks) {
      assert.match(text, /^(\d{8}[eh]?)( \d{8}[eh]?){7}$/);
      assert.equal(readDeck(text, 11).length, 8, text);
    }
  }
  for (const value of [...Object.values(CARD_WORTH), ...Object.values(FORM_WORTH)]) assert.ok(Math.abs(value) < 0.6);
  assert.ok(WIN_WEIGHTS.margin > 0 && WIN_WEIGHTS.level > 0 && WIN_WEIGHTS.rivalLevel >= WIN_WEIGHTS.level);
});

test("skill comes from results, and a few matches change it only a little", () => {
  const matches = (won: number, lost: number) => [...Array(won).fill({ logit: 0, won: true }), ...Array(lost).fill({ logit: 0, won: false })];
  assert.equal(skillOf([]), 0);
  assert.ok(Math.abs(skillOf(matches(10, 10))) < 1e-9);
  assert.ok(skillOf(matches(3, 0)) > 0 && skillOf(matches(3, 0)) < 0.3);
  assert.ok(skillOf(matches(60, 30)) > skillOf(matches(6, 3)));
});

/* ---------- The search ---------- */

const champions = new Set(["Archer Queen", "Skeleton King", "Golden Knight", "Mighty Miner", "Monk", "Little Prince", "Goblinstein", "Boss Bandit"]);
const collection: ForgeCard[] = troopIds.slice(0, 70).concat([idOf("The Log"), idOf("Fireball"), idOf("Zap"), idOf("Arrows"), idOf("Cannon"), idOf("Tesla"), idOf("Archer Queen")])
  .filter((id, i, all) => all.indexOf(id) === i)
  .map((id, i) => ({ id, level: 9 + (i % 4), champion: champions.has(CARD_FACTS[id].name), evo: i % 5 === 0, hero: i % 11 === 0 }));
const field = rivalsFrom([], 6000, 11).rivals.slice(0, 6);
const request = (over: Partial<ForgeRequest> = {}): ForgeRequest => ({
  cards: collection, towers: [tower, { id: tower.id, level: 9 }], rivals: field, include: [], exclude: [], maxElixir: 5, minLevel: 1, style: "any",
  current: fighter(HOG, 9), start: [], seed: 1, effort: 0.15, ...over,
});
const playHere = (rivals: Rival[]): PlayMatches => async (job) => playJob(job, rivals);

test("special cards fill the Evolution, Hero and Wild slots, never more", () => {
  const pick = (name: string, form: "base" | "evolution" | "hero" = "base") => ({ id: idOf(name), form, champion: champions.has(name) });
  assert.ok(slotsAllow([pick("Knight", "evolution"), pick("Musketeer", "hero"), pick("Zap", "evolution")]));
  assert.ok(slotsAllow([pick("Knight", "evolution"), pick("Skeleton King"), pick("Monk")]));
  assert.ok(!slotsAllow([pick("Knight", "evolution"), pick("Zap", "evolution"), pick("Bats", "evolution")]));
  assert.ok(!slotsAllow([pick("Knight", "evolution"), pick("Zap", "evolution"), pick("Monk"), pick("Musketeer", "hero")]));
  assert.ok(!slotsAllow([pick("Musketeer", "hero"), pick("Monk"), pick("Skeleton King")]));
  assert.ok(slotsAllow([pick("Archer Queen", "evolution"), pick("Knight", "evolution")]));
  assert.ok(!slotsAllow([pick("Archer Queen", "evolution"), pick("Knight", "evolution"), pick("Monk")]));
});

test("the search returns legal decks from the collection, best first, and repeats exactly", async () => {
  const seen: string[] = [], result = await forge(request(), TYPICAL_DECKS[2].decks.map((text) => readDeck(text, 1)), playHere(field), (progress) => seen.push(progress.stage));
  assert.ok(result.decks.length >= 2 && result.current);
  assert.deepEqual([...new Set(seen)], ["scouting", "improving", "final"]);
  const owned = new Map(collection.map((item) => [item.id, item]));
  result.decks.forEach((deck, i) => {
    assert.equal(new Set(deck.fighter.cards.map((item) => item.id)).size, 8);
    for (const item of deck.fighter.cards) {
      assert.equal(owned.get(item.id)?.level, item.level);
      assert.ok(item.form === "base" || (item.form === "evolution" ? owned.get(item.id)!.evo : owned.get(item.id)!.hero));
    }
    assert.ok(slotsAllow(deck.fighter.cards.map((item) => ({ ...item, champion: owned.get(item.id)!.champion }))));
    assert.ok(deck.chance > 0 && deck.chance < 1 && deck.versus.length === field.length);
    if (i) assert.ok(result.decks[i - 1].chance >= deck.chance);
  });
  assert.ok(result.decks[0].chance > result.current!.chance, "a level 9 deck must lose against the collection's best");
  assert.equal(result.towers.length, 2);
  assert.ok(result.towers[0].level > result.towers[1].level);
  assert.deepEqual(structuredClone(result), result, "survives the trip out of the worker");
  const again = await forge(request(), TYPICAL_DECKS[2].decks.map((text) => readDeck(text, 1)), playHere(field));
  assert.deepEqual(again.decks[0], result.decks[0]);

  /* Everything the page shows about the winner. */
  const [best] = result.decks, threats = threatsTo(best.fighter, field);
  assert.ok(threats.length > 0 && threats.every((threat) => threat.answers.every((answer) => answer.stops <= 1 && best.fighter.cards.some((item) => item.id === answer.card.id))));
  assert.equal(workOf(best).length, 8);
  assert.equal(Math.round(momentsOf(best).reduce((sum, moment) => sum + moment.share, 0)), 100);
  assert.ok(planFor(best, threats).length >= 3);
  assert.ok(Array.isArray(levelChecks(best.fighter, field)));

  /* Swapping one card. */
  const out = best.fighter.cards[4].id, swaps = await forgeSwaps(request(), best.fighter, out, result.skill, playHere(field));
  assert.ok(swaps.length > 0 && swaps.every((swap) => swap.id !== out && owned.has(swap.id) && !best.fighter.cards.some((item) => item.id === swap.id)));
  assert.equal((await forgeOne(request(), best.fighter, result.skill, playHere(field))).fighter, best.fighter);
});

test("wishes, elixir, level and playstyle are kept", async () => {
  const hog = idOf("Hog Rider"), log = idOf("The Log");
  const { decks } = await forge(request({ include: [hog], exclude: [log], maxElixir: 3.3, minLevel: 10, style: "cycle" }), [], playHere(field));
  assert.ok(decks.length > 0);
  for (const { fighter: { cards } } of decks) {
    assert.ok(cards.some((item) => item.id === hog) && !cards.some((item) => item.id === log));
    assert.ok(cards.reduce((sum, item) => sum + CARD_FACTS[item.id].cost, 0) / 8 <= 3.3);
    assert.ok(cards.every((item) => item.level >= 10 || item.id === hog));
  }
  const pool = new Pool(request({ style: "siege" })), siege = await forge(request({ style: "siege", cards: collection.concat({ id: idOf("X-Bow"), level: 11, champion: false, evo: false, hero: false }) }), [], playHere(field));
  assert.ok(pool.options.length > 0 && siege.decks.every((deck) => deck.fighter.cards.some((item) => ["X-Bow", "Mortar"].includes(CARD_FACTS[item.id].name))));
  assert.ok(fitsStyle([], "any"));
  const tooFew = await forge(request({ cards: collection.slice(0, 5) }), [], playHere(field));
  assert.equal(tooFew.decks.length, 0);
  assert.match(tooFew.issues[0], /Only \d of your cards/);
});

test("a swap keeps the elixir limit and the playstyle, and a locked card that cannot be tested is named", async () => {
  const wish = request({ maxElixir: 3.3, style: "cycle" }), { decks: [best], skill } = await forge(wish, [], playHere(field));
  const costOf = (ids: number[]) => ids.reduce((sum, id) => sum + CARD_FACTS[id].cost, 0) / 8;
  for (const { id: out } of best.fighter.cards) for (const swap of await forgeSwaps(wish, best.fighter, out, skill, playHere(field)))
    assert.ok(costOf(best.fighter.cards.map((card) => (card.id === out ? swap.id : card.id))) <= 3.3);
  const mirror = idOf("Mirror"), locked = await forge(request({ include: [mirror], cards: collection.concat({ id: mirror, level: 11, champion: false, evo: false, hero: false }) }), [], playHere(field));
  assert.ok(locked.decks.length > 0 && locked.issues.some((issue) => /cannot play Mirror/.test(issue)));
});

test("the estimate rises with levels and with the simulated lead", () => {
  const even = field.map(() => 0), lead = field.map(() => 1), mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const base = mean(chancesAgainst(fighter(HOG, 11), field, even, 0));
  assert.ok(mean(chancesAgainst(fighter(HOG, 12), field, even, 0)) > base);
  assert.ok(mean(chancesAgainst(fighter(HOG, 11), field, lead, 0)) > base);
});
