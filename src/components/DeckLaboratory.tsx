"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Award, Globe2, Heart, Layers, Trophy } from "lucide-react";
import type { Card, Snapshot } from "../lib/model";
import { mergeCardBoosts, withEffectiveBoostLevels } from "../lib/cardBoost";
import { defaults, type Constraints, key } from "../lib/engine";
import type { MechanicsCatalog } from "../lib/mechanics";
import type { StrategyFocus } from "../lib/deckStrategy";
import { ExcellentDeckBuilderPanel } from "./ExcellentDeckBuilderPanel";
import { FavouriteCardBuilderPanel } from "./FavouriteCardBuilderPanel";
import { DeckCombosStrip } from "./DeckCombosStrip";
import { recommendFromTop100, type LiveCandidate } from "../lib/liveDeckLab";
import type { GlobalRankedLimit, LabEvent, LabProgress, LiveMeta } from "../lib/liveMeta";
import { LiveMetaPanel, LiveCandidateEvidence } from "./LiveMetaPanel";
import { safeParseJson } from "../lib/safeFetchJson";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import {
  CardPreferenceChips,
  GraphicalCardSelect,
  GraphicalSelect,
  maxElixirSelectOptions,
  minLevelSelectOptions,
  playstyleSelectOptions,
  topSampleSelectOptions,
} from "./GraphicalSelect";

export function DeckLaboratory({player,deck,onChoose,mechanics,battles,collectionBuilder}:{player:Snapshot;deck:Card[];onChoose:(cards:Card[])=>void;mechanics:MechanicsCatalog|null;battles:Snapshot["battles"];collectionBuilder?:ReactNode}) {
  const [focus,setFocus]=useState<StrategyFocus>("balanced");
  const [view,setView]=useState<"global"|"favourite"|"collection"|"excellent">("global");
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
      if(!response.ok){const data=await safeParseJson<{error?:string}>(response);throw new Error(data?.error??`Global Ranked scan failed (HTTP ${response.status}).`);}
      if(!response.body)throw new Error("Streaming response unavailable; no offline result was substituted.");
      reader=response.body.getReader();const decoder=new TextDecoder();let buffer="";
      const consume=async(line:string)=>{
        if(!line.trim()||id!==run.current)return;
        let event:LabEvent;
        try{event=JSON.parse(line) as LabEvent;}catch{throw new Error("Received an incomplete scan update.");}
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
          const boostedLiveCards=withEffectiveBoostLevels(mergeCardBoosts(event.player.cards,player.cards));
          const found=await recommendFromTop100(boostedLiveCards,{...constraints,cap:event.player.cap},event.meta,mechanics,{focus,battles},controller.signal);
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
    <div className="ri-section-title"><div><h2><Trophy size={19}/> Deck Builders</h2><p>Build high-teamwork 8-card combo decks from global Ranked meta, your favourite card, your collection, or the Excellent Cycle formula.</p></div></div>
    <div className="ri-lab-tabs" role="tablist" aria-label="Deck builders">
      <button type="button" role="tab" aria-selected={view==="global"} className={view==="global"?"is-active":""} onClick={()=>setView("global")}><Globe2 size={15}/> <span>Global Deck Finder</span></button>
      <button type="button" role="tab" aria-selected={view==="favourite"} className={view==="favourite"?"is-active":""} onClick={()=>setView("favourite")}><Heart size={15}/> <span>Favourite Card</span></button>
      <button type="button" role="tab" aria-selected={view==="collection"} className={view==="collection"?"is-active":""} onClick={()=>setView("collection")}><Layers size={15}/> <span>Collection Builder</span></button>
      <button type="button" role="tab" aria-selected={view==="excellent"} className={view==="excellent"?"is-active":""} onClick={()=>setView("excellent")}><Award size={15}/> <span>Excellent Deck</span></button>
    </div>
    {view==="global"&&<div className="ri-lab-global">
      <div className="ri-section-title"><div><h3><Globe2 size={18}/> Global Deck Finder</h3><p>Adapt global Ranked decks to your owned cards and levels.</p></div></div>
      <div className="ri-generator-controls ri-lab-global-controls">
        <div className="ri-field ri-field-small"><span>Playstyle</span><GraphicalSelect compact ariaLabel="Global deck playstyle" value={focus} options={playstyleSelectOptions()} disabled={busy} onChange={v=>{setFocus(v);setCandidates([]);}}/></div>
        <div className="ri-field ri-field-small"><span>Global sample</span><GraphicalSelect compact ariaLabel="Global leaderboard sample" value={top} options={topSampleSelectOptions()} disabled={busy} onChange={v=>setTop(v)}/></div>
        <div className="ri-field ri-field-small"><span>Max average elixir</span><GraphicalSelect compact ariaLabel="Maximum average elixir" value={maxElixir} options={maxElixirSelectOptions()} disabled={busy} onChange={v=>setMaxElixir(v)}/></div>
        <div className="ri-field ri-field-small"><span>Minimum card level</span><GraphicalSelect compact ariaLabel="Minimum card level" value={minLevel} options={minLevelSelectOptions(player.cards)} disabled={busy} onChange={v=>setMinLevel(v)}/></div>
        <div className="ri-field ri-field-small"><span>Must include</span><GraphicalCardSelect compact ariaLabel="Must include card" tone="include" placeholder="Any owned card" placeholderSubtitle="Tap to pick card" cards={preferenceCards.filter(card=>!includeIds.includes(card.id)&&!excludeIds.includes(card.id))} disabled={busy||includeIds.length>=8} onSelect={card=>{if(!includeIds.includes(card.id)&&includeIds.length<8){setIncludeIds(v=>[...v,card.id]);setExcludeIds(v=>v.filter(x=>x!==card.id));setCandidates([]);}}}/></div>
        <div className="ri-field ri-field-small"><span>Avoid</span><GraphicalCardSelect compact ariaLabel="Avoid card" tone="avoid" placeholder="No exclusions" placeholderSubtitle="Tap to exclude card" cards={preferenceCards.filter(card=>!excludeIds.includes(card.id)&&!includeIds.includes(card.id))} disabled={busy} onSelect={card=>{if(!excludeIds.includes(card.id)){setExcludeIds(v=>[...v,card.id]);setIncludeIds(v=>v.filter(x=>x!==card.id));setCandidates([]);}}}/></div>
        <button type="button" className="ri-button" disabled={busy||player.mode!=="live"} onClick={()=>void scanGlobal()}>{busy?"Scanning global players…":"Find global decks"}</button>
        {busy&&<button type="button" className="ri-button-secondary" onClick={cancel}>Cancel</button>}
      </div>
      <CardPreferenceChips
        cards={preferenceCards}
        includeIds={includeIds}
        excludeIds={excludeIds}
        ariaLabel="Global deck preferences"
        onRemoveInclude={id=>{setIncludeIds(v=>v.filter(x=>x!==id));setCandidates([]);}}
        onRemoveExclude={id=>{setExcludeIds(v=>v.filter(x=>x!==id));setCandidates([]);}}
      />
      {player.mode!=="live"&&<p className="ri-alert">Load a live player profile to use global Ranked research.</p>}
      <LiveMetaPanel meta={meta} progress={progress} busy={busy} error={error} failed={failed} cancel={cancel} retry={()=>void scanGlobal()} target={top}/>
      {candidates.map((candidate,index)=><article className="ri-candidate" key={candidate.evidence.scanId+":"+candidate.evidence.sourceRank+":"+index}>
        <div className="ri-row ri-space"><strong>Global recommendation {index+1} · {candidate.recommendationScore.toFixed(1)}/100</strong>
          <button type="button" className="ri-team-select" onClick={()=>onChoose(candidate.cards)} disabled={key(candidate.cards)===key(deck)}>{key(candidate.cards)===key(deck)?"Selected deck":"Use this deck"}</button></div>
        <div className="ri-deck-grid">{(()=>{const hasEvoChamp=candidate.cards.some(c=>c.specialSlot==="Evolved Champion");return candidate.cards.map((card,index)=>{const slotInfo=resolveDeckSlot(card,index,hasEvoChamp);const art=activeCardArt(card);return <div className={"ri-deck-tile"+deckSlotStateClasses(slotInfo)} title={slotInfo.tooltip||undefined} key={card.id}><DeckTileHead slotInfo={slotInfo} levelLabel={"Lv "+(card.level??"?")}/><div className="ri-art">{art&&<img src={art} alt="" loading="lazy"/>}</div><strong>{card.name}</strong><small>{card.specialSlot?" · "+card.specialSlot+" slot · "+(card.active==="evolution"?"Evolution":card.active==="hero"?"Hero":card.active==="champion"?"Champion":"Base"):card.evo===true?"Evo unlocked":card.hero===true?"Hero unlocked":slotInfo.subLabel}</small></div>;});})()}</div>
        <DeckCombosStrip summary={candidate.combos}/>
        <LiveCandidateEvidence candidate={candidate}/>
      </article>)}
    </div>}
    {view==="favourite"&&<div className="ri-lab-analysis"><FavouriteCardBuilderPanel ownedCards={player.cards} currentDeck={deck} playerCap={player.cap} playerName={player.name} mechanics={mechanics} onUseDeck={onChoose}/></div>}
    {view==="collection"&&<div className="ri-lab-collection">{collectionBuilder??<p className="ri-muted">Collection builder is unavailable.</p>}</div>}
    {view==="excellent"&&<div className="ri-lab-analysis"><ExcellentDeckBuilderPanel cards={player.cards} currentDeck={deck} cap={player.cap} playerTag={player.tag} mechanics={mechanics} battles={battles} onChooseDeck={onChoose}/></div>}
    <p className="ri-muted ri-tiny">Scores are estimates, not win odds. Missing data is excluded.</p>
  </section>;
}
