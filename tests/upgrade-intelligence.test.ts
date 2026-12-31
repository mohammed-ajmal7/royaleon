import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TopUseMissing } from "../src/components/UpgradeParts";
import { UpgradePriorityPanel } from "../src/components/UpgradePriorityPanel";
import { CARD_FACTS } from "../src/lib/battle/cardFacts";
import { playFor } from "../src/lib/battle/cards";
import { playJob, rivalsFrom, type Rival } from "../src/lib/battle/forge";
import { equipOne, formAt, slotsAllow } from "../src/lib/battle/rules";
import { forgeTrials } from "../src/lib/battle/search";
import type { Battle, Card, Snapshot } from "../src/lib/model";
import { buildAppNotifications } from "../src/lib/appNotifications";
import { breakpointsOf } from "../src/lib/upgrade/breakpoints";
import { FORM_MATCHES } from "../src/lib/upgrade/formMatches";
import { HERO_VOTES, TIER_LISTS, WIN_TABLES } from "../src/lib/upgrade/formSources";
import { FORM_POWER, formKey, WEIGHTS } from "../src/lib/upgrade/formWorth";
import { rankForms } from "../src/lib/upgrade/forms";
import { extractPlayerInventory } from "../src/lib/upgrade/inventory";
import { kingPath, playShares, rankLevels } from "../src/lib/upgrade/levels";
import { LEVEL_MATCHES, levelWorth, testedWorth } from "../src/lib/upgrade/levelWorth";
import { nextUpgrades } from "../src/lib/upgrade/next";
import {
  CR_RESOURCES,
  emptyResources,
  goldForNextLevel,
  KING_TOWER_NEEDS,
  mergeSavedAndApiResources,
  requiredCardsForNextLevel,
  simulateResourceUpgradePlan,
} from "../src/lib/upgradeResources";
import { clearCache, publicFormUsage } from "../server/service";

const ID = new Map(Object.entries(CARD_FACTS).map(([id, card]) => [card.name, Number(id)]));
const RARITY: Record<string, string> = { "Archer Queen": "Champion", Witch: "Epic", Prince: "Epic", "Goblin Barrel": "Epic", "Barbarian Barrel": "Epic", "Hog Rider": "Rare", Musketeer: "Rare", Fireball: "Rare", Zap: "Common" };
/** A real card of the game, owned at this level. */
function own(name: string, level: number, more: Partial<Card> = {}): Card {
  const id = ID.get(name)!;
  assert.ok(id, name);
  return { id, name, rarity: RARITY[name] ?? "Common", level, elixir: CARD_FACTS[id].cost ?? 3, owned: true, tower: false, evo: false, hero: false, active: "base", roles: [], ...more };
}
function makeCard(id: number, name: string, level: number, roles: string[]): Card {
  return { id, name, rarity: "Common", level, elixir: 3, owned: true, tower: false, evo: false, hero: false, active: "base", roles };
}
const battle = (n: number, team: Card[], opponent: Card[] = [], more: Partial<Battle> = {}): Battle => ({
  id: "b" + n, time: `2026-12-${String(28 - n).padStart(2, "0")}T12:00:00Z`, mode: "Ladder", battleType: "PvP", outcome: n % 2 ? "win" : "loss",
  team: [{ tag: "#YOU", name: "You", crowns: null, cards: team }], opponent: [{ tag: "#OPP" + n, name: "Foe", crowns: null, cards: opponent }], ...more,
});
const DECK = [own("Archers", 12, { hasEvolution: true, evo: true, active: "evolution" }), own("Archer Queen", 12, { hasEvolution: true }), own("Bomber", 11, { hasEvolution: true, evo: true, active: "evolution" }), own("Witch", 12, { hasEvolution: true, evo: true, active: "evolution" }),
  own("Goblin Barrel", 11, { hasEvolution: true }), own("Knight", 12, { hasEvolution: true, hasHero: true }), own("Barbarian Barrel", 8, { hasHero: true }), own("Prince", 9)];
const FOE = ["Hog Rider", "Musketeer", "Fireball", "Zap", "Skeletons", "Ice Spirit", "Cannon", "Knight"].map((name) => own(name, 12));

test("upgrade costs are Supercell's own", () => {
  assert.equal(requiredCardsForNextLevel("Common", 8, 16), 400);
  assert.equal(requiredCardsForNextLevel("Legendary", 11, 16), 6);
  assert.equal(requiredCardsForNextLevel("Champion", 11, 16), 2);
  assert.equal(requiredCardsForNextLevel("Champion", 10, 16), null);
  assert.equal(requiredCardsForNextLevel("Common", 16, 16), null);
  // The first upgrade of these two is cheaper than for other cards at that level.
  assert.equal(goldForNextLevel("Legendary", 9, 16), 5_000);
  assert.equal(goldForNextLevel("Common", 9, 16), 8_000);
  assert.equal(goldForNextLevel("Epic", 6, 16), 400);
  assert.equal(goldForNextLevel("Common", 15, 16), 120_000);
  assert.deepEqual(KING_TOWER_NEEDS[13], { cards: 11, level: 12 });
});

test("a level counts only where the card is played: deck in use first, then the latest matches", () => {
  const old = [own("Hog Rider", 12), ...DECK.slice(1)];
  const shares = playShares(DECK, [battle(1, DECK), battle(2, DECK), ...[3, 4, 5, 6, 7, 8, 9, 10].map((n) => battle(n, old))], "#YOU");
  assert.equal(Math.round(shares.get(ID.get("Knight")!)!), 100);
  const hog = shares.get(ID.get("Hog Rider")!)!, archers = shares.get(ID.get("Archers")!)!;
  assert.ok(hog > 20 && hog < 40, "a card of an older deck still counts: " + hog);
  assert.ok(archers > 60 && archers < 100, "a new card of the deck in use counts more: " + archers);
  // Matches with borrowed cards say nothing about a player's own decks.
  assert.equal(playShares([], [battle(1, old, [], { battleType: "challenge" })], "#YOU").size, 0);
  assert.equal(playShares(DECK, [], "#YOU").get(ID.get("Knight")!), 100);
});

test("levels are ordered by matches won for the gold, and cards that are missing wait", () => {
  const bench = [own("Hog Rider", 12), own("Zap", 5), own("Giant", 16, { rarity: "Rare" })], cards = [...DECK, ...bench];
  const copies = new Map([[ID.get("Barbarian Barrel")!, 10], [ID.get("Knight")!, 2500], [ID.get("Witch")!, 17], [ID.get("Zap")!, 60], [ID.get("Hog Rider")!, 550]]);
  const { picks, king } = rankLevels({ cards, catalog: [{ ...own("Golem", 1), owned: false, level: null }], deck: DECK, cap: 16, kingLevel: 12, copies });
  const of = (name: string) => picks.find((pick) => pick.card.name === name)!;
  // The weakest card of the deck costs a tenth of the others, so it goes first.
  assert.deepEqual(picks.slice(0, 2).map((pick) => pick.card.name), ["Barbarian Barrel", "Knight"]);
  assert.ok(picks.slice(0, 2).every((pick) => pick.when === "now" && pick.missing === 0));
  assert.equal(of("Witch").when, "collect");
  assert.equal(of("Witch").missing, 53);
  assert.equal(of("Zap").when, "cheap");
  assert.equal(of("Hog Rider").when, "later", "ready, strong, but never played");
  assert.equal(of("Giant").when, "max");
  assert.equal(of("Golem").when, "locked");
  assert.equal(picks.at(-1)!.when, "locked");
  assert.ok(of("Witch").gain > of("Barbarian Barrel").gain, "an expensive troop gains more from a level than a cheap spell");
  // Wild Cards count as cards, but only those of the same rarity.
  const wild = rankLevels({ cards, deck: DECK, cap: 16, copies, resource: emptyResources({ epicWildCards: 60, commonWildCards: 9000 }) }).picks;
  assert.deepEqual([wild.find((pick) => pick.card.name === "Witch")!.when, wild.find((pick) => pick.card.name === "Witch")!.wild], ["now", 53]);
  // Ready, but a poor use of gold next to the rest of the deck: wait with it.
  const poor = rankLevels({ cards: DECK, deck: DECK, cap: 16, copies: new Map(DECK.map((card) => [card.id, 9999])), tested: new Map(DECK.map((card) => [card.id, card.name === "Archers" ? 0.3 : 4])) }).picks;
  assert.deepEqual(poor.filter((pick) => pick.when === "save").map((pick) => pick.card.name), ["Archers"]);
  assert.equal(poor.at(-1)!.card.name, "Archers");
  // King Tower 13 needs 11 cards at level 12. This collection has 6, and the nearest ones are picked.
  assert.deepEqual([king!.level, king!.done, king!.short], [13, 6, 5]);
  assert.ok(of("Bomber").king && !of("Barbarian Barrel").king);
  assert.ok(king!.picks.slice(0, 2).every((pick) => pick.levels === 1));
  assert.equal(kingPath(cards, 16, 16, copies), null);
});

test("test matches change the order of the deck, and the same card is named everywhere", () => {
  const copies = new Map(DECK.map((card) => [card.id, 9999])), flat = new Map(DECK.map((card) => [card.id, 1])), even = DECK.map((card) => ({ ...card, level: 12, rarity: "Common" }));
  flat.set(ID.get("Prince")!, 6);
  const picks = rankLevels({ cards: even, deck: even, cap: 16, copies, tested: flat }).picks;
  assert.equal(picks[0].card.name, "Prince");
  assert.ok(picks[0].tested && picks[0].gain === 6);
  const player = { mode: "live", tag: "#YOU", name: "You", cap: 16, cards: DECK, catalog: DECK, deck: DECK, towers: [], battles: [], kingLevel: 12, trophies: 5000, raw: { kingTowerLevel: 12, cards: [{ id: ID.get("Barbarian Barrel"), count: 10 }] } } as unknown as Snapshot;
  const next = nextUpgrades(player, DECK, [])[0];
  assert.ok(nextUpgrades(player, DECK, []).every((pick) => pick.when === "now" || pick.when === "collect"));
  assert.equal(next.card.name, "Barbarian Barrel");
  const note = buildAppNotifications({ player, collection: DECK, savedBoosts: {}, battles: [], apiReady: true, nowMs: 0 }).find((item) => item.category === "upgrade")!;
  assert.match(note.title, /Upgrade Barbarian Barrel next/);
  assert.match(note.detail, /Level 8 → 9, in your deck\. About \d\.\d more wins of 100 for 4,000 gold\./);
});

test("what a level is worth comes from many matches and stays sensible", () => {
  assert.ok(LEVEL_MATCHES.matches > 40_000);
  const worth = (name: string) => levelWorth({ id: ID.get(name)!, elixir: CARD_FACTS[ID.get(name)!].cost ?? 3 });
  assert.ok(worth("Golem") > worth("The Log") && worth("P.E.K.K.A") > worth("Ice Spirit") && worth("Royal Giant") > worth("Arrows"));
  for (const [name, id] of ID) if (CARD_FACTS[id].type !== "Tower Troop") assert.ok(worth(name) >= 0.3 && worth(name) < 9, name + " " + worth(name));
  const knight = { id: ID.get("Knight")!, elixir: 3 };
  assert.ok(testedWorth(knight, false, 0.2) > testedWorth(knight, false, 0));
  assert.ok(levelWorth(knight, true) > levelWorth(knight), "a level counts more on a card played as an Evolution");
});

test("trials: a stronger deck wins more, and nothing else changes", async () => {
  const { rivals } = rivalsFrom([1, 2, 3, 4, 5, 6, 7, 8].map((n) => battle(n, DECK, FOE)), 5000, 11), few = rivals.slice(0, 10);
  const base = { cards: DECK.map((card, place) => ({ id: card.id, level: card.level!, form: formAt(card, place) })), tower: { id: 159000000, level: 12 } };
  const queen = { ...base, cards: base.cards.map((card, i) => (i === 1 ? { ...card, level: 15 } : card)) };
  const result = await forgeTrials({ rivals: few, seed: 3, effort: 0.4 }, base, [queen, base], async (job) => playJob(job, few));
  assert.ok(result.gains[0].chance > 0.03 && result.gains[0].lead > 0, JSON.stringify(result.gains));
  assert.ok(Math.abs(result.gains[1].chance) < 0.05, "the same deck again gains nothing but luck");
  assert.ok(result.matches > 0 && result.chance > 0 && result.chance < 1);
  // A deck with Mirror is tested as well.
  const mirror = { ...base, cards: base.cards.map((card, i) => (i === 7 ? { ...card, id: ID.get("Mirror")!, form: "base" as const } : card)) };
  const withMirror = await forgeTrials({ rivals: few, seed: 3, effort: 0.2 }, mirror, [mirror], async (job) => playJob(job, few));
  assert.ok(withMirror.chance >= 0 && withMirror.chance < 1 && Number.isFinite(withMirror.gains[0].lead));
});

test("every card can be tested in every form and at every level", () => {
  // Evolved Battle Ram once crashed every test match it was in, after a balance change without a table for it.
  const broken: string[] = [];
  for (const [id, card] of Object.entries(CARD_FACTS)) for (const form of ["base", "evolution", "hero"] as const) for (const level of [1, 11, 16]) {
    // Mirror has no body of its own: it repeats another card.
    if (card.type === "Tower Troop" || card.name === "Mirror" || (form !== "base" && !card[form])) continue;
    const play = playFor(Number(id), level, form);
    if (!play || !(play.units.length || play.spell || play.kind) || play.units.some(({ unit }) => !(unit.hp > 0))) broken.push(`${card.name} ${form} ${level}`);
  }
  assert.deepEqual(broken, []);
});

test("breakpoints name the fights one level changes, with how often they were met", () => {
  const rival = (cards: [string, number][]): Rival => ({ met: true, weight: 1, fighter: { cards: cards.map(([name, level]) => ({ id: ID.get(name)!, level, form: "base" as const })), tower: { id: 159000000, level: 12 } } });
  // Find a level where one more on Fireball starts to kill a Musketeer in one cast.
  const hp = (level: number) => playFor(ID.get("Musketeer")!, level)!.units[0].unit.hp, dmg = (level: number) => playFor(ID.get("Fireball")!, level)!.spell!.dmg;
  const at = [9, 10, 11, 12, 13, 14, 15].flatMap((foe) => [8, 9, 10, 11, 12, 13, 14].filter((mine) => dmg(mine) < hp(foe) && dmg(mine + 1) >= hp(foe)).map((mine) => ({ foe, mine })))[0];
  assert.ok(at, "Fireball reaches Musketeer somewhere");
  const rivals = [...Array(6).fill(rival([["Musketeer", at.foe]])), ...Array(4).fill(rival([["Golem", 11]]))];
  const found = breakpointsOf({ id: ID.get("Fireball")!, level: at.mine, form: "base" }, rivals);
  assert.equal(found[0].text, `Kills a level ${at.foe} Musketeer in one cast`);
  assert.deepEqual([found[0].seen, found[0].of], [6, 10]);
  assert.equal(breakpointsOf({ id: ID.get("Fireball")!, level: at.mine + 1, form: "base" }, rivals).some((change) => /Musketeer/.test(change.text)), false);
});

test("special slots: only the first three places carry a form", () => {
  assert.deepEqual(DECK.map(formAt), ["evolution", "base", "evolution", "base", "base", "base", "base", "base"]);
  const slots = DECK.map((card) => ({ id: card.id, champion: card.rarity === "Champion" })), forms = DECK.map(formAt), worth = (id: number) => (id === DECK[0].id ? 1 : 5);
  // Two Evolutions and a Champion fill all three slots: a third Evolution pushes out the weakest.
  const next = equipOne(slots, forms, 5, "evolution", worth)!;
  assert.equal(next.lost, 0);
  assert.ok(slotsAllow(slots.map((card, i) => ({ ...card, form: next.forms[i] }))));
  assert.equal(equipOne(slots, forms.map(() => "base" as const), 5, "evolution", worth)!.lost, -1);
});

test("Evolutions and Heroes: every source names real cards, and agrees on one scale", () => {
  for (const { kind, name, ...source } of [...WIN_TABLES, ...TIER_LISTS]) for (const card of ("rates" in source ? source.rates : source.tiers).keys()) {
    assert.ok(ID.has(card), `${name}: ${card}`);
    // Two Evolutions are still missing from the card reference, but not from the game.
    if (!["Goblin Drill", "Mirror"].includes(card)) assert.ok(CARD_FACTS[ID.get(card)!][kind], `${name}: ${card} has no ${kind}`);
  }
  for (const card of HERO_VOTES.votes.keys()) assert.ok(ID.has(card), card);
  for (const source of [...WIN_TABLES, ...TIER_LISTS, HERO_VOTES, FORM_MATCHES.source]) {
    assert.match(source.url, /^https:/);
    assert.match(source.date, /^2026-12-\d\d$/);
  }
  assert.equal(Math.round(100 * Object.values(WEIGHTS).reduce((sum, weight) => sum + weight, 0)), 100);
  for (const kind of ["evolution", "hero"] as const) {
    const all = [...FORM_POWER.values()].filter((power) => power.kind === kind);
    assert.deepEqual(all.map((power) => power.rank), all.map((_, i) => i + 1));
    assert.ok(all.every((power, i) => !i || all[i - 1].points >= power.points));
    assert.ok(all.every((power) => power.opinions.length >= 2));
  }
  const rank = (name: string, form: "evolution" | "hero") => FORM_POWER.get(formKey(ID.get(name)!, form))!.rank;
  // Where all sources agree the order has to agree as well.
  assert.ok(rank("Battle Ram", "evolution") < 10 && rank("Mirror", "evolution") > 40 && rank("Ice Spirit", "evolution") > 35);
  assert.ok(rank("Bowler", "hero") <= 4 && rank("Electro Wizard", "hero") <= 4 && rank("Magic Archer", "hero") >= 14);
});

test("forms for this player: cards of the deck first, when a slot gains from them", () => {
  const zap = own("Zap", 12, { hasEvolution: true }), ram = own("Battle Ram", 6, { hasEvolution: true, rarity: "Rare" }), bats: Card = { ...own("Bats", 1, { hasEvolution: true }), owned: false, level: null };
  const input = { kind: "evolution" as const, cards: [...DECK, zap, ram], catalog: [bats], deck: DECK };
  const picks = rankForms(input), of = (name: string) => picks.find((pick) => pick.card.name === name)!;
  assert.equal(picks[0].card.name, "Archer Queen");
  assert.equal(picks[0].slot, "replaces");
  assert.ok(picks[0].value > 2);
  assert.ok(picks.indexOf(of("Zap")) < picks.indexOf(of("Battle Ram")), "levels behind cost matches");
  assert.equal(of("Bats").status, "no-card");
  assert.deepEqual(picks.slice(-3).map((pick) => pick.status), ["unlocked", "unlocked", "unlocked"]);
  // For anybody, strength alone counts.
  const strongest = rankForms({ ...input, order: "all" });
  assert.ok(strongest.every((pick, i) => !i || (strongest[i - 1].power?.points ?? -99) >= (pick.power?.points ?? -99)));
  // Shards on the card and Wild Shards add up, and never past what is needed.
  assert.equal(rankForms({ ...input, progress: new Map([[zap.id, 2]]), wild: 1 }).find((pick) => pick.card.name === "Zap")!.have, 3);
  assert.equal(rankForms({ ...input, wild: 60 })[0].have, 6);
  // Without anything in the slots, a card of the deck gains its full lift.
  const plain = DECK.map((card) => ({ ...card, evo: false, active: "base" }));
  assert.ok(rankForms({ kind: "evolution", cards: plain, deck: plain }).filter((pick) => pick.inDeck).every((pick) => pick.slot === "free"));
});

const panel = (more: Partial<React.ComponentProps<typeof UpgradePriorityPanel>> = {}) => renderToStaticMarkup(React.createElement(UpgradePriorityPanel, {
  playerTag: "#YOU", cards: DECK, catalog: DECK, deck: DECK, cap: 16, battles: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => battle(n, DECK, FOE)),
  rawProfile: { trophies: 5298, kingTowerLevel: 12, cards: [{ id: ID.get("Barbarian Barrel"), count: 10 }, { id: ID.get("Archers"), count: 2500 }] }, onSelectCard: () => {}, ...more,
}));

test("the level screen opens with the one upgrade to make first", () => {
  const html = panel();
  assert.match(html, /Upgrade this first/);
  assert.match(html, /Barbarian Barrel <span class="ri-ug-jump">8 → 9<\/span>/);
  assert.match(html, /King Tower 13/);
  assert.match(html, /<b>4 of 11<\/b> cards are level 12 or higher\. 7 more cards/);
  assert.match(html, /Upgrade now/);
  assert.match(html, /Collect cards for these/);
  for (const tab of ["Level", "Evolution", "Hero", "Resources"]) assert.match(html, new RegExp(`role="tab"[^>]*>.*${tab}`));
  assert.match(html, /role="img" aria-label="10 of 10 cards"/);
  assert.doesNotMatch(html, /undefined|NaN/);
  // Every card at the top: no first upgrade, and no level 17.
  const maxed = panel({ cards: DECK.map((card) => ({ ...card, level: 16 })), deck: DECK.map((card) => ({ ...card, level: 16 })), rawProfile: { kingTowerLevel: 16 } });
  assert.doesNotMatch(maxed, /→ 17|Upgrade this first/);
  assert.match(maxed, /Highest level/);
  assert.match(panel({ deck: DECK.slice(0, 3) }), /Your deck is not complete/);
  // The order of the top players needs their matches: until then it says so instead of guessing.
  assert.match(renderToStaticMarkup(React.createElement(TopUseMissing, { loading: true })), /role="status".*Reading the latest matches of the 50 best Ranked players/);
  assert.match(renderToStaticMarkup(React.createElement(TopUseMissing, { loading: false })), /could not be read/);
});

test("the Evolution and Hero screens name one to unlock first, with their sources", () => {
  const evolution = panel({ initialSection: "evolution" });
  assert.match(evolution, /Unlock this Evolution first/);
  assert.match(evolution, /Evolved Archer Queen/);
  assert.match(evolution, /archer-queen-evolution\.webp/);
  assert.match(evolution, /Where this order comes from/);
  assert.match(evolution, /aria-label="0 of 6 shards"/);
  const hero = panel({ initialSection: "hero", rawProfile: { heroCoins: 85 } });
  assert.match(hero, /Unlock this Hero first/);
  assert.match(hero, /aria-label="85 of 200 coins"/);
  // The number on the Resources tab stays while another tab is open.
  assert.match(panel({ initialSection: "evolution", rawProfile: { gold: 50_000, cards: [{ id: ID.get("Barbarian Barrel"), count: 10 }] } }), /Resources<span class="ri-up-tab-count">1<\/span>/);
  assert.doesNotMatch(evolution + hero, /undefined|NaN/);
});

test("inventory reads cards, shards and wallet from the profile", () => {
  const cards = [own("Knight", 12), own("Hog Rider", 12, { evo: true })];
  const inventory = extractPlayerInventory({ trophies: 5298, kingTowerLevel: 12, collectionLevel: 1025, starPoints: 9500, totalDonations: 4200, challengeCardsWon: 310, gold: 50000, wildCards: 120, evoShards: 4, heroCoins: 85, cards: [{ id: cards[0].id, count: 400 }, { id: cards[1].id, count: 55 }] }, cards);
  assert.deepEqual([inventory.trophies, inventory.kingLevel, inventory.collectionLevel, inventory.starPoints, inventory.totalCardCopies, inventory.unlockedEvos], [5298, 12, 1025, 9500, 455, 1]);
  assert.equal(inventory.copiesByCardId.get(cards[0].id), 400);
  assert.deepEqual(inventory.copiesByRarity, [{ rarity: "Common", count: 400 }, { rarity: "Rare", count: 55 }]);
  assert.deepEqual(inventory.apiBudget, { gold: 50000, starPoints: 9500, commonWildCards: 120, shards: 4, evoShards: 4, heroCoins: 85 });
  assert.equal(extractPlayerInventory(null, cards).kingLevel, null);
});

test("the use by the top 50 players counts forms only where they are equipped", async () => {
  clearCache();
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/pathoflegend/players")) {
      return Response.json({ items: [{ tag: "#VUYRP9GQL" }, { tag: "#PYLQGR02" }] });
    }
    if (url.endsWith("/battlelog")) {
      if (url.includes("%23VUYRP9GQL")) {
        return Response.json([
          {
            battleTime: "20261219T120000.000Z",
            team: [
              {
                tag: "#VUYRP9GQL",
                crowns: 2,
                cards: [
                  { id: 14, evolutionLevel: 1 },
                  { id: 16, evolutionLevel: 2 },
                ],
              },
            ],
            opponent: [
              {
                tag: "#PYLQGR02",
                crowns: 1,
                cards: [{ id: 14 }, { id: 20, evolutionLevel: 1 }],
              },
            ],
          },
          {
            battleTime: "20261219T120500.000Z",
            team: [
              {
                tag: "#VUYRP9GQL",
                crowns: 3,
                // Standard-slot wins (no evolutionLevel) count for cardWins, not evoWins/heroWins
                cards: [{ id: 10 }, { id: 15 }],
              },
            ],
              opponent: [
                {
                  tag: "#PYLQGR02",
                  crowns: 0,
                  cards: [{ id: 14 }],
                },
              ],
            },
            {
              type: "friendly",
              battleTime: "20261219T121000.000Z",
              team: [
                {
                  tag: "#VUYRP9GQL",
                  crowns: 3,
                  cards: [{ id: 999, evolutionLevel: 1 }],
                },
              ],
              opponent: [
                {
                  tag: "#PYLQGR02",
                  crowns: 0,
                  cards: [{ id: 998 }],
                },
              ],
            },
        ]);
      }
      return Response.json([
        {
          battleTime: "20261219T120000.000Z",
          team: [
            {
              tag: "#PYLQGR02",
              crowns: 1,
              cards: [{ id: 14 }, { id: 20, evolutionLevel: 1 }],
            },
          ],
          opponent: [
            {
              tag: "#VUYRP9GQL",
              crowns: 2,
              cards: [
                { id: 14, evolutionLevel: 1 },
                { id: 16, evolutionLevel: 2 },
              ],
            },
          ],
        },
      ]);
    }
    if (url.includes("%23VUYRP9GQL")) {
      return Response.json({
        tag: "#VUYRP9GQL",
        currentDeck: [
          { id: 14, evolutionLevel: 1 },
          { id: 16, evolutionLevel: 2 },
          { id: 21 },
          { id: 22, evolutionLevel: 1 },
        ],
      });
    }
    return Response.json({
      tag: "#PYLQGR02",
      currentDeck: [{ id: 14, evolutionLevel: 1 }],
    });
  };
  const liveUsage = await publicFormUsage({ CLASH_API_TOKEN: "test-token" }, mockFetch, { fresh: true });
  assert.equal(liveUsage.sampleSize, 2);
  assert.equal(liveUsage.evolution[14], 2);
  assert.equal(liveUsage.hero[16], 1);
  // Unlocked, but in the fourth place of the deck: not a special slot, so not equipped.
  assert.equal(liveUsage.evolution[22] ?? 0, 0);
  assert.equal(liveUsage.cards[22], 1);
  assert.equal(liveUsage.cards[14], 2);
  assert.equal(liveUsage.matchSampleSize, 2);
  assert.equal(liveUsage.cardWins[999] ?? 0, 0);
  assert.equal(liveUsage.evoWins[999] ?? 0, 0);
  assert.equal(liveUsage.cardMatches[14], 3);
  assert.equal(liveUsage.cardWins[14], 1);
  assert.equal(liveUsage.cardWins[10], 1);
  assert.equal(liveUsage.cardWins[15], 1);
  assert.equal(liveUsage.cardWins[16], 1);
  assert.equal(liveUsage.cardWins[20] ?? 0, 0);
  // Standard-slot matches do not inflate Evo or Hero win counts
  assert.equal(liveUsage.evoMatches[14], 1);
  assert.equal(liveUsage.evoWins[14], 1);
  assert.equal(liveUsage.evoWins[10] ?? 0, 0);
  assert.equal(liveUsage.evoWins[20] ?? 0, 0);
  assert.equal(liveUsage.heroMatches[16], 1);
  assert.equal(liveUsage.heroWins[16], 1);
  assert.equal(liveUsage.heroWins[15] ?? 0, 0);
  assert.equal(liveUsage.synergies[14]?.[16], 1);
  assert.equal(liveUsage.synergies[10]?.[15], 1);
  clearCache();
});

test("UpgradePriority Resources tab models all CR Magic Items & currencies and builds an actionable upgrade plan", () => {
  assert.equal(CR_RESOURCES.length, 12);
  assert.equal(goldForNextLevel("Common", 11, 16), 25_000);
  assert.equal(goldForNextLevel("Rare", 11, 16), 25_000);
  assert.equal(goldForNextLevel("Champion", 10, 16), null);
  assert.equal(goldForNextLevel("Common", 16, 16), null);

  // Legacy saved shards migrate cleanly to evoShards while honoring API defaults
  const migrated = mergeSavedAndApiResources(
    { gold: 45_000, wildCards: 550, shards: 4, heroCoins: 135 },
    { starPoints: 23_106, gems: 1_246 },
  );
  assert.equal(migrated.gold, 45_000);
  assert.equal(migrated.commonWildCards, 550);
  assert.equal(migrated.evoShards, 4);
  assert.equal(migrated.heroCoins, 135);
  assert.equal(migrated.starPoints, 23_106);
  assert.equal(migrated.gems, 1_246);

  const knight = { ...makeCard(501, "Knight", 11, ["Mini tank"]), rarity: "Common" };
  const hog = { ...makeCard(502, "Hog Rider", 11, ["Win condition"]), rarity: "Rare", hasEvolution: true };
  const archerQueen = {
    ...makeCard(503, "Archer Queen", 11, ["Air defense"]),
    rarity: "Champion",
    hasHero: true,
  };

  const plan = simulateResourceUpgradePlan({
    levelCandidates: [
      { card: knight, inSelectedDeck: true, status: "upgrade" },
      { card: hog, inSelectedDeck: true, status: "upgrade" },
    ],
    evoCandidates: [{ card: hog, inSelectedDeck: true, status: "form-locked" }],
    heroCandidates: [{ card: archerQueen, inSelectedDeck: true, status: "form-locked" }],
    copiesByCardId: new Map([[501, 1000], [502, 160]]),
    evoShardsByCardId: new Map(),
    heroCoinsByCardId: new Map(),
    resource: emptyResources({
      gold: 55_000,
      commonWildCards: 550,
      rareWildCards: 246,
      evoShards: 6,
      heroCoins: 200,
      boostPotions: 8,
    }),
    cap: 16,
    requiredCardsForLevel: requiredCardsForNextLevel,
  });

  // 1500 Common needed for Lv11->12 (1000 owned + 500 Common Wilds, 25k Gold)
  // 400 Rare needed for Lv11->12 (160 owned + 240 Rare Wilds, 25k Gold) -> 50k Gold spent, 5k Gold left
  assert.equal(plan.summary.affordableLevelUps, 2);
  assert.equal(plan.summary.goldSpent, 50_000);
  assert.equal(plan.summary.goldRemaining, 5_000);
  assert.equal(plan.summary.wildsSpentTotal, 740);
  assert.equal(plan.summary.affordableEvos, 1);
  assert.equal(plan.summary.affordableHeroes, 1);
  assert.equal(plan.levelSteps[0].card.name, "Knight");
  assert.equal(plan.levelSteps[0].wildsUsed, 500);
  assert.equal(plan.levelSteps[1].card.name, "Hog Rider");
  assert.equal(plan.levelSteps[1].wildsUsed, 240);
  assert.equal(plan.evoSteps[0].card.name, "Hog Rider");
  assert.equal(plan.heroSteps[0].card.name, "Archer Queen");

  const vaultHtml = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#YOU",
      cards: [knight, hog, archerQueen],
      catalog: [knight, hog, archerQueen],
      deck: [knight, hog],
      cap: 16,
      initialSection: "resources",
      rawProfile: {
        gold: 55_000,
        gems: 1_246,
        starPoints: 23_106,
        crystals: 0,
        boostPotions: 8,
        evoShards: 6,
        heroCoins: 200,
        cards: [{ id: 501, count: 1000 }, { id: 502, count: 160 }],
      },
      onSelectCard: () => {},
    }),
  );
  assert.match(vaultHtml, /Resources &amp; Magic Items/);
  assert.match(vaultHtml, /Common Wild Cards/);
  assert.match(vaultHtml, /Rare Wild Cards/);
  assert.match(vaultHtml, /Epic Wild Cards/);
  assert.match(vaultHtml, /Legendary Wild Cards/);
  assert.match(vaultHtml, /Champion Wild Cards/);
  assert.match(vaultHtml, /Boost Potion/);
  assert.match(vaultHtml, /Evo Wild Shards/);
  assert.match(vaultHtml, /Hero Coins/);
  assert.match(vaultHtml, /Crystals/);
  assert.match(vaultHtml, /Star Points/);
  assert.match(vaultHtml, /Smart Upgrade Planner/);
});
