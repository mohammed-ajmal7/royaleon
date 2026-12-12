"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Flame, Globe2, ShieldAlert, Swords, Trophy } from "lucide-react";
import type { Card, Snapshot } from "../lib/model";
import { defaults, type Constraints, key } from "../lib/engine";
import type { MechanicsCatalog } from "../lib/mechanics";
import { assessStrategy, focusChoices, type StrategyFocus } from "../lib/deckStrategy";
import { buildDeckPlaybook } from "../lib/deckPlaybook";
import { generateBrutalDecks, type BrutalResult } from "../lib/brutalDeckLab";
import { BrutalDeckPanel } from "./BrutalDeckPanel";
import { DeckStrategyPanel } from "./DeckStrategyPanel";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { recommendFromTop100, type LiveCandidate } from "../lib/liveDeckLab";
import type { GlobalRankedLimit, LabEvent, LabProgress, LiveMeta } from "../lib/liveMeta";
import { LiveMetaPanel, LiveCandidateEvidence } from "./LiveMetaPanel";

export function DeckLaboratory({player,deck,onChoose,mechanics,battles}:{player:Snapshot;deck:Card[];onChoose:(cards:Card[])=>void;mechanics:MechanicsCatalog|null;battles:Snapshot["battles"]}) {
  const [focus,setFocus]=useState<StrategyFocus>("balanced");
  const [view,setView]=useState<"brutal"|"global"|"strategy"|"playbook">("brutal");
  const [maxElixir,setMaxElixir]=useState(5);
  const [minLevel,setMinLevel]=useState(1);
  const [includeIds,setIncludeIds]=useState<number[]>([]);
  const [excludeIds,setExcludeIds]=useState<number[]>([]);
  const [top,setTop]=useState<GlobalRankedLimit>(100);
  const [brutal,setBrutal]=useState<BrutalResult|null>(null);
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
  useEffect(()=>{setIncludeIds([]);setExcludeIds([]);setBrutal(null);setCandidates([]);},[player.tag]);
  const strategy=deck.length===8?assessStrategy(deck,mechanics,{focus,battles}):null;
  const playbook=deck.length===8?buildDeckPlaybook(deck,mechanics,focus):null;
  const selectedGlobal=candidates.find(c=>key(c.cards)===key(deck));
  function cancel(){
    run.current++;abort.current?.abort();abort.current=null;setBusy(false);setProgress(null);
  }
  function generateBrutal(){
    const result=generateBrutalDecks(player.cards,constraints,mechanics,battles,focus);
    setBrutal(result);
    if(result.candidates[0])onChoose(result.candidates[0].cards);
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
        const lines=buffer.split("\\n");buffer=lines.pop()??"";for(const line of lines)await consume(line);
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
    <div className="ri-section-title"><div><h2><Trophy size={19}/> Deck Laboratory</h2><p>Brutal collection builds, live global Ranked research, strategy and practical playbooks.</p></div></div>
    <div className="ri-lab-tabs" role="tablist" aria-label="Deck laboratory tools">
      <button type="button" role="tab" aria-selected={view==="brutal"} className={view==="brutal"?"is-active":""} onClick={()=>setView("brutal")}><Trophy size={15}/> Brutal Mode</button>
      <button type="button" role="tab" aria-selected={view==="global"} className={view==="global"?"is-active":""} onClick={()=>setView("global")}><Globe2 size={15}/> Global Ranked</button>
      <button type="button" role="tab" aria-selected={view==="strategy"} className={view==="strategy"?"is-active":""} onClick={()=>setView("strategy")}><Swords size={15}/> Strategy</button>
      <button type="button" role="tab" aria-selected={view==="playbook"} className={view==="playbook"?"is-active":""} onClick={()=>setView("playbook")}><BookOpen size={15}/> Playbook</button>
    </div>
    {view==="brutal"&&<><section className="ri-lab-brutal" aria-labelledby="ri-brutal-title">
      <div className="ri-section-title"><div><h3 id="ri-brutal-title"><Trophy size={18}/> 100% WIN — Brutal Mode</h3><p>Build from your owned cards, tune the playstyle, lock cards you like and exclude cards you do not want. Scores are suitability estimates, not guaranteed wins.</p></div></div>
      <div className="ri-generator-controls ri-lab-controls">
      <label className="ri-field"><span><Swords size={14}/> Playstyle</span><select value={focus} onChange={e=>{setFocus(e.target.value as StrategyFocus);setBrutal(null);setCandidates([]);}}>{focusChoices.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
      <label className="ri-field ri-field-small"><span><Flame size={14}/> Max average elixir</span><select value={maxElixir} onChange={e=>{setMaxElixir(Number(e.target.value));setBrutal(null);setCandidates([]);}}>{[3,3.5,4,4.5,5,5.5,6,7].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
      <label className="ri-field ri-field-small"><span>Minimum card level</span><select value={minLevel} onChange={e=>{setMinLevel(Number(e.target.value));setBrutal(null);setCandidates([]);}}>{Array.from({length:16},(_,i)=>i+1).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
      <label className="ri-field ri-field-small"><span>Must include a card</span><select value="" onChange={e=>{const id=Number(e.target.value);if(id&&!includeIds.includes(id)&&includeIds.length<8){setIncludeIds(v=>[...v,id]);setExcludeIds(v=>v.filter(x=>x!==id));setBrutal(null);}}}><option value="">Choose owned card…</option>{preferenceCards.filter(card=>!includeIds.includes(card.id)&&!excludeIds.includes(card.id)).map(card=><option key={card.id} value={card.id}>{card.name}</option>)}</select></label>
      <label className="ri-field ri-field-small"><span>Never use</span><select value="" onChange={e=>{const id=Number(e.target.value);if(id&&!excludeIds.includes(id)){setExcludeIds(v=>[...v,id]);setIncludeIds(v=>v.filter(x=>x!==id));setBrutal(null);}}}><option value="">Avoid a card…</option>{preferenceCards.filter(card=>!excludeIds.includes(card.id)&&!includeIds.includes(card.id)).map(card=><option key={card.id} value={card.id}>{card.name}</option>)}</select></label>
      <button type="button" className="ri-button ri-brutal-generate" onClick={generateBrutal}><Trophy size={15}/> Generate 100% WIN deck</button>
    </div>
    {(includeIds.length>0||excludeIds.length>0)&&<div className="ri-preference-chips" aria-label="Deck preferences">
      {includeIds.map(id=>{const card=preferenceCards.find(x=>x.id===id);return card?<button type="button" className="is-include" key={id} onClick={()=>{setIncludeIds(v=>v.filter(x=>x!==id));setBrutal(null);}}>+ {card.name} <span>×</span></button>:null;})}
      {excludeIds.map(id=>{const card=preferenceCards.find(x=>x.id===id);return card?<button type="button" className="is-exclude" key={id} onClick={()=>{setExcludeIds(v=>v.filter(x=>x!==id));setBrutal(null);}}>− {card.name} <span>×</span></button>:null;})}
    </div>}
    </section>
    <div className="ri-brutal-results" aria-live="polite">
      {brutal&&<div className="ri-row ri-space"><strong>{brutal.candidates.length ? "Your 100% WIN deck recommendations" : "No eligible 100% WIN deck found"}</strong><span className="ri-muted ri-tiny">{brutal.eligibleCardCount} owned cards checked</span></div>}
      <BrutalDeckPanel result={brutal} selected={deck} mechanics={mechanics} onChoose={onChoose}/>
    </div></>}
    {view==="global"&&<div className="ri-lab-global">
      <div className="ri-section-title"><div><h3><Globe2 size={18}/> Live Ranked Deck Lab</h3><p>Fetch a fresh global top-player sample and adapt it to your actual collection.</p></div></div>
      <div className="ri-generator-controls">
        <label className="ri-field ri-field-small"><span>Global leaderboard sample</span><select value={top} onChange={e=>setTop(Number(e.target.value) as GlobalRankedLimit)} disabled={busy}><option value={100}>Top 100</option><option value={200}>Top 200</option><option value={300}>Top 300</option></select></label>
        <button type="button" className="ri-button" disabled={busy||player.mode!=="live"} onClick={()=>void scanGlobal()}>{busy?"Scanning global players…":"Research top players"}</button>
        {busy&&<button type="button" className="ri-button-secondary" onClick={cancel}>Cancel</button>}
      </div>
      {player.mode!=="live"&&<p className="ri-alert">Load a live player profile to use global Ranked research.</p>}
      <LiveMetaPanel meta={meta} progress={progress} busy={busy} error={error} failed={failed} cancel={cancel} retry={()=>void scanGlobal()} target={top}/>
      {candidates.map((candidate,index)=><article className="ri-candidate" key={candidate.evidence.scanId+":"+candidate.evidence.sourceRank+":"+index}>
        <div className="ri-row ri-space"><strong>Global recommendation {index+1} · {candidate.recommendationScore.toFixed(1)}/100</strong>
          <button type="button" className="ri-team-select" onClick={()=>onChoose(candidate.cards)} disabled={key(candidate.cards)===key(deck)}>{key(candidate.cards)===key(deck)?"Selected deck":"Use this deck"}</button></div>
        <div className="ri-deck-grid">{candidate.cards.map(card=><div className="ri-deck-tile" key={card.id}><div className="ri-art">{card.image&&<img src={card.image} alt="" loading="lazy"/>}</div><strong>{card.name}</strong><small>Lv {card.level??"?"}</small></div>)}</div>
        <LiveCandidateEvidence candidate={candidate}/>
      </article>)}
    </div>}
    {view==="strategy"&&<div className="ri-lab-analysis"><h3>Selected deck strategy</h3>{strategy?<DeckStrategyPanel report={strategy} showCards/>:<p className="ri-muted">Choose eight cards to see a strategy assessment.</p>}</div>}
    {view==="playbook"&&<div className="ri-lab-analysis"><h3>How to play the selected deck</h3><DeckPlaybookPanel guide={playbook}/></div>}
    <p className="ri-muted ri-tiny"><ShieldAlert size={14}/> Suitability scores are heuristic estimates, not win probabilities. Missing player data is excluded from live evidence rather than invented.</p>
  </section>;
}
