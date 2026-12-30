import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FilterSheet, PhoneFold, PhoneMore, PhonePage, PhonePages } from "../src/components/PhoneKit";
import { BATTLE_PAGES, CLAN_PAGES, META_PAGES, PROFILE_VIEWS } from "../src/components/phonePageTabs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const h = createElement as (type: unknown, props: object | null, ...children: ReactNode[]) => ReturnType<typeof createElement>;
const pages = [{ id: "a", label: "First", icon: null }, { id: "b", label: "Second", icon: null }];

test("a paged section opens on its first page and keeps the others in the document", () => {
  const html = renderToStaticMarkup(h(PhonePages, { group: "test", label: "Parts", pages },
    h(PhonePage, { on: "a" }, "ONE"), h(PhonePage, { on: "b" }, "TWO"), h(PhonePage, { on: ["a", "b"] }, "BOTH")));
  assert.match(html, /<nav class="ri-pp-bar" aria-label="Parts">/);
  assert.match(html, /<button type="button" class="is-active" aria-current="true"><span>First/);
  assert.match(html, /<div class="ri-page is-open">ONE/);
  assert.match(html, /<div class="ri-page">TWO/);
  assert.match(html, /<div class="ri-page is-open">BOTH/);
});

test("a page outside a paged section is just its content", () => {
  assert.equal(renderToStaticMarkup(h(PhonePage, { on: "a" }, h("p", null, "Plain"))), "<p>Plain</p>");
});

test("a filter sheet says what is picked and opens from its own button", () => {
  const html = renderToStaticMarkup(h(FilterSheet, { title: "Filters", summary: "Owned", count: 2 }, "OPTIONS"));
  const id = /popoverTarget="([^"]+)"/i.exec(html)?.[1];
  assert.ok(id && html.includes(`id="${id}"`), "the button points at the sheet");
  assert.match(html, /popover="auto"/);
  assert.match(html, /<small>Owned<\/small>/);
  assert.match(html, /aria-label="2 active">2</);
  assert.match(html, /aria-label="Close filters"/);
});

test("long lists offer the rest only when there is more", () => {
  const list = (total: number) => renderToStaticMarkup(h(PhoneMore, { first: 7, total, what: "players" }, "ROWS"));
  assert.match(list(20), /Show all 20 players/);
  assert.doesNotMatch(list(7), /Show all/);
});

test("a fold tells screen readers whether it is open", () => {
  assert.match(renderToStaticMarkup(h(PhoneFold, { as: "nav", label: "Tools", icon: null }, "LINKS")), /<nav class="ri-pf" aria-label="Tools">.*aria-expanded="false"/);
});
