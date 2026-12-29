import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sample from "../public/catalog-sample.json";
import { rolesFor, type Card } from "../src/lib/model";
import {
  MOST_SYNCING_MAX_DECKS,
  MOST_SYNCING_PAGE_SIZE,
  generateMostSyncingDecks,
  resolveSyncCardPool,
} from "../src/lib/mostSyncingDeckBuilder";
import { MostSyncingDeckBuilderPanel } from "../src/components/MostSyncingDeckBuilderPanel";

function makeCatalog(): { owned: Card[]; full: Card[] } {
  const raw = (sample as { items: { id: number; name: string; elixirCost?: number; rarity?: string; iconUrls?: { medium?: string; evolutionMedium?: string; heroMedium?: string }; maxEvolutionLevel?: number }[] }).items;
  const forcedLocked = new Set(["Firecracker", "Mighty Miner", "Golem", "Lava Hound", "Night Witch"]);
  const full: Card[] = raw.map((item, idx) => {
    const isOwned = idx < 22 && !forcedLocked.has(item.name);
    const hasEvo = Boolean(item.iconUrls?.evolutionMedium) || ((item.maxEvolutionLevel ?? 0) & 1) !== 0 || item.name === "Firecracker";
    const hasHero = Boolean(item.iconUrls?.heroMedium) || ((item.maxEvolutionLevel ?? 0) & 2) !== 0 || item.name === "Mighty Miner";
    return {
      id: item.id,
      name: item.name,
      rarity: item.rarity ?? "Common",
      level: isOwned ? 14 : null,
      elixir: item.elixirCost ?? 3,
      owned: isOwned,
      image: item.iconUrls?.medium ?? "",
      evolutionImage: item.iconUrls?.evolutionMedium,
      heroImage: item.iconUrls?.heroMedium,
      hasEvolution: hasEvo,
      hasHero: hasHero,
      evo: isOwned && hasEvo ? true : null,
      hero: isOwned && hasHero ? true : null,
      active: "base",
      tower: false,
      roles: rolesFor(item.name),
    };
  });

  // Add rich pro-combo cards (some locked, some unlocked, including Hero/Evo forms)
  const extras: [number, string, number, string, boolean, boolean, boolean][] = [
    [26000021, "Hog Rider", 4, "Rare", true, true, false],
    [28000014, "Earthquake", 3, "Rare", true, false, false],
    [28000011, "The Log", 2, "Legendary", true, false, false],
    [26000064, "Firecracker", 3, "Common", false, true, false],
    [26000065, "Mighty Miner", 4, "Champion", false, false, true],
    [26000038, "Ice Golem", 2, "Rare", true, false, false],
    [26000030, "Ice Spirit", 1, "Common", true, true, false],
    [26000010, "Skeletons", 1, "Common", true, true, false],
    [27000006, "Tesla", 4, "Common", false, true, false],
    [26000048, "Night Witch", 4, "Legendary", false, false, false],
    [26000009, "Golem", 8, "Epic", false, false, false],
    [28000012, "Tornado", 3, "Epic", true, false, false],
    [28000007, "Lightning", 6, "Epic", false, false, false],
    [26000015, "Baby Dragon", 4, "Epic", true, true, false],
    [26000045, "Executioner", 5, "Epic", false, true, false],
    [26000036, "Lava Hound", 7, "Legendary", false, false, false],
    [26000006, "Balloon", 5, "Epic", true, false, false],
    [26000037, "Inferno Dragon", 4, "Legendary", false, true, false],
    [26000057, "Flying Machine", 4, "Rare", true, false, false],
    [26000061, "Fisherman", 3, "Legendary", false, false, false],
    [26000024, "Royal Giant", 6, "Common", true, true, false],
    [26000044, "Hunter", 4, "Epic", true, true, false],
    [26000083, "Mother Witch", 4, "Legendary", false, false, false],
    [26000084, "Electro Spirit", 1, "Common", true, false, false],
    [26000059, "Royal Hogs", 5, "Rare", false, true, false],
    [26000072, "Archer Queen", 5, "Champion", false, true, true],
    [28000018, "Royal Delivery", 3, "Common", true, false, false],
    [26000058, "Wall Breakers", 2, "Epic", false, true, false],
    [26000062, "Magic Archer", 4, "Legendary", false, false, false],
    [26000046, "Bandit", 3, "Legendary", false, false, false],
    [26000050, "Royal Ghost", 3, "Legendary", true, false, false],
    [26000004, "P.E.K.K.A", 7, "Epic", true, true, false],
    [26000033, "Sparky", 6, "Legendary", false, false, false],
    [26000060, "Goblin Giant", 6, "Epic", false, true, false],
    [28000009, "Poison", 4, "Epic", true, false, false],
    [28000015, "Barbarian Barrel", 2, "Epic", true, false, false],
    [26000042, "Electro Wizard", 4, "Legendary", false, false, false],
    [26000023, "Ice Wizard", 3, "Legendary", true, false, false],
    [28000010, "Graveyard", 5, "Legendary", false, false, false],
    [26000067, "Goblin Drill", 4, "Epic", false, true, false],
    [26000035, "Lumberjack", 4, "Legendary", false, true, false],
  ];

  const existingIds = new Set(full.map((c) => c.id));
  for (const [id, name, elixir, rarity, owned, hasEvo, hasHero] of extras) {
    if (existingIds.has(id)) continue;
    existingIds.add(id);
    full.push({
      id,
      name,
      elixir,
      rarity,
      level: owned ? 14 : null,
      owned,
      image: "",
      hasEvolution: hasEvo,
      hasHero: hasHero,
      evo: owned && hasEvo ? true : null,
      hero: owned && hasHero ? true : null,
      active: "base",
      tower: false,
      roles: rolesFor(name),
    });
  }

  return { owned: full.filter((c) => c.owned), full };
}

test("resolveSyncCardPool strictly separates All (locked+unlocked+evo+hero) from Unlocked Only", () => {
  const { owned, full } = makeCatalog();

  const allPool = resolveSyncCardPool(owned, full, "all");
  assert.ok(allPool.length > owned.length);
  assert.ok(allPool.some((c) => !c.owned && c.name === "Firecracker" && c.evo === true));
  assert.ok(allPool.some((c) => !c.owned && c.name === "Mighty Miner" && c.hero === true));
  assert.equal(full.find((c) => c.name === "Firecracker")!.evo, null, "never mutates input catalog");

  const unlockedPool = resolveSyncCardPool(owned, full, "unlocked");
  assert.equal(unlockedPool.length, owned.length);
  assert.ok(unlockedPool.every((c) => c.owned));
  assert.equal(unlockedPool.some((c) => c.name === "Firecracker"), false);
});

test("generateMostSyncingDecks returns up to 50 high-sync decks in All mode and respects Unlocked Only filter", () => {
  const { owned, full } = makeCatalog();

  const allResult = generateMostSyncingDecks(owned, full, "all", null, MOST_SYNCING_MAX_DECKS);
  assert.equal(allResult.filter, "all");
  assert.equal(allResult.decks.length, 50);
  assert.ok(allResult.decks[0].syncScore >= 70);
  assert.ok(allResult.decks[0].activePairsCount >= 8);
  assert.ok(allResult.decks.every((d) => d.cards.length === 8 && new Set(d.cards.map((c) => c.id)).size === 8));
  assert.ok(allResult.decks.every((d) => d.cards.filter((c) => c.rarity.toLowerCase() === "champion").length <= 2));
  assert.ok(allResult.decks.some((d) => d.lockedCount > 0), "All mode should freely bring locked high-sync cards & Evos/Heroes");

  const unlockedResult = generateMostSyncingDecks(owned, full, "unlocked", null, MOST_SYNCING_MAX_DECKS);
  assert.equal(unlockedResult.filter, "unlocked");
  assert.ok(unlockedResult.decks.length >= 10);
  assert.ok(unlockedResult.decks.length <= 50);
  assert.ok(
    unlockedResult.decks.every((d) => d.lockedCount === 0 && d.cards.every((c) => c.owned)),
    "Unlocked Only must strictly never use locked cards",
  );
});

test("MostSyncingDeckBuilderPanel renders All / Unlocked Only filter and 5-per-page pagination cleanly", () => {
  const { owned, full } = makeCatalog();
  assert.equal(MOST_SYNCING_PAGE_SIZE, 5);

  const html = renderToStaticMarkup(
    React.createElement(MostSyncingDeckBuilderPanel, {
      cards: owned,
      catalog: full,
      currentDeck: owned.slice(0, 8),
      playerTag: "#SYNC1",
      mechanics: null,
      onChooseDeck: () => {},
    }),
  );

  assert.match(html, /Most Syncing Decks/);
  assert.match(html, /All cards/);
  assert.match(html, /Unlocked only/);
  assert.match(html, /aria-label="Max average elixir filter"/);
  assert.match(html, /Any elixir/);
  assert.match(html, /≤ 3\.1/);
  assert.match(html, /Showing 1–5 of 50 top-synced decks/);
  assert.match(html, /aria-label="Most Syncing Decks pagination"/);
  assert.match(html, />1<\/button>/);
  assert.match(html, />10<\/button>/);
  assert.doesNotMatch(html, /<select/);

  const lightDecks = generateMostSyncingDecks(owned, full, "all", null, MOST_SYNCING_MAX_DECKS, 3.1);
  assert.equal(lightDecks.maxAvgElixir, 3.1);
  assert.ok(lightDecks.decks.length > 0, "Should discover synced cycle decks at <= 3.1 avg elixir");
  assert.ok(
    lightDecks.decks.every((d) => d.avgElixir != null && d.avgElixir <= 3.1),
    "Every deck returned for <= 3.1 elixir cap must strictly respect the cap",
  );
});
