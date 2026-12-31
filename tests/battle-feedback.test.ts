import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as glyphs from "../src/components/GameGlyphs";
import { arenaCueFor } from "../src/lib/arenaSound";
import { swipeStep } from "../src/lib/swipeTabs";

const root = new URL("../", import.meta.url);
const inPublic = (path: string) => existsSync(new URL("public" + path, root));

test("every glyph renders a sprite that ships with the app", () => {
  for (const [name, Glyph] of Object.entries(glyphs)) {
    const html = renderToStaticMarkup(React.createElement(Glyph, { size: 14 }));
    const files = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(files.length, name + " has no sprite");
    for (const file of files) assert.ok(inPublic(file), `${name} points at a missing file: ${file}`);
    assert.match(html, /aria-hidden="true"/, name + " must stay out of the accessibility tree");
  }
});

test("live screens use game sprites instead of line icons", () => {
  const folder = new URL("src/components/", root);
  const sources = readdirSync(folder).filter((file) => file.endsWith(".tsx") && file !== "LegacyWorkspace.tsx");
  for (const file of sources) assert.doesNotMatch(readFileSync(new URL(file, folder), "utf8"), /lucide-react/, file);
  assert.doesNotMatch(readFileSync(new URL("src/app/page.tsx", root), "utf8"), /lucide-react/);
});

test("every interface sound ships with the app", () => {
  const source = readFileSync(new URL("src/lib/arenaSound.ts", root), "utf8");
  const files = [...source.matchAll(/"([a-z]+\.(?:wav|mp3))"/g)].map((match) => match[1]);
  assert.equal(files.length, 11);
  for (const file of files) assert.ok(inPublic("/sfx/" + file), file);
});

type Fake = { tag: string; attrs?: Record<string, string>; parent?: Fake };

/** Smallest DOM stand-in that answers the selectors arenaCueFor asks for. */
function element(node: Fake): Element {
  const matchesOne = (item: Fake, selector: string): boolean => {
    const attribute = selector.match(/^(\w+)?\[([\w-]+)(?:='([^']*)')?\]$/);
    if (attribute) {
      const [, tag, name, value] = attribute;
      const actual = item.attrs?.[name];
      return (!tag || tag === item.tag) && actual !== undefined && (value === undefined || actual === value);
    }
    if (selector.startsWith(".")) return (item.attrs?.class ?? "").split(" ").includes(selector.slice(1));
    return item.tag === selector;
  };
  const matches = (item: Fake, selectors: string) => selectors.split(",").some((part) => matchesOne(item, part.trim()));
  return {
    matches: (selectors: string) => matches(node, selectors),
    closest(selectors: string) {
      for (let item: Fake | undefined = node; item; item = item.parent) if (matches(item, selectors)) return element(item);
      return null;
    },
    getAttribute: (name: string) => node.attrs?.[name] ?? null,
    hasAttribute: (name: string) => node.attrs?.[name] !== undefined,
  } as unknown as Element;
}

test("each click gets a cue that matches what the control does", () => {
  const cue = (node: Fake) => arenaCueFor(element(node)).sound;
  assert.equal(cue({ tag: "button" }), "press");
  assert.equal(cue({ tag: "svg", parent: { tag: "button", parent: { tag: "nav" } } }), "tab");
  assert.equal(cue({ tag: "button", attrs: { "aria-expanded": "false" } }), "open");
  assert.equal(cue({ tag: "button", attrs: { "aria-expanded": "true" } }), "close");
  assert.equal(cue({ tag: "summary", parent: { tag: "details", attrs: { open: "" } } }), "close");
  assert.equal(cue({ tag: "summary", parent: { tag: "details" } }), "open");
  assert.equal(cue({ tag: "button", attrs: { "aria-label": "Close card details" } }), "close");
  assert.equal(cue({ tag: "button", attrs: { role: "switch" } }), "tick");
  assert.equal(cue({ tag: "button", attrs: { class: "ri-card" } }), "card");
  assert.equal(cue({ tag: "button", attrs: { "data-sfx": "coins" } }), "coins");
  assert.equal(cue({ tag: "button", attrs: { "data-sfx": "constructor" } }), "press");
  assert.deepEqual(arenaCueFor(element({ tag: "p" })), { sound: "tick", volume: 0.3, interactive: false });
});

test("only a deliberate sideways flick changes section", () => {
  const base = { startX: 200, startY: 400, endX: 200, endY: 400, elapsedMs: 180, viewportWidth: 390 };
  assert.equal(swipeStep({ ...base, endX: 90 }), 1);
  assert.equal(swipeStep({ ...base, endX: 310 }), -1);
  assert.equal(swipeStep({ ...base, endX: 150 }), 0, "too short");
  assert.equal(swipeStep({ ...base, endX: 90, endY: 480 }), 0, "mostly a scroll");
  assert.equal(swipeStep({ ...base, endX: 90, elapsedMs: 900 }), 0, "a slow drag");
  assert.equal(swipeStep({ ...base, startX: 10, endX: 200 }), 0, "browser back gesture");
});
