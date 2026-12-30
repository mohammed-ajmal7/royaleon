import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
const commandHeader=readFileSync(new URL("../src/components/CommandHeader.tsx",import.meta.url),"utf8");
const pageShell=page+"\n"+commandHeader;
const collectionBuilder=readFileSync(new URL("../src/components/CollectionDeckBuilderPanel.tsx",import.meta.url),"utf8");
const deckAnalysis=readFileSync(new URL("../src/components/DeckCandidateAnalysis.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/app/globals.css",import.meta.url),"utf8");
const layout=readFileSync(new URL("../src/app/layout.tsx",import.meta.url),"utf8");
const legacy=readFileSync(new URL("../src/components/LegacyWorkspace.tsx",import.meta.url),"utf8");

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
