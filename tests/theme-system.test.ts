import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("theme system defaults to the Night arena and persists the user's explicit choice",()=>{
  const layout=readFileSync(new URL("../src/app/layout.tsx",import.meta.url),"utf8");
  const provider=readFileSync(new URL("../src/components/ThemeProvider.tsx",import.meta.url),"utf8");
  const theme=readFileSync(new URL("../src/app/theme.css",import.meta.url),"utf8");

  assert.match(layout,/<html lang="en" data-theme="dark"/);
  assert.match(layout,/localStorage\.getItem\("royaleon-theme"\)/);
  assert.match(layout,/suppressHydrationWarning/);
  assert.match(layout,/saved==="light"\?"light":"dark"/);
  assert.match(layout,/import "\.\/theme\.css"/);
  assert.match(provider,/useState<Theme>\("dark"\)/);
  assert.match(provider,/localStorage\.setItem\("royaleon-theme", next\)/);
  assert.match(provider,/root\.dataset\.theme = theme/);
  assert.match(provider,/meta\[name="theme-color"\]/);
  assert.match(theme,/:root,[\s\S]*html\[data-theme="light"\]/);
  assert.match(theme,/html\[data-theme="dark"\]/);
  assert.match(theme,/--ri-bg:/);
  assert.match(theme,/--ri-paper:/);
  assert.match(theme,/--ri-text:/);
  assert.match(theme,/--ri-sub:/);
  assert.match(theme,/--ri-border:/);
});

test("shared theme layer covers the dashboard, Advanced workspace and card inspector",()=>{
  const theme=readFileSync(new URL("../src/app/theme.css",import.meta.url),"utf8");
  for(const selector of [
    ".ri-panel",".ri-profile",".ri-overview-stats",".ri-deck-tile",
    ".ri-battles",".ri-api-table",".ri-cards-toolbar",".ri-generator-hint",
    ".royal-app .sidebar",".royal-app .smart-overview",".royal-app .self-lab-candidate",
    ".royal-app .deck-play-phase",".royal-app .modal",".royal-app .toast",
    ".ri-card-dialog.ri-inspector",".ri-level-panel",".ri-inspector-table",
    ".ri-inspector-owned-equation"
  ]) assert.ok(theme.includes(selector),"Missing theme coverage: "+selector);
  assert.match(theme,/html\[data-theme="light"\] \.royal-app/);
  assert.match(theme,/html\[data-theme="dark"\] \.royal-app/);
  assert.match(theme,/prefers-reduced-motion/);
  assert.match(theme,/env\(safe-area-inset-bottom\)/);
});


test("all global styles load centrally: component sheets, then tokens, then the arena layer",()=>{
  const layout=readFileSync(new URL("../src/app/layout.tsx",import.meta.url),"utf8");
  const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
  const advanced=readFileSync(new URL("../src/app/advanced/page.tsx",import.meta.url),"utf8");
  const inspector=readFileSync(new URL("../src/components/CollectionCardDetails.tsx",import.meta.url),"utf8");
  const elixir=readFileSync(new URL("../src/components/ElixirIcon.tsx",import.meta.url),"utf8");

  const themeIndex=layout.indexOf('import "./theme.css"');
  assert.ok(themeIndex>layout.indexOf('import "./advanced/workspace.css"'));
  assert.ok(themeIndex>layout.indexOf('import "../components/collection-card-details.css"'));
  assert.ok(themeIndex>layout.indexOf('import "../components/elixir-icon.css"'));
  for(const sheet of ["shell","surfaces","cards","sections","battle","forge"])
    assert.ok(layout.indexOf('import "./arena/'+sheet+'.css"')>themeIndex,"Arena layer must follow the tokens: "+sheet);
  for(const source of [page,advanced,inspector,elixir])
    assert.ok(!source.includes(".css"));
});

test("theme control waits for the bootstrapped palette and stays synchronized across tabs",()=>{
  const provider=readFileSync(new URL("../src/components/ThemeProvider.tsx",import.meta.url),"utf8");
  assert.match(provider,/root\.dataset\.theme = theme/);
  assert.match(provider,/meta\[name="theme-color"\]/);
  assert.match(provider,/setReady\(true\)/);
  assert.match(provider,/\{ready && \(/);
  assert.match(provider,/window\.addEventListener\("storage", syncFromOtherTab\)/);
  assert.match(provider,/applyTheme\(next\);\s*setTheme\(next\)/);
});
