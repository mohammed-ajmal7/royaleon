import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
const commandHeader=readFileSync(new URL("../src/components/CommandHeader.tsx",import.meta.url),"utf8");
const nav=readFileSync(new URL("../src/components/ArenaNav.tsx",import.meta.url),"utf8");
const pageShell=page+"\n"+commandHeader+"\n"+nav;
const collectionBuilder=readFileSync(new URL("../src/components/CollectionDeckBuilderPanel.tsx",import.meta.url),"utf8");
const sections=readFileSync(new URL("../src/lib/sections.ts",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/app/globals.css",import.meta.url),"utf8");
const layout=readFileSync(new URL("../src/app/layout.tsx",import.meta.url),"utf8");
const legacy=readFileSync(new URL("../src/components/LegacyWorkspace.tsx",import.meta.url),"utf8");

test("one unified workspace: the game, then the player's own arena, without top-right Advanced split",()=>{
  assert.match(sections,/GAME_TABS = \["Home", "Meta"\]/);
  assert.match(sections,/ARENA_TABS = \["Profile", "Battles", "Clan", "Cards", "Decks"\]/);
  assert.match(sections,/NAV_TABS = \[\.\.\.GAME_TABS, \.\.\.ARENA_TABS\]/);
  assert.match(pageShell,/aria-label="Main navigation"/);
  assert.match(nav,/aria-label="Mobile navigation"/);
  assert.match(page,/<ArenaDock /);
  assert.match(nav,/aria-current=\{here \? "page" : undefined\}/);
  assert.ok(!page.includes('className="ri-advanced"'),"Top-right Advanced button should be removed");
  assert.ok(!page.includes('name:"AI Coach"'));
});

test("the primary homepage is small and classic analytics are available separately",()=>{
  assert.ok(page.length<45000,"Homepage grew too large");
  assert.ok(css.length<27000,"Primary stylesheet grew too large");
  assert.ok(legacy.includes('<Panel title="Build from Ranked decks">'));
  assert.ok(legacy.includes("Self-Made Deck Generator"));
});

test("mobile controls, safe areas and deck grids are usable",()=>{
  assert.match(layout,/viewportFit: "cover"/);
  assert.match(css,/env\(safe-area-inset-bottom\)/);
  assert.match(css,/\.ri-mobile-nav/);
  assert.match(css,/\.ri-deck-grid/);
  assert.match(css,/\.ri-search input\{font-size:16px\}/);
  assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});

test("lightweight neutral design does not need network fonts or heavy visual layers",()=>{
  assert.ok(!css.includes("@import url("));
  assert.match(css,/--ri-bg:#f7f8fa/);
  assert.match(css,/\.ri-panel/);
  assert.match(css,/\.ri-card/);
});

test("enterprise layout avoids repeated explanatory copy and duplicate shortcut panels",()=>{
  assert.doesNotMatch(page,/ROYALEON \/ \{tab\.toUpperCase\(\)\}/);
  assert.doesNotMatch(page,/className="ri-shortcuts"/);
  assert.doesNotMatch(page,/className="ri-deck-hint"/);
  assert.doesNotMatch(page,/Enter your Clash Royale player tag to see your cards/);
  assert.match(page,/<SearchField className="ri-card-search" label="Search cards"/);
  assert.match(page,/className="ri-filter-count" aria-live="polite"/);
  assert.match(readFileSync(new URL("../src/components/ForgeDecks.tsx",import.meta.url),"utf8"),/How the test matches work/);
  assert.match(css,/--ri-border:#e4e7ec/);
  assert.match(css,/\.ri-stat-grid\{display:grid/);
  assert.match(css,/\.ri-disclosure/);
  assert.match(css,/\.ri-filter-count/);
});

test("required compliance, access to advanced tools and original features remain",()=>{
  const footer=readFileSync(new URL("../src/components/SiteFooter.tsx",import.meta.url),"utf8");
  assert.match(page,/<SiteFooter /);
  assert.match(footer,/not endorsed by Supercell/);
  assert.match(pageShell,/aria-label="Main navigation"/);
  assert.match(nav,/aria-label="Mobile navigation"/);
  assert.match(page,/<ArenaDock /);
  assert.match(page,/<CollectionDeckBuilderPanel /);
  assert.match(collectionBuilder,/useForgeDecks\("collection", props\)/);
  assert.match(page,/<ApiExplorer /);
  const explorer=readFileSync(new URL("../src/components/ApiExplorer.tsx",import.meta.url),"utf8");
  assert.match(explorer,/API_RESOURCES/);
  assert.match(page,/className="ri-battles"/);
  assert.match(legacy,/Self-Made Deck Generator/);
});


test("native browser arrows are replaced by consistently aligned chevrons",()=>{
  const advancedCss=readFileSync(new URL("../src/app/advanced/workspace.css",import.meta.url),"utf8");
  for(const sheet of [css,advancedCss]){
    assert.match(sheet,/-webkit-appearance:none/);
    assert.match(sheet,/appearance:none/);
    assert.match(sheet,/background-image:url\("data:image\/svg\+xml,/);
    assert.match(sheet,/background-repeat:no-repeat/);
    assert.match(sheet,/background-position:right 13px center/);
    assert.match(sheet,/background-size:18px 18px/);
    assert.match(sheet,/padding-right:42px/);
    assert.match(sheet,/@media\(forced-colors:active\)/);
  }
  assert.match(css,/\.ri-main select:not\(\[multiple\]\)/);
  assert.match(advancedCss,/\.royal-app select:not\(\[multiple\]\)/);
  assert.match(advancedCss,/\.royal-app \.detail-level-controls select:not\(\[multiple\]\)/);
  assert.match(advancedCss,/padding-right:29px/);
});
