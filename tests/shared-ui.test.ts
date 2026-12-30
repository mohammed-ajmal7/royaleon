import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button, CardImage, CountUp, EmptyState, Fill, Modal, Notice, PanelHead, SearchField, Segment, Segmented } from "../src/components/ui";
import { demo } from "../src/lib/demo";
import { runDeckJob } from "../src/lib/deckJobs";

const root = new URL("../src/", import.meta.url);
// These are only reachable from the retired LegacyWorkspace.
const retired = new Set(["LegacyWorkspace.tsx", "EventDeckBuilderPanel.tsx", "DeckItemView.tsx", "CardDetails.tsx", "CoverageDeckBuilderPanel.tsx"]);
const screens = [
  ...readdirSync(new URL("components", root)).filter((name) => name.endsWith(".tsx") && !retired.has(name) && name !== "ui.tsx").map((name) => "components/" + name),
  "app/page.tsx",
].map((path) => [path, readFileSync(new URL(path, root), "utf8")] as const);

test("screens use the shared building blocks instead of their own copies", () => {
  for (const [path, source] of screens) {
    assert.doesNotMatch(source, /<(button|a)\b[^>]*className="(ri-button|ri-button-secondary|ri-text-button)[ "]/, path + ": use Button or ButtonLink");
    assert.doesNotMatch(source, /<button[^>]*className="btn[ "]/, path + ": use Button");
    assert.doesNotMatch(source, /className=\{"ri-chip/, path + ": use Pill");
    assert.doesNotMatch(source, /className="[^"]*ri-ownership-toggle/, path + ": use Segmented");
    assert.doesNotMatch(source, /<(div|p)[^>]*className="ri-(alert|empty)"/, path + ": use Notice or EmptyState");
    assert.doesNotMatch(source, /aria-modal=/, path + ": use Modal");
  }
});

test("a busy button cannot be pressed twice and says it is working", () => {
  const html = renderToStaticMarkup(createElement(Button, { busy: true, variant: "secondary" }, "Sync"));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /disabled=""/);
  assert.match(html, /ri-elixir-spin/);
});

test("switches expose which choice is picked", () => {
  const html = renderToStaticMarkup(createElement(Segmented, { label: "Sort", children: [
    createElement(Segment, { key: "a", active: true }, "Wins"), createElement(Segment, { key: "b", active: false }, "Losses"),
  ] }));
  assert.match(html, /role="group" aria-label="Sort"/);
  assert.match(html, /aria-pressed="true" class="is-active">Wins/);
  assert.match(html, /aria-pressed="false"[^>]*>Losses/);
});

test("messages, headings, search and dialogs are labelled", () => {
  assert.match(renderToStaticMarkup(createElement(Notice, { onRetry: () => {} }, "Offline")), /role="alert".*Offline.*Try again/);
  assert.match(renderToStaticMarkup(createElement(EmptyState, { title: "Nothing yet" })), /<strong>Nothing yet<\/strong>/);
  assert.match(renderToStaticMarkup(createElement(PanelHead, { title: "Clan", level: 3, id: "c" })), /<h3 id="c">Clan<\/h3>/);
  assert.match(renderToStaticMarkup(createElement(SearchField, { label: "Find", placeholder: "Name", value: "x", onChange: () => {} })), /aria-label="Clear: Find"/);
  assert.match(renderToStaticMarkup(createElement(Modal, { label: "Vault", onClose: () => {}, children: "Body" })), /<dialog[^>]*aria-label="Vault"/);
});

test("numbers, bars and pictures are complete before any script runs", () => {
  assert.match(renderToStaticMarkup(createElement(CountUp, null, "1,23,456")), />1,23,456</);
  assert.match(renderToStaticMarkup(createElement(Fill, { pct: 140 })), /width:100%/);
  assert.match(renderToStaticMarkup(createElement(CardImage, { src: "/a.png" })), /data-art="loading"/);
});

test("every deck job survives the trip to and from the worker", () => {
  const sample = demo();
  const jobs = [
    runDeckJob("favourite", [sample.cards, [sample.deck[0].id, sample.deck[1].id], { cap: sample.cap }]),
  ];
  for (const result of jobs) assert.deepEqual(structuredClone(result), result);
});
