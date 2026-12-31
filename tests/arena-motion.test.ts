import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const css = read("app/arena/motion.css");
const driver = read("components/ArenaMotion.tsx");
const moves = read("lib/arenaMoves.ts");

test("motion is the last stylesheet and every loop can be switched off", () => {
  const imports = [...read("app/layout.tsx").matchAll(/import "\.\/arena\/([a-z]+)\.css"/g)].map((match) => match[1]);
  assert.deepEqual(imports.slice(-3), ["adapt", "phone", "motion"]);
  // Endless loops live inside a no-preference block, and answer to the Battle effects switch.
  for (const line of css.split("\n").filter((row) => /\binfinite\b/.test(row) && !row.startsWith("  .ri-embers"))) {
    if (/^\s+transform-origin/.test(line)) continue;
    assert.match(line, /html:not\(\[data-effects="off"\]\)/, line);
  }
  let depth = 0;
  let allowed = false;
  for (const line of css.split("\n")) {
    if (depth === 0) allowed = /prefers-reduced-motion:no-preference/.test(line);
    if (/\binfinite\b/.test(line)) assert.ok(allowed, "loops under reduced motion: " + line);
    depth += (line.match(/\{/g)?.length ?? 0) - (line.match(/\}/g)?.length ?? 0);
  }
  assert.match(read("components/ThemeProvider.tsx"), /dataset\.effects = effects \? "on" : "off"/);
});

test("entrances never hide content in CSS, and respect the person's settings", () => {
  assert.doesNotMatch(css, /data-reveal/);
  assert.match(driver, /if \(!main \|\| !effects \|\| calm\.matches\) return;/);
  assert.match(driver, /if \(!effects \|\| !able\.matches\) return;/);
  assert.match(driver, /fill: "backwards"/);
  assert.doesNotMatch(driver, /fill: "(forwards|both)"/);
});

test("a page change is covered by the veil, and is instant where nothing is drawn", async () => {
  const page = read("app/page.tsx");
  // Outside the shell, so the blur also covers the floating theme and sound buttons.
  assert.match(page, /<ArenaVeil\/><div className="ri-shell"/);
  assert.match(page, /<ArenaMotion\/>/);
  assert.match(read("lib/sections.ts"), /turnPage\(/);
  // A view transition holds the last frame until the new page is built, which looks like a freeze.
  assert.doesNotMatch(moves + css, /startViewTransition|view-transition/);
  // The veil lifts and held entrances play even if the update throws.
  assert.match(moves, /finally \{[\s\S]*setVeil\(\{ shown: false \}\);[\s\S]*animation\.play\(\)/);

  const scope = globalThis as Record<string, unknown>;
  const names = ["document", "window", "requestAnimationFrame", "HTMLElement"];
  const before = Object.fromEntries(names.map((name) => [name, scope[name]]));
  const { turnPage, readVeil } = await import("../src/lib/arenaMoves");
  let turned = 0;
  const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
  try {
    scope.window = { setTimeout, matchMedia: () => ({ matches: true }) };
    scope.requestAnimationFrame = (run: () => void) => setTimeout(run, 4);
    scope.document = { documentElement: { dataset: {} }, visibilityState: "hidden", querySelector: () => null, querySelectorAll: () => [] };
    turnPage({ section: "cards", label: "Cards" }, () => turned++);
    assert.equal(turned, 1);
    assert.equal(readVeil().shown, false);

    (scope.document as { visibilityState: string }).visibilityState = "visible";
    turnPage({ section: "cards", label: "Cards" }, () => turned++);
    turnPage({ section: "meta", label: "Meta" }, () => turned++);
    assert.deepEqual([turned, readVeil().shown, readVeil().label], [1, true, "Meta"]);
    await pause(700);
    assert.deepEqual([turned, readVeil().shown], [3, false]);
  } finally {
    Object.assign(scope, before);
  }
});

test("closed match details are not built, and the sound device opens before the first tap", () => {
  assert.match(read("app/page.tsx"), /<Unfold className=\{"ri-battle"/);
  assert.match(read("components/ui.tsx"), /\{met && children\(\)\}/);
  assert.match(read("lib/arenaSound.ts"), /primed = true;[^]*?openContext\(\);/);
  assert.match(read("lib/arenaSound.ts"), /!unlocked \|\| !context/);
  assert.match(read("components/CommandHeader.tsx"), /shown \? name\.toLowerCase\(\) === section/);
});

test("every length measured against the screen allows for the app's own scale", () => {
  const read = (path: string) => readFileSync(new URL("../src/app/" + path, import.meta.url), "utf8");
  const adapt = read("arena/adapt.css");
  assert.match(adapt, /\.ri-shell, \.ri-gates, \.ri-veil, \.ri-theme-toggle \{ zoom:var\(--z, 1\); \}/);
  assert.match(adapt, /\.royal-app \{ --z:1; \}/);
  // `zoom` multiplies dvh and vw again, so a sheet that forgets to divide opens taller than the screen.
  for (const sheet of ["home", "kit", "shell", "surfaces"]) {
    for (const [rule] of read("arena/" + sheet + ".css").matchAll(/(?:max-|min-)?(?:height|width):[^;{}]*\d(?:dvh|vw)\b[^;{}]*/g)) {
      assert.match(rule, /var\(--z, 1\)/, sheet + ": " + rule);
    }
  }
});
