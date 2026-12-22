import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { card, rolesFor, type Card } from "../src/lib/model";
import {
  applySavedCardBoosts,
  CARD_BOOST_ICON,
  CARD_BOOST_LEVEL_ICON,
  effectiveCardLevel,
  mergeCardBoosts,
  parseBoostDays,
  parseCardBoost,
  remainingBoostDays,
  resolveActiveBoost,
  restoreActualDeckLevels,
  sanitizeBoostDaysInput,
  soonestBoostExpiryMs,
  withEffectiveBoostLevels,
} from "../src/lib/cardBoost";
import { CardBoostManager } from "../src/components/CardBoostControls";
import { generateSelfMadeDecks } from "../src/lib/selfMadeDeckLab";
import { defaults } from "../src/lib/engine";
import {
  CardBoostIconOverlay,
  CardBoostInspectorBanner,
  CollectionCardSummary,
} from "../src/components/CardBoostBadge";
import { CollectionCardDetails } from "../src/components/CollectionCardDetails";
import { OverviewCurrentDeck } from "../src/components/OverviewCurrentDeck";
import { DeckSlotGrid } from "../src/components/DeckSlotUI";
import { filterCollection } from "../src/lib/collectionFilter";
import { sortCardsByStat } from "../src/lib/cardCollectionSort";
import { rankUpgradePriorities } from "../src/components/UpgradePriorityPanel";

const NOW = Date.parse("2026-12-20T10:00:00.000Z");
const FUTURE = "2026-12-20T13:00:00.000Z";
const PAST = "2026-12-20T09:59:59.000Z";

function boostedFixture(): Card {
  return {
    id: 26000000,
    name: "Knight",
    rarity: "common",
    level: 12,
    elixir: 3,
    owned: true,
    hasEvolution: true,
    hasHero: true,
    evo: true,
    hero: false,
    active: "base",
    tower: false,
    roles: ["Mini tank", "Ground defense"],
    boost: {
      level: 15,
      expiresAt: FUTURE,
    },
  };
}

test("official Clash Royale boost assets exist under public game-icons", () => {
  for (const iconPath of [CARD_BOOST_ICON, CARD_BOOST_LEVEL_ICON]) {
    const assetUrl = new URL("../public" + iconPath, import.meta.url);
    assert.ok(existsSync(assetUrl));
    assert.ok(statSync(assetUrl).size > 1000);
  }
});

test("actively boosted card displays boost icon, BOOSTED label, boosted level, and preserves actual level", () => {
  const knight = boostedFixture();
  assert.equal(knight.level, 12);

  const active = resolveActiveBoost(knight, NOW);
  assert.deepEqual(active, { level: 15, expiresAt: FUTURE });

  const iconHtml = renderToStaticMarkup(
    React.createElement(CardBoostIconOverlay, { card: knight, nowMs: NOW }),
  );
  assert.match(iconHtml, /\/game-icons\/card-forms\/card-boost-level\.svg/);
  assert.match(iconHtml, /BOOSTED · Level 15/);

  const summaryHtml = renderToStaticMarkup(
    React.createElement(CollectionCardSummary, { card: knight, form: "base", nowMs: NOW }),
  );
  assert.match(summaryHtml, /Lv 12 · Evo/);
  assert.match(summaryHtml, /BOOSTED · Level 15/);
  assert.match(summaryHtml, />Lv 15</);

  const lockedCard: Card = { ...boostedFixture(), owned: false, level: null, evo: null, hero: null };
  const lockedHtml = renderToStaticMarkup(
    React.createElement(CollectionCardSummary, { card: lockedCard, form: "base", nowMs: NOW }),
  );
  assert.match(lockedHtml, /Locked/);
  assert.match(lockedHtml, />Lv 15</);

  const bannerHtml = renderToStaticMarkup(
    React.createElement(CardBoostInspectorBanner, { card: knight, nowMs: NOW }),
  );
  assert.match(bannerHtml, /BOOSTED · Level 15/);
  assert.match(bannerHtml, /Actual level 12/);

  const detailsHtml = renderToStaticMarkup(
    React.createElement(CollectionCardDetails, {
      card: knight,
      cap: 16,
      mechanics: null,
      mechanicsLoading: false,
      boostNowMs: NOW,
      onClose: () => {},
    }),
  );
  assert.match(detailsHtml, /\/game-icons\/card-forms\/card-boost-level\.svg/);
  assert.match(detailsHtml, /BOOSTED · Level 15/);
  assert.match(detailsHtml, /Lv 12 · Current/);
  assert.match(detailsHtml, /OWNED · LV 12/);

  const deckHtml = renderToStaticMarkup(
    React.createElement(OverviewCurrentDeck, {
      cards: [knight],
      cap: 16,
      boostNowMs: NOW,
      select: () => {},
      renderArt: (c) => React.createElement(CardBoostIconOverlay, { card: c, nowMs: NOW }),
    }),
  );
  assert.match(deckHtml, /Lv 12/);
  assert.match(deckHtml, /BOOSTED · Level 15/);
  assert.match(deckHtml, /Lv 12 → Lv 15/);
  assert.ok(!deckHtml.includes("ri-card-boost-pill"));

  const gridHtml = renderToStaticMarkup(
    React.createElement(DeckSlotGrid, {
      cards: [knight],
      boostNowMs: NOW,
      renderArt: (c) => React.createElement(CardBoostIconOverlay, { card: c, nowMs: NOW }),
    }),
  );
  assert.match(gridHtml, /Lv 12/);
  assert.match(gridHtml, /BOOSTED · Level 15/);
  assert.match(gridHtml, /Lv 12 → Lv 15/);
  assert.ok(!gridHtml.includes("ri-card-boost-pill"));
});

test("expired boost removes icon, BOOSTED label, and boosted level without changing actual level", () => {
  const knight = boostedFixture();
  const afterExpiry = Date.parse(FUTURE) + 1;

  assert.equal(resolveActiveBoost(knight, Date.parse(FUTURE)), null);
  assert.equal(resolveActiveBoost(knight, afterExpiry), null);
  assert.equal(soonestBoostExpiryMs([knight], afterExpiry), null);
  assert.equal(knight.level, 12);

  assert.equal(
    renderToStaticMarkup(React.createElement(CardBoostIconOverlay, { card: knight, nowMs: afterExpiry })),
    "",
  );
  const summaryHtml = renderToStaticMarkup(
    React.createElement(CollectionCardSummary, { card: knight, form: "base", nowMs: afterExpiry }),
  );
  assert.match(summaryHtml, /Lv 12 · Evo/);
  assert.doesNotMatch(summaryHtml, /BOOSTED/);
  assert.doesNotMatch(summaryHtml, /Level 15/);

  const detailsHtml = renderToStaticMarkup(
    React.createElement(CollectionCardDetails, {
      card: knight,
      cap: 16,
      mechanics: null,
      mechanicsLoading: false,
      boostNowMs: afterExpiry,
      onClose: () => {},
    }),
  );
  assert.doesNotMatch(detailsHtml, /BOOSTED/);
  assert.match(detailsHtml, /Lv 12 · Current/);
});

test("card without boost data displays no badge or BOOSTED label", () => {
  const normal = card(
    {
      id: 26000000,
      name: "Knight",
      rarity: "common",
      level: 12,
      maxLevel: 16,
      elixirCost: 3,
      evolutionLevel: 1,
    },
    true,
    false,
    false,
    16,
  );
  assert.equal(normal.level, 12);
  assert.equal(normal.boost, undefined);
  assert.equal(resolveActiveBoost(normal, NOW), null);
  assert.equal(
    renderToStaticMarkup(React.createElement(CardBoostIconOverlay, { card: normal, nowMs: NOW })),
    "",
  );
  const summaryHtml = renderToStaticMarkup(
    React.createElement(CollectionCardSummary, { card: normal, form: "base", nowMs: NOW }),
  );
  assert.doesNotMatch(summaryHtml, /BOOSTED/);
});

test("missing, expired, or invalid expiration data never creates a false active boost", () => {
  // Missing expiration
  assert.equal(
    parseCardBoost({ boosted: true, boostedLevel: 15 }, { cap: 16, maxLevel: 16, ownedLevel: 12, nowMs: NOW }),
    undefined,
  );
  // Empty expiration
  assert.equal(
    parseCardBoost(
      { boostedLevel: 15, boostExpiresAt: "" },
      { cap: 16, maxLevel: 16, ownedLevel: 12, nowMs: NOW },
    ),
    undefined,
  );
  // Invalid expiration date
  assert.equal(
    parseCardBoost(
      { boost: { active: true, level: 15, expiresAt: "not-a-valid-date" } },
      { cap: 16, maxLevel: 16, ownedLevel: 12, nowMs: NOW },
    ),
    undefined,
  );
  // Already expired timestamp
  assert.equal(
    parseCardBoost(
      { boostedLevel: 15, boostExpiresAt: PAST },
      { cap: 16, maxLevel: 16, ownedLevel: 12, nowMs: NOW },
    ),
    undefined,
  );
  // Downward or equal boost level rejected
  assert.equal(
    parseCardBoost(
      { boostedLevel: 12, boostExpiresAt: FUTURE },
      { cap: 16, maxLevel: 16, ownedLevel: 12, nowMs: NOW },
    ),
    undefined,
  );
  // Corrupted runtime Card object with invalid expiration also resolves safely to null
  assert.equal(
    resolveActiveBoost(
      { level: 12, boost: { level: 15, expiresAt: "invalid" } },
      NOW,
    ),
    null,
  );
  // Valid raw API boost normalizes relative Epic maxLevel=11 -> display 15 without touching owned level 12
  const validEpic = card(
    {
      id: 26000004,
      name: "P.E.K.K.A",
      rarity: "epic",
      level: 7,
      maxLevel: 11,
      elixirCost: 7,
      boostedLevel: 10,
      boostExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    true,
    false,
    false,
    16,
  );
  assert.equal(validEpic.level, 12);
  assert.equal(validEpic.boost?.level, 15);
});

test("boost status does not alter evolution, hero, ownership, sorting, or upgrade priority", () => {
  const boostedKnight = boostedFixture();
  const unboostedKnight: Card = { ...boostedKnight, boost: undefined };
  const rival: Card = {
    id: 26000001,
    name: "Archers",
    rarity: "common",
    level: 14,
    elixir: 3,
    owned: true,
    hasEvolution: true,
    hasHero: false,
    evo: false,
    hero: false,
    active: "base",
    tower: false,
    roles: ["Air defense"],
  };

  assert.equal(boostedKnight.owned, true);
  assert.equal(boostedKnight.evo, true);
  assert.equal(boostedKnight.hero, false);

  const filteredWithBoost = filterCollection([boostedKnight, rival], {
    ownership: "Owned",
    type: "Evolutions",
    formStatus: "Unlocked",
    query: "",
  });
  assert.deepEqual(
    filteredWithBoost.map((c) => c.id),
    [boostedKnight.id],
  );

  const mechanicsCatalog = {
    version: "test",
    sourceUpdatedAt: "2026-12-01",
    cards: [
      { id: boostedKnight.id, name: boostedKnight.name, hpByLevel: Array(16).fill(100).map((v, i) => v + i * 10) },
      { id: rival.id, name: rival.name, hpByLevel: Array(16).fill(100).map((v, i) => v + i * 10) },
    ],
  } as unknown as Parameters<typeof sortCardsByStat>[3];

  assert.deepEqual(
    sortCardsByStat([boostedKnight, rival], "hitpoints", "current", mechanicsCatalog).map((c) => c.name),
    sortCardsByStat([unboostedKnight, rival], "hitpoints", "current", mechanicsCatalog).map((c) => c.name),
  );

  const priorityWithBoost = rankUpgradePriorities([boostedKnight, rival], [boostedKnight], 16, {
    scope: "collection",
  });
  const priorityWithoutBoost = rankUpgradePriorities([unboostedKnight, rival], [unboostedKnight], 16, {
    scope: "collection",
  });
  assert.deepEqual(
    priorityWithBoost.map((x) => ({ id: x.card.id, score: x.score, status: x.status })),
    priorityWithoutBoost.map((x) => ({ id: x.card.id, score: x.score, status: x.status })),
  );
});

test("saved local card boosts preserve actual levels, expire automatically, and render CardBoostManager", () => {
  const baseCards: Card[] = [
    { ...boostedFixture(), boost: undefined, name: "Barbarians", level: 9 },
  ];
  const saved = {
    [baseCards[0].id]: { level: 11, expiresAt: FUTURE, source: "manual" },
  };
  const merged = applySavedCardBoosts(baseCards, saved, NOW);
  assert.equal(merged[0].level, 9);
  assert.equal(merged[0].boost?.level, 11);

  const expiredMerged = applySavedCardBoosts(baseCards, saved, Date.parse(FUTURE) + 1);
  assert.equal(expiredMerged[0].level, 9);
  assert.equal(expiredMerged[0].boost, undefined);

  const managerHtml = renderToStaticMarkup(
    React.createElement(CardBoostManager, {
      cards: merged,
      kingLevel: 11,
      cap: 16,
      nowMs: NOW,
      onApply: () => {},
      onRemove: () => {},
      onClear: () => {},
    }),
  );
  assert.match(managerHtml, /Boosted cards/);
  assert.match(managerHtml, /1 active/);
  assert.match(managerHtml, /Barbarians/);
  assert.match(managerHtml, /Lv 11/);
});

test("deck builders use active boosted card level while preserving actual owned levels when equipped", () => {
  const mkCard = (id: number, name: string, level: number, elixir: number, extra: Partial<Card> = {}): Card => ({
    ...boostedFixture(),
    id,
    name,
    level,
    elixir,
    roles: rolesFor(name),
    boost: undefined,
    ...extra,
  });
  const boostedValk = mkCard(26000011, "Valkyrie", 9, 4, {
    boost: { level: 11, expiresAt: FUTURE, source: "manual" },
  });
  const pool: Card[] = [
    boostedValk,
    mkCard(26000021, "Hog Rider", 12, 4),
    mkCard(26000014, "Musketeer", 12, 4),
    mkCard(26000015, "Baby Dragon", 12, 4),
    mkCard(26000018, "Mini P.E.K.K.A", 12, 4),
    mkCard(26000000, "Knight", 12, 3),
    mkCard(28000001, "Arrows", 12, 3),
    mkCard(28000000, "Fireball", 12, 4),
    mkCard(26000001, "Archers", 12, 3),
    mkCard(26000013, "Bomber", 12, 2),
    mkCard(27000000, "Cannon", 12, 3),
  ];

  assert.equal(effectiveCardLevel(boostedValk, NOW), 11);
  assert.equal(effectiveCardLevel(boostedValk, Date.parse(FUTURE) + 1), 9);

  // Without boosted level promotion, Lv 9 fails minLevel 11; with it, Lv 11 qualifies.
  const withoutPromo = generateSelfMadeDecks(
    pool,
    { ...defaults, minLevel: 11, include: [boostedValk.id], cap: 16 },
    null,
    "balanced",
  );
  assert.equal(withoutPromo.candidates.length, 0);

  const playable = withEffectiveBoostLevels(pool, NOW);
  assert.equal(playable[0].level, 11);

  const res = generateSelfMadeDecks(
    playable,
    { ...defaults, minLevel: 11, include: [boostedValk.id], cap: 16 },
    null,
    "balanced",
  );
  assert.ok(res.candidates.length > 0);
  const builtValk = res.candidates[0].cards.find((c) => c.id === boostedValk.id);
  assert.equal(builtValk?.level, 11);

  // Equipping the built deck restores the player's true permanent level while keeping active boost metadata.
  const restored = restoreActualDeckLevels(res.candidates[0].cards, pool);
  const equippedValk = restored.find((c) => c.id === boostedValk.id);
  assert.equal(equippedValk?.level, 9);
  assert.equal(equippedValk?.boost?.level, 11);

  // Merging boosts onto freshly scanned cards (e.g. Global Deck Finder live scan) preserves active boosts.
  const freshScanCards = pool.map(({ boost: _drop, ...raw }) => raw);
  const mergedLive = withEffectiveBoostLevels(mergeCardBoosts(freshScanCards, pool, NOW), NOW);
  assert.equal(mergedLive[0].level, 11);
});

test("card detail modal exposes manual boost days input for unboosted and boosted cards", () => {
  assert.equal(sanitizeBoostDaysInput("14d!"), "14");
  assert.equal(sanitizeBoostDaysInput("9999"), "999");
  assert.equal(parseBoostDays("30"), 30);
  assert.equal(parseBoostDays("999"), 365);
  assert.equal(parseBoostDays(""), 0);

  const fourteenDaysIso = new Date(NOW + 14 * 86_400_000).toISOString();
  assert.equal(remainingBoostDays(fourteenDaysIso, NOW), 14);
  assert.equal(remainingBoostDays(PAST, NOW, 30), 30);

  const unboosted: Card = { ...boostedFixture(), level: 9, boost: undefined };
  const unboostedHtml = renderToStaticMarkup(
    React.createElement(CollectionCardDetails, {
      card: unboosted,
      cap: 16,
      mechanics: null,
      mechanicsLoading: false,
      boostNowMs: NOW,
      boostTargetLevel: 11,
      onApplyBoost: () => {},
      onRemoveBoost: () => {},
      onClose: () => {},
    }),
  );
  assert.match(unboostedHtml, /aria-label="Boost duration in days"/);
  assert.match(unboostedHtml, /value="30"/);
  assert.match(unboostedHtml, /Mark boosted to Lv 11/);

  const manualBoosted: Card = {
    ...boostedFixture(),
    level: 10,
    boost: { level: 11, expiresAt: fourteenDaysIso, source: "manual" },
  };
  const boostedHtml = renderToStaticMarkup(
    React.createElement(CollectionCardDetails, {
      card: manualBoosted,
      cap: 16,
      mechanics: null,
      mechanicsLoading: false,
      boostNowMs: NOW,
      boostTargetLevel: 11,
      onApplyBoost: () => {},
      onRemoveBoost: () => {},
      onClose: () => {},
    }),
  );
  assert.match(boostedHtml, /aria-label="Boost duration in days"/);
  assert.match(boostedHtml, /value="14"/);
  assert.match(boostedHtml, />Set days</);
  assert.match(boostedHtml, />Remove boost</);
});
