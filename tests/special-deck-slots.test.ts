import test from "node:test";
import assert from "node:assert/strict";
import type { Card } from "../src/lib/model";
import { applySpecialSlotAssignments, assignSpecialSlots } from "../src/lib/specialDeckSlots";
import { legal } from "../src/lib/engine";

function card(id:number, name:string, opts:Partial<Card>={}):Card {
  return {
    id,name,rarity:"common",level:14,elixir:4,owned:true,tower:false,
    evo:false,hero:false,active:"base",roles:[],...opts,
  };
}

test("special slot engine assigns only legal forms and never duplicates a card",()=>{
  const cards=[
    card(1,"Evo A",{evo:true,roles:["Win condition"]}),
    card(2,"Hero B",{hero:true,roles:["Air defense"]}),
    card(3,"Champion C",{rarity:"champion",roles:["Tank killer"]}),
    card(4,"Base D"),
  ];
  const assigned=assignSpecialSlots(cards);
  assert.equal(assigned.length,3);
  assert.deepEqual(assigned.map(x=>x.slot),["Evolution","Hero","Wild"]);
  assert.equal(new Set(assigned.map(x=>x.cardId)).size,3);
  assert.equal(assigned.find(x=>x.slot==="Evolution")?.form,"evolution");
  assert.ok(["hero","champion"].includes(assigned.find(x=>x.slot==="Hero")!.form));
  assert.ok(["evolution","hero","champion"].includes(assigned.find(x=>x.slot==="Wild")!.form));
});

test("Champion is eligible for Hero and Wild but never Evolution",()=>{
  const champion=card(10,"Champion",{rarity:"champion"});
  const result=assignSpecialSlots([champion]);
  assert.equal(result.length,1);
  assert.ok(result[0].slot==="Hero"||result[0].slot==="Wild");
  assert.equal(result[0].form,"champion");
});

test("an unlocked Evolution/Hero does not get marked equipped unless assigned",()=>{
  const cards=[
    card(20,"Evolution",{evo:true}),
    card(21,"Hero",{hero:true}),
    card(22,"Base"),
  ];
  const result=applySpecialSlotAssignments(cards);
  assert.equal(result.find(x=>x.id===20)?.evo,true);
  assert.equal(result.find(x=>x.id===21)?.hero,true);
  assert.ok(result.every(x=>x.specialSlot===undefined||x.active!=="base"));
  assert.equal(result.find(x=>x.id===22)?.specialSlot,undefined);
});

test("assignment is deterministic and fills every legally available slot",()=>{
  const cards=[
    card(31,"Evo One",{evo:true,level:15}),
    card(32,"Evo Two",{evo:true,level:14}),
    card(33,"Hero One",{hero:true,level:15}),
    card(34,"Champion One",{rarity:"champion",level:14}),
  ];
  assert.deepEqual(assignSpecialSlots(cards),assignSpecialSlots(cards));
  const result=assignSpecialSlots(cards);
  assert.equal(result.length,3);
  assert.equal(result.filter(x=>x.slot==="Evolution").length,1);
  assert.equal(result.filter(x=>x.slot==="Hero").length,1);
  assert.equal(result.filter(x=>x.slot==="Wild").length,1);
});


test("two Champions can fill Hero and Wild but a third cannot be assigned",()=>{
  const champions=[
    card(41,"Champion One",{rarity:"champion"}),
    card(42,"Champion Two",{rarity:"champion"}),
    card(43,"Champion Three",{rarity:"champion"}),
  ];
  const result=assignSpecialSlots(champions);
  assert.equal(result.length,2);
  assert.deepEqual(result.map(x=>x.slot),["Hero","Wild"]);
  assert.ok(result.every(x=>x.form==="champion"));
});


test("deck legality rejects more than two Champions",()=>{
  const deck=Array.from({length:8},(_,i)=>card(60+i,"Card "+i));
  deck[0]={...deck[0],rarity:"champion"};
  deck[1]={...deck[1],rarity:"champion"};
  assert.equal(legal(deck),true);
  deck[2]={...deck[2],rarity:"champion"};
  assert.equal(legal(deck),false);
});
