import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { clanRanks, leaderboard } from "../server/leaderboards";
import { api, clearCache } from "../server/service";
import { VisitBar } from "../src/components/ArenaNav";
import { HomeBoards, LeaderboardPage } from "../src/components/Leaderboards";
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

test("every board on Home has Show all, and every row opens a profile", () => {
  const game = { players: [{ tag: "#PPP", name: "Yannic", rank: 1, rating: 3453, clan: "Calalas" }], clans: [{ tag: "#AAA", name: "Calalas", rank: 1, was: 2, score: 140000, members: 50, place: "Spain", badge: 16000101 }], wars: [] };
  const html = renderToStaticMarkup(createElement(HomeBoards, { game, onVisit: noop, onOpenClan: noop, onShowAll: noop }));
  for (const title of ["Top players", "Top clans", "Top war clans"]) assert.ok(html.includes(`aria-label="Show all: ${title}"`), title);
  assert.match(html, /aria-label="Visit Yannic, number 1, 3,453 rating"/);
  assert.match(html, /aria-label="Open Calalas, number 1, 1,40,000 score"/);
  assert.match(html, /The game isn’t publishing this list right now/);
  const page = renderToStaticMarkup(createElement(LeaderboardPage, { board: "wars", back: "Home", own: null, ownClan: null, onBoard: noop, onBack: noop, onVisit: noop, onOpenClan: noop }));
  assert.match(page, /aria-label="Back to Home"[\s\S]*<h1>Top war clans<\/h1>[\s\S]*aria-pressed="true"[^>]*>War clans/);
  assert.match(page, /aria-busy="true"/);
});

test("a player's world rank comes from their official profile, or is left out", () => {
  const raw = { currentPathOfLegendSeasonResult: { leagueNumber: 7, trophies: 3453, rank: 1 }, bestPathOfLegendSeasonResult: { leagueNumber: 7, trophies: 1795, rank: null } };
  assert.deepEqual(playerStanding(raw), { rank: 1, rating: 3453, best: null });
  assert.deepEqual(playerStanding(null), { rank: null, rating: null, best: null });
  const bar = (from: unknown) => renderToStaticMarkup(createElement(VisitBar, { player: { tag: "#2PP", name: "Yannic", kingLevel: 70, trophies: 12000, clan: "HOLZ", raw: from }, own: null, back: "Top players", busy: false, onBack: noop, onHome: noop, onClaim: noop }));
  assert.match(bar(raw), /Back to Top players[\s\S]*World #1/);
  assert.doesNotMatch(bar(null), /World #/);
});

test("rankings and clans ride in the history entry, and damaged entries are ignored", () => {
  const board = { board: "clans" as const, up: { tab: "Home" as const, y: 900 }, behind: true };
  assert.deepEqual(readEntry({ __NA: true, visit: "#2PP", room: board, y: 40 }), { visit: "#2PP", room: board, y: 40 });
  assert.deepEqual(readEntry({ room: { board: "cards" }, visit: 5, y: "far" }), {});
  assert.deepEqual(readEntry(null), {});
  assert.ok(sameRoom(board, { board: "clans" }) && sameRoom(null, null));
  assert.ok(!sameRoom(board, { clan: "#AAA", name: "Calalas" }) && !sameRoom({ clan: "#AAA", name: "A" }, { clan: "#CCC", name: "A" }) && !sameRoom(board, null));
  assert.equal(placeLabel({ tab: "Home", y: 0, room: { clan: "#AAA", name: "Calalas" } }), "Calalas");
  assert.equal(placeLabel({ tab: "Meta", y: 0 }), "Meta");
  // Opening a list or a clan must never change whose app this is.
  const hook = readFileSync(new URL("../src/lib/useArena.ts", import.meta.url), "utf8");
  const rooms = hook.slice(hook.indexOf("function openRoom("), hook.indexOf("/** Turns to a page and to a player"));
  assert.doesNotMatch(rooms, /setVault|activeTag|localStorage/);
});
