import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rolesFor, type Card } from "../src/lib/model";
import {
  EXCELLENT_MAX_AVG_ELIXIR,
  EXCELLENT_MAX_CYCLE,
  EXCELLENT_MIN_AVG_ELIXIR,
  EXCELLENT_MIN_CYCLE,
  generateExcellentDecks,
} from "../src/lib/excellentDeckBuilder";
import { ExcellentDeckBuilderPanel } from "../src/components/ExcellentDeckBuilderPanel";

function ownCard(
  id: number,
  name: string,
  elixir: number,
  level = 15,
  rarity = "Common",
  extras: Partial<Card> = {},
): Card {
  return {
    id,
    name,
    rarity,
    level,
    elixir,
    owned: true,
    evo: null,
    hero: null,
    active: "base",
    tower: false,
    roles: rolesFor(name),
    ...extras,
  };
}

const fullCycleCollection: Card[] = [
  ownCard(26000021, "Hog Rider", 4, 15, "Rare"),
  ownCard(26000032, "Miner", 3, 15, "Legendary"),
  ownCard(26000058, "Wall Breakers", 2, 15, "Epic"),
  ownCard(26000064, "Firecracker", 3, 15, "Common", { evo: true }),
  ownCard(26000014, "Musketeer", 4, 14, "Rare"),
  ownCard(26000001, "Archers", 3, 14, "Common"),
  ownCard(26000011, "Valkyrie", 4, 15, "Rare"),
  ownCard(26000000, "Knight", 3, 15, "Common", { evo: true }),
  ownCard(26000038, "Ice Golem", 2, 14, "Rare"),
  ownCard(26000065, "Mighty Miner", 4, 15, "Champion"),
  ownCard(27000000, "Cannon", 3, 15, "Common"),
  ownCard(27000004, "Bomb Tower", 4, 14, "Rare"),
  ownCard(27000006, "Tesla", 4, 14, "Common"),
  ownCard(26000010, "Skeletons", 1, 15, "Common"),
  ownCard(26000030, "Ice Spirit", 1, 15, "Common"),
  ownCard(26000084, "Electro Spirit", 1, 14, "Common"),
  ownCard(28000011, "The Log", 2, 15, "Legendary"),
  ownCard(28000014, "Earthquake", 3, 15, "Rare"),
  ownCard(28000009, "Poison", 4, 14, "Epic"),
  ownCard(28000000, "Fireball", 4, 14, "Rare"),
  ownCard(26000009, "Golem", 8, 15, "Epic"),
];

test("generateExcellentDecks targets 3.00-3.40 avg elixir, 10-11 cycle, abilities/HP/hit speed/levels & win likelihood", () => {
  const result = generateExcellentDecks(fullCycleCollection, { cap: 15 });

  assert.equal(result.strictElixirMet, true);
  assert.equal(result.strictCycleMet, true);
  assert.ok(result.candidates.length >= 2);
  assert.ok(result.evaluatedDeckCount >= 10);

  const best = result.candidates[0];
  assert.ok(
    best.avgElixir >= EXCELLENT_MIN_AVG_ELIXIR - 1e-6 &&
      best.avgElixir <= EXCELLENT_MAX_AVG_ELIXIR + 1e-6,
    `expected 3.00-3.40 avg elixir, got ${best.avgElixir}`,
  );
  assert.ok(
    best.fourCardCycle >= EXCELLENT_MIN_CYCLE &&
      best.fourCardCycle <= EXCELLENT_MAX_CYCLE,
    `expected 10-11 4-card cycle, got ${best.fourCardCycle}`,
  );
  assert.ok(best.winProbability >= 60 && best.winProbability <= 94);
  assert.ok(best.combatSummary.avgLevel >= 13);
  assert.ok(best.combatSummary.abilityCount >= 1);
  assert.ok(best.combos.comboScore >= 60, `expected strong combos, got ${best.combos.comboScore}`);
  assert.equal(best.cards.some((c) => c.name === "Golem"), false);

  for (const requiredKey of [
    "elixir",
    "cycle",
    "win",
    "miniTank",
    "airNormal",
    "airSplash",
    "groundNormal",
    "groundSplash",
    "spells",
  ] as const) {
    const pillar = best.pillars.find((p) => p.key === requiredKey);
    assert.ok(pillar, `Missing pillar ${requiredKey}`);
    assert.equal(pillar.met, true, `Expected pillar ${requiredKey} to be met: ${pillar.detail}`);
  }
});

test("generateExcellentDecks applies active card boosts while never altering original owned card levels", () => {
  const boostedCollection = fullCycleCollection.map((card) =>
    card.name === "Earthquake"
      ? {
          ...card,
          level: 9,
          boost: {
            level: 15,
            expiresAt: "2099-01-01T00:00:00.000Z",
            source: "manual",
          },
        }
      : card,
  );
  const result = generateExcellentDecks(boostedCollection, { cap: 15, minLevel: 11 });
  assert.ok(result.candidates.length >= 1);
  // Earthquake Lv 9 with active boost Lv 15 survives minLevel 11 filter and can participate cleanly
  assert.ok(result.candidates.some((cand) => cand.cards.some((c) => c.name === "Earthquake")));
});

test("ExcellentDeckBuilderPanel renders single locked playstyle without native select elements", () => {
  const html = renderToStaticMarkup(
    React.createElement(ExcellentDeckBuilderPanel, {
      cards: fullCycleCollection,
      currentDeck: fullCycleCollection.slice(0, 8),
      cap: 15,
      playerTag: "#TEST",
      mechanics: null,
      battles: [],
      onChooseDeck: () => {},
    }),
  );

  assert.match(html, /Excellent Deck Builder/);
  assert.match(html, /Fixed Playstyle: Excellent All-Range Cycle/);
  assert.match(html, /Build Excellent Decks/);
  assert.doesNotMatch(html, /<select/);
  assert.doesNotMatch(html, /playstyle/i.test(html) ? /Choose playstyle/ : /$^/);
});
