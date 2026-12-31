"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Card, Snapshot } from "../lib/model";
import { defaults, type Constraints } from "../lib/engine";
import type { MechanicsCatalog } from "../lib/mechanics";
import type { StrategyFocus } from "../lib/deckStrategy";
import { onDeckBuilder } from "../lib/deckBuilderNav";
import { ElixirSpinner } from "./ArenaLoader";
import { BUILDER_ICONS } from "./builderIcons";
import { ChoicePills, StepSlider } from "./FinderKit";
import { scanIsFresh, type LiveCandidate } from "../lib/liveDeckLab";
import { startDeckJob } from "../lib/useDeckJob";
import type { GlobalRankedLimit, LabProgress } from "../lib/liveMeta";
import { useRankedScan } from "../lib/useRankedScan";
import { ExcellentDeckBuilderPanel } from "./ExcellentDeckBuilderPanel";
import { FavouriteCardBuilderPanel } from "./FavouriteCardBuilderPanel";
import { GlobalDeckFinderStudio } from "./GlobalDeckFinderStudio";
import { MostSyncingDeckBuilderPanel } from "./MostSyncingDeckBuilderPanel";
import { LiveMetaPanel } from "./LiveMetaPanel";
import {
  maxElixirSelectOptions,
  minLevelSelectOptions,
  playstyleSelectOptions,
  topSampleSelectOptions,
} from "./GraphicalSelect";
import { Button, Notice } from "./ui";

const BUILDERS=[
  {id:"global",name:"Global Deck Finder",short:"Global",hint:"What top players run"},
  {id:"favourite",name:"Favourite Card",short:"Favourite",hint:"Around the cards you love"},
  {id:"collection",name:"Collection Builder",short:"Collection",hint:"Best of what you own"},
  {id:"syncing",name:"Most Syncing Decks",short:"Syncing",hint:"Cards that belong together"},
  {id:"excellent",name:"Excellent Deck",short:"Excellent",hint:"Fast, with every answer"},
] as const;

export function DeckLaboratory({player,deck,onChoose,mechanics,battles,collectionBuilder}:{player:Snapshot;deck:Card[];onChoose:(cards:Card[])=>void;mechanics:MechanicsCatalog|null;battles:Snapshot["battles"];collectionBuilder?:ReactNode}) {
  const [focus,setFocus]=useState<StrategyFocus>("balanced");
  const [view,setView]=useState<"global"|"favourite"|"collection"|"excellent"|"syncing">("global");
  const [maxElixir,setMaxElixir]=useState(5);
  const [minLevel,setMinLevel]=useState(1);
  const [includeIds,setIncludeIds]=useState<number[]>([]);
  const [excludeIds,setExcludeIds]=useState<number[]>([]);
  const [top,setTop]=useState<GlobalRankedLimit>(300);
  const [candidates,setCandidates]=useState<LiveCandidate[]>([]);
  /** Fitting the decks, after the games are read. */
  const [fitting,setFitting]=useState<LabProgress|null>(null);
  const [fitError,setFitError]=useState("");
  const search=useRef<{stop:()=>void}|null>(null);
  const run=useRef(0);
  // One scan serves every builder. After an hour its games are too old to search again.
  const {scan:latest,scanning,progress:reading,error:scanError,failed,read,cancel:stopReading}=useRankedScan(player,top);
  const scan=latest&&scanIsFresh(latest.meta)?latest:null;
  const meta=scan?.meta??null;
  const busy=scanning||fitting!==null,progress=fitting??reading,error=scanError||fitError;
  const constraints=useMemo<Constraints>(()=>({...defaults,cap:player.cap,maxElixir,minLevel,include:includeIds,exclude:excludeIds}),[player.cap,maxElixir,minLevel,includeIds,excludeIds]);
  const preferenceCards=player.cards.filter(card=>card.owned&&!card.tower);
  useEffect(()=>{setIncludeIds([]);setExcludeIds([]);setCandidates([]);setFitError("");},[player.tag]);
  useEffect(()=>()=>{run.current++;search.current?.stop();},[player.tag]);
  const frame=useRef<HTMLElement|null>(null);
  useEffect(()=>onDeckBuilder((id,done)=>{
    setView(id);
    // A moment later, when the finder is on screen and the page around it has heard of it too.
    window.setTimeout(()=>{done();frame.current?.scrollIntoView({block:"start"});},0);
  }),[]);
  function cancel(){
    run.current++;search.current?.stop();search.current=null;setFitting(null);stopReading();
  }
  /** Fits decks to the collection. Games that were read already are used again, unless `fresh` asks for new ones. */
  async function findGlobal(fresh=false){
    cancel();
    const id=++run.current;
    setCandidates([]);setFitError("");
    const from=!fresh&&scan&&scan.meta.requestedCount===top?scan:await read();
    if(!from||id!==run.current)return;
    const decks=from.meta.evidence?.decks.length??from.meta.sampleSize;
    setFitting({stage:4,completed:0,total:from.meta.sampleSize,message:"Fitting "+decks+" real decks to your cards and levels…"});
    const job=startDeckJob("global",[from.cards,{...constraints,cap:from.cap},from.meta,mechanics,{focus,battles},from.deck,from.catalog]);
    search.current=job;
    try{
      const found=await job.done;
      if(id!==run.current)return;
      setCandidates(found);
      if(found[0])onChoose(found[0].cards);
      else setFitError("The scan completed, but no deck met your owned-card, level and elixir constraints. The verified sample remains available above.");
    }catch(e){
      if(id===run.current)setFitError(e instanceof Error?e.message:"The deck search stopped unexpectedly. Try again.");
    }finally{
      if(id===run.current){search.current=null;setFitting(null);}
    }
  }
  const liveMeta=<LiveMetaPanel meta={meta} progress={progress} busy={busy} error={error} failed={failed} cancel={cancel} retry={()=>void (view==="global"?findGlobal(true):read())} target={top}/>;
  /** What the builders that play test matches need to know. */
  const testPlayer={cards:player.cards,catalog:player.catalog.length?player.catalog:player.cards,towers:player.towers,currentDeck:deck,inGameDeck:player.deck,cap:player.cap,trophies:player.trophies,playerTag:player.tag,battles,onChooseDeck:onChoose};
  const showScanFirst=busy||(!candidates.length&&(!!error||failed.length>0));
  return <section ref={frame} className="ri-panel ri-deck-laboratory" aria-label="Deck finder">
    <div className="ri-lab-tabs" role="tablist" aria-label="Deck builders">
      {BUILDERS.map(({id,name,short,hint})=>{const Icon=BUILDER_ICONS[id];return <button key={id} type="button" role="tab" aria-label={name} aria-selected={view===id} className={view===id?"is-active":""} onClick={()=>setView(id)}>
        <span className="ri-lab-tab-stage"><Icon className="ri-lab-tab-icon"/></span>
        <span className="ri-lab-tab-copy"><span className="ri-lab-tab-name">{name}</span><span className="ri-lab-tab-short">{short}</span><small>{hint}</small></span>
      </button>;})}
    </div>
    {view==="global"&&<div className="ri-lab-global">
      <GlobalDeckFinderStudio
        player={player}
        deck={deck}
        preferenceCards={preferenceCards}
        swapPool={preferenceCards.filter(card=>!excludeIds.includes(card.id)&&(card.level??0)>=minLevel)}
        maxElixir={maxElixir}
        includeIds={includeIds}
        excludeIds={excludeIds}
        onIncludeChange={next=>{setIncludeIds(next);setCandidates([]);}}
        onExcludeChange={next=>{setExcludeIds(next);setCandidates([]);}}
        meta={meta}
        candidates={candidates}
        ownDeck={scan?.deck}
        mechanics={mechanics}
        busy={busy}
        onChoose={onChoose}
        summary={`${playstyleSelectOptions().find(option=>option.value===focus)?.label} · ${maxElixir} elixir max · top ${top}`}
        controls={<>
          <ChoicePills label="Playstyle" ariaLabel="Global deck playstyle" value={focus} options={playstyleSelectOptions()} disabled={busy} onChange={v=>{setFocus(v);setCandidates([]);}}/>
          <StepSlider label="Max average elixir" ariaLabel="Maximum average elixir" value={maxElixir} options={maxElixirSelectOptions()} disabled={busy} onChange={setMaxElixir}/>
          <StepSlider label="Minimum card level" ariaLabel="Minimum card level" value={minLevel} options={minLevelSelectOptions(player.cards)} disabled={busy} onChange={setMinLevel}/>
          <ChoicePills label="Players to scan" ariaLabel="Global leaderboard sample" value={top} options={topSampleSelectOptions()} disabled={busy} onChange={setTop}/>
        </>}
        action={<>
          <Button className="ri-find-go" disabled={busy||player.mode!=="live"} onClick={()=>void findGlobal()}>{busy?<><ElixirSpinner size={24}/> Scanning global players…</>:"Find global decks"}</Button>
          {meta&&!busy&&<Button variant="text" onClick={()=>void findGlobal(true)}>Read new games first</Button>}
          {player.mode!=="live"&&<Notice tone="warn">Load a live player profile to use global Ranked research.</Notice>}
        </>}
        status={showScanFirst?liveMeta:null}
        report={!showScanFirst&&meta?liveMeta:null}
        idleHint={meta?"The games are read already. Pick any cards you want and press the button. It takes about a second.":undefined}
      />
    </div>}
    {view==="favourite"&&<div className="ri-lab-analysis"><FavouriteCardBuilderPanel ownedCards={player.cards} currentDeck={deck} playerCap={player.cap} playerTag={player.tag} playerName={player.name} mechanics={mechanics} onUseDeck={onChoose}
      scan={scan} scanning={scanning} scanStatus={scanning||(!scan&&(scanError||failed.length>0))?liveMeta:null} onScan={player.mode==="live"?()=>void read():undefined}/></div>}
    {view==="collection"&&<div className="ri-lab-collection">{collectionBuilder??<p className="ri-muted">Collection builder is unavailable.</p>}</div>}
    {view==="syncing"&&<div className="ri-lab-analysis"><MostSyncingDeckBuilderPanel {...testPlayer}/></div>}
    {view==="excellent"&&<div className="ri-lab-analysis"><ExcellentDeckBuilderPanel {...testPlayer}/></div>}
    <p className="ri-find-note">{view==="collection"||view==="syncing"||view==="excellent"?"Win estimates come from simulated matches, checked against real ones. How you play decides the rest.":view==="global"||(view==="favourite"&&scan)?"Win estimates come from real games and assume an opponent of equal skill. How you play decides the rest.":"Scores are estimates, not win odds. Missing data is excluded."}</p>
  </section>;
}
