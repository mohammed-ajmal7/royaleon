import assert from "node:assert/strict";
import test from "node:test";
import {
  buildEvidence, deckRecords, evidenceWithoutResults, fitResultStrength, isProven, observedSwaps, pairKey, readGame,
  type GameSide, type GlobalEvidence, type RankedGame,
} from "../src/lib/deckEvidence";
import { defaults } from "../src/lib/engine";
import { createDeckEstimator, defenceGaps, recommendFromTop100 } from "../src/lib/liveDeckLab";
import type { LiveMeta } from "../src/lib/liveMeta";
import { rolesFor, type Card } from "../src/lib/model";
import { liveDeckLab } from "../server/liveDeckLab";
import type { Env } from "../server/service";

const NAMES: [number, string, number, string?][] = [
  [26000021, "Hog Rider", 4], [28000000, "Fireball", 4], [28000011, "The Log", 2], [26000014, "Musketeer", 4],
  [26000000, "Knight", 3], [27000000, "Cannon", 3], [26000010, "Skeletons", 1], [26000030, "Ice Spirit", 1],
  [27000006, "Tesla", 4], [28000008, "Zap", 2], [26000001, "Archers", 3], [26000011, "Valkyrie", 4],
  [26000009, "Golem", 8], [28000001, "Arrows", 3], [26000072, "Archer Queen", 5, "champion"], [26000017, "Wizard", 5],
];
const card = (id: number, level: number | null = 11, owned = true): Card => {
  const [, name, elixir, rarity = "common"] = NAMES.find((row) => row[0] === id)!;
  return { id, name, rarity, level, elixir, owned, evo: false, hero: false, active: "base", tower: false, roles: rolesFor(name) };
};
const HOG = NAMES.slice(0, 8).map((row) => row[0]);
const swapIn = (out: number, into: number) => HOG.map((id) => (id === out ? into : id));
const side = (tag: string, ids: number[], level = 16): GameSide => ({ tag, name: tag, rating: 3000, cards: ids.map((id) => ({ id, form: 0, level })) });

function meta(evidence?: Partial<GlobalEvidence>, sourceIds = HOG): LiveMeta {
  const now = new Date().toISOString();
  const players = [{ rank: 1, tag: "#PRO", name: "Pro", rating: 3000, battleTime: now, fetchedAt: now, towerNames: [], cards: sourceIds.map((id) => card(id, 16)) }];
  return {
    id: "scan", startedAt: now, leaderboardAt: now, completedAt: now, source: "test", requestedCount: 100, leaderboardCount: 100, sampleSize: 1,
    unavailable: [], leaderboardWarning: null, changedRanks: null, roleVersion: "test", players, usage: [], roleUsage: [], warnings: [],
    evidence: { ...evidenceWithoutResults(players), ...evidence },
  };
}
const run = (collection: Card[], scan: LiveMeta, constraints = {}, current: Card[] = []) =>
  recommendFromTop100(collection, { ...defaults, ...constraints }, scan, null, { focus: "balanced" }, current, NAMES.map((row) => card(row[0], null, false)));

test("only decided 1v1 games between two complete own decks count, at real card levels", () => {
  const known = new Set(NAMES.map((row) => row[0]));
  const raw = (ids: number[]) => ids.map((id) => ({ id, level: 9, maxLevel: 14 }));
  const battle = (extra = {}) => ({
    type: "PvP", deckSelection: "collection", battleTime: "20261230T042251.531Z",
    team: [{ tag: "#A", crowns: 2, startingTrophies: 5000, cards: raw(HOG) }], opponent: [{ tag: "#B", crowns: 1, startingTrophies: 5010, cards: raw(HOG) }], ...extra,
  });
  const game = readGame(battle(), "PvP", known)!;
  assert.equal(game.winner, 0);
  assert.equal(game.sides[0].cards[0].level, 11);
  assert.equal(new Date(game.time).toISOString(), "2026-12-30T04:22:51.000Z");
  assert.equal(readGame(battle(), "pathOfLegend", known), null);
  assert.equal(readGame(battle({ deckSelection: "draft" }), "PvP", known), null);
  assert.equal(readGame(battle({ opponent: [{ tag: "#B", crowns: 2, cards: raw(HOG) }] }), "PvP", known), null, "a draw decides nothing");
  assert.equal(readGame(battle({ team: [{ tag: "#A", crowns: 2, cards: raw([...HOG.slice(1), HOG[1]]) }] }), "PvP", known), null);
  assert.equal(readGame({ nonsense: true }, "PvP", known), null);
});

test("results are learned per card without crediting a strong player's cards for their skill", () => {
  const games: RankedGame[] = [];
  let seed = 7;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const strong = swapIn(26000000, 26000011);
  for (let index = 0; index < 1200; index++) {
    // Everyone wins 65% with Tesla and 45% with Cannon. One brilliant player wins 90%, always with Valkyrie.
    const brilliant = index % 12 === 0, tesla = random() < 0.5;
    const deck = brilliant ? strong : tesla ? swapIn(27000000, 27000006) : HOG;
    const chance = brilliant ? 0.9 : tesla ? 0.65 : 0.45;
    games.push({ time: index, sides: [side(brilliant ? "#STAR" : "#P" + (index % 40), deck), side("#X" + index, HOG)], winner: random() < chance ? 0 : 1 });
  }
  const tracked = new Set(["#STAR", ...Array.from({ length: 40 }, (_, index) => "#P" + index)]);
  const { cards } = fitResultStrength(games, tracked);
  assert.ok(cards[27000006] - cards[27000000] > 0.1, "the better building is found");
  assert.ok(cards[27000006] > cards[26000011], "a star's favourite card is not mistaken for a strong card");
  assert.deepEqual(fitResultStrength([], tracked), { cards: {}, forms: {}, pairs: {} });
});

test("deck records count wins per deck, and swaps come from decks that differ by one card", () => {
  const ranks = new Map([["#A", { rank: 4, name: "Ann" }], ["#B", { rank: 2, name: "Bo" }]]);
  const other = swapIn(27000000, 27000006);
  const records = deckRecords([
    { time: 1, sides: [side("#A", HOG), side("#Z", other)], winner: 0 },
    { time: 2, sides: [side("#Q", other), side("#B", HOG)], winner: 0 },
  ], ranks);
  assert.equal(records.length, 1, "only tracked players are sources");
  assert.deepEqual([records[0].games, records[0].wins, records[0].players, records[0].rank, records[0].name], [2, 1, 2, 2, "Bo"]);
  assert.deepEqual([{ players: 1, games: 3, wins: 3 }, { players: 1, games: 6, wins: 1 }, { players: 2, games: 2, wins: 1 }].map(isProven), [false, false, true]);
  assert.deepEqual(observedSwaps([HOG, other, [...HOG].reverse()]), { [pairKey(27000000, 27000006)]: 1 });
});

test("levels decide: a much stronger copy of a real stand-in replaces a weak card, an equal one does not", () => {
  const swaps = { [pairKey(27000000, 27000006)]: 9 };
  const collection = (tesla: number) => [...HOG.map((id) => card(id, id === 27000000 ? 8 : 11)), card(27000006, tesla)];
  const better = run(collection(12), meta({ swaps, topSwaps: swaps }));
  assert.ok(better[0].cards.some((item) => item.name === "Tesla"));
  assert.equal(better[0].evidence.substitutions[0].seen, 9);
  assert.ok(better[0].evidence.substitutions[0].points > 5);
  assert.match(better[0].evidence.substitutions[0].reason, /Your Tesla is level 12, your Cannon level 8/);
  const zaps = { [pairKey(28000011, 28000008)]: 9 };
  const same = run([...HOG.map((id) => card(id)), card(28000008)], meta({ swaps: zaps, topSwaps: zaps }));
  assert.ok(same[0].cards.some((item) => item.name === "The Log"), "no swap without a reason");
  assert.equal(same[0].evidence.substitutions.length, 0);
});

test("a gap in the defence counts, and closing it is a reason for a swap between equal cards", () => {
  const swaps = { [pairKey(27000000, 27000006)]: 9 };
  const found = run([...HOG.map((id) => card(id)), card(27000006)], meta({ swaps, topSwaps: swaps }));
  assert.deepEqual(defenceGaps(HOG.map((id) => card(id))), { air: true, tank: true });
  assert.ok(found[0].cards.some((item) => item.name === "Tesla"));
  assert.match(found[0].evidence.substitutions[0].reason, /Tesla is the second card here that stops air troops/);
  assert.match(found[0].estimate.parts.find((part) => part.id === "defence")!.detail, /^No card here is made to stop a tank\.$/);
});

test("a scan can be searched for an hour, then its games are too old", () => {
  const collection = HOG.map((id) => card(id)), at = (minutes: number) => ({ ...meta(), completedAt: new Date(Date.now() - minutes * 60000).toISOString() });
  assert.equal(run(collection, at(55)).length > 0, true);
  assert.throws(() => run(collection, at(65)), /more than an hour ago/);
});

test("a deck keeps the card it wins with, and a spell stays a spell", () => {
  const collection = [...HOG.map((id) => card(id, 8)), card(26000009, 14), card(26000011, 14), card(26000017, 14), card(28000001, 14)];
  const lone = { [pairKey(26000021, 26000009)]: 1, [pairKey(28000011, 26000017)]: 5, [pairKey(28000000, 26000017)]: 5 };
  for (const deck of run(collection, meta({ swaps: lone, topSwaps: lone }))) {
    assert.ok(deck.cards.some((item) => item.name === "Hog Rider"));
    assert.ok(deck.cards.filter((item) => item.roles.includes("Spell")).length >= 2);
  }
  const missingWin = collection.filter((item) => item.name !== "Hog Rider");
  assert.deepEqual(run(missingWin, meta()), [], "a Hog deck without Hog Rider is not offered");
});

test("decks with a Champion can be recommended", () => {
  const ids = swapIn(26000014, 26000072);
  const found = run(ids.map((id) => card(id)), meta(undefined, ids));
  assert.ok(found[0].cards.some((item) => item.name === "Archer Queen"));
  assert.equal(found[0].evidence.sharedCards, 8);
});

test("wishes are kept: included, excluded, minimum level and elixir limit", () => {
  const swaps = { [pairKey(27000000, 27000006)]: 9, [pairKey(28000011, 28000008)]: 9, [pairKey(26000000, 26000011)]: 9 };
  const collection = NAMES.map((row) => card(row[0], row[0] === 26000000 ? 7 : 11));
  const scan = () => meta({ swaps, topSwaps: swaps });
  assert.ok(run(collection, scan(), { include: [27000006] }).every((deck) => deck.cards.some((item) => item.id === 27000006)));
  assert.ok(run(collection, scan(), { exclude: [28000011] }).every((deck) => !deck.cards.some((item) => item.id === 28000011)));
  assert.ok(run(collection, scan(), { minLevel: 8 }).every((deck) => deck.cards.every((item) => item.level! >= 8)));
  const cheap = run(collection, scan(), { maxElixir: 2.75 });
  assert.ok(cheap.length > 0 && cheap.every((deck) => deck.cards.reduce((sum, item) => sum + item.elixir!, 0) <= 22));
  assert.throws(() => run(collection.slice(1), scan(), { include: [HOG[0]] }), /not in your collection/);
});

test("the player's own deck competes, so a weaker pro deck never outranks it", () => {
  const own = [26000009, 28000001, 28000008, 26000001, 26000011, 27000006, 26000017, 26000014].map((id) => card(id, 13));
  const collection = [...own, ...HOG.filter((id) => !own.some((item) => item.id === id)).map((id) => card(id, 9))];
  const found = run(collection, meta(), {}, own);
  assert.equal(found[0].evidence.origin, "yours");
  assert.equal(found[0].evidence.sharedCards, 8);
  assert.ok(found.some((deck) => deck.evidence.origin === "global"), "top players' decks are still shown");
  assert.equal(Math.round(found[0].currentDeckChance!), 46, "even levels, but no card that stops tanks");
  assert.ok(found.every((deck) => deck.estimate.chance <= found[0].estimate.chance));
});

test("the estimate adds up, and thin evidence is left out instead of guessed", () => {
  const strength = { cards: { 27000006: 0.3 }, forms: {}, pairs: {} };
  const tesla = swapIn(27000000, 27000006).map((id) => card(id));
  const base = evidenceWithoutResults([]);
  const few = createDeckEstimator({ ...base, strength, games: 900 }, [], 10);
  const many = createDeckEstimator({ ...base, strength, games: 6000 }, [], 10);
  assert.deepEqual(few.estimate(tesla).parts.map((part) => part.id), ["level", "defence"]);
  const full = many.estimate(tesla);
  assert.deepEqual(full.parts.map((part) => part.id), ["level", "results", "defence"]);
  assert.ok(full.chance > few.estimate(tesla).chance);
  assert.ok(Math.abs(50 + full.parts.reduce((sum, part) => sum + part.points, 0) - full.chance) < 0.2);
});

test("the live scan reads results and nearby games, and survives a missing personal log", async () => {
  const maxLevel = 16;
  const catalog = NAMES.map(([id, name, elixirCost, rarity = "common"]) => ({ id, name, elixirCost, rarity, maxLevel }));
  const raw = (ids: number[], level: number) => ids.map((id) => ({ ...catalog.find((item) => item.id === id)!, level }));
  const game = (type: string, a: string, b: string, minute: number, level: number) => ({
    type, deckSelection: "collection", leagueNumber: 7, battleTime: `20261229T10${String(minute % 60).padStart(2, "0")}${String(Math.floor(minute / 60)).padStart(2, "0")}.000Z`,
    team: [{ tag: a, name: a, crowns: 1, startingTrophies: 5000, cards: raw(HOG, level) }], opponent: [{ tag: b, name: b, crowns: 0, startingTrophies: 5000, cards: raw(swapIn(27000000, 27000006), level) }],
  });
  for (const personalLog of [true, false]) {
    const fetcher = (async (url: string | URL | Request) => {
      const path = decodeURIComponent(String(url).split("/v1")[1]);
      if (path.startsWith("/locations")) return Response.json({ items: [{ rank: 1, tag: "#PYL", name: "Pro", eloRating: 3000 }] });
      if (path === "/cards") return Response.json({ items: catalog });
      if (path === "/players/#Y2Q") return Response.json({ tag: "#Y2Q", name: "Me", cards: raw(HOG, 11), currentDeck: raw(HOG, 11) });
      if (path === "/players/#PYL/battlelog") return Response.json([game("pathOfLegend", "#PYL", "#QQQ", 1, 16)]);
      if (path === "/players/#Y2Q/battlelog") return personalLog ? Response.json([game("PvP", "#Y2Q", "#C2C", 2, 11)]) : new Response("", { status: 404 });
      if (path === "/players/#C2C/battlelog") return Response.json(Array.from({ length: 70 }, (_, index) => game("PvP", "#C2C", "#G2G", index + 3, 11)));
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const request = new Request("http://local/api/deck-lab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tag: "#Y2Q", top: 300 }) });
    const text = await (await liveDeckLab(request, { CLASH_API_TOKEN: "secret-token" } as Env, "visitor-" + personalLog, fetcher)).text();
    const last = JSON.parse(text.trim().split("\n").at(-1)!);
    assert.equal(last.type, "complete", text.slice(-300));
    assert.doesNotMatch(text, /secret-token/);
    const evidence = last.meta.evidence as GlobalEvidence;
    assert.equal(evidence.games, 1);
    assert.equal(evidence.decks[0].name, "Pro");
    if (personalLog) {
      assert.equal(evidence.nearby?.mode, "Trophy Road");
      assert.equal(evidence.nearby?.averageLevel, 11);
      assert.ok(evidence.decks.some((deck) => deck.origin === "nearby"));
    } else {
      assert.equal(evidence.nearby, null);
      assert.ok(last.meta.warnings.some((line: string) => /Too few recent 1v1 games/.test(line)));
    }
  }
});

test("nearby games describe who the player meets", () => {
  const local = Array.from({ length: 80 }, (_, index): RankedGame => ({ time: index, sides: [side("#A" + index, HOG, 10), side("#B" + index, HOG, 12)], winner: 0 }));
  const evidence = buildEvidence([], new Map(), { games: local, players: 80, mode: "Trophy Road" });
  assert.equal(evidence.nearby?.averageLevel, 11);
  assert.equal(evidence.nearby?.popularity[HOG[0]], 1);
  assert.equal(buildEvidence([], new Map(), { games: local.slice(0, 20), players: 20, mode: "Trophy Road" }).nearby, null, "twenty games are not enough");
});
