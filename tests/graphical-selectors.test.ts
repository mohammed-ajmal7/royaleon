import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  GraphicalCheckbox,
  GraphicalNumberInput,
  GraphicalProgress,
  GraphicalRange,
} from "../src/components/GraphicalControls";
import type { Card } from "../src/lib/model";
import {
  CardPreferenceChips,
  GraphicalCardSelect,
  GraphicalSelect,
  maxElixirSelectOptions,
  minLevelSelectOptions,
  playstyleSelectOptions,
} from "../src/components/GraphicalSelect";
import { RecentPlayerTags, recordRecentPlayerTag } from "../src/components/RecentPlayerTags";

const sampleCard = (overrides: Partial<Card> = {}): Card => ({
  id: 26000000,
  name: "Knight",
  rarity: "Common",
  level: 14,
  elixir: 3,
  owned: true,
  tower: false,
  evo: true,
  hero: false,
  active: "evolution",
  roles: ["Mini tank"],
  image: "https://example.com/knight.png",
  evolutionImage: "https://example.com/knight-evo.png",
  ...overrides,
});

test("all active app screens replace plain native <select> dropdowns with graphical selectors", () => {
  const activeFiles = [
    "../src/app/page.tsx",
    "../src/components/DeckLaboratory.tsx",
    "../src/components/DeckGeneratorPreferences.tsx",
    "../src/components/EventDeckBuilderPanel.tsx",
    "../src/components/CardSortControls.tsx",
    "../src/components/ApiExplorer.tsx",
  ];
  for (const rel of activeFiles) {
    const content = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.doesNotMatch(content, /<select[\s>]/, `${rel} should not render plain native <select>`);
  }
});

test("GraphicalSelect and GraphicalCardSelect render rich visual triggers with artwork, level, and subtitles", () => {
  const html = renderToStaticMarkup(
    React.createElement("div", null,
      React.createElement(GraphicalSelect, {
        ariaLabel: "Playstyle",
        value: "balanced",
        options: playstyleSelectOptions(),
        onChange: () => {},
      }),
      React.createElement(GraphicalSelect, {
        ariaLabel: "Max elixir",
        value: 4,
        options: maxElixirSelectOptions(),
        onChange: () => {},
      }),
      React.createElement(GraphicalSelect, {
        ariaLabel: "Min level",
        value: 14,
        options: minLevelSelectOptions([sampleCard({ id: 1, level: 14 }), sampleCard({ id: 2, level: 10 })]),
        onChange: () => {},
      }),
      React.createElement(GraphicalCardSelect, {
        ariaLabel: "Must include",
        cards: [sampleCard()],
        tone: "include",
        onSelect: () => {},
      }),
      React.createElement(CardPreferenceChips, {
        cards: [sampleCard({ id: 10, name: "Hog Rider", level: 13 })],
        includeIds: [10],
        excludeIds: [],
        onRemoveInclude: () => {},
        onRemoveExclude: () => {},
      }),
    ),
  );

  assert.match(html, /Balanced/);
  assert.match(html, /Equal focus on attack and defense/);
  assert.match(html, /4 max/);
  assert.match(html, /Lv 14\+/);
  assert.match(html, /High ladder · 1 cards qualify/);
  assert.match(html, /1 available/);
  assert.match(html, /Hog Rider/);
  assert.match(html, /Lv 13/);
});

test("RecentPlayerTags persists and displays King Level, player name, trophies, and tag", () => {
  const next = recordRecentPlayerTag([], {
    tag: "VUYRP9GQL",
    name: "Ajmal",
    kingLevel: 14,
    trophies: 8420,
  });
  assert.equal(next[0]?.kingLevel, 14);
  assert.equal(next[0]?.trophies, 8420);

  const html = renderToStaticMarkup(
    React.createElement(RecentPlayerTags, {
      activeTag: "#VUYRP9GQL",
      initialEntries: next,
      onSelect: () => {},
    }),
  );
  assert.match(html, /Lv 14/);
  assert.match(html, /Ajmal/);
  assert.match(html, /8,420/);
  assert.match(html, /#VUYRP9GQL/);
});

test("small-phone stylesheet compacts forms and anchors dropdown drawers safely", () => {
  const revampCss = readFileSync(new URL("../src/app/revamp.css", import.meta.url), "utf8");
  assert.match(revampCss, /\.ri-gs-dropdown/);
  assert.match(revampCss, /@media \(max-width: 560px\)/);
  assert.match(revampCss, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/);
});

test("zero native system UI controls remain across all TSX components and routes", () => {
  const dirs = [
    new URL("../src/app/", import.meta.url),
    new URL("../src/components/", import.meta.url),
  ];
  const checkedFiles: string[] = [];
  for (const dir of dirs) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".tsx")) continue;
      checkedFiles.push(entry.name);
      const raw = readFileSync(new URL(entry.name, dir), "utf8");
      const content = raw.replace(/\/\*[\s\S]*?\*\//g, "");
      assert.doesNotMatch(content, /<select[\s>]/, `${entry.name} should not use native <select>`);
      assert.doesNotMatch(
        content,
        /type=["'](?:checkbox|radio|number|search|range|date|time|datetime-local|month|week|color|file)["']/,
        `${entry.name} should not use native OS input controls`,
      );
      assert.doesNotMatch(content, /<progress[\s>]/, `${entry.name} should not use native <progress>`);
      assert.doesNotMatch(content, /<meter[\s>]/, `${entry.name} should not use native <meter>`);
    }
  }
  assert.ok(checkedFiles.length >= 30);
});

test("GraphicalControls render accessible custom checkbox, stepper, range, and progress UI", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      "div",
      null,
      React.createElement(GraphicalCheckbox, {
        checked: true,
        label: "Compare at same level",
        onChange: () => {},
      }),
      React.createElement(GraphicalNumberInput, {
        ariaLabel: "Gold balance",
        value: 50000,
        min: 0,
        suffix: "/ 5000000",
        onChangeText: () => {},
      }),
      React.createElement(GraphicalRange, {
        ariaLabel: "Defense priority",
        value: 45,
        min: 5,
        max: 80,
        onChange: () => {},
      }),
      React.createElement(GraphicalProgress, {
        ariaLabel: "Sync progress",
        value: 3,
        max: 10,
      }),
    ),
  );
  assert.match(html, /role="checkbox"/);
  assert.match(html, /aria-checked="true"/);
  assert.match(html, /Decrease Gold balance/);
  assert.match(html, /Increase Gold balance/);
  assert.match(html, /role="slider"/);
  assert.match(html, /aria-valuenow="45"/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /width:30%/);
});
