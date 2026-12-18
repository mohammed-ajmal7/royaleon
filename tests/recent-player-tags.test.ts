import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  MAX_RECENT_PLAYER_TAGS,
  normalizePlayerTag,
  recordRecentPlayerTag,
  RecentPlayerTags,
  type RecentPlayerEntry,
} from "../src/components/RecentPlayerTags";

test("recordRecentPlayerTag deduplicates, normalizes, and caps at 7 recent tags", () => {
  assert.equal(MAX_RECENT_PLAYER_TAGS, 7);
  assert.equal(normalizePlayerTag(" vgjyqyg0q "), "#VGJYQYG0Q");

  let list: RecentPlayerEntry[] = [];
  for (let i = 1; i <= 9; i++) {
    list = recordRecentPlayerTag(list, { tag: `TAG${i}`, name: `Player${i}` });
  }
  assert.equal(list.length, 7);
  assert.equal(list[0].tag, "#TAG9");
  assert.equal(list[6].tag, "#TAG3");

  // Re-searching an existing tag moves it to the front without duplicating.
  list = recordRecentPlayerTag(list, { tag: "#tag4", name: "Player4Updated" });
  assert.equal(list.length, 7);
  assert.equal(list[0].tag, "#TAG4");
  assert.equal(list[0].name, "Player4Updated");
});

test("RecentPlayerTags renders recent pills and Quick Actions CTA uses pill styling", () => {
  const html = renderToStaticMarkup(
    React.createElement(RecentPlayerTags, {
      activeTag: "#VGJYQYG0Q",
      onSelect: () => {},
      initialEntries: [
        { tag: "#VGJYQYG0Q", name: "Ajmal" },
        { tag: "#2ABC", name: "Tester" },
      ],
    }),
  );
  assert.match(html, /Recent/);
  assert.match(html, /Ajmal/);
  assert.match(html, /#VGJYQYG0Q/);
  assert.match(html, /#2ABC/);

  const css = readFileSync(new URL("../src/app/profile-quick-actions.css", import.meta.url), "utf8");
  assert.match(css, /\.ri-pqa-cta\s*\{[\s\S]*border-radius:\s*999px/);
});
