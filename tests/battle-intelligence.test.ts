import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import { analyzeBattleIntelligence } from "../src/lib/battleIntelligence";
import { BattleIntelligencePanel } from "../src/components/BattleIntelligencePanel";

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
    }),
  );
  assert.match(populatedHtml, /100\.0%/);
  assert.match(populatedHtml, /1W streak/);
  assert.match(populatedHtml, /Hog Rider deck/);
});
