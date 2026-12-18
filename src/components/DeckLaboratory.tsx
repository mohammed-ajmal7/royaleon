"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpen, BrainCircuit, Calendar, Globe2, Heart, Layers, Scale, Swords, Trophy } from "lucide-react";
import type { Card, Snapshot } from "../lib/model";
import { defaults, type Constraints, key } from "../lib/engine";
import type { MechanicsCatalog } from "../lib/mechanics";
import { assessStrategy, focusChoices, type StrategyFocus } from "../lib/deckStrategy";
import { buildDeckPlaybook } from "../lib/deckPlaybook";
import { DeckStrategyPanel } from "./DeckStrategyPanel";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { MatchupPanel } from "./MatchupPanel";
import { EventDeckBuilderPanel } from "./EventDeckBuilderPanel";
import { SavedDeckComparisonPanel } from "./SavedDeckComparisonPanel";
import { FavouriteCardBuilderPanel } from "./FavouriteCardBuilderPanel";
import { recommendFromTop100, type LiveCandidate } from "../lib/liveDeckLab";
import type { GlobalRankedLimit, LabEvent, LabProgress, LiveMeta } from "../lib/liveMeta";
import { LiveMetaPanel, LiveCandidateEvidence } from "./LiveMetaPanel";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";

export function DeckLaboratory({player,deck,onChoose,mechanics,battles,collectionBuilder}:{player:Snapshot;deck:Card[];onChoose:(cards:Card[])=>void;mechanics:MechanicsCatalog|null;battles:Snapshot["battles"];collectionBuilder?:ReactNode}) {
  const [focus,setFocus]=useState<StrategyFocus>("balanced");
  const [view,setView]=useState<"global"|"strategy"|"playbook"|"collection"|"matchup">("global");
  const [extraView,setExtraView]=useState<"favourite"|"compare"|"events"|null>(null);
  const [maxElixir,setMaxElixir]=useState(5);
  const [minLevel,setMinLevel]=useState(1);
  const [includeIds,setIncludeIds]=useState<number[]>([]);
  const [excludeIds,setExcludeIds]=useState<number[]>([]);
  const [top,setTop]=useState<GlobalRankedLimit>(100);
  const [meta,setMeta]=useState<LiveMeta|null>(null);
  const [candidates,setCandidates]=useState<LiveCandidate[]>([]);
  const [progress,setProgress]=useState<LabProgress|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [failed,setFailed]=useState<{rank:number;tag?:string;name:string;reason:string}[]>([]);
  const abort=useRef<AbortController|null>(null);
  const run=useRef(0);
  const constraints=useMemo<Constraints>(()=>({...defaults,cap:player.cap,maxElixir,minLevel,include:includeIds,exclude:excludeIds}),[player.cap,maxElixir,minLevel,includeIds,excludeIds]);
  const preferenceCards=player.cards.filter(card=>card.owned&&!card.tower);
  useEffect(()=>{setIncludeIds([]);setExcludeIds([]);setCandidates([]);},[player.tag]);
  const strategy=deck.length===8?assessStrategy(deck,mechanics,{focus,battles}):null;
  const playbook=deck.length===8?buildDeckPlaybook(deck,mechanics,focus):null;
  const selectedGlobal=candidates.find(c=>key(c.cards)===key(deck));
  function cancel(){
    run.current++;abort.current?.abort();abort.current=null;setBusy(false);setProgress(null);
  }
  async function scanGlobal(){
    cancel();
    const id=++run.current,controller=new AbortController();abort.current=controller;
    setBusy(true);setError("");setMeta(null);setCandidates([]);setFailed([]);setProgress(null);
    let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
    let received=false;
    const timer=window.setTimeout(()=>controller.abort(),250000);
    try{
      const response=await fetch("/api/deck-lab",{method:"POST",cache:"no-store",signal:controller.signal,
        headers:{"Content-Type":"application/json"},body:JSON.stringify({tag:player.tag,top})});
      if(!response.ok){const data=await response.json();throw new Error(data.error??"Global Ranked scan failed.");}
      if(!response.body)throw new Error("Streaming response unavailable; no offline result was substituted.");
      reader=response.body.getReader();const decoder=new TextDecoder();let buffer="";
      const consume=async(line:string)=>{
        if(!line.trim()||id!==run.current)return;
        const event=JSON.parse(line) as LabEvent;
        if(event.type==="progress")setProgress(event.progress);
        if(event.type==="error"){setFailed(event.failed??[]);throw new Error(event.error);}
        if(event.type==="complete"){
          if(received)throw new Error("Duplicate scan result rejected.");
          if(event.player.tag!==player.tag||event.player.mode!=="live"||event.player.stale)
            throw new Error("Fresh player data did not match the loaded live account.");
          received=true;setMeta(event.meta);
          setProgress({stage:4,completed:0,total:event.meta.sampleSize,message:"Adapting verified global decks to your owned card levels…"});
          await new Promise(resolve=>window.setTimeout(resolve,0));
          if(id!==run.current||controller.signal.aborted)return;
          const found=await recommendFromTop100(event.player.cards,{...constraints,cap:event.player.cap},event.meta,mechanics,{focus,battles},controller.signal);
          if(id!==run.current||controller.signal.aborted)return;
          setCandidates(found);
          setProgress({stage:4,completed:event.meta.sampleSize,total:event.meta.sampleSize,message:"Completed "+event.meta.sampleSize+" verified deck analyses."});
          if(found[0])onChoose(found[0].cards);
          else setError("The scan completed, but no deck met your owned-card, level and elixir constraints. The verified sample remains available above.");
        }
      };
      while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value,{stream:!done});
        const lines=buffer.split("\n");buffer=lines.pop()??"";for(const line of lines)await consume(line);
        if(done){await consume(buffer);break;}}
      if(!received&&id===run.current)throw new Error("The scan ended without verified Ranked decks.");
    }catch(e){
      if(id===run.current){setCandidates([]);setMeta(null);setError(e instanceof Error&&e.name!=="AbortError"?e.message:"Scan cancelled or timed out. Start a fresh scan.");}
    }finally{
      window.clearTimeout(timer);if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}
      if(id===run.current){setBusy(false);abort.current=null;}
    }
  }
  return <section className="ri-panel ri-deck-laboratory">
    <div className="ri-section-title"><div><h2><Trophy size={19}/> Deck Laboratory</h2><p>Find Ranked decks, test matchups, and build around your cards.</p></div></div>
    <div className="ri-lab-tabs" role="tablist" aria-label="Deck laboratory tools">
      <button type="button" role="tab" aria-selected={!extraView&&view==="global"} className={!extraView&&view==="global"?"is-active":""} onClick={()=>{setExtraView(null);setView("global");}}><Globe2 size={15}/> <span>Global Deck Finder</span></button>
      <button type="button" role="tab" aria-selected={!extraView&&view==="strategy"} className={!extraView&&view==="strategy"?"is-active":""} onClick={()=>{setExtraView(null);setView("strategy");}}><BrainCircuit size={15}/> <span>Strategy</span></button>
      <button type="button" role="tab" aria-selected={!extraView&&view==="playbook"} className={!extraView&&view==="playbook"?"is-active":""} onClick={()=>{setExtraView(null);setView("playbook");}}><BookOpen size={15}/> <span>Playbook</span></button>
      <button type="button" role="tab" aria-selected={!extraView&&view==="collection"} className={!extraView&&view==="collection"?"is-active":""} onClick={()=>{setExtraView(null);setView("collection");}}><Layers size={15}/> <span>Collection Builder</span></button>
      <button type="button" role="tab" aria-selected={!extraView&&view==="matchup"} className={!extraView&&view==="matchup"?"is-active":""} onClick={()=>{setExtraView(null);setView("matchup");}}><Swords size={15}/> <span>Matchup Lab</span></button>
      <button type="button" role="tab" aria-selected={extraView==="favourite"} className={extraView==="favourite"?"is-active":""} onClick={()=>setExtraView("favourite")}><Heart size={15}/> <span>Favourite Card</span></button>
      <button type="button" role="tab" aria-selected={extraView==="compare"} className={extraView==="compare"?"is-active":""} onClick={()=>setExtraView("compare")}><Scale size={15}/> <span>Saved Decks</span></button>
      <button type="button" role="tab" aria-selected={extraView==="events"} className={extraView==="events"?"is-active":""} onClick={()=>setExtraView("events")}><Calendar size={15}/> <span>Event Builder</span></button>
    </div>
    {deck.length===8&&<div className="ri-lab-context" aria-label="Active deck context">
      <span className="ri-lab-context-title">
        <strong>{playbook?.title??"Active 8-card deck"}</strong>
        {playbook?.winConditions?.length?<small>· {playbook.winConditions.join(" + ")}</small>:null}
      </span>
      <div className="ri-lab-context-pills">
        {playbook?.averageElixir!=null&&<span>Avg {playbook.averageElixir.toFixed(2)} elixir</span>}
        {strategy&&<span>Coverage {strategy.score.toFixed(0)}/100</span>}
        <span>{deck.filter(c=>c.specialSlot).length}/3 special slots</span>
      </div>
    </div>}
    {!extraView&&view==="global"&&<div className="ri-lab-global">
      <div className="ri-section-title"><div><h3><Globe2 size={18}/> Global Deck Finder</h3><p>Adapt global Ranked decks to your owned cards and levels.</p></div></div>
      <div className="ri-generator-controls ri-lab-global-controls">
        <label className="ri-field ri-field-small"><span>Playstyle</span><select value={focus} onChange={e=>{setFocus(e.target.value as StrategyFocus);setCandidates([]);}} disabled={busy}>{focusChoices.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label className="ri-field ri-field-small"><span>Global leaderboard sample</span><select value={top} onChange={e=>setTop(Number(e.target.value) as GlobalRankedLimit)} disabled={busy}><option value={100}>Top 100</option><option value={200}>Top 200</option><option value={300}>Top 300</option></select></label>
        <label className="ri-field ri-field-small"><span>Maximum average elixir</span><select value={maxElixir} onChange={e=>setMaxElixir(Number(e.target.value))} disabled={busy}>{[3,3.5,4,4.5,5,5.5,6,7].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
        <label className="ri-field ri-field-small"><span>Minimum card level</span><select value={minLevel} onChange={e=>setMinLevel(Number(e.target.value))} disabled={busy}>{Array.from({length:16},(_,i)=>i+1).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
        <label className="ri-field ri-field-small"><span>Must include</span><select value="" onChange={e=>{const id=Number(e.target.value);if(id&&!includeIds.includes(id)&&includeIds.length<8){setIncludeIds(v=>[...v,id]);setExcludeIds(v=>v.filter(x=>x!==id));setCandidates([]);}}} disabled={busy}><option value="">Any owned card</option>{preferenceCards.filter(card=>!includeIds.includes(card.id)&&!excludeIds.includes(card.id)).map(card=><option key={card.id} value={card.id}>{card.name}</option>)}</select></label>
        <label className="ri-field ri-field-small"><span>Avoid</span><select value="" onChange={e=>{const id=Number(e.target.value);if(id&&!excludeIds.includes(id)){setExcludeIds(v=>[...v,id]);setIncludeIds(v=>v.filter(x=>x!==id));setCandidates([]);}}} disabled={busy}><option value="">No exclusions</option>{preferenceCards.filter(card=>!excludeIds.includes(card.id)&&!includeIds.includes(card.id)).map(card=><option key={card.id} value={card.id}>{card.name}</option>)}</select></label>
        <button type="button" className="ri-button" disabled={busy||player.mode!=="live"} onClick={()=>void scanGlobal()}>{busy?"Scanning global players…":"Find global decks"}</button>
        {busy&&<button type="button" className="ri-button-secondary" onClick={cancel}>Cancel</button>}
      </div>
      {(includeIds.length>0||excludeIds.length>0)&&<div className="ri-preference-chips" aria-label="Global deck preferences">
        {includeIds.map(id=>{const card=preferenceCards.find(x=>x.id===id);return card?<button type="button" className="is-include" key={id} onClick={()=>{setIncludeIds(v=>v.filter(x=>x!==id));setCandidates([]);}}>+ {card.name} <span>×</span></button>:null;})}
        {excludeIds.map(id=>{const card=preferenceCards.find(x=>x.id===id);return card?<button type="button" className="is-exclude" key={id} onClick={()=>{setExcludeIds(v=>v.filter(x=>x!==id));setCandidates([]);}}>− {card.name} <span>×</span></button>:null;})}
      </div>}
      {player.mode!=="live"&&<p className="ri-alert">Load a live player profile to use global Ranked research.</p>}
      <LiveMetaPanel meta={meta} progress={progress} busy={busy} error={error} failed={failed} cancel={cancel} retry={()=>void scanGlobal()} target={top}/>
      {candidates.map((candidate,index)=><article className="ri-candidate" key={candidate.evidence.scanId+":"+candidate.evidence.sourceRank+":"+index}>
        <div className="ri-row ri-space"><strong>Global recommendation {index+1} · {candidate.recommendationScore.toFixed(1)}/100</strong>
          <button type="button" className="ri-team-select" onClick={()=>onChoose(candidate.cards)} disabled={key(candidate.cards)===key(deck)}>{key(candidate.cards)===key(deck)?"Selected deck":"Use this deck"}</button></div>
        <div className="ri-deck-grid">{(()=>{const hasEvoChamp=candidate.cards.some(c=>c.specialSlot==="Evolved Champion");return candidate.cards.map((card,index)=>{const slotInfo=resolveDeckSlot(card,index,hasEvoChamp);const art=activeCardArt(card);return <div className={"ri-deck-tile"+deckSlotStateClasses(slotInfo)} title={slotInfo.tooltip||undefined} key={card.id}><DeckTileHead slotInfo={slotInfo} levelLabel={"Lv "+(card.level??"?")}/><div className="ri-art">{art&&<img src={art} alt="" loading="lazy"/>}</div><strong>{card.name}</strong><small>{card.specialSlot?" · "+card.specialSlot+" slot · "+(card.active==="evolution"?"Evolution":card.active==="hero"?"Hero":card.active==="champion"?"Champion":"Base"):card.evo===true?"Evo unlocked":card.hero===true?"Hero unlocked":slotInfo.subLabel}</small></div>;});})()}</div>
        <LiveCandidateEvidence candidate={candidate}/>
      </article>)}
    </div>}
    {!extraView&&view==="strategy"&&<div className="ri-lab-analysis"><h3>Selected deck strategy</h3>{strategy?<DeckStrategyPanel report={strategy} showCards/>:<p className="ri-muted">Choose eight cards to see a strategy assessment.</p>}</div>}
    {!extraView&&view==="playbook"&&<div className="ri-lab-analysis"><h3>How to play the selected deck</h3><DeckPlaybookPanel guide={playbook}/></div>}
    {!extraView&&view==="collection"&&<div className="ri-lab-collection">{collectionBuilder??<p className="ri-muted">Collection builder is unavailable.</p>}</div>}
    {!extraView&&view==="matchup"&&<div className="ri-lab-analysis"><MatchupPanel deck={deck} catalog={player.catalog} cap={player.cap} mechanics={mechanics} battles={battles}/></div>}
    {extraView==="favourite"&&<div className="ri-lab-analysis"><FavouriteCardBuilderPanel ownedCards={player.cards} currentDeck={deck} playerCap={player.cap} playerName={player.name} mechanics={mechanics} onUseDeck={onChoose}/></div>}
    {extraView==="compare"&&<div className="ri-lab-analysis"><SavedDeckComparisonPanel playerTag={player.tag} currentDeck={deck} catalog={player.catalog} cap={player.cap} mechanics={mechanics} battles={battles} onUseDeck={onChoose}/></div>}
    {extraView==="events"&&<div className="ri-lab-analysis"><EventDeckBuilderPanel ownedCards={player.cards} currentDeck={deck} playerCap={player.cap} mechanics={mechanics} onUseDeck={onChoose}/></div>}
    <p className="ri-muted ri-tiny">Scores are estimates, not win odds. Missing data is excluded.</p>
  </section>;
}
