import type { Battle, Card } from "./model";
import type { Constraints } from "./engine";
import { evaluate, key, legal } from "./engine";
import type { MechanicsCatalog } from "./mechanics";
import { mechanicsOf } from "./mechanicsScoring";
import { assessStrategy, type StrategyFocus } from "./deckStrategy";
import { analyseDeckPlaystyle, playstyleCardAffinity } from "./deckArchetypeScoring";
import { applySpecialSlotAssignments } from "./specialDeckSlots";

export type BrutalReason = { card: Card; role: string; score: number; why: string };
export type BrutalCandidate = {
  cards: Card[];
  score: number;
  averagePower: number;
  synergy: number;
  offense: number;
  defense: number;
  averageElixir: number | null;
  playstyleScore: number;
  playstyleArchetype: string;
  strongestByRole: BrutalReason[];
  combinations: string[];
  weaknesses: string[];
  difficultMatchups: string[];
  reasons: BrutalReason[];
};
export type BrutalResult = {
  candidates: BrutalCandidate[];
  eligibleCardCount: number;
  issues: string[];
  source: string | null;
};

const clamp=(n:number)=>Math.max(0,Math.min(100,n));
const role=(c:Card,r:string)=>c.roles.includes(r);
const avg=(cards:Card[])=>cards.every(c=>c.elixir!==null)
  ?cards.reduce((n,c)=>n+(c.elixir??0),0)/cards.length:null;
const norm=(v:number|null,peak:number)=>v===null||peak<=0?null:clamp(v/peak*100);
const winNames=new Set(["Hog Rider","Miner","Wall Breakers","Goblin Drill","Royal Hogs","Ram Rider","Battle Ram","Goblin Barrel","Giant","Golem","Goblin Giant","Electro Giant","Lava Hound","Royal Giant","Graveyard","X-Bow","Mortar","Balloon","Electro Giant","Skeleton Barrel"]);
const heavyWins=new Set(["Giant","Golem","Goblin Giant","Electro Giant","Lava Hound","Royal Giant"]);
const baitNames=new Set(["Goblin Barrel","Skeleton Barrel","Princess","Dart Goblin","Goblin Gang","Skeleton Army","Guards","Goblins","Bats","Minions","Minion Horde","Wall Breakers","Goblin Drill","Firecracker"]);
const roleNames=["Win condition","Tank killer","Air defense","Swarm control","Support","Pressure","Ground defense","Building","Small spell","Heavy spell","Cycle"];

function cardPower(card:Card, peaks:{hp:number;dps:number;damage:number;range:number;efficiency:number}, mechanics:MechanicsCatalog|null) {
  const m=mechanicsOf(card,mechanics);
  const metrics=[
    {v:norm(m.hp,peaks.hp),w:20},
    {v:norm(m.dps,peaks.dps),w:28},
    {v:norm(m.damage,peaks.damage),w:16},
    {v:norm(m.range,peaks.range),w:8},
    {v:norm(m.dps!==null&&card.elixir?m.dps/card.elixir:null,peaks.efficiency),w:18},
    {v:card.level===null?null:clamp(card.level/16*100),w:10},
  ].filter(x=>x.v!==null) as {v:number;w:number}[];
  const measured=metrics.reduce((n,x)=>n+x.w,0);
  const base=measured?metrics.reduce((n,x)=>n+x.v*x.w,0)/measured:card.level===null?50:card.level/16*100;
  const form=(card.evo?3:0)+(card.hero?2:0);
  return clamp(base+form);
}
function deckSignals(cards:Card[]) {
  return {
    wins:cards.filter(c=>role(c,"Win condition")||winNames.has(c.name)),
    air:cards.filter(c=>role(c,"Air defense")&&!role(c,"Cycle")&&!role(c,"Spell")),
    tanks:cards.filter(c=>role(c,"Tank killer")||role(c,"Building")),
    splash:cards.filter(c=>role(c,"Swarm control")&&!role(c,"Spell")),
    spells:cards.filter(c=>role(c,"Small spell")||role(c,"Heavy spell")),
    bait:cards.filter(c=>baitNames.has(c.name)),
    support:cards.filter(c=>role(c,"Support")),
    pressure:cards.filter(c=>role(c,"Pressure")),
  };
}
function deckScores(cards:Card[]) {
  const s=deckSignals(cards), cost=avg(cards);
  const coverage=[
    Math.min(1,s.wins.length)*20,
    Math.min(2,s.air.length)/2*18,
    Math.min(2,s.tanks.length)/2*18,
    Math.min(2,s.splash.length)/2*10,
    Math.min(2,s.spells.length)/2*12,
    Math.min(3,s.support.length)/3*10,
    Math.min(2,s.pressure.length)/2*7,
    cost===null?3:clamp(100-Math.max(0,cost-4.6)*28-Math.max(0,2.6-cost)*20)*.05,
  ].reduce((a,b)=>a+b,0);
  const offense=clamp((Math.min(2,s.wins.length)/2*35)+
    (Math.min(3,s.pressure.length)/3*25)+
    (Math.min(3,s.support.length)/3*20)+
    (Math.min(4,s.bait.length)/4*20));
  const defense=clamp((Math.min(2,s.air.length)/2*30)+
    (Math.min(2,s.tanks.length)/2*30)+
    (Math.min(2,s.splash.length)/2*20)+
    (Math.min(2,s.spells.length)/2*20));
  const synergy=clamp(coverage);
  return {synergy,offense,defense,score:clamp(synergy*.45+offense*.30+defense*.25)};
}
function roleOf(card:Card) {
  return card.roles.find(r=>roleNames.includes(r)&&r!=="Cycle") ??
    (winNames.has(card.name)?"Win condition":"Flexible support");
}
function explanation(card:Card,score:number,mechanics:MechanicsCatalog|null) {
  const m=mechanicsOf(card,mechanics);
  const roles=card.roles.filter(r=>roleNames.includes(r));
  const tags=[];
  if(roles.length)tags.push(roles.join(", "));
  if(card.level!==null)tags.push("level "+card.level);
  if(m.hp!==null)tags.push("HP "+Math.round(m.hp));
  if(m.dps!==null)tags.push("DPS "+Math.round(m.dps));
  if(m.damage!==null)tags.push("damage "+Math.round(m.damage));
  if(card.evo)tags.push("Evolution unlocked");
  if(card.hero)tags.push("Hero unlocked");
  return (score>=80?"High measured collection power. ":score>=60?"Strong owned option. ":"Selected for its contribution to deck coverage. ")+tags.join(" · ");
}

/** Maximum-power collection search. It does not force one card into each fixed role. */
export function generateBrutalDecks(
  collection:Card[], constraints:Constraints, mechanics:MechanicsCatalog|null=null,
  battles:Battle[]=[],
  focus:StrategyFocus="balanced",
):BrutalResult {
  const issues:string[]=[];
  const pool=[...new Map(collection.filter(c=>c.owned&&!c.tower&&
    c.level!==null&&Number.isInteger(c.level)&&c.level>=constraints.minLevel&&
    c.elixir!==null&&Number.isFinite(c.elixir)&&c.elixir>=0&&
    !constraints.exclude.includes(c.id))
    .map(c=>[c.id,c])).values()];
  if(constraints.include.length>8||new Set(constraints.include).size!==constraints.include.length||
    constraints.include.some(id=>constraints.exclude.includes(id))||
    !Number.isFinite(constraints.maxElixir)||constraints.maxElixir<=0) {
    return {candidates:[],eligibleCardCount:pool.length,issues:["Your locked, excluded or elixir filters conflict."],source:mechanics?.source??null};
  }
  if(pool.length<8)return {candidates:[],eligibleCardCount:pool.length,issues:["You need at least eight eligible owned cards. Lower the minimum level or remove exclusions."],source:mechanics?.source??null};
  const metrics=pool.map(c=>mechanicsOf(c,mechanics));
  const peaks={
    hp:Math.max(1,...metrics.map(m=>m.hp??0)),
    dps:Math.max(1,...metrics.map(m=>m.dps??0)),
    damage:Math.max(1,...metrics.map(m=>m.damage??0)),
    range:Math.max(1,...metrics.map(m=>m.range??0)),
    efficiency:Math.max(1,...metrics.map((m,i)=>m.dps!==null&&pool[i].elixir?m.dps/pool[i].elixir:0)),
  };
  const ranked=pool.map(card=>({card,power:cardPower(card,peaks,mechanics)}))
    .sort((a,b)=>b.power-a.power||a.card.id-b.card.id);
  const shortlist=ranked.slice(0,Math.min(64,ranked.length));
  // Preserve strategically important cards that may not rank in the top 64
  // on raw stats alone (for example, spells and specialist win conditions).
  const roleMatchers=[
    (card:Card)=>role(card,"Win condition")||winNames.has(card.name),
    (card:Card)=>role(card,"Tank killer"),
    (card:Card)=>role(card,"Air defense"),
    (card:Card)=>role(card,"Swarm control"),
    (card:Card)=>role(card,"Support"),
    (card:Card)=>role(card,"Pressure"),
    (card:Card)=>role(card,"Ground defense"),
    (card:Card)=>role(card,"Building"),
    (card:Card)=>role(card,"Small spell"),
    (card:Card)=>role(card,"Heavy spell"),
    (card:Card)=>role(card,"Cycle"),
  ];
  for(const matches of roleMatchers) {
    for(const item of ranked.filter(x=>matches(x.card)).slice(0,4)) {
      if(!shortlist.some(existing=>existing.card.id===item.card.id))shortlist.push(item);
    }
  }
  for(const id of constraints.include) {
    const forced=pool.find(c=>c.id===id);
    if(!forced)issues.push("Locked card "+id+" is not eligible.");
    else if(!shortlist.some(x=>x.card.id===id))shortlist.push({card:forced,power:cardPower(forced,peaks,mechanics)});
  }
  if(issues.length)return {candidates:[],eligibleCardCount:pool.length,issues,source:mechanics?.source??null};
  type State={items:{card:Card;power:number}[];ids:Set<number>;spent:number;value:number};
  let beam:State[]=[{items:[],ids:new Set(),spent:0,value:0}];
  const forced=new Set(constraints.include), max=constraints.maxElixir*8+1e-7;
  for(let depth=0;depth<8;depth++) {
    const next:State[]=[];
    for(const state of beam)for(const item of shortlist) {
      if(state.ids.has(item.card.id)||state.spent+(item.card.elixir??0)>max)continue;
      const ids=new Set(state.ids);ids.add(item.card.id);
      if([...forced].filter(id=>!ids.has(id)).length>7-depth)continue;
      const cards=[...state.items.map(x=>x.card),item.card];
      const sig=deckSignals(cards);
      const roleBonus=Math.min(3,sig.wins.length)*5+
        Math.min(2,sig.air.length)*3+Math.min(2,sig.tanks.length)*3+
        Math.min(2,sig.splash.length)*2+Math.min(2,sig.spells.length)*2;
      next.push({items:[...state.items,item],ids,spent:state.spent+(item.card.elixir??0),
        value:state.value+item.power+roleBonus+playstyleCardAffinity("win",item.card,focus)*1.1});
    }
    next.sort((a,b)=>b.value-a.value||a.spent-b.spent);
    const seen=new Set<string>();
    beam=next.filter(s=>{const k=[...s.ids].sort((a,b)=>a-b).join(",");if(seen.has(k))return false;seen.add(k);return true;}).slice(0,800);
    if(!beam.length)break;
  }
  const candidates:BrutalCandidate[]=[];
  const seen=new Set<string>();
  for(const state of beam) {
    if(state.items.length!==8||[...forced].some(id=>!state.ids.has(id)))continue;
    const cards=state.items.map(x=>x.card);
    if(!legal(cards)||seen.has(key(cards)))continue;
    seen.add(key(cards));
    const e=evaluate(cards,constraints,mechanics);
    if(e.avg===null||e.avg>constraints.maxElixir+1e-7)continue;
    const scores=deckScores(cards);
    const power=state.items.reduce((n,x)=>n+x.power,0)/8;
    const score=clamp(power*.35+scores.score*.65);
    const signals=deckSignals(cards);
    // Show the strongest eligible owned card in each category, even when
    // that card is not part of this particular eight-card combination.
    const roleDefinitions=[
      {label:"Win condition",matches:(card:Card)=>role(card,"Win condition")||winNames.has(card.name)},
      {label:"Tank killer",matches:(card:Card)=>role(card,"Tank killer")},
      {label:"Air defender",matches:(card:Card)=>role(card,"Air defense")&&!role(card,"Cycle")},
      {label:"Splash / swarm control",matches:(card:Card)=>role(card,"Swarm control")},
      {label:"Support",matches:(card:Card)=>role(card,"Support")},
      {label:"Pressure",matches:(card:Card)=>role(card,"Pressure")},
      {label:"Ground defense",matches:(card:Card)=>role(card,"Ground defense")},
      {label:"Building",matches:(card:Card)=>role(card,"Building")},
      {label:"Small spell",matches:(card:Card)=>role(card,"Small spell")},
      {label:"Heavy spell",matches:(card:Card)=>role(card,"Heavy spell")},
      {label:"Cycle",matches:(card:Card)=>role(card,"Cycle")},
    ];
    const strongestByRole=roleDefinitions.map(r=>{
      const best=ranked.find(x=>r.matches(x.card));
      return best?{card:best.card,role:r.label,score:best.power,
        why:explanation(best.card,best.power,mechanics)}:null;
    }).filter(Boolean) as BrutalReason[];
    const reasons=cards.map(card=>({card,role:roleOf(card),
      score:state.items.find(x=>x.card.id===card.id)?.power??0,
      why:explanation(card,state.items.find(x=>x.card.id===card.id)?.power??0,mechanics)}));
    const combinations:string[]=[];
    const win=signals.wins[0],support=signals.support[0],pressure=signals.pressure[0];
    if(win&&support)combinations.push(win.name+" + "+support.name+": win-condition pressure backed by support.");
    if(signals.bait.length>=2)combinations.push(signals.bait.slice(0,2).map(c=>c.name).join(" + ")+": multiple spell-bait threats.");
    if(signals.tanks.length>=2)combinations.push(signals.tanks.slice(0,2).map(c=>c.name).join(" + ")+": independent answers to tank pushes.");
    if(pressure&&win&&pressure.id!==win.id)combinations.push(pressure.name+" + "+win.name+": split-lane or follow-up pressure.");
    const weaknesses:string[]=[];
    if(signals.air.length<2)weaknesses.push("Limited independent anti-air coverage.");
    if(signals.tanks.length<2)weaknesses.push("Only one or no dedicated tank/building answer.");
    if(signals.splash.length===0)weaknesses.push("No dedicated troop splash-control card.");
    if(signals.spells.length<2)weaknesses.push("Spell coverage is narrow.");
    if(signals.wins.length===0)weaknesses.push("No recognised primary win condition.");
    if((e.avg??0)>4.5)weaknesses.push("High average elixir may make recovery and rotation difficult.");
    const difficultMatchups=[
      ...(signals.air.length<2?["Air-heavy decks"]:[]),
      ...(signals.tanks.length<2?["Heavy tank / beatdown decks"]:[]),
      ...(signals.splash.length===0?["Swarm-heavy or bait decks"]:[]),
      ...(signals.spells.length<2?["Spell-bait decks"]:[]),
    ];
    const play=assessStrategy(cards,mechanics,{focus,battles});
    const playstyle=analyseDeckPlaystyle(cards,focus,mechanics,battles);
    const scoreFinal=clamp(score*.60+playstyle.score*.25+play.score*.15);
    candidates.push({cards:applySpecialSlotAssignments(cards),score:scoreFinal,averagePower:Math.round(power*10)/10,
      synergy:Math.round(scores.synergy*10)/10,offense:Math.round(scores.offense*10)/10,
      defense:Math.round(scores.defense*10)/10,averageElixir:e.avg,
      playstyleScore:playstyle.score,playstyleArchetype:playstyle.archetype,
      strongestByRole,combinations,weaknesses,difficultMatchups,reasons});
  }
  candidates.sort((a,b)=>b.score-a.score||b.averagePower-a.averagePower);
  const selected:BrutalCandidate[]=[];
  for(const c of candidates) {
    if(selected.every(x=>c.cards.filter(card=>x.cards.some(other=>other.id===card.id)).length<=6))selected.push(c);
    if(selected.length===5)break;
  }
  if(!selected.length)issues.push("No eight-card combination fits your collection and current elixir/lock constraints.");
  return {candidates:selected,eligibleCardCount:pool.length,issues,source:mechanics?.source??null};
}
