import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DeckResultCard } from "../src/components/DeckResultCard";
import { DecksHub } from "../src/components/DecksHub";
import { CardWishes } from "../src/components/CardPicker";
import { DeckStage } from "../src/components/DeckStage";
import { StepSlider } from "../src/components/FinderKit";
import type { Card } from "../src/lib/model";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const deck = (from: number): Card[] =>
  Array.from({ length: 8 }, (_, index) => ({
    id: from + index, name: "Card " + (from + index), rarity: "common", level: 11, elixir: 3, owned: true,
    tower: false, evo: false, hero: false, active: "base", roles: [],
  }) as unknown as Card);
const noop = () => {};

test("the Decks section opens on the finder, with the selected deck above it", () => {
  const html = renderToStaticMarkup(
    createElement(DecksHub, { deck: deck(1), inGameDeck: deck(1), summary: { avg: 3, cycle: 10 }, onRestore: noop, finder: createElement("i", null, "FINDER"), children: "ANALYSIS" }),
  );
  assert.ok(html.indexOf("Selected deck") < html.indexOf("FINDER"));
  assert.match(html, /<div class="ri-decks-pane" hidden="">ANALYSIS/);
  assert.match(html, /Equipped in game/);
  assert.doesNotMatch(html, /Restore/);
});

test("a deck picked from a finder can be put back", () => {
  const html = renderToStaticMarkup(
    createElement(DecksHub, { deck: deck(20), inGameDeck: deck(1), summary: null, onRestore: noop, finder: null, children: null }),
  );
  assert.match(html, /Different from your in-game deck/);
  assert.match(html, /Restore/);
});

test("a result shows eight cards and its score, and builds the reasoning only when asked", () => {
  let built = 0;
  const html = renderToStaticMarkup(
    createElement(DeckResultCard, {
      rank: 1, title: "Hog Cycle", score: { value: 91.4, label: "Match" }, stats: [{ label: "Avg elixir", value: "3.00" }],
      cards: deck(1), selected: false, onUse: noop,
      sections: [{ id: "play", label: "How to play", render: () => { built++; return "PLAYBOOK"; } }],
    }),
  );
  assert.equal(html.match(/class="ri-tile[ "]/g)?.length, 8);
  assert.match(html, /Hog Cycle, Match 91 of 100/);
  assert.match(html, /aria-expanded="false"[^>]*>.*How to play/);
  assert.equal(built, 0);
  assert.doesNotMatch(html, /PLAYBOOK/);
});

test("step sliders announce the named step, not its position", () => {
  const html = renderToStaticMarkup(
    createElement(StepSlider, { label: "Max elixir", ariaLabel: "Max elixir", value: 4, onChange: noop, options: [{ value: 3, label: "3 max" }, { value: 4, label: "4 max", subtitle: "Balanced" }] }),
  );
  assert.match(html, /role="slider"/);
  assert.match(html, /aria-valuetext="4 max\. Balanced"/);
});

test("all five builders are made of the same parts", () => {
  for (const file of ["GlobalDeckFinderStudio", "FavouriteCardBuilderPanel", "CollectionDeckBuilderPanel", "MostSyncingDeckBuilderPanel", "ExcellentDeckBuilderPanel"]) {
    const source = read(`components/${file}.tsx`);
    // Decks ranked by real games share one view; it holds the same stage and card as the others.
    const parts = ["BuilderLayout", "FinderIntro", ...(file === "GlobalDeckFinderStudio" ? ["WinDecks"] : file === "FavouriteCardBuilderPanel" ? ["DeckStage", "DeckResultCard"] : ["ForgeDecks", "ForgeButton"])];
    for (const part of parts) assert.match(source, new RegExp("<" + part), `${file}: ${part}`);
    assert.doesNotMatch(source, /<(button|input|img|nav|dialog)\b/, file + ": use the shared kit");
  }
  assert.match(read("components/FavouriteCardBuilderPanel.tsx"), /<WinDecks/);
  // Decks that played test matches share another one.
  for (const view of ["WinDecks", "ForgeDecks"]) for (const part of ["DeckStage", "DeckResultCard", "SwapDrawer"]) assert.match(read(`components/${view}.tsx`), new RegExp("<" + part), view);
});

test("the deck rail opens on the first deck and says which one is in use", () => {
  const decks = [1, 20].map((from, index) => ({ id: "d" + from, rank: index + 1, title: "Deck " + from, score: 90 - index, cards: deck(from) }));
  const html = renderToStaticMarkup(
    createElement(DeckStage, { decks, currentDeck: deck(20), batch: 1, children: (index: number) => "OPEN " + index }),
  );
  assert.match(html, /role="tab" aria-selected="true"[^>]*aria-label="Deck 1: Deck 1, score 90"/);
  assert.match(html, /aria-selected="false"[^>]*aria-label="Deck 2: Deck 20, score 89"/);
  assert.match(html, /OPEN 0/);
  assert.equal(html.match(/aria-label="Selected"/g)?.length, 1);
});

test("cards to use and leave out sit in the eight slots of a deck", () => {
  const html = renderToStaticMarkup(createElement(CardWishes, { cards: deck(1), include: [1, 2], exclude: [3], onChange: noop }));
  assert.match(html, /2\/8/);
  assert.equal(html.match(/Add a card to slot/g)?.length, 6);
  assert.match(html, /is-without[^>]*title="Remove Card 3"/);
  assert.match(html, /Clear all/);
});

test("a deck shows which cards would change", () => {
  const next = [...deck(1).slice(0, 7), deck(30)[0]];
  const html = renderToStaticMarkup(createElement(DeckResultCard, { rank: 1, title: "T", score: { value: 80, label: "Fit" }, stats: [], cards: next, selected: false, compareTo: deck(1), onUse: noop }));
  assert.match(html, /Changes 1 of your 8 cards/);
});
