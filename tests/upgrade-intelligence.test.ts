import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import {
  extractPlayerInventory,
  rankUpgradePriorities,
  requiredCardsForNextLevel,
  UpgradePriorityPanel,
} from "../src/components/UpgradePriorityPanel";
import {
  CR_RESOURCES,
  emptyResources,
  goldForNextLevel,
  mergeSavedAndApiResources,
  simulateResourceUpgradePlan,
} from "../src/lib/upgradeResources";
import { clearCache, publicFormUsage } from "../server/service";

function makeCard(id: number, name: string, level: number, roles: string[]): Card {
  return {
    id,
    name,
    rarity: "Common",
    level,
    elixir: 3,
    owned: true,
    tower: false,
    evo: false,
    hero: false,
    active: "base",
    roles,
  };
}

function makeBattle(id: string, outcome: "win" | "loss", mode: string, teamCards: Card[]): Battle {
  return {
    id,
    time: "20261218T000000.000Z",
    mode,
    outcome,
    team: [{ tag: "#YOU", name: "You", crowns: null, cards: teamCards }],
    opponent: [{ tag: "#OPP", name: "Opp", crowns: null, cards: [] }],
  };
}

test("rankUpgradePriorities boosts frequently used high-performing cards across decks", () => {
  const musk = makeCard(1, "Musketeer", 13, ["Air defense", "Support"]);
  const knight = makeCard(2, "Knight", 13, ["Mini tank", "Ground defense"]);
  const unused = makeCard(3, "Wizard", 13, ["Air defense", "Swarm control"]);

  const deckA = [musk, knight, ...Array.from({ length: 6 }, (_, i) => makeCard(20 + i, `FillerA${i}`, 15, []))];
  const deckB = [musk, ...Array.from({ length: 7 }, (_, i) => makeCard(40 + i, `FillerB${i}`, 15, []))];

  const battles: Battle[] = [
    makeBattle("b1", "win", "Ladder", deckA),
    makeBattle("b2", "win", "Ranked", deckB),
    makeBattle("b3", "win", "Ladder", deckA),
    makeBattle("b4", "win", "Ranked", deckB),
  ];

  const ranked = rankUpgradePriorities([unused, knight, musk], deckA, 16, {
    scope: "collection",
    battles,
    playerTag: "#YOU",
  });

  assert.equal(ranked[0].card.name, "Musketeer");
  assert.equal(ranked[0].battleAppearances, 4);
  assert.equal(ranked[0].battleWinRate, 100);
  assert.match(ranked[0].reason, /Used 4×/);
  assert.equal(ranked[ranked.length - 1].card.name, "Wizard");
});

test("UpgradePriorityPanel surfaces battle intelligence selector and telemetry counts", () => {
  const musk = makeCard(1, "Musketeer", 13, ["Air defense"]);
  const battles = [makeBattle("b1", "win", "Ladder", [musk])];
  const html = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#YOU",
      cards: [{ ...musk, image: "https://api-assets.clashroyale.com/cards/300/musk.png" }],
      deck: [musk],
      cap: 16,
      battles,
      rawProfile: {
        starPoints: 4200,
        totalDonations: 1850,
        cards: [{ id: 1, count: 145 }],
      },
      onSelectCard: () => {},
    }),
  );
  assert.match(html, /Battle Intelligence/);
  assert.match(html, /Sample: n=1 battles/);
  assert.match(html, /Used 1×/);
  assert.match(html, /4,200 Star Pts/);
  assert.match(html, /145 card copies/);
  assert.match(html, /145 copies/);
  assert.match(html, /ri-up-card-img/);
});

test("UpgradePriority supports All, Collection (non-deck), and Deck scopes plus auto-filled inventory", () => {
  const deckCard = makeCard(1, "Knight", 12, ["Mini tank"]);
  const benchCard = { ...makeCard(2, "Hog Rider", 12, ["Win condition"]), rarity: "Rare", evo: true };
  const deck = [deckCard];
  const allCards = [deckCard, benchCard];

  assert.deepEqual(
    rankUpgradePriorities(allCards, deck, 16, { scope: "collection" }).map((c) => c.card.name),
    ["Hog Rider", "Knight"],
  );
  assert.deepEqual(
    rankUpgradePriorities(allCards, deck, 16, { scope: "bench" }).map((c) => c.card.name),
    ["Hog Rider"],
  );
  assert.deepEqual(
    rankUpgradePriorities(allCards, deck, 16, { scope: "deck" }).map((c) => c.card.name),
    ["Knight"],
  );

  const inventory = extractPlayerInventory(
    {
      starPoints: 9500,
      totalDonations: 4200,
      challengeCardsWon: 310,
      gold: 50000,
      wildCards: 120,
      evoShards: 4,
      cards: [
        { id: 1, count: 400 },
        { id: 2, count: 55 },
      ],
    },
    allCards,
  );
  assert.equal(inventory.starPoints, 9500);
  assert.equal(inventory.totalCardCopies, 455);
  assert.equal(inventory.unlockedEvos, 1);
  assert.deepEqual(inventory.copiesByRarity, [
    { rarity: "Common", count: 400 },
    { rarity: "Rare", count: 55 },
  ]);
  assert.deepEqual(inventory.apiBudget, {
    gold: 50000,
    starPoints: 9500,
    commonWildCards: 120,
    shards: 4,
    evoShards: 4,
  });
});

test("UpgradePriority All keeps CR top grade order across owned, capped, and unowned cards, and Evo & Hero labels got unlocks", () => {
  const maxedHog: Card = {
    ...makeCard(10, "Hog Rider", 16, ["Win condition", "Pressure"]),
    hasEvolution: true,
    evo: true,
  };
  const unownedSpell: Card = {
    ...makeCard(11, "Fireball", 1, ["Spell", "Heavy spell", "Swarm control"]),
    owned: false,
    level: null,
  };
  const lowBench: Card = makeCard(12, "Goblins", 9, ["Cycle"]);

  const allRanked = rankUpgradePriorities([maxedHog, lowBench], [maxedHog], 16, {
    scope: "all",
    catalog: [maxedHog, unownedSpell, lowBench],
  });

  assert.deepEqual(
    allRanked.map((c) => c.card.name),
    ["Hog Rider", "Fireball", "Goblins"],
  );
  assert.equal(allRanked[0].status, "reached");
  assert.equal(allRanked[1].status, "unowned");
  assert.equal(allRanked[2].status, "upgrade");

  const evoLockedKnight: Card = {
    ...makeCard(13, "Knight", 12, ["Mini tank", "Ground defense"]),
    hasEvolution: true,
    evo: false,
  };
  const formsRanked = rankUpgradePriorities([maxedHog, evoLockedKnight], [], 16, {
    scope: "forms",
    catalog: [maxedHog, evoLockedKnight, lowBench],
  });

  assert.deepEqual(
    formsRanked.map((c) => c.card.name),
    ["Hog Rider", "Knight"],
  );
  assert.equal(formsRanked[0].status, "form-unlocked");
  assert.equal(formsRanked[0].formUnlockLabel, "You have got Evo");
  assert.equal(formsRanked[1].status, "form-locked");
  assert.equal(formsRanked[1].formUnlockLabel, "6 Evo Shards");
});

test("Evolution and Hero sections rank by top-player usage in strictly decreasing order across All, Owned, and Locked", async () => {
  const evoHog: Card = { ...makeCard(10, "Hog Rider", 13, ["Win condition"]), hasEvolution: true, evo: true };
  const evoSkel: Card = { ...makeCard(14, "Skeletons", 11, ["Cycle"]), hasEvolution: true, evo: false };
  const heroArcherQueen: Card = { ...makeCard(15, "Archer Queen", 13, ["Air defense"]), hasHero: true, hero: true };
  const heroKnight: Card = { ...makeCard(16, "Golden Knight", 12, ["Mini tank"]), hasHero: true, hero: false };
  const catalog = [evoHog, evoSkel, heroArcherQueen, heroKnight];

  const formUsage = {
    sampleSize: 25,
    evolution: { 14: 18, 10: 5 },
    hero: { 16: 12, 15: 4 },
  };

  // Skeletons Evo is used by more top players (18/25) than Hog Rider (5/25), with monotonic score
  const evoAll = rankUpgradePriorities(catalog, [], 16, {
    scope: "forms",
    formFilter: "evo",
    formOwnership: "all",
    formUsage,
    catalog,
  });
  assert.deepEqual(
    evoAll.map((c) => c.card.name),
    ["Skeletons", "Hog Rider"],
  );
  assert.ok(evoAll[0].score > evoAll[1].score);
  assert.equal(evoAll[0].formUnlockLabel, "6 Evo Shards");
  assert.equal(evoAll[1].formUnlockLabel, "You have got Evo");
  assert.deepEqual(
    rankUpgradePriorities(catalog, [], 16, {
      scope: "forms",
      formFilter: "evo",
      formOwnership: "owned",
      formUsage,
      catalog,
    }).map((c) => c.card.name),
    ["Hog Rider"],
  );
  assert.deepEqual(
    rankUpgradePriorities(catalog, [], 16, {
      scope: "forms",
      formFilter: "evo",
      formOwnership: "locked",
      formUsage,
      catalog,
    }).map((c) => c.card.name),
    ["Skeletons"],
  );

  // Golden Knight Hero is used by more top players (12/25) than Archer Queen (4/25)
  const heroAll = rankUpgradePriorities(catalog, [], 16, {
    scope: "forms",
    formFilter: "hero",
    formOwnership: "all",
    formUsage,
    catalog,
  });
  assert.deepEqual(
    heroAll.map((c) => c.card.name),
    ["Golden Knight", "Archer Queen"],
  );
  assert.ok(heroAll[0].score > heroAll[1].score);
  assert.equal(heroAll[0].formUnlockLabel, "200 Hero Coins");
  assert.equal(heroAll[1].formUnlockLabel, "You have got Hero");

  const panelHtml = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#YOU",
      cards: catalog,
      catalog,
      deck: [],
      cap: 16,
      onSelectCard: () => {},
    }),
  );
  assert.match(panelHtml, />.*Level<\/button>/);
  assert.match(panelHtml, />.*Evolution<\/button>/);
  assert.match(panelHtml, />.*Hero<\/button>/);

  clearCache();
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/pathoflegend/players")) {
      return Response.json({ items: [{ tag: "#VUYRP9GQL" }, { tag: "#PYLQGR02" }] });
    }
    if (url.endsWith("/battlelog")) {
      if (url.includes("%23VUYRP9GQL")) {
        return Response.json([
          {
            battleTime: "20261219T120000.000Z",
            team: [
              {
                tag: "#VUYRP9GQL",
                crowns: 2,
                cards: [
                  { id: 14, evolutionLevel: 1 },
                  { id: 16, evolutionLevel: 2 },
                ],
              },
            ],
            opponent: [
              {
                tag: "#PYLQGR02",
                crowns: 1,
                cards: [{ id: 14 }, { id: 20, evolutionLevel: 1 }],
              },
            ],
          },
          {
            battleTime: "20261219T120500.000Z",
            team: [
              {
                tag: "#VUYRP9GQL",
                crowns: 3,
                // Standard-slot wins (no evolutionLevel) count for cardWins, not evoWins/heroWins
                cards: [{ id: 10 }, { id: 15 }],
              },
            ],
              opponent: [
                {
                  tag: "#PYLQGR02",
                  crowns: 0,
                  cards: [{ id: 14 }],
                },
              ],
            },
            {
              type: "friendly",
              battleTime: "20261219T121000.000Z",
              team: [
                {
                  tag: "#VUYRP9GQL",
                  crowns: 3,
                  cards: [{ id: 999, evolutionLevel: 1 }],
                },
              ],
              opponent: [
                {
                  tag: "#PYLQGR02",
                  crowns: 0,
                  cards: [{ id: 998 }],
                },
              ],
            },
        ]);
      }
      return Response.json([
        {
          battleTime: "20261219T120000.000Z",
          team: [
            {
              tag: "#PYLQGR02",
              crowns: 1,
              cards: [{ id: 14 }, { id: 20, evolutionLevel: 1 }],
            },
          ],
          opponent: [
            {
              tag: "#VUYRP9GQL",
              crowns: 2,
              cards: [
                { id: 14, evolutionLevel: 1 },
                { id: 16, evolutionLevel: 2 },
              ],
            },
          ],
        },
      ]);
    }
    if (url.includes("%23VUYRP9GQL")) {
      return Response.json({
        tag: "#VUYRP9GQL",
        currentDeck: [
          { id: 14, evolutionLevel: 1 },
          { id: 16, evolutionLevel: 2 },
        ],
      });
    }
    return Response.json({
      tag: "#PYLQGR02",
      currentDeck: [{ id: 14, evolutionLevel: 1 }],
    });
  };
  const liveUsage = await publicFormUsage({ CLASH_API_TOKEN: "test-token" }, mockFetch, { fresh: true });
  assert.equal(liveUsage.sampleSize, 2);
  assert.equal(liveUsage.evolution[14], 2);
  assert.equal(liveUsage.hero[16], 1);
  assert.equal(liveUsage.cards[14], 2);
  assert.equal(liveUsage.matchSampleSize, 2);
  assert.equal(liveUsage.cardWins[999] ?? 0, 0);
  assert.equal(liveUsage.evoWins[999] ?? 0, 0);
  assert.equal(liveUsage.cardMatches[14], 3);
  assert.equal(liveUsage.cardWins[14], 1);
  assert.equal(liveUsage.cardWins[10], 1);
  assert.equal(liveUsage.cardWins[15], 1);
  assert.equal(liveUsage.cardWins[16], 1);
  assert.equal(liveUsage.cardWins[20] ?? 0, 0);
  // Standard-slot matches do not inflate Evo or Hero win counts
  assert.equal(liveUsage.evoMatches[14], 1);
  assert.equal(liveUsage.evoWins[14], 1);
  assert.equal(liveUsage.evoWins[10] ?? 0, 0);
  assert.equal(liveUsage.evoWins[20] ?? 0, 0);
  assert.equal(liveUsage.heroMatches[16], 1);
  assert.equal(liveUsage.heroWins[16], 1);
  assert.equal(liveUsage.heroWins[15] ?? 0, 0);
  assert.equal(liveUsage.synergies[14]?.[16], 1);
  assert.equal(liveUsage.synergies[10]?.[15], 1);

  // Evolution and Hero rank strictly by most global Evo/Hero match wins
  const formWinUsage = {
    sampleSize: 25,
    evolution: { 14: 10, 10: 18 },
    hero: { 16: 8, 15: 14 },
    matchSampleSize: 250,
    evoMatches: { 14: 140, 10: 110 },
    evoWins: { 14: 90, 10: 60 },
    heroMatches: { 16: 120, 15: 90 },
    heroWins: { 16: 75, 15: 48 },
  };
  const evoByWins = rankUpgradePriorities(catalog, [], 16, {
    scope: "forms",
    formFilter: "evo",
    formOwnership: "all",
    formUsage: formWinUsage,
    catalog,
  });
  assert.deepEqual(
    evoByWins.map((c) => c.card.name),
    ["Skeletons", "Hog Rider"],
  );
  assert.equal(evoByWins[0].globalMatchWins, 90);
  assert.equal(evoByWins[0].globalMatchWinRate, 64);

  const heroByWins = rankUpgradePriorities(catalog, [], 16, {
    scope: "forms",
    formFilter: "hero",
    formOwnership: "all",
    formUsage: formWinUsage,
    catalog,
  });
  assert.deepEqual(
    heroByWins.map((c) => c.card.name),
    ["Golden Knight", "Archer Queen"],
  );
  assert.equal(heroByWins[0].globalMatchWins, 75);
  assert.equal(heroByWins[0].globalMatchWinRate, 63);

  const lowLevelWinCon = makeCard(101, "Hog Rider", 9, ["Win condition"]);
  const highUsageWinner = makeCard(102, "Log", 14, ["Small spell"]);
  const maxedMetaWinner = makeCard(103, "Zap", 16, ["Small spell"]);
  const levelUsage = {
    sampleSize: 50,
    evolution: {},
    hero: {},
    cards: { 101: 4, 102: 32, 103: 38 },
    matchSampleSize: 200,
    cardMatches: { 101: 20, 102: 180, 103: 220 },
    cardWins: { 101: 10, 102: 112, 103: 138 },
  };
  const levelAll = rankUpgradePriorities([lowLevelWinCon, highUsageWinner, maxedMetaWinner], [lowLevelWinCon], 16, {
    scope: "all",
    catalog: [lowLevelWinCon, highUsageWinner, maxedMetaWinner],
    formUsage: levelUsage,
  });
  assert.deepEqual(
    levelAll.map((c) => c.card.name),
    ["Zap", "Log", "Hog Rider"],
  );
  assert.equal(levelAll[0].status, "reached");

  const levelCollection = rankUpgradePriorities([lowLevelWinCon, highUsageWinner, maxedMetaWinner], [lowLevelWinCon], 16, {
    scope: "collection",
    formUsage: levelUsage,
  });
  assert.deepEqual(
    levelCollection.map((c) => c.card.name),
    ["Log", "Hog Rider"],
  );
  assert.equal(levelCollection[0].globalMatchWins, 112);
  assert.equal(levelCollection[0].globalMatchWinRate, 62);
  clearCache();
});

test("UpgradePriorityPanel renders card-copy, 6-cube Evo, and 200-cube Hero meters", () => {
  assert.equal(requiredCardsForNextLevel("Common", 8, 16), 400);
  assert.equal(requiredCardsForNextLevel("Legendary", 11, 16), 6);
  assert.equal(requiredCardsForNextLevel("Champion", 11, 16), 1);
  assert.equal(requiredCardsForNextLevel("Common", 16, 16), null);

  const zap: Card = {
    ...makeCard(201, "Zap", 8, ["Small spell"]),
    rarity: "Common",
  };
  const inv = extractPlayerInventory(
    {
      heroCoins: 85,
      evoShards: 4,
      cards: [{ id: 201, count: 3 }],
    },
    [zap],
  );
  assert.equal(inv.apiBudget.heroCoins, 85);
  assert.equal(inv.apiBudget.shards, 4);
  assert.equal(inv.copiesByCardId.get(201), 3);

  const moreWins = makeCard(202, "Arrows", 10, ["Small spell"]);
  const higherWrFewerWins = makeCard(203, "Knight", 11, ["Mini tank"]);
  const strictWinsOrder = rankUpgradePriorities([higherWrFewerWins, moreWins], [], 16, {
    scope: "collection",
    formUsage: {
      sampleSize: 50,
      evolution: {},
      hero: {},
      cards: { 202: 30, 203: 25 },
      matchSampleSize: 300,
      cardMatches: { 202: 270, 203: 185 },
      cardWins: { 202: 150, 203: 120 },
    },
  });
  assert.deepEqual(
    strictWinsOrder.map((c) => c.card.name),
    ["Arrows", "Knight"],
  );

  const listExtraA = makeCard(204, "Fireball", 12, ["Spell"]);
  const listExtraB = makeCard(205, "Skeletons", 13, ["Cycle"]);
  const html = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#YOU",
      cards: [zap, moreWins, listExtraA, listExtraB],
      catalog: [zap, moreWins, listExtraA, listExtraB],
      deck: [zap],
      cap: 16,
      rawProfile: { cards: [{ id: 201, count: 3 }, { id: 202, count: 500 }] },
      onSelectCard: () => {},
    }),
  );
  assert.match(html, /ri-up-cube-svg is-level/);
  assert.match(html, /viewBox="0 0 50 8"/);
  assert.match(html, /3 \/ 400 cards/);
  assert.match(html, /500 \/ 1,000 cards/);
  // Single unified ranking list (#1, #2, #3, #4) with no spotlight split or "Next in queue"
  assert.match(html, />#1<\/span>/);
  assert.match(html, />#2<\/span>/);
  assert.match(html, />#3<\/span>/);
  assert.match(html, />#4<\/span>/);
  assert.doesNotMatch(html, /Next in queue/);
  assert.doesNotMatch(html, /Top Pick/);

  // Regression: All, Collection, and Deck must keep identical card ranking for owned under-cap cards
  const zapFallback: Card = {
    ...makeCard(301, "Zap", 8, ["Spell", "Small spell"]),
    hasEvolution: true,
    evo: true,
  };
  const rivalFallback: Card = makeCard(302, "Witch", 14, ["Support", "Air defense"]);
  const offlineAll = rankUpgradePriorities([rivalFallback, zapFallback], [zapFallback], 16, {
    scope: "all",
    catalog: [rivalFallback, zapFallback],
  });
  const offlineCollection = rankUpgradePriorities([rivalFallback, zapFallback], [zapFallback], 16, {
    scope: "collection",
    catalog: [rivalFallback, zapFallback],
  });
  assert.equal(offlineAll[0].card.name, "Zap");
  assert.equal(offlineCollection[0].card.name, "Zap");

  // Cards with 0 wins and 2 losses must NOT jump above top-player used cards with 0 sampled battles
  const zeroWinLoser: Card = { ...makeCard(401, "Wizard", 10, ["Air defense"]), hasEvolution: true };
  const topUsedEvo: Card = { ...makeCard(402, "Royal Giant", 12, ["Win condition"]), hasEvolution: true };
  const zeroWinCheck = rankUpgradePriorities([zeroWinLoser, topUsedEvo], [], 16, {
    scope: "forms",
    formFilter: "evo",
    catalog: [zeroWinLoser, topUsedEvo],
    formUsage: {
      sampleSize: 40,
      evolution: { 401: 0, 402: 8 },
      hero: {},
      matchSampleSize: 100,
      evoMatches: { 401: 2 },
      evoWins: { 401: 0 },
    },
  });
  assert.deepEqual(
    zeroWinCheck.map((c) => c.card.name),
    ["Royal Giant", "Wizard"],
  );
});

test("UpgradePriority Resources tab models all CR Magic Items & currencies and builds an actionable upgrade plan", () => {
  assert.equal(CR_RESOURCES.length, 12);
  assert.equal(goldForNextLevel("Common", 11, 16), 25_000);
  assert.equal(goldForNextLevel("Rare", 11, 16), 25_000);
  assert.equal(goldForNextLevel("Champion", 10, 16), null);
  assert.equal(goldForNextLevel("Common", 16, 16), null);

  // Legacy saved shards migrate cleanly to evoShards while honoring API defaults
  const migrated = mergeSavedAndApiResources(
    { gold: 45_000, wildCards: 550, shards: 4, heroCoins: 135 },
    { starPoints: 23_106, gems: 1_246 },
  );
  assert.equal(migrated.gold, 45_000);
  assert.equal(migrated.commonWildCards, 550);
  assert.equal(migrated.evoShards, 4);
  assert.equal(migrated.heroCoins, 135);
  assert.equal(migrated.starPoints, 23_106);
  assert.equal(migrated.gems, 1_246);

  const knight = { ...makeCard(501, "Knight", 11, ["Mini tank"]), rarity: "Common" };
  const hog = { ...makeCard(502, "Hog Rider", 11, ["Win condition"]), rarity: "Rare", hasEvolution: true };
  const archerQueen = {
    ...makeCard(503, "Archer Queen", 11, ["Air defense"]),
    rarity: "Champion",
    hasHero: true,
  };

  const plan = simulateResourceUpgradePlan({
    levelCandidates: [
      { card: knight, inSelectedDeck: true, status: "upgrade" },
      { card: hog, inSelectedDeck: true, status: "upgrade" },
    ],
    evoCandidates: [{ card: hog, inSelectedDeck: true, status: "form-locked" }],
    heroCandidates: [{ card: archerQueen, inSelectedDeck: true, status: "form-locked" }],
    copiesByCardId: new Map([[501, 1000], [502, 160]]),
    evoShardsByCardId: new Map(),
    heroCoinsByCardId: new Map(),
    resource: emptyResources({
      gold: 55_000,
      commonWildCards: 550,
      rareWildCards: 246,
      evoShards: 6,
      heroCoins: 200,
      boostPotions: 8,
    }),
    cap: 16,
    requiredCardsForLevel: requiredCardsForNextLevel,
  });

  // 1500 Common needed for Lv11->12 (1000 owned + 500 Common Wilds, 25k Gold)
  // 400 Rare needed for Lv11->12 (160 owned + 240 Rare Wilds, 25k Gold) -> 50k Gold spent, 5k Gold left
  assert.equal(plan.summary.affordableLevelUps, 2);
  assert.equal(plan.summary.goldSpent, 50_000);
  assert.equal(plan.summary.goldRemaining, 5_000);
  assert.equal(plan.summary.wildsSpentTotal, 740);
  assert.equal(plan.summary.affordableEvos, 1);
  assert.equal(plan.summary.affordableHeroes, 1);
  assert.equal(plan.levelSteps[0].card.name, "Knight");
  assert.equal(plan.levelSteps[0].wildsUsed, 500);
  assert.equal(plan.levelSteps[1].card.name, "Hog Rider");
  assert.equal(plan.levelSteps[1].wildsUsed, 240);
  assert.equal(plan.evoSteps[0].card.name, "Hog Rider");
  assert.equal(plan.heroSteps[0].card.name, "Archer Queen");

  const vaultHtml = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#YOU",
      cards: [knight, hog, archerQueen],
      catalog: [knight, hog, archerQueen],
      deck: [knight, hog],
      cap: 16,
      initialSection: "resources",
      rawProfile: {
        gold: 55_000,
        gems: 1_246,
        starPoints: 23_106,
        crystals: 0,
        boostPotions: 8,
        evoShards: 6,
        heroCoins: 200,
        cards: [{ id: 501, count: 1000 }, { id: 502, count: 160 }],
      },
      onSelectCard: () => {},
    }),
  );
  assert.match(vaultHtml, /Resources &amp; Magic Items/);
  assert.match(vaultHtml, /Common Wild Cards/);
  assert.match(vaultHtml, /Rare Wild Cards/);
  assert.match(vaultHtml, /Epic Wild Cards/);
  assert.match(vaultHtml, /Legendary Wild Cards/);
  assert.match(vaultHtml, /Champion Wild Cards/);
  assert.match(vaultHtml, /Boost Potion/);
  assert.match(vaultHtml, /Evo Wild Shards/);
  assert.match(vaultHtml, /Hero Coins/);
  assert.match(vaultHtml, /Crystals/);
  assert.match(vaultHtml, /Star Points/);
  assert.match(vaultHtml, /Smart Upgrade Planner/);
});

test("UpgradePriorityPanel Evolution KPI handles already-unlocked top cards and preserves resource tab move count", () => {
  const archerQueen: Card = {
    ...makeCard(26000072, "Archer Queen", 16, ["Air defense", "Tank killer"]),
    rarity: "Champion",
    evo: true,
    hasEvolution: true,
  };
  const knight: Card = {
    ...makeCard(26000000, "Knight", 11, ["Mini tank"]),
    evo: false,
    hasEvolution: false,
  };

  const html = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#YOU",
      cards: [archerQueen, knight],
      catalog: [archerQueen, knight],
      deck: [archerQueen, knight],
      cap: 16,
      initialSection: "evolution",
      rawProfile: {
        gold: 50_000,
        wildCards: 500,
        cards: [{ id: 26000000, count: 1000 }],
      },
      onSelectCard: () => {},
    }),
  );

  assert.match(html, /You have got Evo/);
  assert.doesNotMatch(html, /Lv 16 → 17/);
  assert.match(html, /Archer Queen/);
  assert.match(html, /archer-queen-evolution\.webp/);
  // Resources tab count still includes the affordable Knight level-up even while viewing Evolution tab.
  assert.match(html, /Resources\s*<span class="ri-up-tab-count">1<\/span>/);
  assert.match(html, /Best for Deck/);
  assert.match(html, /Deck Fit Diagnostics/);
});

test("UpgradePriority deck-fit mode combines deck gaps, Top-50 synergies, Wilson WR, and level-role offline mode", () => {
  const hog = makeCard(801, "Hog Rider", 13, ["Win condition"]);
  const knight = makeCard(802, "Knight", 13, ["Mini tank", "Ground defense"]);
  const cannon = makeCard(803, "Cannon", 13, ["Building", "Ground defense"]);
  const skeletons = makeCard(804, "Skeletons", 13, ["Cycle"]);
  const iceSpirit = makeCard(805, "Ice Spirit", 13, ["Cycle"]);
  const log = makeCard(806, "The Log", 13, ["Spell", "Small spell"]);
  const bomber = makeCard(807, "Bomber", 13, ["Swarm control"]);
  const barb = makeCard(808, "Barbarians", 13, ["Tank killer"]);
  // Current 8-card deck is missing Air defense & Heavy spell!
  const currentDeck = [hog, knight, cannon, skeletons, iceSpirit, log, bomber, barb];

  const musketeer = makeCard(809, "Musketeer", 11, ["Air defense"]);
  const outlierClone = makeCard(810, "Clone", 12, ["Support"]);
  const bench = [musketeer, outlierClone];
  const catalog = [...currentDeck, ...bench];

  const formUsage = {
    sampleSize: 50,
    evolution: {},
    hero: {},
    cards: { 809: 20, 810: 1 },
    matchSampleSize: 200,
    cardMatches: { 809: 120, 810: 1 },
    cardWins: { 809: 78, 810: 1 }, // Musketeer 78/120 (65%) vs Clone 1/1 (100% fluke)
    synergies: {
      809: { 801: 42, 803: 35, 806: 38 }, // Strong Ranked wins alongside Hog Rider + Cannon + Log
    },
  };

  // In deck-fit mode, Musketeer fills the missing Air defense gap, synergizes with Hog/Cannon/Log,
  // and beats 1/1 Clone fluke easily.
  const deckFitBench = rankUpgradePriorities(catalog, currentDeck, 16, {
    scope: "bench",
    catalog,
    formUsage,
    rankingMode: "deck-fit",
  });
  assert.deepEqual(
    deckFitBench.map((c) => c.card.name),
    ["Musketeer", "Clone"],
  );
  assert.ok(deckFitBench[0].filledGaps?.includes("Air defense"));
  assert.ok(deckFitBench[0].synergyPartners?.includes("Hog Rider"));
  assert.equal(deckFitBench[1].isLowSample, true);

  // Level & Role Only (useBattleSignals: false) must actually ignore formUsage telemetry!
  const goblins = makeCard(811, "Goblins", 10, ["Cycle"]);
  const fireball = makeCard(812, "Fireball", 10, ["Spell", "Heavy spell"]);
  const levelOnly = rankUpgradePriorities([goblins, fireball], [fireball], 16, {
    scope: "collection",
    catalog: [goblins, fireball],
    useBattleSignals: false,
    formUsage: {
      sampleSize: 50,
      evolution: {},
      hero: {},
      matchSampleSize: 200,
      cardMatches: { 811: 180, 812: 20 },
      cardWins: { 811: 150, 812: 10 },
    },
  });
  assert.deepEqual(
    levelOnly.map((c) => c.card.name),
    ["Fireball", "Goblins"],
  );
});
