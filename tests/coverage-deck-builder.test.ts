import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { demo } from "../src/lib/demo";
import { key, legal } from "../src/lib/engine";
import { rolesFor, type Card } from "../src/lib/model";
import type { MechanicsCatalog } from "../src/lib/mechanics";
import { assessStrategy } from "../src/lib/deckStrategy";
import {
  buildCoverageDecks,
  buildCoverageDecksAsync,
  COVERAGE_FACTORS,
} from "../src/lib/coverageDeckBuilder";
import { CoverageDeckBuilderPanel } from "../src/components/CoverageDeckBuilderPanel";

function ownCard(id: number, name: string, level: number, elixir: number, overrides: Partial<Card> = {}): Card {
  return {
    id,
    name,
    rarity: "Common",
    level,
    elixir,
    owned: true,
    tower: false,
    evo: false,
    hero: false,
    active: "base",
    roles: rolesFor(name),
    ...overrides,
  };
}

test("buildCoverageDecks eliminates weak factor bottlenecks and returns legal 8-card owned decks", () => {
  const sample = demo();
  const res = buildCoverageDecks(sample.cards, {
    cap: sample.cap,
    maxElixir: 4.4,
    currentDeck: sample.deck,
  });

  assert.equal(res.issues.length, 0);
  assert.ok(res.candidates.length >= 1 && res.candidates.length <= 5);

  const seen = new Set<string>();
  for (const cand of res.candidates) {
    assert.equal(cand.cards.length, 8);
    assert.ok(legal(cand.cards));
    assert.ok(cand.cards.every((c) => c.owned && !c.tower));
    assert.equal(cand.scenarios.length, COVERAGE_FACTORS.length);
    for (const factor of COVERAGE_FACTORS) {
      assert.ok(cand.scenarios.some((s) => s.id === factor.id));
    }
    seen.add(key(cand.cards));
  }
  assert.equal(seen.size, res.candidates.length);
  assert.equal(res.candidates[0].weakCount, 0, "Top coverage deck from demo collection should have 0 WEAK factors");
  assert.ok(res.candidates[0].strongCount >= 5);
});

test("buildCoverageDecks prefers Tank killer + Building to fix Giant tanks weakness over a weak collection baseline", () => {
  const pool: Card[] = [
    ownCard(1, "Battle Ram", 14, 4),
    ownCard(2, "Archers", 14, 3, { evo: true }),
    ownCard(3, "Wizard", 14, 5),
    ownCard(4, "Barbarians", 14, 5), // weak alone vs big tank pushes
    ownCard(5, "Inferno Tower", 14, 5),
    ownCard(6, "Mini P.E.K.K.A", 14, 4),
    ownCard(7, "Fireball", 14, 4),
    ownCard(8, "The Log", 14, 2),
    ownCard(9, "Ice Spirit", 14, 1),
    ownCard(10, "Musketeer", 14, 4),
    ownCard(11, "Skeletons", 14, 1),
    ownCard(12, "Zap", 14, 2),
  ];

  const built = buildCoverageDecks(pool, {
    cap: 16,
    maxElixir: 4.2,
    factorWeights: { air: 2, tanks: 3, swarms: 2, ground: 2, pressure: 2, rotation: 2 },
  });

  assert.equal(built.issues.length, 0);
  assert.ok(built.candidates.length >= 1);
  const top = built.candidates[0];
  const tankScenario = top.scenarios.find((s) => s.id === "tanks");
  assert.ok(tankScenario && tankScenario.score >= 72, `Expected tanks score >= 72, got ${tankScenario?.score}`);
  assert.equal(top.weakCount, 0);
});

test("CoverageDeckBuilderPanel renders all 6 factors, weight toggles, and factor breakdown cards", () => {
  const sample = demo();
  const html = renderToStaticMarkup(
    React.createElement(CoverageDeckBuilderPanel, {
      ownedCards: sample.cards,
      currentDeck: sample.deck,
      playerCap: sample.cap,
      playerTag: sample.tag,
      mechanics: null,
      battles: sample.battles,
      onUseDeck: () => {},
    }),
  );

  assert.match(html, /6-Factor Coverage Deck Builder/);
  assert.match(html, /Heavy air attackers/);
  assert.match(html, /Giant tanks \/ big pushes/);
  assert.match(html, /Swarms \/ bait/);
  assert.match(html, /Ground attackers &amp; lane defense/);
  assert.match(html, /Win condition &amp; push support/);
  assert.match(html, /Elixir \/ four-card rotation/);
  assert.match(html, /Max average elixir/);
  assert.match(html, /Max 4-card cycle/);
  assert.match(html, /Generate best 6-factor deck/);
  assert.match(html, /Ready to scan your collection/);
  assert.doesNotMatch(html, /<select[\s>]/);
});

test("buildCoverageDecksAsync runs 4 optimization stages and enforces maxElixir and maxCycle", async () => {
  const sample = demo();
  const seenStages = new Set<number>();

  const result = await buildCoverageDecksAsync(sample.cards, {
    cap: sample.cap,
    maxElixir: 3.8,
    maxCycle: 10,
    minLevel: 1,
    currentDeck: sample.deck,
    battles: sample.battles,
    onProgress: (progress) => {
      seenStages.add(progress.stage);
    },
  });

  assert.ok(seenStages.has(1), "expected stage 1 progress");
  assert.ok(seenStages.has(2), "expected stage 2 progress");
  assert.ok(seenStages.has(3), "expected stage 3 progress");
  assert.ok(seenStages.has(4), "expected stage 4 progress");
  assert.ok(result.candidates.length >= 1, "expected at least one candidate deck");
  assert.ok(result.evaluatedCount > 0, "expected evaluatedCount > 0");

  const top = result.candidates[0]!;
  assert.equal(top.cards.length, 8);
  assert.equal(legal(top.cards), true);
  assert.ok(
    top.avgElixir !== null && top.avgElixir <= 3.8,
    `expected avgElixir <= 3.8, got ${top.avgElixir}`,
  );
  assert.ok(
    top.fourCardCycle !== null && top.fourCardCycle <= 10,
    `expected fourCardCycle <= 10, got ${top.fourCardCycle}`,
  );
  assert.equal(top.weakCount, 0, "expected 0 weak factors for optimized collection");
  assert.equal(top.scenarios.length, 6);
  assert.ok(Array.isArray(top.resilienceTags));
});

test("assessStrategy never treats Golem (even with targetsAir death damage) as air attacker or fragile reset tanks as 100/100", () => {
  const golem = ownCard(26000009, "Golem", 11, 8, { rarity: "Epic" });
  const cursedDeck: Card[] = [
    golem,
    ownCard(27000003, "Inferno Tower", 11, 5, { rarity: "Rare" }),
    ownCard(26000064, "Firecracker", 11, 3),
    ownCard(26000012, "Skeleton Army", 11, 3, { rarity: "Epic" }),
    ownCard(26000010, "Skeletons", 11, 1),
    ownCard(26000030, "Ice Spirit", 11, 1),
    ownCard(28000011, "The Log", 11, 2, { rarity: "Legendary" }),
    ownCard(28000008, "Zap", 11, 2),
  ];

  // Simulate mechanics catalog reporting targetsAir: true on Golem (death damage)
  const mechanicsWithDeathAir: MechanicsCatalog = {
    source: "test",
    fetchedAt: new Date().toISOString(),
    warnings: [],
    cards: [
      {
        id: golem.id,
        name: "Golem",
        kind: "Troop",
        hpByLevel: null,
        damageByLevel: null,
        hitSpeedSeconds: 2.5,
        rangeTiles: 0.75,
        moveSpeedRaw: 45,
        targetsAir: true,
        targetsGround: true,
        buildingsOnly: true,
        areaRadiusTiles: null,
        unitCount: 1,
        deploySeconds: 3,
        firstHitSeconds: 1,
        specialAbility: true,
        provenance: "royaleapi-community",
      },
    ],
  };

  const report = assessStrategy(cursedDeck, mechanicsWithDeathAir);
  const air = report.scenarios.find((s) => s.id === "air")!;
  const tanks = report.scenarios.find((s) => s.id === "tanks")!;
  const pressure = report.scenarios.find((s) => s.id === "pressure")!;

  assert.equal(air.defenders.includes("Golem"), false, "Golem must never appear as an air defender");
  assert.ok(air.score < 72, `Single Firecracker + Inferno Tower must not hit 100/100 air (got ${air.score})`);
  assert.ok(tanks.score < 72, `Reset/spell-vulnerable Inferno Tower + Skarmy alone must not be STRONG 100/100 (got ${tanks.score})`);
  assert.ok(pressure.score < 72, `Golem + Inferno Tower + cycle fillers lacks beatdown support (got ${pressure.score})`);
});

test("buildCoverageDecksAsync uses active boosted card levels when filtering minLevel", async () => {
  const futureExpiresAt = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const pool: Card[] = [
    ownCard(1, "Hog Rider", 13, 4),
    ownCard(2, "Musketeer", 13, 4),
    ownCard(3, "Valkyrie", 13, 4),
    ownCard(4, "Cannon", 13, 3),
    ownCard(5, "Fireball", 13, 4),
    ownCard(6, "The Log", 13, 2),
    ownCard(7, "Skeletons", 13, 1),
    ownCard(8, "Ice Spirit", 8, 1, {
      boost: { level: 14, expiresAt: futureExpiresAt, source: "manual" },
    }),
    ownCard(9, "Mini P.E.K.K.A", 13, 4),
    ownCard(10, "Archers", 13, 3),
  ];

  const built = await buildCoverageDecksAsync(pool, {
    cap: 16,
    minLevel: 12,
    maxElixir: 3.6,
    includeIds: [8],
  });

  assert.equal(built.issues.length, 0);
  assert.ok(built.candidates.length >= 1);
  const iceSpiritInDeck = built.candidates[0]!.cards.find((c) => c.id === 8);
  assert.equal(iceSpiritInDeck?.level, 14, "Boosted Ice Spirit should carry its active Lv 14 inside built deck");
});
