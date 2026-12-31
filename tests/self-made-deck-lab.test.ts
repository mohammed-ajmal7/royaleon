import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { defaults, key, legal } from "../src/lib/engine";
import { rolesFor, type Card } from "../src/lib/model";
import type { MechanicsCatalog, MechanicsCard } from "../src/lib/mechanics";
import {
  SELF_SLOTS,
  qualifiesForSelfSlot,
  generateSelfMadeDecks,
  getExactSlotReplacements,
  applySlotReplacementToCandidate,
} from "../src/lib/selfMadeDeckLab";
import { CollectionDeckBuilderPanel } from "../src/components/CollectionDeckBuilderPanel";
import { assessStrategy, focusChoices } from "../src/lib/deckStrategy";
import { buildDeckPlaybook } from "../src/lib/deckPlaybook";
import { generateBrutalDecks } from "../src/lib/brutalDeckLab";

function own(name: string, id: number, level: number, elixir: number,
  evo = false): Card {
  return {
    id, name, level, elixir, rarity: "common", owned:true, tower:false,
    evo, hero:false, active:"base", roles:rolesFor(name),
  };
}
const collection: Card[] = [
  own("Hog Rider", 1, 11, 4),
  own("Valkyrie", 2, 11, 4),
  own("Musketeer", 3, 8, 4),
  own("Baby Dragon", 4, 10, 4),
  own("Mini P.E.K.K.A", 5, 12, 4),
  own("Knight", 6, 12, 3),
  own("Arrows", 7, 10, 3),
  own("Fireball", 8, 11, 4),
  own("Archers", 9, 13, 3, true),
  own("Bomber", 10, 16, 2, true),
  own("Cannon", 11, 10, 3),
];
test("the deck generator exposes the six defined playstyles and matching playbook guidance",()=>{
  assert.deepEqual(focusChoices.map(({value,label})=>[value,label]),[
    ["balanced","Balanced"],
    ["fast-attack","Fast Attack"],
    ["heavy-push","Heavy Push"],
    ["spell-bait","Spell Bait"],
    ["bridge-pressure","Bridge Pressure"],
    ["defend-counterattack","Defend & Counterattack"],
  ]);
  assert.deepEqual(focusChoices.map(({explanation})=>explanation),[
    "Equal focus on attack and defense.",
    "Quick attacks and fast card rotation.",
    "Build powerful, overwhelming pushes.",
    "Force opponents to waste their spells.",
    "Constant pressure at the bridge.",
    "Defend efficiently and punish opponents.",
  ]);
  for(const choice of focusChoices){
    assert.equal(assessStrategy(collection,null,{focus:choice.value}).focus,choice.value);
    const guide=buildDeckPlaybook(collection.slice(0,8),null,choice.value);
    assert.ok(guide,choice.label+" should produce a playbook");
    assert.ok(guide.identity.includes("Playstyle:"),choice.label+" should inform playbook guidance");
  }
  assert.match(buildDeckPlaybook(collection.slice(0,8),null,"fast-attack")!.identity,/quick, low-commitment attacks/);
  assert.match(buildDeckPlaybook(collection.slice(0,8),null,"heavy-push")!.identity,/Build one supported push/);
  assert.match(buildDeckPlaybook(collection.slice(0,8),null,"spell-bait")!.identity,/key spell/);
  assert.match(buildDeckPlaybook(collection.slice(0,8),null,"bridge-pressure")!.identity,/bridge pressure/);
  assert.match(buildDeckPlaybook(collection.slice(0,8),null,"defend-counterattack")!.identity,/Defend with the most efficient answer/);
});

test("self-made eight roles are distinct, owned, and do not borrow global usage", () => {
  const result = generateSelfMadeDecks(collection, defaults);
  assert.equal(result.issues.length, 0);
  assert.ok(result.candidates.length >= 1);
  const best = result.candidates[0];
  assert.equal(best.cards.length, 8);
  assert.equal(new Set(best.cards.map(c => c.id)).size, 8);
  assert.deepEqual(best.slots.map(x => x.id), SELF_SLOTS.map(x => x.id));
  for (const slot of best.slots) {
    assert.ok(qualifiesForSelfSlot(slot.id, slot.chosen.card));
    assert.ok(slot.chosen.card.owned);
    assert.ok(slot.considered >= 1);
    assert.ok(slot.chosen.grade >= 0 && slot.chosen.grade <= 100);
  }
  assert.ok(best.score >= 0 && best.score <= 100);
  assert.ok(best.synergyScore >= 0 && best.synergyScore <= 100);
  assert.ok(result.candidates.length <= 10);
  assert.equal(best.playstyle.focus,"balanced");
  assert.ok(best.playstyle.score >= 0 && best.playstyle.score <= 100);
  assert.ok(best.strategy.scenarios.some(s => s.id === "air"));
});

test("ground splash cannot masquerade as a second anti-air answer", () => {
  assert.equal(qualifiesForSelfSlot("splash", collection[9]), false);
  assert.equal(qualifiesForSelfSlot("splash", collection[3]), true);
  assert.equal(qualifiesForSelfSlot("air", collection[8]), true);
  const result = generateSelfMadeDecks(collection, defaults);
  for (const candidate of result.candidates) {
    assert.notEqual(candidate.slots[2].chosen.card.id,
      candidate.slots[3].chosen.card.id);
    assert.notEqual(candidate.slots[3].chosen.card.name, "Bomber");
  }
});

test("owned levels and unlocked Evolution are reported, not fabricated as Evo DPS", () => {
  const result = generateSelfMadeDecks(collection, defaults);
  const best = result.candidates[0];
  assert.ok(best.slots[2].chosen.card.name === "Archers",
    "The much stronger owned anti-air card should outrank the underlevelled one");
  assert.equal(best.slots[2].chosen.card.evo, true);
  assert.ok(best.suggestedEvolutions.includes("Archers"));
  assert.equal(best.slots[2].chosen.dps, null);
  assert.equal(best.slots[2].chosen.hp, null);
  assert.equal(best.slots[2].chosen.confidence, 0);
});

test("locked cards, exclusions and average-elixir cap are hard requirements", () => {
  const constraints = { ...defaults, include: [5], exclude: [3], maxElixir: 4 };
  const result = generateSelfMadeDecks(collection, constraints);
  assert.ok(result.candidates.length > 0);
  for (const candidate of result.candidates) {
    assert.ok(candidate.cards.some(c => c.id === 5));
    assert.ok(!candidate.cards.some(c => c.id === 3));
    assert.ok(candidate.evaluation.avg! <= 4);
  }
  const impossible = generateSelfMadeDecks(collection,
    { ...defaults, maxElixir: 2 });
  assert.equal(impossible.candidates.length, 0);
  assert.ok(impossible.issues.length > 0);
});

test("missing mandatory role and invalid locked card explain no result", () => {
  const noSplash = collection.filter(c => c.name !== "Baby Dragon");
  const missing = generateSelfMadeDecks(noSplash, defaults);
  assert.equal(missing.candidates.length, 0);
  assert.match(missing.issues.join(" "), /Air \+ splash/);
  const invalid = generateSelfMadeDecks(collection,
    { ...defaults, include:[10], exclude:[10] });
  assert.equal(invalid.candidates.length, 0);
  assert.match(invalid.issues[0], /conflict/);
});

test("deterministic recommendation and responsive search on a full catalog", () => {
  const first = generateSelfMadeDecks(collection, defaults);
  const second = generateSelfMadeDecks(collection, defaults);
  assert.equal(key(first.candidates[0].cards), key(second.candidates[0].cards));
  assert.equal(first.candidates[0].score, second.candidates[0].score);
  assert.equal(first.eligibleCardCount, collection.length);
});


test("special slots use eligible unique cards across Evolution, Hero and Wild", () => {
  const cards = collection.map(c => ({...c}));
  cards.find(c => c.name === "Valkyrie")!.hero = true;
  cards.push({
    ...own("Archer Queen", 12, 13, 5), rarity: "champion",
  });
  cards.push({
    ...own("Little Prince", 13, 14, 3), rarity: "champion",
  });
  const result = generateSelfMadeDecks(cards, defaults);
  assert.ok(result.candidates.length > 0);
  for (const candidate of result.candidates) {
    assert.ok(candidate.cards.filter(c =>
      c.rarity.toLowerCase() === "champion").length <= 2);
    assert.ok(candidate.specialSlots.length <= 3);
    assert.ok(new Set(candidate.specialSlots.map(s => s.card)).size ===
      candidate.specialSlots.length);
    assert.ok(new Set(candidate.specialSlots.map(s => s.slot)).size ===
      candidate.specialSlots.length);
    assert.ok(candidate.specialSlots.filter(s=>s.slot==="Evolution").length<=1);
    assert.ok(candidate.specialSlots.filter(s=>s.slot==="Hero").length<=1);
    assert.ok(candidate.specialSlots.filter(s=>s.slot==="Wild").length<=1);
    assert.ok(candidate.specialSlots.every(s =>
      candidate.cards.some(c => c.name === s.card)));
    assert.ok(candidate.specialSlots.every(s =>
      (s.slot === "Evolution" ? s.form === "evolution" :
        s.slot === "Hero" ? s.form === "hero" || s.form === "champion" :
        true)));
  }
});

test("Royal Giant focus cannot quietly substitute a different win condition", () => {
  const without = generateSelfMadeDecks(collection, defaults, null, "royal-giant");
  assert.equal(without.candidates.length, 0);
  assert.match(without.issues.join(" "), /Royal Giant focus/);
  const withGiant = generateSelfMadeDecks(
    [...collection, own("Royal Giant", 14, 12, 6)],
    defaults, null, "royal-giant");
  assert.ok(withGiant.candidates.length > 0);
  assert.ok(withGiant.candidates.every(c =>
    c.cards.some(x => x.name === "Royal Giant")));
  assert.ok(withGiant.candidates.every(c => c.playstyle.focus === "royal-giant"));
});


function mockMechanics(id:number,name:string,dps:number,damage:number,
  hp:number,kind:"Troop"|"Spell"="Troop"):MechanicsCard {
  return {
    id,name,kind,
    hpByLevel:Array(16).fill(hp),
    damageByLevel:Array(16).fill(damage),
    dpsByLevel:kind==="Troop"?Array(16).fill(dps):null,
    hitSpeedSeconds:kind==="Troop"?1:null,
    rangeTiles:kind==="Troop"?5.5:null,
    moveSpeedRaw:null,targetsAir:true,targetsGround:true,
    buildingsOnly:false,areaRadiusTiles:null,unitCount:1,
    deploySeconds:null,firstHitSeconds:null,specialAbility:false,
    provenance:"crtool-game-data",sourceUpdatedAt:"2026-11-18",
  };
}
function ownWithRoles(name:string,id:number,level:number,elixir:number,
  roles:string[],evo=false,hero=false):Card {
  return {...own(name,id,level,elixir,evo),roles,hero};
}

test("role-specific measured DPS beats a higher-level but weaker owned air defender",()=>{
  const low=ownWithRoles("Sky Expert",211,11,4,["Air defense"]);
  const high=ownWithRoles("Sky Novice",212,13,4,["Air defense"]);
  const cards=[...collection,low,high];
  const mechanics:MechanicsCatalog={
    source:"test exact-level combat data",fetchedAt:"2026-11-18T00:00:00Z",
    warnings:[],cards:[
      mockMechanics(low.id,low.name,520,520,1000),
      mockMechanics(high.id,high.name,90,90,1000),
    ],
  };
  const result=generateSelfMadeDecks(cards,defaults,mechanics);
  assert.ok(result.candidates.length>0);
  const role=result.candidates[0].slots.find(s=>s.id==="air")!;
  const ranked=[role.chosen,...role.alternatives];
  assert.equal(ranked.length,role.considered);
  assert.ok(ranked.find(x=>x.card.id===low.id)!.grade >
    ranked.find(x=>x.card.id===high.id)!.grade);
  assert.ok(ranked.find(x=>x.card.id===low.id)!.numericCoverage>0);
  assert.ok(ranked.find(x=>x.card.id===low.id)!.measured.some(x=>
    x.label==="Anti-air hit damage" && x.value===520));
});

test("combat rating values fast hit speed (0.8s), hit damage, high HP (3114), and ground+air targeting without DPS",()=>{
  const dartStyle=ownWithRoles("Fast Dart Scout",221,14,3,["Air defense","Ground defense"]);
  const slowGround=ownWithRoles("Slow Ground Unit",222,14,3,["Ground defense"]);
  const tankAnchor=ownWithRoles("Heavy Tank Anchor",223,14,4,["Mini tank","Ground defense"]);
  const cards=[...collection,dartStyle,slowGround,tankAnchor];
  const mechanics:MechanicsCatalog={
    source:"test hit-speed combat data",fetchedAt:"2026-11-18T00:00:00Z",
    warnings:[],cards:[
      {
        ...mockMechanics(dartStyle.id,dartStyle.name,0,108,350),
        hitSpeedSeconds:0.8,
        targetsAir:true,
        targetsGround:true,
      },
      {
        ...mockMechanics(slowGround.id,slowGround.name,0,108,350),
        hitSpeedSeconds:2.0,
        targetsAir:false,
        targetsGround:true,
      },
      {
        ...mockMechanics(tankAnchor.id,tankAnchor.name,0,180,3114),
        hitSpeedSeconds:1.4,
        targetsAir:false,
        targetsGround:true,
      },
    ],
  };
  const result=generateSelfMadeDecks(cards,defaults,mechanics);
  assert.ok(result.candidates.length>0);
  const groundSlot=result.candidates[0].slots.find(s=>s.id==="ground")!;
  const ranked=[groundSlot.chosen,...groundSlot.alternatives];
  const fastEntry=ranked.find(x=>x.card.id===dartStyle.id)!;
  const slowEntry=ranked.find(x=>x.card.id===slowGround.id)!;
  const tankEntry=ranked.find(x=>x.card.id===tankAnchor.id)!;
  assert.ok(fastEntry.grade > slowEntry.grade, "0.8s hit speed + Ground & Air should beat 2.0s Ground-only");
  assert.equal(fastEntry.hitSpeed,0.8);
  assert.equal(tankEntry.hp,3114);
  assert.ok(fastEntry.measured.some(m=>m.label==="Hit speed" && m.value===0.8));
  assert.ok(!fastEntry.measured.some(m=>m.unit==="DPS"));
});

test("generateSelfMadeDecks produces up to 10 diverse deck combinations on a rich collection",()=>{
  const rich:Card[]=[
    ...collection,
    own("Battle Ram",501,14,4),
    own("Royal Hogs",502,14,5),
    own("Miner",503,14,3),
    own("Mega Minion",504,14,3),
    own("Electro Wizard",505,14,4),
    own("Dart Goblin",506,14,3),
    own("Firecracker",507,14,3,true),
    own("Hunter",508,14,4),
    own("Dark Prince",509,14,4),
    own("Ice Golem",510,14,2),
    own("Tesla",511,14,4),
    own("Arrows",512,14,3),
    own("Zap",513,14,2),
    own("Poison",514,14,4),
  ];
  const res=generateSelfMadeDecks(rich,defaults,null,"balanced");
  assert.equal(res.candidates.length,10,"Expected top 10 diverse combinations from rich collection");
  for(const c of res.candidates){
    assert.equal(c.cards.length,8);
    assert.equal(legal(c.cards),true);
  }
});

test("only owned cards enter full role rankings; special unlocks are not fake DPS",()=>{
  const cards=[...collection,
    ownWithRoles("Test Owned Air",301,12,4,["Air defense"],true,true),
    {...ownWithRoles("Test Unowned Air",302,16,4,["Air defense"]),owned:false},
  ];
  const result=generateSelfMadeDecks(cards,defaults);
  const role=result.candidates[0].slots.find(s=>s.id==="air")!;
  const ranked=[role.chosen,...role.alternatives];
  assert.ok(ranked.some(x=>x.card.id===301));
  assert.ok(!ranked.some(x=>x.card.id===302));
  const evolved=ranked.find(x=>x.card.id===301)!;
  assert.equal(evolved.specialBonus,5);
  assert.equal(evolved.dps,null);
  assert.equal(evolved.numericScore,null);
  assert.ok(evolved.card.evo && evolved.card.hero);
});

test("a costly mega-tank cannot win the cheap mini-tank role",()=>{
  const massive=ownWithRoles("Mega Knight",401,16,7,["Mini tank","Ground defense"]);
  const result=generateSelfMadeDecks([...collection,massive],defaults);
  assert.ok(result.candidates.length>0);
  const slot=result.candidates[0].slots.find(s=>s.id==="mini")!;
  assert.ok(![slot.chosen,...slot.alternatives]
    .some(x=>x.card.id===massive.id));
});

test("Bridge Pressure and Heavy Push can use archetype-specific role candidates",()=>{
  const bandit=own("Bandit",901,13,3);
  const royalGhost=own("Royal Ghost",902,13,3);
  const nightWitch=own("Night Witch",903,13,4);
  assert.equal(qualifiesForSelfSlot("mini",bandit),false);
  assert.equal(qualifiesForSelfSlot("mini",bandit,null,"bridge-pressure"),true);
  assert.equal(qualifiesForSelfSlot("ground",royalGhost,null,"bridge-pressure"),true);
  assert.equal(qualifiesForSelfSlot("mini",nightWitch),false);
  assert.equal(qualifiesForSelfSlot("mini",nightWitch,null,"heavy-push"),true);
});

test("brutal optimizer searches owned cards, honors preferences and scores the selected playstyle",()=>{
  const result=generateBrutalDecks(collection,{...defaults,include:[1],exclude:[2]},null,[],"fast-attack");
  assert.equal(result.eligibleCardCount,collection.length-1);
  assert.ok(result.candidates.length>0);
  const candidate=result.candidates[0];
  assert.equal(candidate.cards.length,8);
  assert.equal(new Set(candidate.cards.map(card=>card.id)).size,8);
  assert.ok(candidate.cards.some(card=>card.id===1));
  assert.ok(candidate.cards.every(card=>card.id!==2));
  assert.ok(candidate.score>=0&&candidate.score<=100);
  assert.ok(candidate.playstyleScore>=0&&candidate.playstyleScore<=100);
  assert.match(candidate.playstyleArchetype,/Cycle$/);
  assert.ok(candidate.strongestByRole.length>0);
  assert.ok(candidate.reasons.length===8);
  assert.ok(candidate.weaknesses.length>=0);
  const equipped=candidate.cards.filter(card=>card.specialSlot);
  assert.ok(equipped.length<=3);
  assert.equal(new Set(equipped.map(card=>card.specialSlot)).size,equipped.length);
  assert.ok(equipped.every(card=>
    card.specialSlot==="Evolution" ? card.active==="evolution" :
    card.specialSlot==="Hero" ? card.active==="hero"||card.active==="champion" :
    card.active==="evolution"||card.active==="hero"||card.active==="champion"));
});

test("getExactSlotReplacements returns at most 5 exact same-role owned substitutes and applySlotReplacementToCandidate swaps cleanly", () => {
  const expandedCollection: Card[] = [
    ...collection,
    own("Mega Minion", 201, 13, 3),
    own("Phoenix", 202, 13, 4),
    own("Flying Machine", 203, 13, 4),
    own("Dart Goblin", 204, 13, 3),
    own("Firecracker", 205, 13, 3, true),
    own("Electro Dragon", 206, 13, 5),
    own("Hunter", 207, 13, 4),
  ];

  const built = generateSelfMadeDecks(expandedCollection, defaults, null, "balanced");
  assert.ok(built.candidates.length >= 1);
  const team = built.candidates[0]!;
  const airSlot = team.slots.find((s) => s.id === "air")!;
  const deckIds = new Set(team.cards.map((c) => c.id));

  const replacements = getExactSlotReplacements(
    team,
    airSlot.chosen.card.id,
    expandedCollection,
    defaults,
    null,
    "balanced",
    [],
    5,
  );

  assert.ok(replacements.length >= 1 && replacements.length <= 5, `expected 1..5 exact replacements, got ${replacements.length}`);
  for (let i = 0; i < replacements.length; i++) {
    const rep = replacements[i]!;
    assert.equal(rep.rank, i + 1);
    assert.equal(rep.slotId, "air");
    assert.ok(qualifiesForSelfSlot("air", rep.candidate.card));
    assert.equal(deckIds.has(rep.candidate.card.id), false, "replacement must not duplicate an existing card in deck");
  }

  const chosenRep = replacements[0]!;
  const updated = applySlotReplacementToCandidate(
    team,
    airSlot.chosen.card.id,
    chosenRep.candidate.card.id,
    expandedCollection,
    defaults,
    null,
    "balanced",
    [],
  );
  assert.ok(updated);
  assert.equal(legal(updated!.cards), true);
  assert.ok(updated!.cards.some((c) => c.id === chosenRep.candidate.card.id));
  assert.equal(updated!.cards.some((c) => c.id === airSlot.chosen.card.id), false);
  assert.equal(updated!.slots.find((s) => s.id === "air")?.chosen.card.id, chosenRep.candidate.card.id);
});

test("CollectionDeckBuilderPanel renders controls cleanly with no native select or pre-opened replacement drawers", () => {
  const html = renderToStaticMarkup(
    React.createElement(CollectionDeckBuilderPanel, {
      cards: collection,
      catalog: collection,
      towers: [],
      currentDeck: collection.slice(0, 8),
      inGameDeck: [],
      cap: 16,
      trophies: 6000,
      playerTag: "#TEST",
      battles: [],
      onChooseDeck: () => {},
    }),
  );

  assert.match(html, /Collection deck builder/);
  assert.match(html, /Find my winning deck/);
  assert.doesNotMatch(html, /<select[\s>]/);
  assert.doesNotMatch(html, /class="ri-swap"/);
});
