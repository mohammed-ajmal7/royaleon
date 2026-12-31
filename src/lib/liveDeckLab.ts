import type { Card } from "./model";
import { deckAudit, evaluate, key, legal, type Constraints } from "./engine";
import { assessStrategy, type ReasoningContext } from "./deckStrategy";
import { analyseDeckPlaystyle } from "./deckArchetypeScoring";
import type { MechanicsCatalog } from "./mechanics";
import type { LiveMeta } from "./liveMeta";
import { createReplacementAnalyzer } from "./slotReplacements";
import { applySpecialSlotAssignments } from "./specialDeckSlots";
import { evaluateDeckCombos, type DeckComboSummary } from "./deckComboEngine";
import {
  averageLevel, deckPopularity, deckStrength, evidenceWithoutResults, EVIDENCE_WEIGHTS, idsKey, isProven, pairKey,
  POPULARITY_FLOOR, RESULTS_NEED_GAMES, winChance, type EvidenceDeck, type GlobalEvidence,
} from "./deckEvidence";

export type EstimatePart = { id:"level"|"popularity"|"results"|"defence"|"habit"; label:string; points:number; detail:string };
export type DeckEstimate = {
  /** Estimated win chance, 0–100, against a typical opponent of the same skill. */
  chance:number;
  parts:EstimatePart[];
};
export type LiveSwap = {
  out:string; in:string;
  originalOwnedLevel:number|null; ownedLevel:number|null;
  sourceElixir:number|null; ownedElixir:number|null;
  /** Real decks that differ by exactly this exchange. */
  seen:number;
  /** Win points this swap adds to the estimate. */
  points:number;
  reason:string;
};
export type DeckOrigin = EvidenceDeck["origin"]|"built";
export type LiveCandidate = {
  cards: Card[]; evaluation: ReturnType<typeof evaluate>;
  strategy: ReturnType<typeof assessStrategy>; combos: DeckComboSummary;
  /** The estimated win chance. */
  recommendationScore: number;
  estimate: DeckEstimate;
  /** The same estimate for the deck the player uses in the game now. */
  currentDeckChance: number|null;
  evidence: {
    scanId: string; observedCount: number; requestedCount: number;
    /** What the deck started from: a top player's deck, one winning near the player, their own, or
     *  "built" when no real deck holds the cards they insist on. A built deck names its closest real one. */
    origin: DeckOrigin;
    sourceRank: number; sourceName: string; sourceTag: string;
    sourceCards: Card[]; sharedCards: number;
    /** Tracked top players seen with the source deck, and what became of those games. */
    exactBaseDeckAccounts: number; sourceGames: number; sourceWins: number;
    gamesRead: number;
    nearby: { mode:string; players:number; games:number; averageLevel:number; lowRating:number|null; highRating:number|null }|null;
    substitutions: LiveSwap[];
    formDifferences: string[];
    averageLevel: number; lowestOwnedLevel: number; lowestLevelCard: string;
    cardUsage: { id: number; name: string; count: number; roles: string[] }[];
  };
};

const FORM_FLAG:Record<string,number>={evolution:1,hero:2};
const formsOf=(cards:Card[])=>new Map(cards.map(card=>[card.id,FORM_FLAG[card.active]??0]));
const signed=(value:number)=>(value>=0?"+":"−")+Math.abs(value).toFixed(1);

/** The two gaps in a deck's defence that cost real players games. Other rules of thumb did not. */
export function defenceGaps(cards:Card[]):{air:boolean;tank:boolean} {
  const open=new Set<string>(deckAudit(cards).checks.filter(check=>!check.ok).map(check=>check.id));
  return {air:open.has("air"),tank:open.has("tank")};
}

/**
 * Turns the learned signals into one win estimate. The search and the explanation share it.
 * `familiar` names cards the player already knows well, besides those in the deck they use now.
 */
export function createDeckEstimator(evidence:GlobalEvidence, currentDeck:readonly Card[]=[], fallbackLevel=0, cap=16, familiar:readonly number[]=[]) {
  const {nearby,strength}=evidence;
  const habit=new Set(currentDeck.length===8?[...currentDeck.map(card=>card.id),...familiar]:[]);
  const played=evidence.decks.reduce((sum,deck)=>sum+deck.games,0);
  const reference={
    level:nearby?.averageLevel??fallbackLevel,
    results:nearby?.typical.results??
      (played?evidence.decks.reduce((sum,deck)=>sum+deck.games*deckStrength(deck.ids,strength),0)/played:0),
  };
  // Where everyone's cards are maxed, popular cards no longer won more often in the checks.
  const popularityWeight=nearby&&nearby.averageLevel<cap-0.5?EVIDENCE_WEIGHTS.popularity:0;
  const resultsWeight=evidence.games>=RESULTS_NEED_GAMES?EVIDENCE_WEIGHTS.results:0;
  const logits=(cards:Card[],changed:number)=>{
    const ids=cards.map(card=>card.id),gaps=defenceGaps(cards);
    return {
      level:EVIDENCE_WEIGHTS.level*(averageLevel(cards)-reference.level),
      popularity:popularityWeight?popularityWeight*(deckPopularity(ids,nearby!.popularity)-nearby!.typical.popularity):0,
      results:resultsWeight?resultsWeight*(deckStrength(ids,strength,formsOf(cards))-reference.results):0,
      defence:-(gaps.air?EVIDENCE_WEIGHTS.airGap:0)-(gaps.tank?EVIDENCE_WEIGHTS.tankGap:0),
      habit:-(habit.size?EVIDENCE_WEIGHTS.newCard*ids.filter(id=>!habit.has(id)).length:0)-EVIDENCE_WEIGHTS.changedCard*changed,
    };
  };
  const sumOf=(parts:ReturnType<typeof logits>)=>parts.level+parts.popularity+parts.results+parts.defence+parts.habit;
  const total=(cards:Card[],changed=0)=>sumOf(logits(cards,changed));
  function estimate(cards:Card[],changed=0):DeckEstimate {
    const parts=logits(cards,changed),sum=sumOf(parts);
    const chance=winChance(sum),perLogit=Math.abs(sum)>1e-6?(chance-50)/sum:25;
    const points=(value:number)=>Math.round(value*perLogit*10)/10;
    const level=averageLevel(cards),fresh=habit.size?cards.filter(card=>!habit.has(card.id)).length:0;
    const list:EstimatePart[]=[{id:"level",label:"Card levels",points:points(parts.level),
      detail:nearby?`This deck averages level ${level.toFixed(1)}. Players near you average ${reference.level.toFixed(1)}.`
        :`This deck averages level ${level.toFixed(1)}, against ${reference.level.toFixed(1)} for your deck now.`}];
    if(popularityWeight)list.push({id:"popularity",label:"Popular near you",points:points(parts.popularity),
      detail:"How often players at your rating choose these cards."});
    if(resultsWeight)list.push({id:"results",label:"Wins at the top",points:points(parts.results),
      detail:`How these cards and pairs did in ${evidence.games.toLocaleString("en-US")} games of the world's best players.`});
    if(parts.defence) {
      const gaps=defenceGaps(cards);
      list.push({id:"defence",label:"Gaps in defence",points:points(parts.defence),
        detail:[gaps.air?"Fewer than two cards here reliably stop air troops.":"",gaps.tank?"No card here is made to stop a tank.":""].filter(Boolean).join(" ")});
    }
    if(parts.habit)list.push({id:"habit",label:"Getting used to it",points:points(parts.habit),
      detail:[fresh?`${fresh} ${fresh===1?"card is":"cards are"} not in the deck you use now.`:"",
        changed?`${changed} ${changed===1?"card was":"cards were"} changed from the original deck.`:""].filter(Boolean).join(" ")});
    return {chance:Math.round(chance*10)/10,parts:list};
  }
  return {estimate,total,reference,popularityWeight,resultsWeight,habit};
}

/** How long one scan can be searched again. The leaderboard's decks barely change within an hour. */
export const SCAN_VALID_MS=60*60000;
export const scanIsFresh=(meta:Pick<LiveMeta,"completedAt">,now=Date.now())=>now-Date.parse(meta.completedAt)<=SCAN_VALID_MS;

/** Changes allowed to a real deck. Further from it, nothing shows that the eight cards still work together. */
const MAX_CHANGES=3;
const WIDE_CHANGES=5;
const BEAM=8;
const RESULTS=18;
/** Two results share at most this many cards, so the list offers real choices. */
const MOST_SHARED=5;
/** At least this many of the results start from a top player's deck, whatever scores best. */
const GLOBAL_RESULTS=9;
/** With fewer versions of real decks than this around the cards a player insists on, more are built. */
const ENOUGH_REAL=6;
/** Built decks may not crowd the real ones out of the list. */
const MOST_BUILT=6;
/** A built deck needs these jobs done. A big spell is not among them: decks without one win as often. */
const BASIC_JOBS=["win","air","tank","ground","splash","smallspell"];

export type RankedDeckState={ids:number[];cards:Card[];value:number;changed:number[];source:EvidenceDeck;origin:DeckOrigin};

/**
 * Fits real decks to one collection. The setup is done once, so several searches over the same scan,
 * each insisting on other cards, cost little.
 *
 * Every proven deck in the scan is a starting point, and so are the decks that work near the
 * player and the one they use now: a pro's deck in low-level cards often loses to those. Missing or
 * barred cards must be exchanged, and a few more may be when that raises the win estimate. A card is
 * exchanged only for one that real players put in the same place, or one doing the same job. The
 * card a deck is built to win with stays unless top players change it too, a spell stays a spell,
 * and no change may remove a defence the deck had. Decks put together card by card are an extra that
 * the caller asks for, or that fills in around cards the player insists on.
 */
export function createDeckFinder(collection:Card[], q:Constraints, meta:LiveMeta,
  mechanics?:MechanicsCatalog|null, reasoning:ReasoningContext={}, currentDeck:Card[]=[], catalog:Card[]=[], familiar:readonly number[]=q.include) {
  if(![100,200,300].includes(meta.requestedCount) ||
     meta.sampleSize<1 || meta.sampleSize>meta.requestedCount ||
     meta.players.length!==meta.sampleSize ||
     new Set(meta.players.map(p=>p.tag)).size!==meta.sampleSize ||
     meta.players.some(p=>p.rank<1 || p.rank>meta.requestedCount ||
       p.cards.length!==8 || new Set(p.cards.map(c=>c.id)).size!==8))
    throw new Error("This scan lacks enough validated live Ranked evidence to recommend a deck.");
  if(!scanIsFresh(meta))
    throw new Error("These games were read more than an hour ago. Read them again to get current decks.");
  if(q.include.length>8 || new Set(q.include).size!==q.include.length ||
    q.include.some(id=>q.exclude.includes(id)) || !Number.isFinite(q.maxElixir)||q.maxElixir<=0)
    throw new Error("Your include/exclude or elixir constraints conflict.");
  const owned=collection.filter(c=>c.owned&&!c.tower&&c.level!==null&&c.elixir!==null&&Number.isFinite(c.elixir));
  const pool=owned.filter(c=>(c.level??0)>=q.minLevel&&!q.exclude.includes(c.id)).map(c=>({...c,active:"base"}));
  const inPool=new Map(pool.map(c=>[c.id,c]));
  const asked=new Set(q.include);
  if([...asked].some(id=>!inPool.has(id)))
    throw new Error("A card you asked for is not in your collection at the minimum level you chose.");
  if(reasoning.focus==="royal-giant"&&!pool.some(c=>asked.has(c.id)&&c.name==="Royal Giant")) {
    const rg=pool.find(c=>c.name==="Royal Giant");
    if(!rg)throw new Error("Royal Giant focus requires an eligible owned Royal Giant.");
    asked.add(rg.id);
  }

  const evidence=meta.evidence??evidenceWithoutResults(meta.players);
  const {strength,swaps,topSwaps,nearby}=evidence;
  // Cards the player does not own still describe the source deck.
  const faces=new Map<number,Card>();
  for(const player of meta.players)for(const card of player.cards)faces.set(card.id,{...card,active:"base",level:null});
  for(const card of [...catalog,...collection])if(!card.tower)faces.set(card.id,card);
  const now=currentDeck.map(card=>owned.find(c=>c.id===card.id)??card);
  const best=[...pool].sort((a,b)=>(b.level??0)-(a.level??0)).slice(0,8);
  const estimator=createDeckEstimator(evidence,now,averageLevel(now.length===8?now:best),q.cap,familiar);

  const analyzer=createReplacementAnalyzer(pool,mechanics,collection);
  const standIns=new Map<number,Card[]>();
  const isChampion=(card:Card)=>card.rarity.toLowerCase()==="champion";
  const winsGames=(card:Card)=>card.roles.includes("Win condition");
  const isSpell=(card:Card)=>card.roles.includes("Spell")&&!winsGames(card);
  const canStandIn=(source:Card,card:Card)=>{
    if(card.id===source.id||isSpell(source)!==isSpell(card))return false;
    const pair=pairKey(source.id,card.id),pros=topSwaps[pair]??0;
    if(winsGames(source))return pros>=2&&winsGames(card);
    return pros>=1||(swaps[pair]??0)>=2||(!isChampion(card)&&analyzer.evaluate(source,card).eligible);
  };
  /** Owned cards that can take a card's place. */
  const standInsFor=(id:number)=>{
    let list=standIns.get(id);
    if(!list) {
      const source=faces.get(id);
      list=source?pool.filter(card=>canStandIn(source,card)):[];
      standIns.set(id,list);
    }
    return list;
  };
  // Everything the search needs about a card sits in arrays, so thousands of exchanges cost almost nothing.
  const cardIds=[...faces.keys()],size=cardIds.length,place=new Map(cardIds.map((id,i)=>[id,i]));
  const jobIds=deckAudit([]).checks.map(check=>check.id as string),airJob=jobIds.indexOf("air"),tankJob=jobIds.indexOf("tank");
  const facts=cardIds.map(id=>{
    const card=faces.get(id)!,own=inPool.get(id);
    const alone=deckAudit([card]).checks,twice=deckAudit([card,{...card,id:-1}]).checks;
    return {elixir:card.elixir??99,champion:isChampion(card)?1:0,spell:isSpell(card)?1:0,owned:!!own,
      jobs:twice.map((check,i)=>alone[i].ok?2:check.ok?1:0),
      // The card's own part of the estimate. What it adds together with others is in `pairs`.
      share:own?EVIDENCE_WEIGHTS.level*(own.level??0)/8+
        estimator.popularityWeight*Math.log((nearby?.popularity[id]??0)+POPULARITY_FLOOR)/8+
        estimator.resultsWeight*(strength.cards[id]??0)-
        (estimator.habit.size&&!estimator.habit.has(id)?EVIDENCE_WEIGHTS.newCard:0):0};
  });
  const pairs=new Float64Array(size*size);
  for(const [pair,value] of Object.entries(strength.pairs)) {
    const [i,j]=pair.split(":").map(id=>place.get(Number(id)));
    if(i!==undefined&&j!==undefined)pairs[i*size+j]=pairs[j*size+i]=estimator.resultsWeight*value;
  }
  /** A number for every card, so that the sum of eight names a deck whatever their order. */
  let seed=1;
  const code=cardIds.map(()=>{
    let value=0;
    for(let i=0;i<3;i++){seed=seed*48271%2147483647;value=value*32768+seed%32768;}
    return value;
  });
  const describeAt=(at:readonly number[])=>{
    const jobs=jobIds.map(()=>0);
    let elixir=0,champions=0;
    for(const i of at) {
      const fact=facts[i];
      elixir+=fact.elixir;champions+=fact.champion;
      for(let job=0;job<jobs.length;job++)jobs[job]+=fact.jobs[job];
    }
    return {elixir,champions,covered:jobs.map(value=>value>=2)};
  };
  const gap=(air:number,tank:number)=>(air<2?EVIDENCE_WEIGHTS.airGap:0)+(tank<2?EVIDENCE_WEIGHTS.tankGap:0);
  const jobSum=(at:readonly number[],job:number)=>at.reduce((sum,i)=>sum+facts[i].jobs[job],0);
  /** What a card adds to a deck: its own share and its pairs with the others. Cards the player lacks add nothing. */
  const worthAt=(i:number,at:readonly number[],skip=-1)=>{
    if(!facts[i].owned)return 0;
    let sum=facts[i].share;
    for(let k=0;k<at.length;k++)if(k!==skip&&facts[at[k]].owned)sum+=pairs[i*size+at[k]];
    return sum;
  };
  const bareValue=(at:readonly number[])=>at.reduce((sum,i,k)=>sum+worthAt(i,at.slice(0,k)),0);
  const placesOf=(ids:readonly number[])=>ids.map(id=>place.get(id)!);
  const describe=(ids:readonly number[])=>describeAt(placesOf(ids));
  /** A deck's value from its parts. The final ranking adds the forms it can play. */
  const quickValue=(ids:readonly number[])=>{
    const at=placesOf(ids);
    return bareValue(at)-gap(jobSum(at,airJob),jobSum(at,tankJob));
  };
  const mine:EvidenceDeck[]=now.length===8&&new Set(now.map(card=>card.id)).size===8
    ?[{origin:"yours",ids:now.map(card=>card.id),games:0,wins:0,players:1,rank:0,name:"you",tag:"",lastPlayed:""}]:[];
  const proven=evidence.decks.filter(isProven);

  /** `bare` leaves the open gaps out, because they belong to the whole deck and not to one card. */
  type State={at:number[];code:number;bare:number;value:number;air:number;tank:number;changed:number[]};
  type Found=State&{source:EvidenceDeck;origin:DeckOrigin};
  const codeOf=(at:readonly number[])=>at.reduce((sum,i)=>sum+code[i],0);
  const stateOf=(at:number[],bare:number,changed:number[]):State=>{
    const air=jobSum(at,airJob),tank=jobSum(at,tankJob);
    return {at,code:codeOf(at),bare,value:bare-gap(air,tank),air,tank,changed};
  };
  type Move={state:State;position:number;card:number;code:number;bare:number;value:number};
  /** Every allowed exchange, best first, each resulting deck once. */
  const movesFrom=(states:readonly State[],options:(state:State,position:number)=>readonly number[])=>{
    const list:Move[]=[];
    for(const state of states)for(let position=0;position<8;position++) {
      const cards=options(state,position);
      if(!cards.length)continue;
      const out=state.at[position],lost=worthAt(out,state.at,position);
      for(const card of cards) {
        const bare=state.bare-lost+worthAt(card,state.at,position)-EVIDENCE_WEIGHTS.changedCard;
        list.push({state,position,card,code:state.code-code[out]+code[card],bare,
          value:bare-gap(state.air-facts[out].jobs[airJob]+facts[card].jobs[airJob],state.tank-facts[out].jobs[tankJob]+facts[card].jobs[tankJob])});
      }
    }
    return once(list);
  };
  function once<T extends {code:number;value:number}>(list:T[]):T[] {
    const seen=new Set<number>();
    return list.sort((a,b)=>b.value-a.value||a.code-b.code).filter(item=>!seen.has(item.code)&&!!seen.add(item.code));
  }
  const make=({state,position,card,bare}:Move)=>{
    const at=[...state.at];at[position]=card;
    return stateOf(at,bare,[...state.changed,position]);
  };
  const keep=(found:Map<number,Found>,state:State,source:EvidenceDeck,origin:DeckOrigin)=>{
    const known=found.get(state.code);
    if(!known||state.value>known.value+1e-9||(Math.abs(state.value-known.value)<1e-9&&source.games>known.source.games))
      found.set(state.code,{...state,source,origin});
  };

  /** Adapts one real deck. */
  function fit(found:Map<number,Found>,locks:ReadonlySet<number>,source:EvidenceDeck,limit:number) {
    if(source.ids.some(id=>!faces.has(id)))return;
    const missing=source.ids.flatMap((id,position)=>inPool.has(id)?[]:[position]);
    const wanted=[...locks].filter(id=>!source.ids.includes(id));
    // Cards the player insists on may take more places than the search would, but never most of the deck.
    const allowed=Math.max(limit,Math.min(limit+wanted.length,WIDE_CHANGES));
    if(missing.length>limit||wanted.length>Math.min(limit+1,allowed))return;
    const origin=placesOf(source.ids),original=describeAt(origin);
    const champions=Math.max(1,original.champions),elixir=Math.min(q.maxElixir*8,original.elixir+3);
    const sound=(at:readonly number[])=>{
      const deck=describeAt(at);
      return deck.elixir<=elixir+1e-7&&deck.champions<=champions&&original.covered.every((ok,i)=>!ok||deck.covered[i]);
    };
    const standIn=source.ids.map(id=>standInsFor(id).filter(card=>!source.ids.includes(card.id)).map(card=>place.get(card.id)!));
    // A card the player insists on may replace the card the deck wins with, when it wins games itself.
    const canHold=(position:number,card:Card)=>standIn[position].includes(place.get(card.id)!)||
      (winsGames(faces.get(source.ids[position])!)&&winsGames(card));
    let states:State[]=[stateOf(origin,bareValue(origin),[])];
    // The player's chosen cards first, each in a place where it belongs.
    for(const id of wanted) {
      const card=inPool.get(id)!,here=[place.get(id)!];
      states=movesFrom(states,(state,position)=>
        state.changed.includes(position)||locks.has(source.ids[position])||!canHold(position,card)?[]:here).slice(0,BEAM).map(make);
    }
    const open=(state:State,position:number)=>standIn[position].filter(card=>!state.at.includes(card));
    for(const position of missing) {
      const done=states.filter(state=>state.changed.includes(position)),rest=states.filter(state=>!state.changed.includes(position));
      states=once([...done,...movesFrom(rest,(state,at)=>at===position?open(state,at):[]).slice(0,BEAM*3).map(make)]).slice(0,BEAM*3);
    }
    states=states.filter(state=>state.changed.length<=allowed);
    if(!states.length)return;
    // A filter can rule the deck out as it is and still leave a version of it in reach.
    let beam=states.filter(state=>sound(state.at)).slice(0,BEAM);
    const complete=[...beam];
    if(!beam.length)beam=states.slice(0,BEAM);
    for(let step=0;step<limit;step++) {
      const better:State[]=[];
      for(const move of movesFrom(beam.filter(state=>state.changed.length<allowed),(state,position)=>
        state.changed.includes(position)||locks.has(cardIds[state.at[position]])?[]:open(state,position))) {
        const state=make(move);
        if(sound(state.at))better.push(state);
        if(better.length===BEAM)break;
      }
      if(!better.length)break;
      complete.push(...better);
      beam=better;
    }
    for(const state of once(complete).slice(0,BEAM))keep(found,state,source,source.origin);
  }

  // How many real decks hold both of two cards, for decks that have to be built from single cards.
  let met:Uint16Array|null=null;
  const metOf=()=>{
    if(met)return met;
    met=new Uint16Array(size*size);
    for(const deck of evidence.decks) {
      const here=placesOf(deck.ids.filter(id=>place.has(id)));
      for(const i of here)for(const j of here)if(i!==j)met[i*size+j]++;
    }
    return met;
  };

  /** Completes the locked cards one card at a time. The only way to serve wishes that no real deck can hold. */
  function build(found:Map<number,Found>,locks:ReadonlySet<number>) {
    const known=metOf(),choices=placesOf(pool.map(card=>card.id)),basics=BASIC_JOBS.map(id=>jobIds.indexOf(id));
    type Part={at:number[];code:number;value:number;elixir:number;champions:number;spells:number;jobs:number[]};
    const add=(part:Part,i:number):Part=>{
      const card=facts[i];
      return {at:[...part.at,i],code:part.code+code[i],value:part.value+worthAt(i,part.at),elixir:part.elixir+card.elixir,
        champions:part.champions+card.champion,spells:part.spells+card.spell,
        jobs:part.jobs.map((done,job)=>Math.min(2,done+card.jobs[job]))};
    };
    let start:Part={at:[],code:0,value:0,elixir:0,champions:0,spells:0,jobs:jobIds.map(()=>0)};
    for(const id of locks)start=add(start,place.get(id)!);
    // Three spells or more cost real players games, so a built deck stops at two unless more are locked.
    const champions=Math.max(1,start.champions),spells=Math.max(2,start.spells);
    const cheapest=choices.map(i=>facts[i].elixir).sort((a,b)=>a-b);
    const room=(left:number)=>cheapest.slice(0,left).reduce((sum,cost)=>sum+cost,0);
    const open=(part:Part)=>basics.reduce((sum,job)=>sum+(part.jobs[job]<2?1:0),0);
    const complete=(acquainted:boolean)=>{
      let parts=[start];
      for(let left=8-start.at.length;left>0;left--) {
        const next=new Map<number,Part>(),most=q.maxElixir*8+1e-7-room(left-1);
        for(const part of parts)for(const i of choices) {
          const card=facts[i];
          if(part.at.includes(i)||part.champions+card.champion>champions||part.spells+card.spell>spells||
            part.elixir+card.elixir>most||next.has(part.code+code[i]))continue;
          // A stranger to most of the deck has no place here: nobody plays it with these cards.
          let company=0;
          for(const j of part.at)if(known[i*size+j]>1)company++;
          if(acquainted&&part.at.length>1&&company*2<part.at.length)continue;
          next.set(part.code+code[i],add(part,i));
        }
        // The best few for every mix of jobs done, so that the last places can still close the gaps.
        const kinds=new Map<string,number>();
        parts=[...next.values()].sort((a,b)=>b.value-a.value||a.code-b.code).filter(part=>{
          const kind=basics.map(job=>part.jobs[job]).join("")+part.spells,count=kinds.get(kind)??0;
          kinds.set(kind,count+1);
          return count<BEAM;
        });
      }
      return parts;
    };
    // Favourites that nobody plays together have no company to offer. They still get a deck.
    let parts=complete(true);
    if(!parts.length)parts=complete(false);
    if(!parts.length)return;
    const fewest=Math.min(...parts.map(open));
    for(const part of parts.filter(item=>open(item)===fewest).slice(0,120)) {
      const ids=part.at.map(i=>cardIds[i]);
      // Its closest real deck, so the player can see how far this one is from something proven.
      let source=mine[0]??evidence.decks[0],shared=-1;
      for(const deck of [...mine,...evidence.decks]) {
        const same=deck.ids.filter(id=>ids.includes(id)).length;
        if(same>shared||(same===shared&&deck.games>source.games)){source=deck;shared=same;}
      }
      const changed=source.ids.flatMap((id,position)=>ids.includes(id)?[]:[position]);
      keep(found,stateOf(part.at,part.value-EVIDENCE_WEIGHTS.changedCard*changed.length,changed),source,shared===8?source.origin:"built");
    }
  }

  const focus=q.mode==="Fast cycle"&&(reasoning.focus??"balanced")==="balanced"?"fast-attack":reasoning.focus??"balanced";
  /**
   * The best decks that hold every locked card, all measured the same way. With `alwaysBuild`, decks
   * put together for this player compete too; otherwise they only fill in when real ones run out.
   */
  function search(locks:ReadonlySet<number>=asked,alwaysBuild=false):RankedDeckState[] {
    if(pool.length<8 || locks.size>8 || [...locks].some(id=>!inPool.has(id)))return [];
    const found=new Map<number,Found>();
    if(locks.size<8) {
      for(const source of [...mine,...proven])fit(found,locks,source,MAX_CHANGES);
      if(found.size<3)for(const source of evidence.decks)fit(found,locks,source,WIDE_CHANGES);
    }
    const mostShared=Math.max(MOST_SHARED,locks.size+Math.floor((8-locks.size)/2));
    if(alwaysBuild||(locks.size&&found.size<ENOUGH_REAL))build(found,locks);
    const candidates=[...found.values()].sort((a,b)=>b.value-a.value);
    const shortlist=new Set([...candidates.slice(0,600),...candidates.filter(item=>item.origin==="global").slice(0,300)]);
    let ranked=[...shortlist].flatMap(({at,changed,source,origin})=>{
      const ids=at.map(i=>cardIds[i]),cards=ids.map(id=>inPool.get(id)!),item={ids,changed,source,origin};
      if(!legal(cards))return [];
      const equipped=applySpecialSlotAssignments(cards);
      return [{...item,cards:equipped,value:estimator.total(equipped,item.changed.length)}];
    }).sort((a,b)=>b.value-a.value||key(a.cards).localeCompare(key(b.cards)));
    if(focus!=="balanced"&&focus!=="royal-giant") {
      // A chosen style is a wish, not a prediction: it decides which decks compete, never their estimate.
      const styled=ranked.map(item=>({item,style:analyseDeckPlaystyle(item.cards,focus,mechanics??null).score}));
      const bar=Math.min(70,[...styled].sort((a,b)=>b.style-a.style)[Math.min(39,styled.length-1)]?.style??0);
      ranked=styled.filter(row=>row.style>=bar).map(row=>row.item);
    }
    const picked:typeof ranked=[];
    const differs=(item:typeof ranked[number])=>picked.every(other=>item.ids.filter(id=>other.ids.includes(id)).length<=mostShared);
    let others=0,built=0;
    for(const item of ranked) {
      if(picked.length===RESULTS)break;
      if(item.origin!=="global"&&others>=RESULTS-GLOBAL_RESULTS)continue;
      if(!differs(item)||(item.origin==="built"&&built>=MOST_BUILT))continue;
      picked.push(item);
      if(item.origin==="built")built++;
      if(item.origin!=="global")others++;
    }
    return picked;
  }

  /** One result with everything the page needs to explain it. */
  const usage=new Map(meta.usage.map(c=>[c.id,c.count]));
  const currentDeckChance=now.length===8&&now.every(card=>card.level!==null)?estimator.estimate(now).chance:null;
  function explain({cards,ids,changed,source,origin}:RankedDeckState,locks:ReadonlySet<number>=asked):LiveCandidate {
    const sourceCards=source.ids.map(id=>faces.get(id)!);
    const estimate=estimator.estimate(cards,changed.length);
    const substitutions=origin==="built"?[]:changed.map(position=>{
      const out=faces.get(source.ids[position])!,into=inPool.get(ids[position])!;
      const mine=owned.find(card=>card.id===out.id);
      const seen=swaps[pairKey(out.id,into.id)]??0;
      const barred=!mine?`You do not have ${out.name}.`:q.exclude.includes(out.id)?`You left ${out.name} out.`:
        (mine.level??0)<q.minLevel?`Your ${out.name} is below your minimum level.`:"";
      const without=ids.map(id=>id===into.id?mine??out:inPool.get(id)!);
      const points=mine?winChance(estimator.total(cards,changed.length))-
        winChance(estimator.total(applySpecialSlotAssignments(without),changed.length-1)):0;
      const before=defenceGaps(without),after=defenceGaps(cards);
      const closes=before.air&&!after.air?`${into.name} is the second card here that stops air troops.`:
        before.tank&&!after.tank?`${into.name} is the card here that stops tanks.`:"";
      const levels=mine&&into.level!==mine.level?`Your ${into.name} is level ${into.level}, your ${out.name} level ${mine.level}.`:"";
      return {
        out:out.name,in:into.name,originalOwnedLevel:mine?.level??null,ownedLevel:into.level,
        sourceElixir:out.elixir,ownedElixir:into.elixir,seen,points:Math.round(points*10)/10,
        reason:[locks.has(into.id)?`You asked for ${into.name}.`:barred||[levels,closes].filter(Boolean).join(" ")||`${into.name} fits the cards you play and meet better.`,
          seen?`Players make this swap in ${seen} otherwise identical ${seen===1?"deck":"decks"}.`:`${into.name} does the same job at a similar cost.`,
          !barred&&!locks.has(into.id)?`${signed(points)} win points.`:""].filter(Boolean).join(" "),
      };
    });
    const equippedCards=cards;
    const sourcePlayer=meta.players.find(player=>player.tag===source.tag&&idsKey(player.cards.map(card=>card.id))===idsKey(source.ids));
    const formDifferences=origin==="built"?[]:(sourcePlayer?.cards??[]).filter(c=>c.active!=="base"&&ids.includes(c.id)&&
      cards.find(x=>x.id===c.id)?.active!==c.active)
      .map(c=>`${source.name} plays the ${c.active} form of ${c.name}; you play the ${cards.find(x=>x.id===c.id)?.active??"base"} form.`);
    const lowest=[...cards].sort((a,b)=>(a.level??0)-(b.level??0))[0];
    return {cards:equippedCards,evaluation:evaluate(equippedCards,q,mechanics),
      strategy:assessStrategy(cards,mechanics,{...reasoning,focus}),
      combos:evaluateDeckCombos(cards,mechanics,focus),
      recommendationScore:estimate.chance,estimate,currentDeckChance,
      evidence:{scanId:meta.id,observedCount:meta.sampleSize,requestedCount:meta.requestedCount,origin,
        sourceRank:source.rank,sourceName:source.name,sourceTag:source.tag,sourceCards,
        sharedCards:8-changed.length,exactBaseDeckAccounts:source.players,sourceGames:source.games,sourceWins:source.wins,
        gamesRead:evidence.games,
        nearby:nearby?{mode:nearby.mode,players:nearby.players,games:nearby.games,averageLevel:nearby.averageLevel,lowRating:nearby.lowRating,highRating:nearby.highRating}:null,
        substitutions,formDifferences,
        averageLevel:averageLevel(cards),lowestOwnedLevel:lowest.level??0,lowestLevelCard:lowest.name,
        cardUsage:cards.map(c=>({id:c.id,name:c.name,count:usage.get(c.id)??0,roles:c.roles})),
      }};
  }
  return {search,explain,estimator,evidence,pool,inPool,asked,now,currentDeckChance,quickValue,describe,jobIds};
}

/** The best decks one player can field, learned from a finished scan. */
export function recommendFromTop100(collection:Card[], q:Constraints, meta:LiveMeta,
  mechanics?:MechanicsCatalog|null, reasoning:ReasoningContext={}, currentDeck:Card[]=[], catalog:Card[]=[]):LiveCandidate[] {
  const finder=createDeckFinder(collection,q,meta,mechanics,reasoning,currentDeck,catalog);
  return finder.search().map(deck=>finder.explain(deck));
}
