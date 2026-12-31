import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { demo } from "../src/lib/demo";
import type { Card } from "../src/lib/model";
import { key, legal } from "../src/lib/engine";
import {
  buildAroundFavouriteCard,
  FAVOURITE_STRATEGIES,
} from "../src/lib/favouriteDeckBuilder";
import { FavouriteCardBuilderPanel } from "../src/components/FavouriteCardBuilderPanel";

function makeCard(
  id: number,
  name: string,
  level: number,
  elixir: number,
  roles: string[],
  overrides: Partial<Card> = {},
): Card {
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
    roles,
    ...overrides,
  };
}

test("buildAroundFavouriteCard locks anchor, only uses owned cards, ranks top 5 distinct legal decks", () => {
  const sample = demo();
  const anchor = sample.cards.find((c) => c.name === "Hog Rider" && c.owned) ?? sample.cards[0];

  const result = buildAroundFavouriteCard(sample.catalog, anchor.id, {
    strategy: "balanced",
    cap: sample.cap,
    currentDeck: sample.deck,
  });

  assert.equal(result.issues.length, 0);
  assert.equal(result.anchor?.id, anchor.id);
  assert.ok(result.recommendations.length >= 1 && result.recommendations.length <= 5);

  const keys = new Set<string>();
  for (const rec of result.recommendations) {
    assert.equal(rec.cards.length, 8);
    assert.ok(rec.cards.some((c) => c.id === anchor.id), "Favourite card must remain locked");
    assert.ok(rec.cards.every((c) => c.owned && !c.tower), "Never recommend unowned cards");
    assert.ok(legal(rec.cards), "Deck must obey legality rules");
    assert.equal(rec.supportingCards.length, 7, "Explain all 7 supporting cards");
    assert.ok(rec.playbook.cardJobs.length === 8);
    keys.add(key(rec.cards));
  }
  assert.equal(keys.size, result.recommendations.length, "Top decks must be distinct");
});

test("composition evaluation rejects high-level unbalanced piles in favor of balanced support", () => {
  const hog = makeCard(1, "Hog Rider", 13, 4, ["Win condition"]);
  // Maxed Lv 16 heavy/spell cards that lack air defense & cycle balance:
  const unbalancedHigh = [
    makeCard(2, "Golem", 16, 8, ["Win condition"]),
    makeCard(3, "Lava Hound", 16, 7, ["Win condition"]),
    makeCard(4, "Electro Giant", 16, 7, ["Win condition"]),
    makeCard(5, "P.E.K.K.A", 16, 7, ["Tank killer", "Ground defense"]),
    makeCard(6, "Rocket", 16, 6, ["Spell", "Heavy spell"]),
    makeCard(7, "Lightning", 16, 6, ["Spell", "Heavy spell"]),
    makeCard(8, "Giant Skeleton", 16, 6, ["Mini tank"]),
  ];
  // Balanced Lv 13 support cast covering air defense, tank killer, spells, building, cycle:
  const balancedSupport = [
    makeCard(10, "Musketeer", 13, 4, ["Air defense", "Support"], { evo: true }),
    makeCard(11, "Archers", 13, 3, ["Air defense", "Support"]),
    makeCard(12, "Cannon", 13, 3, ["Building", "Ground defense"]),
    makeCard(13, "Knight", 13, 3, ["Mini tank", "Ground defense"]),
    makeCard(14, "Mini P.E.K.K.A", 13, 4, ["Tank killer", "Ground defense"]),
    makeCard(15, "Fireball", 13, 4, ["Spell", "Heavy spell"]),
    makeCard(16, "The Log", 13, 2, ["Spell", "Small spell"]),
    makeCard(17, "Skeletons", 13, 1, ["Cycle"]),
  ];
  const unownedTrap = makeCard(99, "Phoenix", 16, 4, ["Air defense"], { owned: false });

  const pool = [hog, ...unbalancedHigh, ...balancedSupport, unownedTrap];
  const result = buildAroundFavouriteCard(pool, hog.id, { strategy: "balanced", cap: 16 });
  assert.ok(result.recommendations.length > 0);
  const top = result.recommendations[0];
  assert.ok((top.avgElixir ?? 99) <= 4.5);
  assert.ok(top.cards.every((c) => c.id !== unownedTrap.id));
  assert.ok(top.cards.some((c) => c.name === "Musketeer" || c.name === "Archers"));
  assert.ok(top.specialSlots.some((s) => s.slot === "Evolution" && s.card === "Musketeer"));
});

test("strategy options apply Fast Cycle cap and explain missing requirements when unviable", () => {
  assert.deepEqual(
    FAVOURITE_STRATEGIES.map((s) => s.label),
    ["Balanced", "Aggressive", "Defensive", "Fast Cycle"],
  );

  const sample = demo();
  const musk = sample.cards.find((c) => c.name === "Musketeer" && c.owned) ?? sample.cards[0];
  const fast = buildAroundFavouriteCard(sample.catalog, musk.id, {
    strategy: "fast-cycle",
    cap: sample.cap,
  });
  assert.ok(fast.recommendations.length > 0);
  assert.ok((fast.recommendations[0].avgElixir ?? 99) <= 3.5);

  // Unviable case: no win condition in collection
  const noWinCollection = Array.from({ length: 8 }, (_, idx) =>
    makeCard(500 + idx, `Spell${idx}`, 12, 6, ["Ground defense"]),
  );
  const blocked = buildAroundFavouriteCard(noWinCollection, 500, { strategy: "fast-cycle", cap: 16 });
  assert.equal(blocked.recommendations.length, 0);
  assert.ok(blocked.issues.some((msg) => msg.includes("Win condition")));
  assert.ok(blocked.issues.some((msg) => msg.includes("Fast Cycle")));
});

test("switching strategies keeps favourite card locked while adapting supporting cards", () => {
  const sample = demo();
  const anchor = sample.cards.find((c) => c.name === "Skeleton Army" && c.owned) ?? sample.cards[0];

  const byStrategy = FAVOURITE_STRATEGIES.map((s) =>
    buildAroundFavouriteCard(sample.catalog, anchor.id, {
      strategy: s.id,
      cap: sample.cap,
      currentDeck: sample.deck,
    }),
  );

  for (const res of byStrategy) {
    assert.equal(res.anchor?.id, anchor.id);
    assert.ok(res.recommendations.length >= 1);
    for (const rec of res.recommendations) {
      assert.equal(rec.anchor.id, anchor.id);
      assert.ok(rec.cards.some((c) => c.id === anchor.id));
    }
  }

  const topDeckKeys = new Set(byStrategy.map((r) => key(r.recommendations[0].cards)));
  assert.ok(topDeckKeys.size >= 2, "Strategies should reasonably vary supporting cards around the locked favourite");
});

test("FavouriteCardBuilderPanel renders unified search combobox, character preview, strategies and playbook", () => {
  const sample = demo();
  const html = renderToStaticMarkup(
    React.createElement(FavouriteCardBuilderPanel, {
      ownedCards: sample.cards,
      currentDeck: sample.deck,
      playerCap: sample.cap,
      playerName: sample.name,
      mechanics: null,
      onUseDeck: () => {},
      initialResult: buildAroundFavouriteCard(sample.cards, sample.deck[0].id, { cap: sample.cap }),
    }),
  );
  assert.match(html, /Build Around Your Favourite Card/);
  assert.match(html, /Favourite card/);
  assert.match(html, /Locked/);
  assert.match(html, /Fast Cycle/);
  assert.match(html, /Why these 7 supporting cards/);
  assert.match(html, /How to play/);
});

test("buildAroundFavouriteCard supports Champion anchors and uses Top-50 Ranked pair synergies", () => {
  const sample = demo();
  const championPool = [
    makeCard(901, "Archer Queen", 14, 5, ["Air defense", "Tank killer"], {
      rarity: "Champion",
      hasHero: true,
      hero: true,
    }),
    ...sample.catalog,
  ];

  const built = buildAroundFavouriteCard(championPool, 901, {
    strategy: "balanced",
    cap: sample.cap,
    formUsage: {
      sampleSize: 50,
      matchSampleSize: 200,
      evolution: {},
      hero: {},
      synergies: {
        901: Object.fromEntries(sample.catalog.slice(0, 6).map((c) => [c.id, 25])),
      },
    },
  });

  assert.equal(built.issues.length, 0);
  assert.ok(built.recommendations.length >= 1);
  assert.ok(built.recommendations[0].cards.some((c) => c.id === 901 && c.specialSlot));
});
