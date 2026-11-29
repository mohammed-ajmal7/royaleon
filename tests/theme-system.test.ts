import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("theme system defaults to white and persists the user's explicit choice",()=>{
  const layout=readFileSync(new URL("../src/app/layout.tsx",import.meta.url),"utf8");
  const provider=readFileSync(new URL("../src/components/ThemeProvider.tsx",import.meta.url),"utf8");
  const theme=readFileSync(new URL("../src/app/theme.css",import.meta.url),"utf8");

  assert.match(layout,/<html lang="en" data-theme="light"/);
  assert.match(layout,/localStorage\.getItem\("royaleon-theme"\)/);
  assert.match(layout,/suppressHydrationWarning/);
  assert.match(layout,/import "\.\/theme\.css"/);
  assert.match(provider,/useState<Theme>\("light"\)/);
  assert.match(provider,/localStorage\.setItem\("royaleon-theme", next\)/);
  assert.match(provider,/document\.documentElement\.dataset\.theme = next/);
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
