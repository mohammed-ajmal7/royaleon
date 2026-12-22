import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import { compareSavedDecks, detectBattleDecks, upsertSavedDeck } from "../src/lib/deckComparison";
import { SavedDeckComparisonPanel } from "../src/components/SavedDeckComparisonPanel";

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

const hogDeck: Card[] = [
  makeCard(1, "Hog Rider", ["Win condition"], 4),
  makeCard(2, "Musketeer", ["Air defense"], 4),
  makeCard(3, "Cannon", ["Building"], 3),
  makeCard(4, "Fireball", ["Spell", "Heavy spell"], 4),
  makeCard(5, "The Log", ["Spell", "Small spell"], 2),
  makeCard(6, "Skeletons", ["Cycle"], 1),
  makeCard(7, "Ice Spirit", ["Cycle"], 1),
  makeCard(8, "Knight", ["Mini tank", "Tank killer"], 3),
];

const giantDeck: Card[] = [
  makeCard(11, "Giant", ["Win condition"], 5),
  makeCard(12, "Witch", ["Swarm control"], 5),
  makeCard(13, "Mini P.E.K.K.A", ["Tank killer"], 4),
  makeCard(14, "Arrows", ["Spell", "Small spell"], 3),
  makeCard(15, "Fireball", ["Spell", "Heavy spell"], 4),
  makeCard(16, "Musketeer", ["Air defense"], 4),
  makeCard(17, "Zap", ["Spell", "Small spell"], 2),
  makeCard(18, "Goblins", ["Cycle"], 2),
];

const enemyLavaloon: Card[] = [
  makeCard(101, "Balloon", ["Win condition"], 5),
  makeCard(102, "Lava Hound", ["Win condition"], 7),
];

function battleWith(id: string, outcome: "win" | "loss", ownCards: Card[], ownCrowns: number, oppCrowns: number): Battle {
  return {
    id,
    time: "20261218T000000.000Z",
    mode: "Ladder",
    outcome,
    team: [{ tag: "#YOU", name: "You", crowns: ownCrowns, cards: ownCards }],
    opponent: [{ tag: "#OPP", name: "Opp", crowns: oppCrowns, cards: enemyLavaloon }],
  };
}

test("compareSavedDecks evaluates win rates, crowns, modes and weaknesses side-by-side", () => {
  let saved = upsertSavedDeck([], hogDeck, "Hog 2.6");
  saved = upsertSavedDeck(saved, giantDeck, "Giant Push");

  const catalog = Array.from(new Map([...hogDeck, ...giantDeck].map((c) => [c.id, c])).values());
  const battles: Battle[] = [
    battleWith("b1", "win", hogDeck, 2, 1),
    battleWith("b2", "win", hogDeck, 1, 0),
    battleWith("b3", "loss", giantDeck, 0, 3),
  ];

  const detected = detectBattleDecks(battles, "#YOU");
  assert.equal(detected.length, 2);

  const comparison = compareSavedDecks(saved, battles, catalog, 16, null, "#YOU");
  assert.equal(comparison.length, 2);
  assert.equal(comparison[0].record.name, "Hog 2.6");
  assert.equal(comparison[0].winRate, 100);
  assert.equal(comparison[0].avgCrownsFor, 1.5);
  assert.equal(comparison[1].record.name, "Giant Push");
  assert.equal(comparison[1].winRate, 0);
  assert.ok(comparison[1].weaknesses.some((w) => w.includes("Balloon")));
  assert.ok(comparison[1].winTips.some((tip) => tip.includes("Balloon")));
});

test("SavedDeckComparisonPanel renders comparison rows and cards", () => {
  const saved = upsertSavedDeck([], hogDeck, "Hog 2.6");
  const html = renderToStaticMarkup(
    React.createElement(SavedDeckComparisonPanel, {
      playerTag: "#YOU",
      currentDeck: hogDeck,
      catalog: hogDeck,
      cap: 16,
      mechanics: null,
      battles: [battleWith("b1", "win", hogDeck, 3, 0)],
      onUseDeck: () => {},
      initialSaved: saved,
    }),
  );
  assert.match(html, /Personal Deck Comparison/);
  assert.match(html, /Hog 2\.6/);
  assert.match(html, /100\.0%/);
  assert.match(html, /Weaknesses &amp; risks/);
  assert.match(html, /How to win next time/);
});
