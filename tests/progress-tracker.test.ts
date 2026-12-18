import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { demo } from "../src/lib/demo";
import { emptyHistory, withSnapshot } from "../src/lib/localHistory";
import { analyzePlayerProgress } from "../src/lib/progressTracker";
import { PlayerProgressPanel } from "../src/components/PlayerProgressPanel";
import type { Battle, Snapshot } from "../src/lib/model";

function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  const base = demo();
  return {
    ...base,
    mode: "live",
    tag: "#TEST123",
    trophies: 6200,
    bestTrophies: 6400,
    fetchedAt: "2026-12-18T10:00:00.000Z",
    raw: {
      wins: 1200,
      losses: 950,
      threeCrownWins: 410,
      currentPathOfLegendSeasonResult: { leagueNumber: 8, trophies: 1850, rank: 4200 },
      bestPathOfLegendSeasonResult: { leagueNumber: 10, trophies: 2100, rank: 950 },
    },
    ...overrides,
  };
}

function makeBattle(id: string, time: string, outcome: "win" | "loss", trophyChange?: number): Battle {
  return {
    id,
    time,
    mode: "Ladder",
    outcome,
    trophyChange: trophyChange ?? null,
    team: [{ tag: "#TEST123", name: "Test", crowns: null, cards: [] }],
    opponent: [{ tag: "#OPP", name: "Opp", crowns: null, cards: [] }],
  };
}

test("analyzePlayerProgress computes deltas across snapshots, collection tiers, ranked, and win-rate history", () => {
  const snap1 = makeSnapshot({
    fetchedAt: "2026-12-10T10:00:00.000Z",
    trophies: 5900,
    raw: {
      currentPathOfLegendSeasonResult: { leagueNumber: 7, trophies: 1600, rank: null },
    },
  });
  snap1.cards = snap1.cards.slice(0, 6);

  const snap2 = makeSnapshot({
    fetchedAt: "2026-12-18T10:00:00.000Z",
    trophies: 6200,
  });

  let history = withSnapshot(emptyHistory(), snap1);
  history = withSnapshot(history, snap2);

  const battles: Battle[] = [
    makeBattle("b1", "20261218T010000.000Z", "win", 30),
    makeBattle("b2", "20261218T020000.000Z", "loss", -28),
    makeBattle("b3", "20261218T030000.000Z", "win", 31),
  ];

  const report = analyzePlayerProgress(snap2, history, battles);
  assert.equal(report.snapshotCount, 2);
  assert.equal(report.trophyDelta, 300);
  assert.equal(report.ranked.currentLeague, 8);
  assert.equal(report.ranked.currentRating, 1850);
  assert.equal(report.ranked.currentRank, 4200);
  assert.equal(report.rankedDelta, 250);
  assert.ok((report.collection.ownedDelta ?? 0) > 0);
  assert.equal(report.recentTrophyNet, 33);
  assert.equal(report.recentTrophySample, 3);
  assert.equal(report.lifetime.wins, 1200);
  assert.equal(report.winRateHistory.length, 1);
  assert.equal(report.winRateHistory[0].wins, 2);
});

test("PlayerProgressPanel renders cleanly when ranked and multi-snapshot history are absent", () => {
  const snap = makeSnapshot({ raw: {} });
  const html = renderToStaticMarkup(
    React.createElement(PlayerProgressPanel, {
      player: snap,
      history: emptyHistory(),
      battles: [],
    }),
  );
  assert.match(html, /Player Progress Tracker/);
  assert.match(html, /Unranked/);
  assert.match(html, /n = 0/);
});
