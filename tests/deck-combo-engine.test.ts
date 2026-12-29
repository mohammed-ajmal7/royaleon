import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rolesFor, type Card, type Snapshot } from "../src/lib/model";
import { defaults } from "../src/lib/engine";
import {
  evaluateDeckCombos,
  incrementalComboGain,
  pairComboWeight,
  topComboPartnersFor,
} from "../src/lib/deckComboEngine";
import { generateSelfMadeDecks, getExactSlotReplacements } from "../src/lib/selfMadeDeckLab";
import { buildAroundFavouriteCard } from "../src/lib/favouriteDeckBuilder";
import { recommendFromTop100 } from "../src/lib/liveDeckLab";
import { DeckLaboratory } from "../src/components/DeckLaboratory";
import { DeckCombosStrip } from "../src/components/DeckCombosStrip";
import type { LiveMeta } from "../src/lib/liveMeta";

function makeCard(
  id: number,
  name: string,
  elixir: number,
  level = 14,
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

test("deckComboEngine detects named Clash Royale teamwork combos and flags conflicts", () => {
  const golem = makeCard(1, "Golem", 8, 14, "Epic");
  const nightWitch = makeCard(2, "Night Witch", 4, 14, "Legendary");
  const babyDragon = makeCard(3, "Baby Dragon", 4, 14, "Epic");
  const tornado = makeCard(4, "Tornado", 3, 14, "Epic");
  const lumberjack = makeCard(5, "Lumberjack", 4, 14, "Legendary");
  const lightning = makeCard(6, "Lightning", 6, 14, "Epic");
  const barbBarrel = makeCard(7, "Barbarian Barrel", 2, 14, "Epic");
  const bomber = makeCard(8, "Bomber", 2, 14, "Common");

  assert.ok(pairComboWeight(golem, nightWitch) >= 9);
  assert.ok(topComboPartnersFor("Golem").includes("Night Witch"));
  assert.ok(incrementalComboGain(tornado, [golem, babyDragon, lightning]) > 5);

  const highCombo = evaluateDeckCombos([
    golem,
    nightWitch,
    babyDragon,
    tornado,
    lumberjack,
    lightning,
    barbBarrel,
    bomber,
  ]);
  assert.ok(highCombo.comboScore >= 75, `expected high comboScore, got ${highCombo.comboScore}`);
  assert.ok(highCombo.strongPairCount >= 5);
  assert.ok(highCombo.combos.some((c) => c.title.includes("Golem + Night Witch")));
  assert.equal(highCombo.conflicts.length, 0);

  // Conflicting deck: X-Bow + Golem + Rocket + Lightning
  const xbow = makeCard(9, "X-Bow", 6, 14, "Epic");
  const rocket = makeCard(10, "Rocket", 6, 14, "Rare");
  const conflicted = evaluateDeckCombos([
    golem,
    xbow,
    rocket,
    lightning,
    makeCard(11, "Skeletons", 1, 14, "Common"),
    makeCard(12, "Ice Spirit", 1, 14, "Common"),
    makeCard(13, "Cannon", 3, 14, "Common"),
    makeCard(14, "Tombstone", 3, 14, "Rare"),
  ]);
  assert.ok(conflicted.comboScore < highCombo.comboScore - 20);
  assert.ok(conflicted.conflicts.length >= 2);
});

test("Collection Builder and getExactSlotReplacements integrate combo teamwork", () => {
  const collection: Card[] = [
    makeCard(26000021, "Hog Rider", 4, 15, "Rare"),
    makeCard(28000014, "Earthquake", 3, 15, "Rare"),
    makeCard(28000011, "The Log", 2, 15, "Legendary"),
    makeCard(26000064, "Firecracker", 3, 15, "Common", { evo: true }),
    makeCard(26000038, "Ice Golem", 2, 15, "Rare"),
    makeCard(26000011, "Valkyrie", 4, 14, "Rare"),
    makeCard(26000014, "Musketeer", 4, 14, "Rare"),
    makeCard(26000015, "Baby Dragon", 4, 14, "Epic"),
    makeCard(27000006, "Tesla", 4, 15, "Common"),
    makeCard(27000000, "Cannon", 3, 15, "Common"),
    makeCard(26000018, "Mini P.E.K.K.A", 4, 14, "Rare"),
    makeCard(26000017, "Wizard", 5, 14, "Rare"),
    makeCard(28000000, "Fireball", 4, 14, "Rare"),
    makeCard(28000008, "Zap", 2, 14, "Common"),
    makeCard(26000000, "Knight", 3, 14, "Common"),
    makeCard(26000001, "Archers", 3, 14, "Common"),
  ];

  const result = generateSelfMadeDecks(
    collection,
    { ...defaults, cap: 15, maxElixir: 4.5, minLevel: 1 },
    null,
    "balanced",
    [],
  );
  assert.ok(result.candidates.length >= 1);
  const top = result.candidates[0];
  assert.ok(top.combos.comboScore > 40);
  assert.ok(top.combos.combos.length >= 1);

  const target = top.cards[0];
  const reps = getExactSlotReplacements(
    top,
    target.id,
    collection,
    { ...defaults, cap: 15, maxElixir: 4.5, minLevel: 1 },
    null,
    "balanced",
    [],
    5,
  );
  assert.ok(reps.length <= 5);
  assert.ok(reps.every((r) => Array.isArray(r.comboPartners)));
});

test("Favourite Card Builder produces combo-backed decks around any locked card", () => {
  const collection: Card[] = [
    makeCard(26000024, "Royal Giant", 6, 15, "Common"),
    makeCard(26000061, "Fisherman", 3, 15, "Legendary"),
    makeCard(26000044, "Hunter", 4, 14, "Epic"),
    makeCard(26000083, "Mother Witch", 4, 14, "Legendary"),
    makeCard(26000084, "Electro Spirit", 1, 15, "Common"),
    makeCard(28000007, "Lightning", 6, 14, "Epic"),
    makeCard(28000015, "Barbarian Barrel", 2, 15, "Epic"),
    makeCard(26000000, "Knight", 3, 14, "Common"),
    makeCard(26000014, "Musketeer", 4, 14, "Rare"),
    makeCard(28000000, "Fireball", 4, 14, "Rare"),
    makeCard(28000008, "Zap", 2, 14, "Common"),
  ];

  const built = buildAroundFavouriteCard(collection, 26000024, {
    strategy: "balanced",
    cap: 15,
  });
  assert.ok(built.recommendations.length >= 1);
  const top = built.recommendations[0];
  assert.ok(top.combos.comboScore >= 60);
  assert.ok(top.combos.combos.some((c) => c.cards.includes("Royal Giant")));
});

test("Global Deck Finder evaluates combo cohesion on returned candidates", async () => {
  const sourceDeckCards: Card[] = [
    makeCard(26000021, "Hog Rider", 4, 15, "Rare"),
    makeCard(28000014, "Earthquake", 3, 15, "Rare"),
    makeCard(28000011, "The Log", 2, 15, "Legendary"),
    makeCard(26000064, "Firecracker", 3, 15, "Common"),
    makeCard(26000000, "Knight", 3, 15, "Common"),
    makeCard(27000000, "Cannon", 3, 15, "Common"),
    makeCard(26000010, "Skeletons", 1, 15, "Common"),
    makeCard(26000030, "Ice Spirit", 1, 15, "Common"),
  ];
  const extraCard = makeCard(26000014, "Musketeer", 4, 14, "Rare");
  const collection = [...sourceDeckCards, extraCard];

  const now = new Date().toISOString();
  const meta: LiveMeta = {
    id: "scan-combo-1",
    startedAt: now,
    leaderboardAt: now,
    completedAt: now,
    source: "test",
    requestedCount: 100,
    leaderboardCount: 100,
    sampleSize: 1,
    unavailable: [],
    leaderboardWarning: null,
    changedRanks: null,
    roleVersion: "test",
    players: [
      {
        rank: 1,
        name: "Pro",
        tag: "#PRO1",
        rating: 2500,
        battleTime: now,
        fetchedAt: now,
        cards: sourceDeckCards,
        towerNames: ["Princess Tower"],
      },
    ],
    usage: sourceDeckCards.map((c) => ({
      id: c.id,
      name: c.name,
      count: 1,
      roles: c.roles,
      forms: { base: 1 },
    })),
    roleUsage: [],
    warnings: [],
  };

  const candidates = await recommendFromTop100(
    collection,
    { ...defaults, cap: 15, maxElixir: 5, minLevel: 1 },
    meta,
    null,
    { focus: "balanced" },
  );
  assert.ok(candidates.length >= 1);
  assert.ok(candidates[0].combos.comboScore >= 60);
  assert.ok(candidates[0].combos.combos.length >= 1);
});

test("DeckLaboratory renders strictly the 3 requested builders and DeckCombosStrip renders combos", () => {
  const deck = [
    makeCard(26000021, "Hog Rider", 4, 15, "Rare"),
    makeCard(28000014, "Earthquake", 3, 15, "Rare"),
    makeCard(28000011, "The Log", 2, 15, "Legendary"),
    makeCard(26000064, "Firecracker", 3, 15, "Common"),
    makeCard(26000000, "Knight", 3, 15, "Common"),
    makeCard(27000000, "Cannon", 3, 15, "Common"),
    makeCard(26000010, "Skeletons", 1, 15, "Common"),
    makeCard(26000030, "Ice Spirit", 1, 15, "Common"),
  ];
  const player: Snapshot = {
    mode: "live",
    stale: false,
    tag: "#TEST",
    name: "Tester",
    fetchedAt: new Date().toISOString(),
    trophies: 7000,
    bestTrophies: 7200,
    kingLevel: 14,
    arena: "Arena 19",
    clan: "No clan",
    cards: deck,
    catalog: deck,
    deck,
    towers: [],
    battles: [],
    chests: [],
    raw: null,
    warnings: [],
    cap: 15,
  };

  const html = renderToStaticMarkup(
    React.createElement(DeckLaboratory, {
      player,
      deck,
      onChoose: () => {},
      mechanics: null,
      battles: [],
    }),
  );

  assert.match(html, /Global Deck Finder/);
  assert.match(html, /Favourite Card/);
  assert.match(html, /Collection Builder/);
  assert.match(html, /Excellent Deck/);
  assert.doesNotMatch(html, /6-Factor Builder/);
  assert.doesNotMatch(html, /Event Builder/);

  const stripHtml = renderToStaticMarkup(
    React.createElement(DeckCombosStrip, { summary: evaluateDeckCombos(deck) }),
  );
  assert.match(stripHtml, /Teamwork &amp; Combos/);
  assert.match(stripHtml, /Hog Rider \+ Earthquake/);
});

test("deckComboEngine detects PEKKA Bridge Spam and Rune Giant combos", () => {
  assert.ok(pairComboWeight(makeCard(1, "P.E.K.K.A", 7, 14, "Epic"), makeCard(2, "Electro Wizard", 4, 14, "Legendary")) >= 9);
  assert.ok(pairComboWeight(makeCard(3, "Rune Giant", 4, 14, "Epic"), makeCard(4, "Dart Goblin", 3, 14, "Rare")) >= 9);
  const summary = evaluateDeckCombos([
    makeCard(1, "P.E.K.K.A", 7, 14, "Epic"),
    makeCard(2, "Battle Ram", 4, 14, "Rare"),
    makeCard(3, "Bandit", 3, 14, "Legendary"),
    makeCard(4, "Royal Ghost", 3, 14, "Legendary"),
    makeCard(5, "Electro Wizard", 4, 14, "Legendary"),
    makeCard(6, "Magic Archer", 4, 14, "Legendary"),
    makeCard(7, "Poison", 4, 14, "Epic"),
    makeCard(8, "Zap", 2, 14, "Common"),
  ]);
  assert.ok(summary.comboScore >= 80);
  assert.ok(summary.strongPairCount >= 6);
  assert.equal(summary.conflicts.length, 0);
});

test("Collection Builder unlocks Tornado, Freeze, Spirits, and Support combo partners natively", () => {
  const beatdownPool: Card[] = [
    makeCard(26000009, "Golem", 8, 15, "Epic"),
    makeCard(26000048, "Night Witch", 4, 15, "Legendary"),
    makeCard(26000015, "Baby Dragon", 4, 15, "Epic"),
    makeCard(26000045, "Executioner", 5, 15, "Epic"),
    makeCard(26000035, "Lumberjack", 4, 15, "Legendary"),
    makeCard(26000000, "Knight", 3, 14, "Common"),
    makeCard(26000039, "Mega Minion", 3, 14, "Rare"),
    makeCard(28000012, "Tornado", 3, 15, "Epic"),
    makeCard(28000015, "Barbarian Barrel", 2, 15, "Epic"),
    makeCard(26000084, "Electro Spirit", 1, 15, "Common"),
  ];
  const res = generateSelfMadeDecks(
    beatdownPool,
    { ...defaults, cap: 15, maxElixir: 5, minLevel: 1 },
    null,
    "heavy-push",
    [],
  );
  assert.ok(res.candidates.length >= 1);
  assert.ok(res.candidates[0].cards.some((c) => c.name === "Tornado"));
  assert.ok(res.candidates[0].cards.some((c) => c.name === "Night Witch"));
  assert.ok(res.candidates[0].combos.comboScore >= 75);
});
