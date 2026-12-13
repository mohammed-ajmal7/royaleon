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
  assert.equal(assigned.find(x=>x.slot==="Hero")?.form,"hero");
  assert.equal(assigned.find(x=>x.slot==="Wild")?.form,"champion");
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
  assert.equal(result.find(x=>x.slot==="Evolution")?.form,"evolution");
  assert.ok(result.find(x=>x.slot==="Hero")?.form==="hero" ||
    result.find(x=>x.slot==="Hero")?.form==="champion");
  assert.ok(result.find(x=>x.slot==="Wild")?.form==="evolution" ||
    result.find(x=>x.slot==="Wild")?.form==="hero" ||
    result.find(x=>x.slot==="Wild")?.form==="champion");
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


test("two Evolution cards use the one Evolution slot and the Wild slot",()=>{
  const cards=[
    card(51,"Archers",{evo:true}),
    card(52,"Zap",{evo:true}),
    ...Array.from({length:6},(_,i)=>card(53+i,"Base "+i)),
  ];
  const result=assignSpecialSlots(cards);
  assert.equal(result.length,2);
  assert.deepEqual(result.map(x=>x.slot),["Evolution","Wild"]);
  assert.ok(result.every(x=>x.form==="evolution"));
  assert.deepEqual(new Set(result.map(x=>x.cardId)),new Set([51,52]));
});

test("applied deck cards expose both Evolution and Wild assignments for two Evolutions",()=>{
  const cards=[
    card(71,"Archers",{evo:true}),
    card(72,"Zap",{evo:true}),
    ...Array.from({length:6},(_,i)=>card(73+i,"Base "+i)),
  ];
  const equipped=applySpecialSlotAssignments(cards);
  const forms=equipped.filter(x=>x.evo===true);
  assert.equal(forms.length,2);
  assert.deepEqual(new Set(forms.map(x=>x.specialSlot)),new Set(["Evolution","Wild"]));
  assert.ok(forms.every(x=>x.active==="evolution"));
});

test("Evolution cannot be assigned to Hero and Hero cannot be assigned to Evolution",()=>{
  const cards=[
    card(61,"Evo",{evo:true}),
    card(62,"Hero",{hero:true}),
    ...Array.from({length:6},(_,i)=>card(63+i,"Base "+i)),
  ];
  const result=assignSpecialSlots(cards);
  assert.equal(result.find(x=>x.cardId===61)?.slot,"Evolution");
  assert.equal(result.find(x=>x.cardId===62)?.slot,"Hero");
});
