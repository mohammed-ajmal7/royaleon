import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import { rankUpgradePriorities, UpgradePriorityPanel } from "../src/components/UpgradePriorityPanel";
import { summarizeEncounteredCards, buildGlobalCardLeaderboard, MetaPanel } from "../src/components/MetaPanel";
import { ClanPanel } from "../src/components/ClanPanel";
import { buildMatchupAlerts, MatchupPanel } from "../src/components/MatchupPanel";
import { LiveMetaPanel } from "../src/components/LiveMetaPanel";
import { readApiJson, safeParseJson } from "../src/lib/safeFetchJson";

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 26000000,
    name: "Knight",
    elixir: 3,
    rarity: "Common",
    level: 13,
    owned: true,
    tower: false,
    evo: false,
    hero: false,
    active: "base",
    roles: ["Mini tank"],
    image: "",
    ...overrides,
  };
}

test("main workspace removes top-right Advanced button and moves API Explorer to footer", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  const adv = readFileSync(new URL("../src/app/advanced/page.tsx", import.meta.url), "utf8");
  const lab = readFileSync(new URL("../src/components/DeckLaboratory.tsx", import.meta.url), "utf8");
  const analysis = readFileSync(new URL("../src/components/DeckAnalysisSection.tsx", import.meta.url), "utf8");

  assert.doesNotMatch(page, /ri-advanced/);
  assert.doesNotMatch(page, /\{name:"Explore"/);
  assert.match(page, /API Explorer/);
  assert.match(page, /<ClanPanel /);
  assert.match(page, /<MetaPanel /);
  assert.match(page, /<UpgradePriorityPanel /);
  assert.doesNotMatch(page, /<SavedDeckComparisonPanel /);
  assert.match(page, /<DeckAnalysisSection /);
  assert.match(adv, /AdvancedRedirect/);
  assert.match(lab, /Global Deck Finder/);
  assert.match(lab, /Favourite Card/);
  assert.match(lab, /Collection Builder/);
  assert.match(lab, /Excellent Deck/);
  assert.doesNotMatch(lab, /6-Factor Builder|Event Builder|Matchup Lab|Saved Decks/);
  assert.match(analysis, /Strategy/);
  assert.match(analysis, /Playbook/);
  assert.match(analysis, /Matchup Lab/);
});

test("rankUpgradePriorities prioritizes active deck, win conditions, spells, and level gaps", () => {
  const hog = makeCard({ id: 1, name: "Hog Rider", level: 12, roles: ["Win condition"] });
  const fireball = makeCard({ id: 2, name: "Fireball", level: 13, roles: ["Spell"] });
  const bench = makeCard({ id: 3, name: "Goblins", level: 11, roles: ["Swarm"] });
  const capped = makeCard({ id: 4, name: "Zap", level: 16, roles: ["Spell"] });

  const ranked = rankUpgradePriorities([bench, fireball, hog, capped], [hog, fireball], 16);
  assert.deepEqual(
    ranked.map((r) => r.card.name),
    ["Hog Rider", "Fireball", "Goblins"],
  );
  assert.equal(ranked[0].inSelectedDeck, true);
});

test("summarizeEncounteredCards counts each opponent card once per battle", () => {
  const mega = makeCard({ id: 10, name: "Mega Knight" });
  const bats = makeCard({ id: 11, name: "Bats" });
  const battles: Battle[] = [
    {
      id: "b1",
      time: "20261217T000000.000Z",
      mode: "Ladder",
      outcome: "win",
      team: [{ tag: "#YOU", name: "You", crowns: null, cards: [] }],
      opponent: [
        { tag: "#O1", name: "Opp1", crowns: null, cards: [mega, bats] },
        { tag: "#O2", name: "Opp2", crowns: null, cards: [mega] },
      ],
    },
    {
      id: "b2",
      time: "20261217T000100.000Z",
      mode: "Ladder",
      outcome: "loss",
      team: [{ tag: "#YOU", name: "You", crowns: null, cards: [] }],
      opponent: [{ tag: "#O3", name: "Opp3", crowns: null, cards: [bats] }],
    },
  ];

  const counts = summarizeEncounteredCards(battles);
  assert.deepEqual(counts, [
    ["Bats", 2],
    ["Mega Knight", 1],
  ]);
});

test("buildMatchupAlerts flags air vulnerability and tank killer gaps accurately", () => {
  const myDeck = Array.from({ length: 8 }, (_, idx) =>
    makeCard({ id: 100 + idx, name: `Ground${idx}`, roles: ["Mini tank"], elixir: 4 }),
  );
  const enemyDeck = [
    makeCard({ id: 201, name: "Balloon", roles: ["Win condition"], elixir: 5 }),
    makeCard({ id: 202, name: "Golem", roles: ["Win condition"], elixir: 8 }),
    ...Array.from({ length: 6 }, (_, idx) =>
      makeCard({ id: 203 + idx, name: `Support${idx}`, roles: ["Cycle"], elixir: 2 }),
    ),
  ];

  const result = buildMatchupAlerts(myDeck, enemyDeck, 16, null);
  assert.ok(result.alerts.some((a) => a.tone === "warn" && a.text.includes("air")));
  assert.ok(result.alerts.some((a) => a.tone === "warn" && a.text.includes("tank killer")));
});

test("UpgradePriorityPanel and MatchupPanel render cleanly", () => {
  const card = makeCard({ id: 1, name: "Hog Rider", level: 12, roles: ["Win condition"] });
  const upgradeHtml = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#ABC",
      cards: [card],
      deck: [card],
      cap: 16,
      onSelectCard: () => {},
    }),
  );
  assert.match(upgradeHtml, /Upgrade Priority/);
  assert.match(upgradeHtml, /Hog Rider/);

  const matchupHtml = renderToStaticMarkup(
    React.createElement(MatchupPanel, {
      deck: [],
      catalog: [card],
      cap: 16,
      mechanics: null,
      battles: [],
    }),
  );
  assert.match(matchupHtml, /Matchup Lab/);
});

test("LiveMetaPanel renders single-line circle stepper and activates progress bar on scan", () => {
  const idleHtml = renderToStaticMarkup(
    React.createElement(LiveMetaPanel, {
      meta: null,
      progress: null,
      busy: false,
      error: "",
      failed: [],
      cancel: () => {},
      retry: () => {},
      target: 200,
    }),
  );
  assert.match(idleHtml, /live-meta-stepper/);
  assert.match(idleHtml, /Global top 200/);
  assert.match(idleHtml, /aria-valuenow="0"/);
  assert.match(idleHtml, /width:0%/);

  const runningHtml = renderToStaticMarkup(
    React.createElement(LiveMetaPanel, {
      meta: null,
      progress: { stage: 2, completed: 50, total: 100, message: "Reading 50/100 decks" },
      busy: true,
      error: "",
      failed: [],
      cancel: () => {},
      retry: () => {},
      target: 100,
    }),
  );
  assert.match(runningHtml, /Global top 100/);
  assert.match(runningHtml, /aria-valuenow="50"/);
  assert.match(runningHtml, /width:50%/);
  assert.match(runningHtml, /live-meta-track-fill is-running/);
  assert.match(runningHtml, /Cancel scan/);

  const completedHtml = renderToStaticMarkup(
    React.createElement(LiveMetaPanel, {
      meta: {
        id: "scan-1",
        startedAt: "2026-12-18T12:00:00.000Z",
        leaderboardAt: "2026-12-18T12:00:00.000Z",
        completedAt: "2026-12-18T12:01:00.000Z",
        source: "https://api.clashroyale.com/v1",
        requestedCount: 100,
        leaderboardCount: 100,
        sampleSize: 100,
        unavailable: [],
        leaderboardWarning: null,
        changedRanks: 0,
        roleVersion: "2026-11-16.1",
        players: [],
        usage: [],
        roleUsage: [],
        warnings: [],
      },
      progress: null,
      busy: false,
      error: "",
      failed: [],
      cancel: () => {},
      retry: () => {},
      target: 100,
    }),
  );
  assert.match(completedHtml, /live-meta-track-fill is-done/);
  assert.doesNotMatch(completedHtml, /<details\b[^>]*\bopen\b/i);
});

test("ClanPanel and MetaPanel render polished states cleanly", () => {
  const noClanHtml = renderToStaticMarkup(
    React.createElement(ClanPanel, { clanTag: "", onInspectPlayer: () => {} }),
  );
  assert.match(noClanHtml, /No clan joined/);

  const metaHtml = renderToStaticMarkup(
    React.createElement(MetaPanel, {
      battles: [
        {
          id: "b1",
          time: "2026-12-18T12:00:00Z",
          mode: "Ladder",
          outcome: "win",
          team: [{ tag: "#YOU", name: "You", crowns: 2, cards: [makeCard()] }],
          opponent: [{ tag: "#OPP", name: "Opp", crowns: 1, cards: [makeCard({ name: "Hog Rider" })] }],
        },
      ],
      catalog: [
        makeCard({ id: 26000021, name: "Hog Rider", elixir: 4, roles: ["Win condition"] }),
        makeCard({ id: 26000000, name: "Knight", elixir: 3, evo: true }),
      ],
      initialUsage: {
        sampleSize: 100,
        matchSampleSize: 200,
        cards: { 26000021: 60 },
        cardMatches: { 26000021: 120 },
        cardWins: { 26000021: 72 },
        evolution: { 26000000: 45 },
        evoMatches: { 26000000: 80 },
        evoWins: { 26000000: 48 },
        hero: {},
      },
      onInspectPlayer: () => {},
    }),
  );
  assert.match(metaHtml, /Global Meta Command/);
  assert.match(metaHtml, /LIVE TELEMETRY/);
  assert.match(metaHtml, /Global Card &amp; Form Meta/);
  assert.match(metaHtml, /60\.0%/);
  assert.match(metaHtml, /Global Leaderboards/);
  assert.match(metaHtml, /Opponent Meta/);
  assert.match(metaHtml, /Hog Rider/);
  assert.match(metaHtml, /100%/);

  const evoLeaderboard = buildGlobalCardLeaderboard(
    {
      sampleSize: 50,
      matchSampleSize: 100,
      evolution: { 26000000: 45 },
      evoMatches: { 26000000: 80 },
      evoWins: { 26000000: 48 },
      hero: {},
    },
    [makeCard({ id: 26000000, name: "Knight", elixir: 3, evo: true })],
    "evolution",
    "winRate",
  );
  assert.equal(evoLeaderboard.length, 1);
  assert.equal(evoLeaderboard[0].name, "Knight");
  assert.equal(evoLeaderboard[0].winRate, 60);

  const aqEvoLeaderboard = buildGlobalCardLeaderboard(
    {
      sampleSize: 20,
      matchSampleSize: 40,
      evolution: { 26000072: 12 },
      evoMatches: { 26000072: 20 },
      evoWins: { 26000072: 13 },
      hero: {},
    },
    [makeCard({ id: 26000072, name: "Archer Queen", rarity: "Champion", elixir: 5, hasEvolution: true })],
    "evolution",
    "winRate",
  );
  assert.equal(aqEvoLeaderboard.length, 1);
  assert.equal(aqEvoLeaderboard[0].image, "/game-icons/card-forms/archer-queen-evolution.webp");

  const winsSorted = buildGlobalCardLeaderboard(
    {
      sampleSize: 50,
      matchSampleSize: 200,
      cards: { 1: 30, 2: 2 },
      cardMatches: { 1: 120, 2: 2 },
      cardWins: { 1: 72, 2: 2 },
      evolution: {},
      hero: {},
    },
    [
      makeCard({ id: 1, name: "Zap", elixir: 2 }),
      makeCard({ id: 2, name: "Clone", elixir: 3 }),
    ],
    "all",
    "wins",
  );
  assert.deepEqual(
    winsSorted.map((c) => c.name),
    ["Zap", "Clone"],
  );
  assert.match(metaHtml, /Most Wins/);
});

test("safeParseJson and readApiJson handle non-JSON upstream errors cleanly", async () => {
  const htmlErr = new Response("<html>502 Bad Gateway</html>", { status: 502 });
  assert.equal(await safeParseJson(htmlErr), null);

  const jsonErr = new Response(JSON.stringify({ error: "Player not found." }), { status: 404 });
  await assert.rejects(() => readApiJson(jsonErr, "Load failed"), /Player not found\./);

  const plainErr = new Response("Bad Gateway", { status: 502 });
  await assert.rejects(() => readApiJson(plainErr, "Load failed"), /Load failed \(HTTP 502\)/);

  const okRes = new Response(JSON.stringify({ ok: true }), { status: 200 });
  assert.deepEqual(await readApiJson(okRes, "Load failed"), { ok: true });
});
