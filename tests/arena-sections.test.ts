import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OverviewActivity } from "../src/components/OverviewActivity";
import { SectionBanner } from "../src/components/SectionBanner";
import type { Battle, Snapshot } from "../src/lib/model";

const h = React.createElement;
const player = { tag: "#TEST", name: "Tester", trophies: 5268, cards: [], catalog: [], deck: [], battles: [] } as unknown as Snapshot;

test("section banner shows only facts backed by loaded data", () => {
  const guest = renderToStaticMarkup(h(SectionBanner, { tab: "Battles", player: null, record: { wins: 3, losses: 1 }, children: h("h1", null, "Battles") }));
  assert.match(guest, /<h1>Battles<\/h1>/);
  assert.doesNotMatch(guest, /Win rate/);

  const empty = renderToStaticMarkup(h(SectionBanner, { tab: "Battles", player, record: { wins: 0, losses: 0 }, children: h("h1", null, "Battles") }));
  assert.doesNotMatch(empty, /Win rate/);

  const loaded = renderToStaticMarkup(h(SectionBanner, { tab: "Battles", player, record: { wins: 3, losses: 1 }, children: h("h1", null, "Battles") }));
  assert.match(loaded, /3W–1L/);
  assert.match(loaded, /75%/);
});

test("overview activity explains an empty battle log instead of inventing matches", () => {
  const html = renderToStaticMarkup(h(OverviewActivity, {
    player, collection: [], savedBoosts: {}, battles: [] as Battle[], nowMs: Date.UTC(2026, 11, 29),
    onOpenBattles() {}, onOpenAlert() {},
  }));
  assert.match(html, /Recent battles/);
  assert.match(html, /No battles in this profile yet/);
  assert.doesNotMatch(html, /Victory|Defeat/);
});
