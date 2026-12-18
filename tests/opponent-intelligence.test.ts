import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import { analyzeOpponentMatchups, classifyDeckArchetype } from "../src/lib/opponentIntelligence";
import { MatchupPanel } from "../src/components/MatchupPanel";

function makeCard(id: number, name: string, roles: string[] = ["Support"], elixir = 3): Card {
  return {
    id,
    name,
    rarity: "Common",
    level: 14,
    elixir,
    owned: true,
    tower: false,
    evo: false,
    hero: false,
    active: "base",
    roles,
  };
}

const myGroundHeavyDeck: Card[] = Array.from({ length: 8 }, (_, idx) =>
  makeCard(100 + idx, `Ground${idx}`, ["Mini tank"], 4),
);

const lavaloonEnemy: Card[] = [
  makeCard(201, "Lava Hound", ["Win condition"], 7),
  makeCard(202, "Balloon", ["Win condition"], 5),
  ...Array.from({ length: 6 }, (_, idx) => makeCard(203 + idx, `AirSup${idx}`, ["Support"], 3)),
];

const hogCycleEnemy: Card[] = [
  makeCard(301, "Hog Rider", ["Win condition"], 4),
  makeCard(302, "Ice Spirit", ["Cycle"], 1),
  makeCard(303, "Skeletons", ["Cycle"], 1),
  makeCard(304, "Cannon", ["Building"], 3),
  makeCard(305, "Fireball", ["Spell"], 4),
  makeCard(306, "The Log", ["Spell"], 2),
  makeCard(307, "Musketeer", ["Air defense"], 4),
  makeCard(308, "Knight", ["Mini tank"], 3),
];

function oppBattle(id: string, outcome: "win" | "loss", enemyCards: Card[]): Battle {
  return {
    id,
    time: "20261218T000000.000Z",
    mode: "Ladder",
    outcome,
    team: [{ tag: "#YOU", name: "You", crowns: null, cards: myGroundHeavyDeck }],
    opponent: [{ tag: "#OPP", name: "Opponent", crowns: null, cards: enemyCards }],
  };
}

test("classifyDeckArchetype distinguishes core Clash Royale archetypes", () => {
  assert.equal(classifyDeckArchetype(lavaloonEnemy), "Air Beatdown");
  assert.equal(classifyDeckArchetype(hogCycleEnemy), "Hog Cycle");
});

test("analyzeOpponentMatchups ranks difficult archetypes, problematic cards and defense tips", () => {
  const battles: Battle[] = [
    oppBattle("b1", "loss", lavaloonEnemy),
    oppBattle("b2", "loss", lavaloonEnemy),
    oppBattle("b3", "win", hogCycleEnemy),
  ];

  const report = analyzeOpponentMatchups(battles, myGroundHeavyDeck, 16, null);
  assert.equal(report.analyzedBattles, 3);
  assert.equal(report.difficultMatchups[0].archetype, "Air Beatdown");
  assert.equal(report.difficultMatchups[0].winRate, 0);
  assert.ok(report.problematicCards.some((c) => c.name === "Balloon" && c.lossesAgainst === 2));
  assert.ok(report.recommendations.some((r) => r.id === "air-defense" && r.priority === "high"));
});

test("MatchupPanel renders Opponent Matchup Intelligence cleanly", () => {
  const html = renderToStaticMarkup(
    React.createElement(MatchupPanel, {
      deck: myGroundHeavyDeck,
      catalog: myGroundHeavyDeck,
      cap: 16,
      mechanics: null,
      battles: [oppBattle("b1", "loss", lavaloonEnemy)],
    }),
  );
  assert.match(html, /Opponent Matchup Intelligence/);
  assert.match(html, /Air Beatdown/);
  assert.match(html, /Balloon/);
});
