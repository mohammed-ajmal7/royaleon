import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { demo } from "../src/lib/demo";
import { parseLiveEventRuleset, recommendEventDecks } from "../src/lib/eventDeckBuilder";
import { EventDeckBuilderPanel } from "../src/components/EventDeckBuilderPanel";

test("parseLiveEventRuleset detects constructibility, speed modes, caps and banned cards", () => {
  const triple = parseLiveEventRuleset({
    title: "Triple Elixir Challenge",
    gameMode: { name: "TripleElixir" },
    bannedCards: [{ id: 26000000, name: "Knight" }],
  }, 0);
  assert.equal(triple.constructible, true);
  assert.equal(triple.levelCap, 11);
  assert.equal(triple.focus, "heavy-push");
  assert.deepEqual(triple.bannedCardIds, [26000000]);

  const draft = parseLiveEventRuleset({
    title: "Mega Draft Event",
    gameMode: { name: "Draft_FixedDeckOrder" },
  }, 1);
  assert.equal(draft.constructible, false);
  assert.ok(draft.nonConstructibleReason);
});

test("recommendEventDecks builds owned-card legal decks honoring event cap and bans", () => {
  const sample = demo();
  const bannedCard = sample.cards.find((c) => !c.roles.includes("Win condition") && c.owned);
  const ruleset = parseLiveEventRuleset({
    title: "Sudden Death Cup",
    gameMode: { name: "SuddenDeath" },
    bannedCards: bannedCard ? [{ id: bannedCard.id, name: bannedCard.name }] : [],
  }, 0);

  const recs = recommendEventDecks(sample.cards, sample.deck, ruleset, sample.cap, null);
  assert.ok(recs.length >= 1);
  for (const rec of recs) {
    assert.equal(rec.cards.length, 8);
    assert.ok(rec.cards.every((c) => c.owned && !c.tower));
    if (bannedCard) assert.ok(rec.cards.every((c) => c.id !== bannedCard.id));
    assert.ok((rec.effectiveAvgLevel ?? 0) <= 11);
  }
});

test("EventDeckBuilderPanel renders live event and fallback rules cleanly", () => {
  const sample = demo();
  const html = renderToStaticMarkup(
    React.createElement(EventDeckBuilderPanel, {
      ownedCards: sample.cards,
      currentDeck: sample.deck,
      playerCap: sample.cap,
      mechanics: null,
      onUseDeck: () => {},
      initialEvents: [{ title: "Sudden Death Event", gameMode: { name: "SuddenDeath" } }],
    }),
  );
  assert.match(html, /Event-Specific Deck Builder/);
  assert.match(html, /Sudden Death Event/);
  assert.match(html, /Live API Event/);
  assert.match(html, /Event option 1/);
});

test("recommendEventDecks preserves Evolution/Hero special slots and supports Champions", () => {
  const sample = demo();
  const cardsWithSpecials = sample.cards.map((c, idx) =>
    c.name === "Knight" || c.name === "Archers" || idx === 0
      ? { ...c, evo: true, hasEvolution: true }
      : c,
  );
  const ruleset = parseLiveEventRuleset({
    title: "Classic Challenge",
    gameMode: { name: "ClassicChallenge" },
  }, 0);

  const recs = recommendEventDecks(cardsWithSpecials, sample.deck, ruleset, sample.cap, null, {
    formUsage: {
      sampleSize: 50,
      matchSampleSize: 200,
      evolution: {},
      hero: {},
      cards: {},
      cardMatches: Object.fromEntries(cardsWithSpecials.map((c) => [c.id, 40])),
      cardWins: Object.fromEntries(cardsWithSpecials.map((c) => [c.id, 26])),
    },
  });
  assert.ok(recs.length >= 1);
  const hasAssignedSlot = recs.some((r) => r.cards.some((c) => Boolean(c.specialSlot)));
  assert.ok(hasAssignedSlot, "Event recommendations must preserve specialSlot assignments");
});
