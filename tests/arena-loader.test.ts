import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArenaGates, ArenaLoader, ElixirBar, ElixirSpinner, ShapeLoader } from "../src/components/ArenaLoader";
import { DEFAULT_CAST, fullCast } from "../src/lib/loaderCast";
import { cardCutout } from "../src/lib/playerSignature";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("every loader announces itself and keeps its artwork out of the accessibility tree", () => {
  for (const variant of ["stage", "deck"] as const) {
    const html = renderToStaticMarkup(createElement(ArenaLoader, { variant, label: "Calling your clan" }));
    assert.match(html, /role="status" aria-busy="true"/);
    assert.match(html, /<strong>Calling your clan<\/strong>/);
    assert.match(html, /aria-hidden="true"/);
  }
  assert.equal(renderToStaticMarkup(createElement(ShapeLoader, { count: 4, label: "Loading events" })).match(/<b>/g)?.length, 4);
  assert.match(renderToStaticMarkup(createElement(ElixirSpinner)), /aria-hidden="true"/);
});

test("the elixir bar only claims progress it was given", () => {
  const known = renderToStaticMarkup(createElement(ElixirBar, { progress: { done: 30, total: 120 }, label: "Scanning" }));
  assert.match(known, /role="progressbar"/);
  assert.match(known, /aria-valuenow="25"/);
  const unknown = renderToStaticMarkup(createElement(ElixirBar, {}));
  assert.doesNotMatch(unknown, /progressbar|aria-valuenow/);
  assert.match(unknown, /is-charging/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(ElixirBar, { progress: { done: 0, total: 0 } })), /progressbar/);
});

test("three characters with artwork always take the stage", () => {
  assert.ok(DEFAULT_CAST.every((name) => cardCutout(name)));
  assert.deepEqual(fullCast([]), [...DEFAULT_CAST]);
  assert.deepEqual(fullCast(["Archers", "Valkyrie"]), ["Archers", "Valkyrie", "Mega Knight"]);
});

test("the gates are in the first HTML and name a saved player", () => {
  const props = { booted: false, loading: false, target: "", accounts: [{ tag: "#2PP", name: "Rival" }] };
  assert.match(renderToStaticMarkup(createElement(ArenaGates, props)), /Entering the arena/);
  assert.match(renderToStaticMarkup(createElement(ArenaGates, { ...props, booted: true, loading: true, target: "2pp" })), /Rival enters the arena/);
});

test("gates can never trap the visitor", () => {
  assert.match(read("src/app/arena/loader.css"), /loader-failsafe 0s linear 14s forwards/);
  assert.match(read("src/app/layout.tsx"), /<noscript><style>\{"\.ri-gates\{display:none!important\}"\}/);
  assert.match(read("src/components/ArenaLoader.tsx"), /MAX_WAIT_MS = 8000/);
});

test("deck builds run in a worker, so the loader keeps moving", () => {
  const favourite = read("src/components/FavouriteCardBuilderPanel.tsx");
  assert.match(favourite, /useDeckResult\(/);
  assert.match(favourite, /<ArenaLoader (reveal )?variant="deck"/);
  assert.doesNotMatch(favourite, /(generateSelfMadeDecks|buildAroundFavouriteCard)\(/);
  // Three builders play matches in several workers and show them live.
  for (const file of ["CollectionDeckBuilderPanel", "MostSyncingDeckBuilderPanel", "ExcellentDeckBuilderPanel"]) assert.match(read(`src/components/${file}.tsx`), /useForgeDecks\([\s\S]*<ForgeDecks/, file);
  assert.match(read("src/components/ForgeDecks.tsx"), /useForge<"decks">\(true\)[\s\S]*<ForgeLive progress=/);
  assert.match(read("src/components/ForgeReport.tsx"), /<ArenaLoader reveal variant="deck"/);
  assert.match(read("src/lib/battle/useForge.ts"), /new Worker\(new URL\("\.\/forge\.worker\.ts", import\.meta\.url\)/);
  assert.match(read("src/lib/useDeckJob.ts"), /new Worker\(new URL\("\.\/deckJobs\.worker\.ts", import\.meta\.url\)/);
});

test("no reachable screen falls back to a bare loading paragraph or spinning icon", () => {
  // These are only reachable from the retired LegacyWorkspace.
  const retired = new Set(["LegacyWorkspace.tsx", "EventDeckBuilderPanel.tsx", "DeckItemView.tsx", "CardDetails.tsx", "CoverageDeckBuilderPanel.tsx"]);
  for (const file of readdirSync(new URL("../src/components", import.meta.url)).filter((name) => name.endsWith(".tsx") && !retired.has(name))) {
    const source = read("src/components/" + file);
    assert.doesNotMatch(source, /<p[^>]*>\s*(Loading|Fetching|Scanning)\b/, file);
    assert.doesNotMatch(source, /is-spinning|ri-spin\b/, file);
  }
});
