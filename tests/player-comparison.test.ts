import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { api, clearCache } from "../server/service";
import { demo } from "../src/lib/demo";
import {
  comparePublicPlayers,
  snapshotToPublicProfile,
  type PublicPlayerProfile,
} from "../src/lib/playerComparison";
import { PlayerComparisonPanel } from "../src/components/PlayerComparisonPanel";

const cards = Array.from({ length: 8 }, (_, i) => ({
  id: 26000000 + i,
  name: "Knight" + i,
  level: 12,
  maxLevel: 16,
  elixirCost: 3,
  rarity: "common",
}));
const apiEnv = { CLASH_API_TOKEN: "mock-token", CLASH_API_BASE: "https://proxy.royaleapi.dev/v1" };

test("/api/scout returns extended public profile and collection without requesting battles", async () => {
  clearCache();
  const requests: string[] = [];
  const mock: typeof fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    if (url.endsWith("/cards")) return Response.json({ items: cards });
    if (url.includes("/players/")) {
      return Response.json({
        tag: "#VUYRP9GQL",
        name: "aju",
        trophies: 7200,
        bestTrophies: 7500,
        kingTowerLevel: 14,
        currentPathOfLegendSeasonResult: { leagueNumber: 9, trophies: 1950, rank: 2100 },
        cards,
        currentDeck: cards,
      });
    }
    return new Response("", { status: 404 });
  };

  const r = await api(
    new Request("https://x.test/api/scout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tag: "VUYRP9GQL" }),
    }),
    apiEnv,
    mock,
  );
  assert.equal(r.status, 200);
  const body = (await r.json()) as PublicPlayerProfile;
  assert.equal(body.trophies, 7200);
  assert.equal(body.ranked?.trophies, 1950);
  assert.equal(body.ranked?.rank, 2100);
  assert.equal(body.cards.length, 8);
  assert.ok(!requests.some((s) => s.includes("battlelog") || s.includes("upcomingchests")));
});

test("comparePublicPlayers computes trophy, ranked, deck, and card-level deltas accurately", () => {
  const snapA = { ...demo(), mode: "live" as const, tag: "#AAAA1111", name: "Alpha", trophies: 7000 };
  const profA = snapshotToPublicProfile(snapA);
  profA.ranked = { leagueNumber: 8, trophies: 1800, rank: 5000 };

  const profB: PublicPlayerProfile = {
    ...profA,
    tag: "#BBBB2222",
    name: "Bravo",
    trophies: 6500,
    ranked: { leagueNumber: 7, trophies: 1500, rank: null },
    cards: profA.cards.map((c, idx) => (idx < 3 && c.level ? { ...c, level: c.level - 2 } : c)),
  };

  const report = comparePublicPlayers(profA, profB);
  assert.equal(report.trophiesDelta, 500);
  assert.equal(report.rankedRatingDelta, 300);
  assert.equal(report.sharedDeckCardNames.length, 8);
  assert.ok(report.cardDiffs.some((row) => row.delta === 2));
});

test("PlayerComparisonPanel renders side-by-side comparison metrics cleanly", () => {
  const snapA = { ...demo(), mode: "live" as const, tag: "#AAAA1111", name: "Alpha", trophies: 7000 };
  const profB = { ...snapshotToPublicProfile(snapA), tag: "#BBBB2222", name: "Bravo", trophies: 6400 };
  const html = renderToStaticMarkup(
    React.createElement(PlayerComparisonPanel, {
      player: snapA,
      initialPlayerB: profB,
    }),
  );
  assert.match(html, /Player Comparison/);
  assert.match(html, /Alpha/);
  assert.match(html, /Bravo/);
  assert.match(html, /600/);
});
