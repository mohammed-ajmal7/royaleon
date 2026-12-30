import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rolesFor, type Card, type Snapshot } from "../src/lib/model";
import { evaluate } from "../src/lib/engine";
import { assessStrategy } from "../src/lib/deckStrategy";
import { evaluateDeckCombos } from "../src/lib/deckComboEngine";
import type { LiveCandidate } from "../src/lib/liveDeckLab";
import type { LiveMeta } from "../src/lib/liveMeta";
import {
  classifyDeckArchetype,
  computeDeckReadiness,
  computeEvoHeroUnlockImpact,
  findSmartDeckSwaps,
  sortAndFilterGlobalCandidates,
} from "../src/lib/globalFinderEnhancements";
import { GlobalDeckFinderStudio } from "../src/components/GlobalDeckFinderStudio";

function card(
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

const hogDeck: Card[] = [
  card(26000021, "Hog Rider", 4, 15, "Rare"),
  card(28000014, "Earthquake", 3, 15, "Rare"),
  card(28000011, "The Log", 2, 15, "Legendary"),
  card(26000064, "Firecracker", 3, 15, "Common", { evo: true }),
  card(26000000, "Knight", 3, 15, "Common"),
  card(27000000, "Cannon", 3, 15, "Common"),
  card(26000010, "Skeletons", 1, 15, "Common"),
  card(26000030, "Ice Spirit", 1, 15, "Common"),
];

test("classifyDeckArchetype and computeDeckReadiness reflect archetype, boosts, and upgrades accurately", () => {
  assert.equal(classifyDeckArchetype(hogDeck), "cycle");
  assert.equal(
    classifyDeckArchetype([
      card(1, "X-Bow", 6),
      ...hogDeck.slice(1),
    ]),
    "siege",
  );

  const boostedCollection = hogDeck.map((c) =>
    c.name === "Cannon"
      ? {
          ...c,
          level: 10,
          boost: { level: 15, expiresAt: "2099-01-01T00:00:00.000Z", source: "manual" },
        }
      : c,
  );
  const readiness = computeDeckReadiness(hogDeck, boostedCollection, 15);
  assert.equal(readiness.readyNow, true);
  assert.equal(readiness.ownedCount, 8);
  assert.deepEqual(readiness.boostedCardNames, ["Cannon"]);

  const underleveledCollection = hogDeck.map((c, idx) =>
    idx < 2 ? { ...c, level: 11 } : { ...c, level: 15 },
  );
  const gaps = computeDeckReadiness(hogDeck, underleveledCollection, 15);
  assert.equal(gaps.readyNow, false);
  assert.equal(gaps.totalUpgradesNeeded, 8);
});

test("computeEvoHeroUnlockImpact ranks top missing Evolutions and Heroes from Top-Ranked scan", () => {
  const now = new Date().toISOString();
  const meta: LiveMeta = {
    id: "scan-1",
    startedAt: now,
    leaderboardAt: now,
    completedAt: now,
    source: "https://api.clashroyale.com/v1",
    requestedCount: 100,
    leaderboardCount: 100,
    sampleSize: 2,
    unavailable: [],
    leaderboardWarning: null,
    changedRanks: null,
    roleVersion: "test",
    players: [
      {
        rank: 5,
        name: "Pro1",
        tag: "#P1",
        rating: 2600,
        battleTime: now,
        fetchedAt: now,
        cards: [
          card(26000064, "Firecracker", 3, 15, "Common", { active: "evolution" }),
          card(26000065, "Mighty Miner", 4, 15, "Champion", { active: "hero" }),
          ...hogDeck.slice(2),
        ],
        towerNames: ["Princess Tower"],
      },
      {
        rank: 12,
        name: "Pro2",
        tag: "#P2",
        rating: 2550,
        battleTime: now,
        fetchedAt: now,
        cards: [
          card(26000064, "Firecracker", 3, 15, "Common", { active: "evolution" }),
          ...hogDeck.slice(1),
        ],
        towerNames: ["Princess Tower"],
      },
    ],
    usage: [],
    roleUsage: [],
    warnings: [],
  };

  const owned = hogDeck.map((c) => ({ ...c, evo: false, hero: false }));
  const impact = computeEvoHeroUnlockImpact(meta, owned, 5);
  assert.equal(impact[0].cardName, "Firecracker");
  assert.equal(impact[0].form, "evolution");
  assert.equal(impact[0].decksCount, 2);
  assert.equal(impact[0].bestRank, 5);
  assert.equal(impact[1].cardName, "Mighty Miner");
  assert.equal(impact[1].form, "hero");
});

test("findSmartDeckSwaps prioritizes role-matching & high-synergy swaps over alphabetical order", () => {
  const ownedPool: Card[] = [
    ...hogDeck,
    card(26000001, "Archers", 3, 14, "Common"),
    card(28000008, "Zap", 2, 15, "Common"),
    card(28000015, "Barbarian Barrel", 2, 15, "Epic"),
    card(26000038, "Ice Golem", 2, 14, "Rare"),
  ];
  // Replacing The Log (Small spell) should rank Barbarian Barrel / Zap above Archers!
  const swaps = findSmartDeckSwaps(hogDeck, 28000011, ownedPool, null, "", "smart");
  assert.ok(swaps.length >= 3);
  assert.ok(
    swaps[0].card.name === "Barbarian Barrel" || swaps[0].card.name === "Zap",
    `expected small spell top swap, got ${swaps[0].card.name}`,
  );
  assert.equal(swaps[0].exactRoleMatch, true);
});

test("GlobalDeckFinderStudio SSR renders 8-slot picker, Unlock Impact, Sort/Archetype filters, Readiness pills & Swap buttons", () => {
  const now = new Date().toISOString();
  const meta: LiveMeta = {
    id: "scan-ui",
    startedAt: now,
    leaderboardAt: now,
    completedAt: now,
    source: "https://api.clashroyale.com/v1",
    requestedCount: 100,
    leaderboardCount: 100,
    sampleSize: 1,
    unavailable: [],
    leaderboardWarning: null,
    changedRanks: null,
    roleVersion: "test",
    players: [
      {
        rank: 7,
        name: "ChampionPro",
        tag: "#PRO7",
        rating: 2700,
        battleTime: now,
        fetchedAt: now,
        cards: hogDeck.map((c, idx) => (idx === 0 ? { ...c, active: "evolution" } : c)),
        towerNames: ["Princess Tower"],
      },
    ],
    usage: [],
    roleUsage: [],
    warnings: [],
  };

  const cand: LiveCandidate = {
    cards: hogDeck,
    evaluation: evaluate(hogDeck),
    strategy: assessStrategy(hogDeck),
    combos: evaluateDeckCombos(hogDeck),
    recommendationScore: 61.4,
    estimate: { chance: 61.4, parts: [{ id: "level", label: "Card levels", points: 11.4, detail: "This deck averages level 15.0." }] },
    currentDeckChance: 52.2,
    evidence: {
      scanId: "scan-ui",
      observedCount: 100,
      requestedCount: 100,
      origin: "global",
      sourceRank: 7,
      sourceName: "ChampionPro",
      sourceTag: "#PRO7",
      sourceCards: hogDeck,
      sharedCards: 8,
      exactBaseDeckAccounts: 4,
      sourceGames: 48,
      sourceWins: 31,
      gamesRead: 6310,
      nearby: null,
      substitutions: [],
      formDifferences: [],
      averageLevel: 15,
      lowestOwnedLevel: 15,
      lowestLevelCard: "Knight",
      cardUsage: [],
    },
  };

  const sorted = sortAndFilterGlobalCandidates([cand], hogDeck, 15, {
    sortMode: "ready",
    archetype: "cycle",
    readiness: "ready",
  });
  assert.equal(sorted.length, 1);

  const player: Snapshot = {
    mode: "live",
    tag: "#TEST",
    name: "Tester",
    fetchedAt: now,
    trophies: 8000,
    bestTrophies: 8200,
    kingLevel: 15,
    arena: "Legendary Arena",
    clan: "Royaleon",
    cards: hogDeck,
    catalog: hogDeck,
    deck: hogDeck,
    towers: [],
    battles: [],
    chests: [],
    raw: null,
    warnings: [],
    cap: 15,
  };

  const html = renderToStaticMarkup(
    React.createElement(GlobalDeckFinderStudio, {
      player,
      deck: hogDeck,
      preferenceCards: hogDeck,
      swapPool: hogDeck,
      maxElixir: 4.5,
      includeIds: [26000021],
      excludeIds: [28000014],
      onIncludeChange: () => {},
      onExcludeChange: () => {},
      meta,
      candidates: [cand],
      mechanics: null,
      busy: false,
      onChoose: () => {},
    }),
  );

  assert.match(html, /Surprise me/);
  assert.match(html, /Clear all/);
  assert.match(html, /Without:/);
  assert.match(html, /Evolution &amp; Hero Unlock Impact/);
  assert.match(html, /Best win chance/);
  assert.match(html, /Your deck now <b>52%<\/b>/);
  assert.match(html, /\+9 vs your deck/);
  assert.match(html, /Most played/);
  assert.match(html, /All archetypes/);
  assert.match(html, /Ready now/);
  assert.match(html, /The original won 31 of 48 games in this scan/);
  assert.match(html, /Open in CR/);
  assert.match(html, /Share view/);
  assert.match(html, />Swap<\/span>/);
  assert.doesNotMatch(html, /<select/);
});
