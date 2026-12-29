"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Card, Snapshot } from "../lib/model";
import { mergeCardBoosts, withEffectiveBoostLevels } from "../lib/cardBoost";
import { defaults, type Constraints } from "../lib/engine";
import type { MechanicsCatalog } from "../lib/mechanics";
import type { StrategyFocus } from "../lib/deckStrategy";
import { CardFormIcon } from "./CardFormIcon";
import {
  GameCardsIcon,
  GameCrownIcon,
  GameDeckIcon,
  GameMasteryIcon,
  GameRankedIcon,
} from "./GameIcons";
import { recommendFromTop100, type LiveCandidate } from "../lib/liveDeckLab";
import type { GlobalRankedLimit, LabEvent, LabProgress, LiveMeta } from "../lib/liveMeta";
import { ExcellentDeckBuilderPanel } from "./ExcellentDeckBuilderPanel";
import { FavouriteCardBuilderPanel } from "./FavouriteCardBuilderPanel";
import { GlobalDeckFinderStudio } from "./GlobalDeckFinderStudio";
import { MostSyncingDeckBuilderPanel } from "./MostSyncingDeckBuilderPanel";
import { LiveMetaPanel } from "./LiveMetaPanel";
import { safeParseJson } from "../lib/safeFetchJson";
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
  const [view,setView]=useState<"global"|"favourite"|"collection"|"excellent"|"syncing">("global");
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
  useEffect(()=>{
    function onOpenBuilder(e: Event) {
      const target = (e as CustomEvent<string>).detail;
      if (target === "global" || target === "favourite" || target === "collection" || target === "excellent" || target === "syncing") {
        setView(target);
      }
    }
    window.addEventListener("royaleon:open-builder", onOpenBuilder);
    return () => window.removeEventListener("royaleon:open-builder", onOpenBuilder);
  }, []);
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
    <div className="ri-section-title"><div><h2><GameDeckIcon size={25}/> Deck Builders</h2><p>Build high-teamwork 8-card combo decks from global Ranked meta, your favourite card, your collection, Most Syncing combinations, or the Excellent Cycle formula.</p></div></div>
    <div className="ri-lab-tabs" role="tablist" aria-label="Deck builders">
      <button type="button" role="tab" aria-selected={view==="global"} className={view==="global"?"is-active":""} onClick={()=>setView("global")}><GameRankedIcon size={20}/> <span>Global Deck Finder</span></button>
      <button type="button" role="tab" aria-selected={view==="favourite"} className={view==="favourite"?"is-active":""} onClick={()=>setView("favourite")}><GameMasteryIcon size={20}/> <span>Favourite Card</span></button>
      <button type="button" role="tab" aria-selected={view==="collection"} className={view==="collection"?"is-active":""} onClick={()=>setView("collection")}><GameCardsIcon size={20}/> <span>Collection Builder</span></button>
      <button type="button" role="tab" aria-selected={view==="syncing"} className={view==="syncing"?"is-active":""} onClick={()=>setView("syncing")}><GameDeckIcon size={20}/> <span>Most Syncing Decks</span></button>
      <button type="button" role="tab" aria-selected={view==="excellent"} className={view==="excellent"?"is-active":""} onClick={()=>setView("excellent")}><GameCrownIcon size={20}/> <span>Excellent Deck</span></button>
    </div>
    {view==="global"&&<div className="ri-lab-global">
      <div className="ri-section-title"><div><h3><CardFormIcon form="evolution" className="ri-nav-evo-icon" decorative/> Global Deck Finder</h3><p>Adapt global Ranked decks to your owned cards and levels.</p></div></div>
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
      <GlobalDeckFinderStudio
        player={player}
        deck={deck}
        preferenceCards={preferenceCards}
        includeIds={includeIds}
        excludeIds={excludeIds}
        onIncludeChange={next=>{setIncludeIds(next);setCandidates([]);}}
        onExcludeChange={next=>{setExcludeIds(next);setCandidates([]);}}
        meta={meta}
        candidates={candidates}
        mechanics={mechanics}
        busy={busy}
        onChoose={onChoose}
      />
      <LiveMetaPanel meta={meta} progress={progress} busy={busy} error={error} failed={failed} cancel={cancel} retry={()=>void scanGlobal()} target={top}/>
    </div>}
    {view==="favourite"&&<div className="ri-lab-analysis"><FavouriteCardBuilderPanel ownedCards={player.cards} currentDeck={deck} playerCap={player.cap} playerName={player.name} mechanics={mechanics} onUseDeck={onChoose}/></div>}
    {view==="collection"&&<div className="ri-lab-collection">{collectionBuilder??<p className="ri-muted">Collection builder is unavailable.</p>}</div>}
    {view==="syncing"&&<div className="ri-lab-analysis"><MostSyncingDeckBuilderPanel cards={player.cards} catalog={player.catalog.length?player.catalog:player.cards} currentDeck={deck} playerTag={player.tag} mechanics={mechanics} onChooseDeck={onChoose}/></div>}
    {view==="excellent"&&<div className="ri-lab-analysis"><ExcellentDeckBuilderPanel cards={player.cards} currentDeck={deck} cap={player.cap} playerTag={player.tag} mechanics={mechanics} battles={battles} onChooseDeck={onChoose}/></div>}
    <p className="ri-muted ri-tiny">Scores are estimates, not win odds. Missing data is excluded.</p>
  </section>;
}
