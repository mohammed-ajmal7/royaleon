import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SelfMadeDeckPanel } from "../src/components/SelfMadeDeckPanel";
import { defaults } from "../src/lib/engine";
import { rolesFor, type Card } from "../src/lib/model";
import { generateSelfMadeDecks } from "../src/lib/selfMadeDeckLab";

test("Deck generator places icon-led Playstyle and Max elixir controls at the lower right",()=>{
  const collectionPanel=readFileSync(new URL("../src/components/CollectionDeckBuilderPanel.tsx",import.meta.url),"utf8");
  const layout=readFileSync(new URL("../src/app/layout.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/app/deck-generator.css",import.meta.url),"utf8");

  assert.ok(layout.includes('import "./deck-generator.css"'));
  assert.ok(collectionPanel.includes("<Swords size={15} aria-hidden=\"true\" /> Playstyle"));
  assert.ok(collectionPanel.includes("<Flame size={15} aria-hidden=\"true\" /> Max elixir"));
  assert.ok(collectionPanel.includes("Find my winning deck"));
  assert.ok(collectionPanel.includes("forge.find({ include, exclude, maxElixir, minLevel, style })"));
  const forgeDecks=readFileSync(new URL("../src/components/ForgeDecks.tsx",import.meta.url),"utf8");
  assert.ok(forgeDecks.includes("rivals: field.rivals,"));
  assert.ok(forgeDecks.includes("...forgeSections(deck, rivals, faceOf)"));
  assert.ok(css.includes("justify-content:flex-end"));
  assert.ok(css.includes("margin-left:auto"));
  assert.ok(css.includes(".ri-generator-controls"));
  assert.ok(css.includes(".ri-role-ranking-scroll"));
  assert.ok(css.includes("@media(max-width:650px)"));
  const picker=readFileSync(new URL("../src/components/CardPicker.tsx",import.meta.url),"utf8");
  assert.ok(collectionPanel.includes("<CardWishes"));
  assert.ok(picker.includes("Cards the deck must have"));
  assert.ok(picker.includes("Cards to leave out"));
  assert.ok(css.includes(".ri-generator-preferences"));
  assert.ok(css.includes("html[data-theme=\"dark\"] .ri-deck-laboratory"));
});


test("selected deck shows average elixir and four-card cycle at the panel bottom-right",()=>{
  const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/app/deck-generator.css",import.meta.url),"utf8");

  assert.match(page,/className="ri-deck-summary" aria-label="Deck elixir summary"/);
  assert.match(page,/className="ri-deck-summary-elixir"/);
  assert.match(page,/<Repeat2 size=\{17\}/);
  assert.match(page,/Average elixir/);
  assert.match(page,/4-card cycle/);
  assert.match(page,/current\?\.avg\?\.toFixed\(2\)/);
  assert.match(page,/current\?\.cycle\?\?/);
  assert.match(css,/\.ri-deck-summary\{display:flex;justify-content:flex-end/);
  assert.match(css,/@media\(max-width:480px\)/);
});


test("Deck Laboratory removes Brutal Mode and parses live global deck events",()=>{
  const lab=readFileSync(new URL("../src/components/DeckLaboratory.tsx",import.meta.url),"utf8");
  const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/app/deck-generator.css",import.meta.url),"utf8");
  assert.doesNotMatch(lab,/Brutal Mode|generateBrutalDecks|BrutalDeckPanel|100% WIN/);
  assert.match(lab,/useState<"global"\|"favourite"\|"collection"\|"excellent"\|"syncing">\("global"\)/);
  assert.match(lab,/Global Deck Finder/);
  assert.match(lab,/Favourite Card/);
  assert.match(lab,/Most Syncing Decks/);
  assert.match(lab,/Excellent Deck/);
  assert.doesNotMatch(lab,/6-Factor Builder|Event Builder|CoverageDeckBuilderPanel|EventDeckBuilderPanel/);
  assert.match(lab,/<ChoicePills label="Playstyle" ariaLabel="Global deck playstyle" value=\{focus\}/);
  assert.doesNotMatch(lab,/<select/);
  assert.match(lab,/useRankedScan\(player,top\)/);
  assert.match(readFileSync(new URL("../src/lib/useRankedScan.ts",import.meta.url),"utf8"),/buffer\.split\("\\n"\)/);
  assert.match(lab,/Maximum average elixir/);
  assert.match(lab,/Minimum card level/);
  assert.match(lab,/include:includeIds,exclude:excludeIds/);
  assert.match(lab,/Collection Builder/);
  assert.match(page,/<DeckLaboratory[\s\S]*collectionBuilder=\{<CollectionDeckBuilderPanel/);
  assert.doesNotMatch(page,/ri-deck-workspace-tabs|deckWorkspace/);
  assert.match(css,/\.ri-deck-laboratory \.ri-lab-tabs\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
});

test("Collection builder is a first-class Deck Laboratory workspace",()=>{
  const lab=readFileSync(new URL("../src/components/DeckLaboratory.tsx",import.meta.url),"utf8");
  const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/app/deck-generator.css",import.meta.url),"utf8");
  assert.match(lab,/view==="collection"&&<div className="ri-lab-collection">\{collectionBuilder/);
  assert.match(lab,/Collection Builder/);
  assert.match(lab,/collectionBuilder\?:ReactNode/);
  assert.match(page,/<DeckLaboratory[\s\S]*collectionBuilder=\{<CollectionDeckBuilderPanel/);
  assert.doesNotMatch(page,/ri-deck-workspace-tabs|deckWorkspace/);
  assert.match(css,/\.ri-deck-laboratory \.ri-lab-tabs\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
});

test("deck summary pills label average elixir and four-card cycle quality",()=>{
  const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/app/deck-generator.css",import.meta.url),"utf8");
  assert.match(page,/current\.avg<=3\.3\?"Excellent":current\.avg<=4\?"Good":"Slow"/);
  assert.match(page,/current\.cycle<=10\?"Excellent":current\.cycle<=12\?"Good":"Slow"/);
  assert.match(css,/\.ri-deck-summary-rating\.is-excellent/);
  assert.match(css,/\.ri-deck-summary-rating\.is-good/);
  assert.match(css,/\.ri-deck-summary-rating\.is-slow/);
});


test("all selected-deck pathways use the shared special-slot engine",()=>{
  const page=readFileSync(new URL("../src/app/page.tsx",import.meta.url),"utf8");
  const engine=readFileSync(new URL("../src/lib/engine.ts",import.meta.url),"utf8");
  const live=readFileSync(new URL("../src/lib/liveDeckLab.ts",import.meta.url),"utf8");
  const slots=readFileSync(new URL("../src/lib/specialDeckSlots.ts",import.meta.url),"utf8");
  const arena=readFileSync(new URL("../src/lib/useArena.ts",import.meta.url),"utf8");
  assert.ok(page.includes("setDeck,")&&!page.includes("setDeckState"));
  assert.ok(arena.includes("deck: applySpecialSlotAssignments(cards)"));
  assert.ok(engine.includes("applySpecialSlotAssignments(cs)"));
  assert.ok(live.includes("applySpecialSlotAssignments(cards)"));
  assert.ok(slots.includes('slot === "Evolution" ? candidate.form === "evolution"'));
  assert.ok(slots.includes('slot === "Hero" ? candidate.form === "hero" || candidate.form === "champion"'));
  assert.ok(slots.includes('  const slots: Exclude<SpecialSlotName, "Evolved Champion">[] = ["Evolution", "Hero", "Wild"]'));
});


test("Advanced Workspace and every optimizer use shared special-slot assignments",()=>{
  const legacy=readFileSync(new URL("../src/components/LegacyWorkspace.tsx",import.meta.url),"utf8");
  const brutal=readFileSync(new URL("../src/lib/brutalDeckLab.ts",import.meta.url),"utf8");
  const live=readFileSync(new URL("../src/lib/liveDeckLab.ts",import.meta.url),"utf8");
  const selfMade=readFileSync(new URL("../src/lib/selfMadeDeckLab.ts",import.meta.url),"utf8");
  assert.ok(legacy.includes("setDeckState(applySpecialSlotAssignments(cards))"));
  assert.ok(legacy.includes("setSnapshotState({...snapshot,deck:applySpecialSlotAssignments(snapshot.deck)})"));
  assert.ok(brutal.includes("cards:applySpecialSlotAssignments(cards)"));
  assert.ok(live.includes("cards:equippedCards"));
  assert.match(selfMade,/cards:\s*applySpecialSlotAssignments\(orderedCards\)/);
  const selfPanel=readFileSync(new URL("../src/components/SelfMadeDeckPanel.tsx",import.meta.url),"utf8");
  const slots=readFileSync(new URL("../src/lib/specialDeckSlots.ts",import.meta.url),"utf8");
  const brutalPanel=readFileSync(new URL("../src/components/BrutalDeckPanel.tsx",import.meta.url),"utf8");
  const globalStudio=readFileSync(new URL("../src/components/WinDecks.tsx",import.meta.url),"utf8");
  assert.ok(selfPanel.includes("item.cards.map((card, position)"));
  assert.ok(slots.includes('position:slot==="Evolution"?1:slot==="Hero"?2:3'));
  assert.ok(slots.includes('position: 3'));
  assert.ok(brutalPanel.includes("card.specialSlot"));
  assert.ok(globalStudio.includes("applySpecialSlotAssignments"));
  const slotUi=readFileSync(new URL("../src/components/DeckSlotUI.tsx",import.meta.url),"utf8");
  assert.ok(globalStudio.includes("<DeckTile"));
  assert.ok(slotUi.includes("resolveDeckSlot(card, index, evoChamp)"));
});

test("SelfMadeDeckPanel labels Archer Queen Evolution slot exceptions accurately",()=>{
  const make=(id:number,name:string,opts:Partial<Card>={}):Card=>({
    id,name,rarity:"common",level:14,elixir:4,owned:true,tower:false,
    evo:false,hero:false,active:"base",roles:rolesFor(name),...opts,
  });
  const collection:Card[]=[
    make(1,"Hog Rider"),
    make(2,"Archer Queen",{rarity:"champion",elixir:5,evo:true}),
    make(3,"Baby Dragon"),
    make(4,"Mini P.E.K.K.A"),
    make(5,"Valkyrie"),
    make(6,"Knight",{elixir:3}),
    make(7,"Arrows",{elixir:3}),
    make(8,"Fireball"),
  ];
  const result=generateSelfMadeDecks(collection,defaults,null,"balanced");
  assert.ok(result.candidates.length>0);
  const html=renderToStaticMarkup(createElement(SelfMadeDeckPanel,{
    result,
    selected:[],
    focus:"balanced",
    mechanics:null,
    onChoose:()=>{},
  }));
  const tiles=[...html.matchAll(/<div class="self-lab-card-tile"><small>(.*?)<\/small>/g)].map(m=>m[1]);
  assert.equal(tiles.length,8);
  assert.notEqual(tiles[0],"Evolution slot");
  assert.equal(tiles[1],"Wild slot");
  assert.equal(tiles[2],"Evolved Champion slot");
});
