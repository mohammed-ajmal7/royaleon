import assert from "node:assert/strict";
import test from "node:test";
import { clanRanks, leaderboard } from "../server/leaderboards";
import { api, clearCache } from "../server/service";
import { boardPlaces, boardRows, findRows, placeLabel, placesWon, playerStanding } from "../src/lib/leaderboards";
import { readEntry, sameRoom } from "../src/lib/sections";

const spain = { id: 57000218, name: "Spain", isCountry: true, countryCode: "ES" };
const clans = [
  { tag: "#AAA", name: "Calalas", rank: 1, previousRank: 2, clanScore: 13602, members: 40, badgeId: 16000101, location: spain },
  { tag: "#CCC", name: "MuUu", rank: 2, previousRank: 1, clanScore: 12470, members: 44, badgeId: 16000001, location: { id: 57000120, name: "Italy", isCountry: true } },
  { tag: "#GGG", name: "Fresh", rank: 3, previousRank: -1, clanScore: 11000, members: 50, location: { id: 57000006, name: "International", isCountry: false } },
  { nonsense: true },
];
const players = [{ tag: "#PPP", name: "Yannic", rank: 1, eloRating: 3453, clan: { tag: "#AAA", name: "Calalas" } }, { tag: "#QQQ", name: "Betfas", rank: 2, eloRating: 3362 }];
const noop = () => {};

test("a ranking comes as the game publishes it, with the previous rank and the badge", async () => {
  const asked: string[] = [];
  const load = async (path: string) => { asked.push(path); return { at: 1_700_000_000_000, value: { items: path.includes("pathoflegend") ? players : clans } }; };
  const wars = await leaderboard("wars", load), top = await leaderboard("players", load);
  assert.deepEqual(asked, ["/locations/global/rankings/clanwars?limit=1000", "/locations/global/pathoflegend/players?limit=1000"]);
  assert.deepEqual(wars.clans[0], { tag: "#AAA", name: "Calalas", rank: 1, was: 2, score: 13602, members: 40, badge: 16000101, place: "Spain" });
  assert.deepEqual([wars.players.length, top.clans.length, top.players.length], [0, 0, 2]);
  const rows = boardRows(wars);
  assert.equal(rows[0].note, "Spain · 40 members");
  assert.equal(boardRows(top)[1].note, "No clan");
  assert.deepEqual(findRows(rows, "muu", "").map((row) => row.tag), ["#CCC"]);
  assert.deepEqual(findRows(rows, "", "Spain").map((row) => row.tag), ["#AAA"]);
  assert.deepEqual(findRows(rows, "#ccc", "Spain"), []);
  assert.equal(boardPlaces(rows).length, 3);
  assert.deepEqual([placesWon(1, 2), placesWon(2, 1), placesWon(3, 3), placesWon(3, -1), placesWon(null, 2)], [1, -1, 0, null, null]);
});

test("a clan's rank is looked up in the world and in its own country, and gaps are named", async () => {
  const load = async (path: string) => {
    if (path === "/clans/%23AAA") return { at: 1, value: { tag: "#AAA", name: "Calalas", location: spain } };
    if (path === "/clans/%23GGG") return { at: 1, value: { tag: "#GGG", name: "Fresh", location: { id: 57000006, name: "International", isCountry: false } } };
    if (path.startsWith("/locations/57000218/") && path.includes("clanwars")) throw new Error("down");
    if (path.startsWith("/locations/57000218/")) return { at: 1, value: { items: [{ ...clans[0], rank: 1, previousRank: 1 }] } };
    if (path.includes("clanwars")) return { at: 1, value: { items: Array.from({ length: 1000 }, (_, index) => ({ tag: "#X" + index, name: "x", rank: index + 1, clanScore: 9000 - index })) } };
    return { at: 1, value: { items: clans } };
  };
  const ranks = await clanRanks("#AAA", load);
  assert.equal(ranks.country, "Spain");
  assert.deepEqual(ranks.score.world, { standing: { rank: 1, was: 2 }, open: null, read: true });
  assert.deepEqual(ranks.score.country?.standing, { rank: 1, was: 1 });
  assert.deepEqual(ranks.war.world, { standing: null, open: 8001, read: true });
  assert.deepEqual(ranks.war.country, { standing: null, open: null, read: false });
  const world = await clanRanks("#GGG", load);
  assert.deepEqual([world.country, world.score.country, world.score.world.standing?.rank], [null, null, 3]);
});

test("the ranking routes check what they are asked and never leak the token", async () => {
  clearCache();
  const env = { CLASH_API_TOKEN: "test-token-not-real" };
  const fetcher: typeof fetch = async () => Response.json({ items: clans });
  const get = (path: string) => api(new Request("https://x.test" + path), env, fetcher);
  assert.equal((await get("/api/leaderboard?board=nope")).status, 400);
  const answer = await get("/api/leaderboard?board=clans");
  assert.equal(answer.status, 200);
  const text = await answer.text();
  assert.ok(text.includes("Calalas") && !text.includes(env.CLASH_API_TOKEN));
  assert.notEqual((await get("/api/clan-rank?tag=%2Fcards")).status, 200);
});

test("a player's world rank comes from their official profile, or is left out", () => {
  const raw = { currentPathOfLegendSeasonResult: { leagueNumber: 7, trophies: 3453, rank: 1 }, bestPathOfLegendSeasonResult: { leagueNumber: 7, trophies: 1795, rank: null } };
  assert.deepEqual(playerStanding(raw), { rank: 1, rating: 3453, best: null });
  assert.deepEqual(playerStanding(null), { rank: null, rating: null, best: null });
});
