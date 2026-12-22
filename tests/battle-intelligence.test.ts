import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import { analyzeBattleIntelligence, compareBattleTimeDesc } from "../src/lib/battleIntelligence";
import { BattleIntelligencePanel } from "../src/components/BattleIntelligencePanel";
import { OpponentThreatsPanel } from "../src/components/OpponentThreatsPanel";
import { BattleMatchContext } from "../src/components/BattleMatchContext";

function makeCard(id: number, name: string, roles: string[] = ["Support"]): Card {
  return {
    id,
    name,
    rarity: "Common",
    level: 14,
    elixir: 3,
    owned: true,
    tower: false,
    evo: false,
    hero: false,
    active: "base",
    roles,
  };
}

const hogDeck: Card[] = [
  makeCard(1, "Hog Rider", ["Win condition"]),
  makeCard(2, "Musketeer", ["Air defense"]),
  makeCard(3, "Cannon", ["Building"]),
  makeCard(4, "Fireball", ["Spell"]),
  makeCard(5, "The Log", ["Spell"]),
  makeCard(6, "Skeletons", ["Cycle"]),
  makeCard(7, "Ice Spirit", ["Cycle"]),
  makeCard(8, "Knight", ["Mini tank"]),
];

const baitDeck: Card[] = [
  makeCard(11, "Goblin Barrel", ["Win condition"]),
  makeCard(12, "Princess", ["Air defense"]),
  makeCard(13, "Knight", ["Mini tank"]),
  makeCard(14, "Inferno Tower", ["Building"]),
  makeCard(15, "Goblin Gang", ["Swarm control"]),
  makeCard(16, "Rocket", ["Spell"]),
  makeCard(17, "The Log", ["Spell"]),
  makeCard(18, "Ice Spirit", ["Cycle"]),
];

function makeBattle(
  id: string,
  time: string,
  outcome: "win" | "loss" | "unknown",
  opts: {
    mode?: string;
    ownCrowns?: number | null;
    oppCrowns?: number | null;
    trophyChange?: number | null;
    deck?: Card[];
  } = {},
): Battle {
  return {
    id,
    time,
    mode: opts.mode ?? "Ladder",
    outcome,
    trophyChange: opts.trophyChange ?? null,
    team: [{ tag: "#YOU", name: "You", crowns: opts.ownCrowns ?? null, cards: opts.deck ?? hogDeck }],
    opponent: [{ tag: "#OPP", name: "Opp", crowns: opts.oppCrowns ?? null, cards: baitDeck }],
  };
}

test("analyzeBattleIntelligence computes streaks, crowns, modes, decks and missing samples accurately", () => {
  const battles: Battle[] = [
    makeBattle("b1", "20261218T050000.000Z", "win", { ownCrowns: 3, oppCrowns: 0, trophyChange: 30, deck: hogDeck }),
    makeBattle("b2", "20261218T040000.000Z", "win", { ownCrowns: 2, oppCrowns: 1, trophyChange: 29, deck: hogDeck }),
    makeBattle("b3", "20261218T030000.000Z", "loss", { mode: "Ranked", ownCrowns: 1, oppCrowns: 2, deck: baitDeck }),
    makeBattle("b4", "20261218T020000.000Z", "loss", { mode: "Ranked", deck: baitDeck }),
    makeBattle("b5", "20261218T010000.000Z", "unknown", { mode: "TeamVsTeam", deck: [] }),
  ];

  const report = analyzeBattleIntelligence(battles, "#YOU");
  assert.equal(report.total, 5);
  assert.equal(report.wins, 2);
  assert.equal(report.losses, 2);
  assert.equal(report.unknown, 1);
  assert.equal(report.decided, 4);
  assert.equal(report.winRate, 50);
  assert.deepEqual(report.currentStreak, { type: "win", count: 2 });
  assert.equal(report.longestWinStreak, 2);
  assert.equal(report.longestLossStreak, 2);

  assert.equal(report.crowns.sampleSize, 3);
  assert.equal(report.crowns.threeCrownWins, 1);
  assert.equal(report.crowns.avgCrownsFor, 2);
  assert.equal(report.crowns.avgCrownsAgainst, 1);

  assert.equal(report.netTrophies, 59);
  assert.equal(report.trophySampleSize, 2);
  assert.equal(report.skippedDecksCount, 1);

  assert.equal(report.modes.length, 3);
  assert.equal(report.decks.length, 2);
  assert.equal(report.decks[0].wins, 2);
  assert.equal(report.decks[1].losses, 2);
});

test("BattleIntelligencePanel renders honest empty and populated states", () => {
  const emptyHtml = renderToStaticMarkup(
    React.createElement(BattleIntelligencePanel, { battles: [] }),
  );
  assert.match(emptyHtml, /Personal Battle Intelligence/);
  assert.match(emptyHtml, /n = 0/);

  const populatedHtml = renderToStaticMarkup(
    React.createElement(BattleIntelligencePanel, {
      battles: [makeBattle("b1", "20261218T050000.000Z", "win", { ownCrowns: 3, oppCrowns: 1, trophyChange: 30 })],
      playerTag: "#YOU",
      onUseDeck: () => {},
    }),
  );
  assert.match(populatedHtml, /100\.0%/);
  assert.match(populatedHtml, /1W streak/);
  assert.match(populatedHtml, /Hog Rider deck/);
  assert.match(populatedHtml, /ri-bi-deck-strip/);
  assert.match(populatedHtml, /ri-bi-mode-list/);
  assert.match(populatedHtml, /ri-bi-elixir-pill/);
  assert.match(populatedHtml, /Use deck/);
});

test("OpponentThreatsPanel and BattleMatchContext render visual threat cards and 1v1 context", () => {
  const battles = [
    makeBattle("b1", "20261218T050000.000Z", "win", { ownCrowns: 3, oppCrowns: 1 }),
    makeBattle("b2", "20261217T050000.000Z", "loss", { ownCrowns: 1, oppCrowns: 2 }),
  ];

  const threatsHtml = renderToStaticMarkup(
    React.createElement(OpponentThreatsPanel, { battles, onOpenMeta: () => {} }),
  );
  assert.match(threatsHtml, /Opponent threats/);
  assert.match(threatsHtml, /Goblin Barrel/);
  assert.match(threatsHtml, /2×/);
  assert.match(threatsHtml, /100% rate/);
  assert.match(threatsHtml, /50% vs/);
  assert.match(threatsHtml, /Meta leaderboards/);

  const contextHtml = renderToStaticMarkup(
    React.createElement(BattleMatchContext, {
      battle: battles[0],
      opponentName: "Opp",
      onUseDeck: () => {},
    }),
  );
  assert.match(contextHtml, /Opponent/);
  assert.match(contextHtml, /Opp/);
  assert.match(contextHtml, /Avg elixir/);
  assert.match(contextHtml, /3\.0 vs 3\.0/);
  assert.match(contextHtml, /Try opponent deck/);
});

test("analyzeBattleIntelligence separates 1-card variants, sorts newest first, and categorizes decks by game mode", () => {
  const hogWithValk: Card[] = [
    ...hogDeck.slice(0, 7),
    makeCard(99, "Valkyrie", ["Mini tank"]),
  ];

  const battles: Battle[] = [
    // Newest match: 1-card swap in Ladder (played once, must come FIRST!)
    makeBattle("m5", "20261222T060000.000Z", "win", { mode: "Ladder", deck: hogWithValk }),
    // Older Ladder deck played twice
    makeBattle("m4", "20261221T050000.000Z", "win", { mode: "Ladder", deck: hogDeck }),
    makeBattle("m3", "20261221T040000.000Z", "loss", { mode: "Ladder", deck: hogDeck }),
    // Separate mode with same deck: tracked separately under 2v2 Match
    makeBattle("m2", "20261220T050000.000Z", "win", { mode: "TeamVsTeam", deck: hogDeck }),
    // Draft deck
    makeBattle("m1", "20261219T050000.000Z", "loss", { mode: "Chaos_1v1_Draft", deck: baitDeck }),
  ];

  const report = analyzeBattleIntelligence(battles, "#YOU");
  assert.equal(report.decks.length, 3);
  assert.equal(report.decks[0].lastPlayedAt, "20261222T060000.000Z");
  assert.ok(report.decks[0].cards.some((c) => c.name === "Valkyrie"));

  assert.equal(report.decksByMode.length, 3);
  assert.equal(report.decksByMode[0].mode, "Ladder");
  assert.equal(report.decksByMode[0].decks.length, 2);
  assert.equal(report.decksByMode[0].decks[0].lastPlayedAt, "20261222T060000.000Z");
  assert.equal(report.decksByMode[0].decks[1].battles, 2);
  assert.equal(report.decksByMode[1].mode, "2v2 Match");
  assert.equal(report.decksByMode[1].decks[0].wins, 1);

  const html = renderToStaticMarkup(
    React.createElement(BattleIntelligencePanel, { battles, playerTag: "#YOU" }),
  );
  assert.match(html, /Ladder decks/);
  assert.match(html, /2v2 Match decks/);
  assert.match(html, /1-card change: \+Valkyrie · -Knight/);
  assert.match(html, /Latest/);
  assert.match(html, /<details class="ri-bi-deck-coach">/);
  assert.match(html, /Why it failed &amp; how to win/);
  assert.match(html, /Weaknesses &amp; risks/);
  assert.match(html, /How to tackle &amp; win next time/);
  assert.match(html, /Sort battle decks/);
  assert.match(html, /Most wins/);
  assert.match(html, /Most losses/);
  assert.match(html, /Best win %/);
  assert.match(html, /Most played/);
  assert.ok(report.decks[0].winTips.length >= 1);
  assert.ok(report.decksByMode[2].decks[0].weaknesses.some((w) => w.includes("Goblin Barrel") || w.includes("Rocket") || w.includes("Lost 1×")));
});

test("compareBattleTimeDesc orders mixed compact and ISO battle timestamps newest first", () => {
  const mixed = [
    { id: "old-compact", time: "20261221T080000.000Z" },
    { id: "new-compact", time: "20261222T120000.000Z" },
    { id: "mid-iso", time: "2026-12-22T06:00:00Z" },
  ];
  const ordered = [...mixed].sort((a, b) => compareBattleTimeDesc(a.time, b.time));
  assert.deepEqual(ordered.map((x) => x.id), ["new-compact", "mid-iso", "old-compact"]);

  const panelHtml = renderToStaticMarkup(
    React.createElement(BattleIntelligencePanel, {
      battles: [
        {
          id: "b-old",
          time: "20261221T080000.000Z",
          mode: "Ladder",
          outcome: "loss",
          team: [{ tag: "#YOU", name: "You", crowns: 0, cards: hogDeck }],
          opponent: [{ tag: "#O1", name: "OldOpp", crowns: 1, cards: baitDeck }],
        },
        {
          id: "b-new",
          time: "2026-12-22T12:00:00Z",
          mode: "Ladder",
          outcome: "win",
          team: [{ tag: "#YOU", name: "You", crowns: 2, cards: hogDeck }],
          opponent: [{ tag: "#O2", name: "NewOpp", crowns: 1, cards: baitDeck }],
        },
      ],
      playerTag: "#YOU",
    }),
  );
  // First form pill corresponds to newest battle (win vs NewOpp) despite ISO vs compact timestamp format.
  assert.match(panelHtml, /title="WIN vs NewOpp"/);
});
