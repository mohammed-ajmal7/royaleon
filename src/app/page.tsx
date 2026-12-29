"use client";
import { applySpecialSlotAssignments } from "../lib/specialDeckSlots";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Crown, ExternalLink, Frown, Globe2, History, Layers3, Repeat2, Search, Shield, Smile, Swords, Trophy, X } from "lucide-react";
import { ARCHER_QUEEN_EVOLUTION_IMAGE, type Card, type Snapshot } from "../lib/model";
import { defaults, deckLink, evaluate, stats } from "../lib/engine";
import { type MechanicsCatalog } from "../lib/mechanics";
import { assessStrategy } from "../lib/deckStrategy";
import { CollectionCardDetails } from "../components/CollectionCardDetails";
import { CardSortControls } from "../components/CardSortControls";
import { filterCollection, type CardOwnership, type FormStatusFilter, type CardTypeFilter } from "../lib/collectionFilter";
import { cardMaxDisplayLevel, sortCardsByStat, type CardStatSortMetric, type CardStatSortMode } from "../lib/cardCollectionSort";
import { PlayerProfileHeader } from "../components/PlayerProfileHeader";
import { ApiExplorer } from "../components/ApiExplorer";
import { readLocalHistory, withSnapshot, writeLocalHistory, emptyHistory, type PlayerHistory } from "../lib/localHistory";
import { ElixirIcon } from "../components/ElixirIcon";
import { formatBattleDate, formatBattleMode } from "../lib/battlePresentation";
import { CardFormIcon } from "../components/CardFormIcon";
import { SpecialFormEmptyArt } from "../components/CardFormIcon";
import { applySavedCardBoosts, type SavedCardBoostMap } from "../lib/cardBoost";
import { CardBoostIconOverlay, CollectionCardSummary } from "../components/CardBoostBadge";
import { CardBoostManager, usePlayerCardBoosts } from "../components/CardBoostControls";
import { getCardFormBadges } from "../lib/cardFormBadges";
import { DeckLaboratory } from "../components/DeckLaboratory";
import { DeckAnalysisSection } from "../components/DeckAnalysisSection";
import { CollectionDeckBuilderPanel } from "../components/CollectionDeckBuilderPanel";
import { ClanPanel } from "../components/ClanPanel";
import { MetaPanel, summarizeEncounteredCards } from "../components/MetaPanel";
import { PlayerComparisonPanel } from "../components/PlayerComparisonPanel";
import { UpgradePriorityPanel } from "../components/UpgradePriorityPanel";
import { ProfileQuickActions } from "../components/ProfileQuickActions";
import { PlayerProgressPanel } from "../components/PlayerProgressPanel";
import { BattleIntelligencePanel } from "../components/BattleIntelligencePanel";
import { OpponentThreatsPanel } from "../components/OpponentThreatsPanel";
import { BattleMatchContext } from "../components/BattleMatchContext";
import { OverviewCurrentDeck, OverviewDeckShareActions, OverviewSlotSummaryChips } from "../components/OverviewCurrentDeck";
import { CommandHeader, type NavTab } from "../components/CommandHeader";
import { HubShowcase } from "../components/HubShowcase";
import { PlayerTagVaultModal } from "../components/PlayerTagVaultModal";
import {
  fetchServerVault,
  mutateServerVault,
  readLocalVaultCache,
  stripTagFromBrowserUrl,
  writeLocalVaultCache,
  type ClientVaultState,
} from "../lib/playerTagVault";
import { NavGameBadge, cardFrameClass } from "../components/GameIcons";
import { readApiJson, safeParseJson } from "../lib/safeFetchJson";
import { DeckSlotGrid } from "../components/DeckSlotUI";
type Tab = "Profile" | "Cards" | "Decks" | "Battles" | "Clan" | "Meta" | "Explore";
const NAV: {name:NavTab;Icon:typeof Trophy}[] = [
  {name:"Profile",Icon:Trophy},
  {name:"Cards",Icon:Layers3},
  {name:"Decks",Icon:Swords},
  {name:"Battles",Icon:History},
  {name:"Clan",Icon:Shield},
  {name:"Meta",Icon:Globe2},
];
const NAV_TABS: readonly NavTab[] = NAV.map(item=>item.name);
const fmt=(v:number|null|undefined)=>v==null?"—":v.toLocaleString("en-IN");
const text=(v:unknown)=>typeof v==="string"||typeof v==="number"?String(v):"";
const asObject=(v:unknown):Record<string,unknown> =>
  v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
type CardPreviewForm = "base" | "evolution" | "hero";
function CardFormBadges({card}:{card:Card}){
  const badges=getCardFormBadges(card);
  if(!badges.length)return null;
  return <span className="ri-card-form-badges" aria-label="Card forms">
    {badges.map(({form,unlocked})=>
      <span key={form}
        className={"ri-card-form-badge is-"+form+" "+(unlocked?"is-unlocked":"is-locked")}
        title={form==="evolution"?(unlocked?"Evolution unlocked":"Evolution locked"):(unlocked?"Hero unlocked":"Hero locked")}
        aria-label={form==="evolution"?(unlocked?"Evolution unlocked":"Evolution locked"):(unlocked?"Hero unlocked":"Hero locked")}>
        {form==="evolution"
          ? <CardFormIcon form="evolution" className="ri-card-form-badge-icon" decorative/>
          : <img className="ri-card-form-badge-coin" src="/game-icons/card-forms/hero-coin.svg" alt="" aria-hidden="true"/>}
      </span>
    )}
  </span>;
}
function CardArt({card,size="normal",form="base",nowMs}:{card:Card;size?:"normal"|"small";form?:CardPreviewForm;nowMs?:number}){
  const image = form === "evolution" ? card.evolutionImage ?? card.image :
    form === "hero" ? card.heroImage ?? card.image : card.image;
  const fallback = card.name === "Archer Queen" && form === "evolution"
    ? ARCHER_QUEEN_EVOLUTION_IMAGE : card.image;
  return <div className={"ri-art "+(size==="small"?"ri-art-small":"")}>
    {image?<img src={image} alt="" loading="lazy" onError={e=>{const el=e.currentTarget;if(fallback&&el.dataset.fb!=="1"){el.dataset.fb="1";el.src=fallback;}}}/>:<Crown size={22}/>}
    {!card.tower&&<span className="ri-cost" aria-label={card.elixir==null?"Variable elixir cost":card.elixir+" elixir"}><ElixirIcon cost={card.elixir} size={28} decorative/></span>}
    <CardFormBadges card={card}/>
    <CardBoostIconOverlay card={card} nowMs={nowMs}/>
  </div>;
}
function SpecialFormEmptyState({
  type,status,onShowAll,
}:{
  type: "Heroes" | "Evolutions";
  status: FormStatusFilter;
  onShowAll:()=>void;
}){
  const isHero=type==="Heroes";
  const label=isHero?"Hero":"Evolution";
  const title=status==="Unlocked"
    ? "You haven’t unlocked any "+label+" cards yet"
    : status==="Locked"
      ? "No locked "+label+" cards found"
      : "No "+label+" cards in your collection yet";
  const description=status==="Unlocked"
    ? "Your collection has no owned cards with an unlocked "+label+" form right now. Browse all "+label+" cards to explore the cards that support it."
    : status==="Locked"
      ? "Your collection has no owned cards with a locked "+label+" form right now. Browse all "+label+" cards to explore the available cards."
      : "There are no owned cards with a "+label+" form in your collection right now. Browse all "+label+" cards to explore the available cards.";
  return <section className="ri-empty-state ri-special-empty" aria-labelledby="ri-special-empty-title">
    <div className={"ri-special-empty-art "+(isHero?"is-hero":"is-evolution")} aria-hidden="true">
      <svg viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="90" cy="72" r="59" fill={isHero?"#EEF3FC":"#F2EDFC"}/><SpecialFormEmptyArt isHero={isHero}/></svg>
    </div>
    <span className="ri-special-empty-eyebrow">{isHero?"HERO COLLECTION":"EVOLUTION COLLECTION"}</span>
    <h2 id="ri-special-empty-title">{title}</h2>
    <p>{description}</p>
    <button type="button" className="ri-button ri-special-empty-action" onClick={onShowAll}>
      Browse all {label} cards <ChevronRight size={16}/>
    </button>
  </section>;
}
function MiniDeck({cards,select,active,variant,cap,boosts,nowMs}:{cards:Card[];select?:(card:Card)=>void;active?:number;variant?:"default"|"overview";cap?:number;boosts?:SavedCardBoostMap;nowMs?:number}){
  const viewCards=boosts?applySavedCardBoosts(cards,boosts,nowMs):cards;
  if(variant==="overview"&&select){
    return <OverviewCurrentDeck cards={viewCards} cap={cap} boostNowMs={nowMs} select={select} renderArt={(c,form)=><CardArt card={c} form={form} nowMs={nowMs}/>}/>;
  }
  return <DeckSlotGrid cards={viewCards} select={select} active={active} boostNowMs={nowMs} renderArt={(c,form)=><CardArt card={c} form={form} nowMs={nowMs}/>} subLabel={c=>c.evo===true?" · Evo unlocked".slice(3):c.hero===true?" · Hero unlocked".slice(3):""}/>;
}
export default function Home() {
  const [tab,setTab]=useState<Tab>("Profile");
  const [tagInput,setTagInput]=useState("");
  const [player,setPlayer]=useState<Snapshot|null>(null);
  const [deck,setDeckState]=useState<Card[]>([]);
  const setDeck=(cards:Card[])=>setDeckState(applySpecialSlotAssignments(cards));
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const [mechanics,setMechanics]=useState<MechanicsCatalog|null>(null);
  const [mechanicsStatus,setMechanicsStatus]=useState<"idle"|"loading"|"ready"|"unavailable">("idle");
  const [cardsQuery,setCardsQuery]=useState("");
  const [cardsOwnership,setCardsOwnership]=useState<CardOwnership>("Owned");
  const [cardsFilter,setCardsFilter]=useState<CardTypeFilter>("");
  const [cardsFormStatus,setCardsFormStatus]=useState<FormStatusFilter>("All");
  const [cardsSort,setCardsSort]=useState<CardStatSortMetric>("none");
  const [cardsSortMode,setCardsSortMode]=useState<CardStatSortMode>("current");
  const [selectedCard,setSelectedCard]=useState<Card|null>(null);
  const [selectedCardForm,setSelectedCardForm]=useState<CardPreviewForm>("base");
  const [replaceId,setReplaceId]=useState<number|null>(null);
  const [battleFilter,setBattleFilter]=useState("All");
  const [cardsMode,setCardsMode]=useState<"catalog"|"upgrades">("catalog");
  const [localBattles,setLocalBattles]=useState<Snapshot["battles"]>([]);
  const [localHistory,setLocalHistory]=useState<PlayerHistory>(emptyHistory);
  const [apiReady,setApiReady]=useState<boolean|null>(null);
  const [battleLimit,setBattleLimit]=useState(20);
  const [vaultOpen,setVaultOpen]=useState(false);
  const [vault,setVault]=useState<ClientVaultState>({activeTag:null,tags:[]});
  const loadSeq=useRef(0);
  async function loadPlayer(raw:string,fresh=true,silent=false){
    const seq=++loadSeq.current;
    if(!silent){setLoading(true);setError("");}
    try{
      const cleaned=raw.trim();
      const r=await fetch("/api/player",{
        method:"POST",
        cache:"no-store",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...(cleaned?{tag:cleaned}:{}),refresh:fresh}),
      });
      const snap=await readApiJson<Snapshot>(r,"Unable to load player.");
      if(seq!==loadSeq.current)return;
      if(snap.mode!=="live")throw new Error("The official player profile is unavailable.");
      const equippedSnapshot={...snap,deck:applySpecialSlotAssignments(snap.deck)};setPlayer(equippedSnapshot);setDeck(equippedSnapshot.deck);if(!silent){setSelectedCard(null);setReplaceId(null);}
      setTagInput(snap.tag.replace(/^#/,""));
      if(!silent)setBattleLimit(20);
      try{
        localStorage.setItem("ri-last-player-tag",snap.tag.replace(/^#/,""));
        const nextTags=[{tag:snap.tag,name:snap.name,kingLevel:snap.kingLevel,trophies:snap.trophies,savedAt:new Date().toISOString()},...vault.tags.filter(t=>t.tag!==snap.tag)].slice(0,12);
        const nextVault:ClientVaultState={activeTag:snap.tag,tags:nextTags};
        setVault(nextVault);
        writeLocalVaultCache(nextVault);
        const h=withSnapshot(readLocalHistory(snap.tag),snap);
        writeLocalHistory(snap.tag,h);
        setLocalHistory(h);
        setLocalBattles(h.battles);
      }catch{setLocalHistory(emptyHistory());setLocalBattles(snap.battles)}
    }catch(e){if(!silent&&seq===loadSeq.current)setError((e as Error).message);}
    finally{if(!silent&&seq===loadSeq.current)setLoading(false);}
  }
  useEffect(()=>{
    function syncTab(){
      const hash=window.location.hash.slice(1).toLowerCase();
      const next:Tab=hash==="explore"?"Explore":NAV.find(item=>item.name.toLowerCase()===hash)?.name??"Profile";
      setTab(next);
      setSelectedCard(null);
    }
    syncTab();
    window.addEventListener("hashchange",syncTab);
    fetch("/api/status",{cache:"no-store"}).then(r=>safeParseJson<{live?:boolean}>(r)).then(x=>setApiReady(!!x?.live)).catch(()=>setApiReady(false));
    const migratedTag=stripTagFromBrowserUrl();
    const cached=readLocalVaultCache();
    setVault(cached);
    void (async()=>{
      let serverVault:ClientVaultState|null=null;
      try{serverVault=await fetchServerVault();setVault(serverVault);}catch{}
      const legacy=typeof window!=="undefined"?localStorage.getItem("ri-last-player-tag"):null;
      const initial=migratedTag||serverVault?.activeTag||cached.activeTag||(legacy??null);
      if(initial){
        setTagInput(initial.replace(/^#/,""));
        void loadPlayer(initial,true);
      }
    })();
    return ()=>window.removeEventListener("hashchange",syncTab);
  },[]);
  useEffect(()=>{
    if(!player?.tag||player.mode!=="live")return;
    const onVisible=()=>{
      if(document.visibilityState!=="visible")return;
      const syncedAt=Date.parse(player.fetchedAt);
      if(!Number.isFinite(syncedAt)||Date.now()-syncedAt>15000){
        void loadPlayer(player.tag,true,true);
      }
    };
    document.addEventListener("visibilitychange",onVisible);
    return ()=>document.removeEventListener("visibilitychange",onVisible);
  },[player?.tag,player?.mode,player?.fetchedAt]);
  useEffect(()=>{
    if((tab!=="Profile"&&tab!=="Cards"&&tab!=="Decks")||mechanicsStatus!=="idle")return;
    setMechanicsStatus("loading");
    fetch("/api/mechanics").then(r=>r.ok?safeParseJson<MechanicsCatalog>(r):null)
      .then(x=>{
        if(x&&Array.isArray(x.cards)){setMechanics(x);setMechanicsStatus("ready");}
        else setMechanicsStatus("unavailable");
      }).catch(()=>setMechanicsStatus("unavailable"));
  },[tab,mechanicsStatus]);
  const boostCtl=usePlayerCardBoosts(player?.tag,player?.catalog??[],deck,player?.deck,player?.cards);
  const mainRef=useRef<HTMLElement|null>(null);
  const collection=boostCtl.catalog,boostNowMs=boostCtl.nowMs;
  const deferredCardsQuery=useDeferredValue(cardsQuery);
  const builderPlayer=useMemo(()=>player?{...player,cards:boostCtl.playableCards,catalog:collection}:null,[player,boostCtl.playableCards,collection]);
  const visible=useMemo(()=>filterCollection(collection,{
    ownership:cardsOwnership,type:cardsFilter,formStatus:cardsFormStatus,query:deferredCardsQuery,
  }),[collection,deferredCardsQuery,cardsOwnership,cardsFilter,cardsFormStatus]);
  const sortedVisible=useMemo(()=>sortCardsByStat(visible,cardsSort,cardsSortMode,mechanics),
    [visible,cardsSort,cardsSortMode,mechanics]);
  const current=useMemo(()=>player?evaluate(boostCtl.playableDeck,{...defaults,cap:player.cap},mechanics):null,[player,boostCtl.playableDeck,mechanics]);
  const strategy=useMemo(()=>tab==="Decks"&&boostCtl.playableDeck.length===8?assessStrategy(boostCtl.playableDeck,mechanics):null,[tab,boostCtl.playableDeck,mechanics]);
  const battleSummary=useMemo(()=>player?stats(localBattles):null,[player,localBattles]);
  const matches=useMemo(()=>localBattles.filter(b=>battleFilter==="All"||
    (battleFilter==="Wins"&&b.outcome==="win")||
    (battleFilter==="Losses"&&b.outcome==="loss")),[localBattles,battleFilter]);
  const activeCard=useMemo(()=>selectedCard?collection.find(c=>c.id===selectedCard.id)??selectedCard:null,[selectedCard,collection]);
  const recent=useMemo(()=>matches.slice(0,battleLimit),[matches,battleLimit]);
  function chooseTab(next:Tab){
    if(next!==tab){
      const url=new URL(window.location.href);
      url.hash=next==="Profile"?"":next.toLowerCase();
      window.history.pushState(null,"",url);
      setTab(next);
    }
    mainRef.current?.scrollTo({top:0});
    window.scrollTo({top:0});
  }
  function inspectPlayerTag(targetTag:string){
    chooseTab("Profile");
    void loadPlayer(targetTag);
  }
  const clanMeta=asObject(asObject(player?.raw).clan);
  const clanTag=text(clanMeta.tag);
  const battleCounters=useMemo(()=>summarizeEncounteredCards(localBattles,6),[localBattles]);
  function replaceDeckCard(card:Card) {
    if(!card.owned||deck.some(c=>c.id===card.id))return;
    if(deck.length===8&&replaceId===null)return;
    const next=deck.length<8?[...deck,card]:
      deck.map(c=>c.id===replaceId?card:c);
    if(next.filter(c=>c.rarity.toLowerCase()==="champion").length>2){
      setError("A deck can contain at most two Champions because only the Hero and Wild slots can equip them.");
      return;
    }
    setError("");
    setDeck(next);setReplaceId(null);
  }
  const currentDeck=useMemo(()=>tab==="Profile"&&player?evaluate(player.deck,{...defaults,cap:player.cap}):null,[tab,player]);
  const currentWinCondition=player?.deck.find(c=>c.roles.includes("Win condition"))?.name??"Custom";
  async function disconnectPlayer(){
    loadSeq.current++;
    setPlayer(null);setDeckState([]);setError("");setSelectedCard(null);setReplaceId(null);setTagInput("");
    setLocalHistory(emptyHistory());setLocalBattles([]);
    try{
      localStorage.removeItem("ri-last-player-tag");
      const nextVault=await mutateServerVault({action:"disconnect"});
      setVault(nextVault);
    }catch{
      const fallback={...vault,activeTag:null};
      setVault(fallback);writeLocalVaultCache(fallback);
    }
  }
  const cardsGrid=useMemo(()=>tab==="Cards"&&player?<div className="ri-cards">{sortedVisible.map(c=>
    <button type="button" key={c.id} className={"ri-card "+cardFrameClass(c)+" "+(selectedCard?.id===c.id?"is-selected":"")}
      aria-haspopup="dialog" onClick={()=>{setSelectedCardForm(cardsFilter==="Evolutions"?"evolution":cardsFilter==="Heroes"?"hero":"base");setSelectedCard(c);}}>
      <CardArt card={c} form={cardsFilter==="Evolutions"?"evolution":cardsFilter==="Heroes"?"hero":"base"} nowMs={boostNowMs}/>
      <strong>{c.name}</strong><small><CollectionCardSummary card={c} form={cardsFilter==="Evolutions"?"evolution":cardsFilter==="Heroes"?"hero":"base"} nowMs={boostNowMs} compareMode={cardsSortMode} sort={cardsSort} mechanics={mechanics} cap={player.cap}/></small></button>)}</div>:null,
    [tab,player,sortedVisible,selectedCard?.id,cardsFilter,boostNowMs,cardsSortMode,cardsSort,mechanics]);
  return <div className="ri-shell">
    <CommandHeader
      brandLabel="Royaleon"
      brandMark="/brand/royaleon-mark.svg"
      navItems={NAV_TABS}
      tab={tab}
      onSelectTab={(next,opts)=>{if(opts?.cardsMode)setCardsMode(opts.cardsMode);chooseTab(next);}}
      player={player}
      collection={collection}
      savedBoosts={boostCtl.savedBoosts}
      battles={localBattles}
      apiReady={apiReady}
      loading={loading}
      error={error}
      nowMs={boostNowMs}
      tagInput={tagInput}
      onTagInputChange={setTagInput}
      onLoadTag={(t,fresh)=>void loadPlayer(t,fresh)}
      onRefresh={()=>{if(player)void loadPlayer(player.tag,true);}}
      onLogout={()=>void disconnectPlayer()}
      onSelectCard={c=>{setSelectedCardForm("base");setSelectedCard(c);}}
      vaultTags={vault.tags}
      onOpenVault={()=>setVaultOpen(true)}
      onRemoveVaultTag={target=>{void mutateServerVault({action:"remove",tag:target}).then(setVault).catch(()=>{});}}
    />
    <PlayerTagVaultModal
      open={vaultOpen}
      onClose={()=>setVaultOpen(false)}
      tags={vault.tags}
      activeTag={vault.activeTag}
      loading={loading}
      onSaveTag={async ({tag,label,activate})=>{
        const next=await mutateServerVault({action:activate?"activate":"save",tag,label});
        setVault(next);
        if(activate)await loadPlayer(tag,true);
      }}
      onActivateTag={t=>{setTagInput(t.replace(/^#/,""));void loadPlayer(t,true);}}
      onTogglePin={async entry=>{
        const next=await mutateServerVault({action:"update",tag:entry.tag,pinned:!entry.pinned});
        setVault(next);
      }}
      onRemoveTag={async target=>{
        const next=await mutateServerVault({action:"remove",tag:target});
        setVault(next);
        if(player?.tag===target)void disconnectPlayer();
      }}
      onClearAll={async ()=>{
        const next=await mutateServerVault({action:"clear"});
        setVault(next);
        void disconnectPlayer();
      }}
    />
    <main ref={mainRef} className="ri-main">
      {error&&<div className="ri-alert" role="alert">{error}</div>}
      {tab==="Explore"?<ApiExplorer playerTag={player?.tag??tagInput} clanTag={clanTag}/>:
      tab==="Meta"?<>
        <div className="ri-heading"><h1>Meta</h1>
          {player&&<span className="ri-tag">#{player.tag.replace(/^#/,"")}</span>}</div>
        <MetaPanel battles={localBattles} catalog={player?.catalog} onInspectPlayer={inspectPlayerTag} onUseDeck={player?cards=>{setDeck(cards);chooseTab("Decks");}:undefined}/>
        <PlayerComparisonPanel player={player} mechanics={mechanics} onInspectPlayer={inspectPlayerTag}/>
      </>:<>
        <div className={tab==="Profile"?"ri-heading ri-sr-only":"ri-heading"}><h1>{tab}</h1>
          {player&&<span className="ri-tag">#{player.tag.replace(/^#/,"")}</span>}</div>
        {!player&&tab==="Profile" ? (
          <HubShowcase
            player={null}
            collection={collection}
            loading={loading}
            vaultCount={vault.tags.length}
            onOpenVault={()=>setVaultOpen(true)}
            onSearchSubmit={raw=>{setTagInput(raw.replace(/^#/,""));void loadPlayer(raw,true);}}
            onOpenTab={(next,opts)=>{if(opts?.cardsMode)setCardsMode(opts.cardsMode);chooseTab(next);}}
            onSelectCard={(c,form)=>{setSelectedCardForm(form??"base");setSelectedCard(c);}}
          />
        ) : !player?<div className="ri-welcome" aria-busy={loading}>
          <Crown size={27} aria-hidden="true"/><h2>{loading?"Loading profile…":"Enter a player tag in the top bar"}</h2>
        </div>:<>
          {tab==="Profile"&&<div className="ri-stack ri-overview-stack">
            <PlayerProfileHeader player={player} metrics={{
              trophies:fmt(player.trophies),
              personalBest:fmt(player.bestTrophies),
              cardsOwned:player.cards.filter(c=>!c.tower).length,
              cardsTotal:player.catalog.filter(c=>!c.tower).length,
              winRate:battleSummary&&battleSummary.wins+battleSummary.losses
                ? Math.round(100*battleSummary.wins/(battleSummary.wins+battleSummary.losses))+"%"
                : "—",
            }}/>
            <HubShowcase
              player={player}
              collection={collection}
              loading={loading}
              vaultCount={vault.tags.length}
              onOpenVault={()=>setVaultOpen(true)}
              onSearchSubmit={raw=>{setTagInput(raw.replace(/^#/,""));void loadPlayer(raw,true);}}
              onOpenTab={(next,opts)=>{if(opts?.cardsMode)setCardsMode(opts.cardsMode);chooseTab(next);}}
              onSelectCard={(c,form)=>{setSelectedCardForm(form??"base");setSelectedCard(c);}}
            />
            <section className="ri-panel ri-overview-deck" aria-labelledby="ri-overview-deck-heading">
              <div className="ri-section-title ri-overview-deck-heading">
                <div className="ri-overview-deck-title">
                  <div className="ri-overview-deck-title-line">
                    <h2 id="ri-overview-deck-heading"><Layers3 size={17} aria-hidden="true"/> Current deck</h2>
                    <span className="ri-overview-deck-count">{player.deck.length}/8 CARDS</span>
                  </div>
                  <div className="ri-overview-deck-meta">
                    {player.deck.length===8&&<span className="ri-overview-deck-chip is-elixir">
                      <svg className="ri-overview-elixir-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 2.5C9.2 6.3 5.3 10.3 5.3 14.5a6.7 6.7 0 0 0 13.4 0C18.7 10.3 14.8 6.3 12 2.5Z" fill="currentColor"/></svg>
                      <span>{currentDeck?.avg?.toFixed(2)??"—"} average elixir</span>
                    </span>}
                    {player.deck.length===8&&<span className="ri-overview-deck-chip"><Swords size={13} aria-hidden="true"/> {currentWinCondition}</span>}
                    <OverviewSlotSummaryChips cards={player.deck}/>
                    {player.deck.length!==8&&<span className="ri-overview-deck-empty">A complete deck has 8 cards</span>}
                  </div>
                </div>
                <div className="ri-overview-deck-actions">
                  <OverviewDeckShareActions cards={player.deck}/>
                  <button type="button" className="ri-text-button ri-overview-edit" onClick={()=>chooseTab("Decks")}>
                    <span>Edit deck</span>
                    <ChevronRight size={15}/>
                  </button>
                </div>
              </div>
              <MiniDeck cards={player.deck} variant="overview" cap={player.cap} boosts={boostCtl.savedBoosts} nowMs={boostNowMs} select={c=>{setSelectedCardForm("base");setSelectedCard(c);chooseTab("Cards")}}/>
            </section>
            <ProfileQuickActions
              player={player}
              deck={deck}
              battleCounters={battleCounters}
              battleSummary={battleSummary}
              totalBattles={localBattles.length}
              onOpenClan={()=>chooseTab("Clan")}
              onOpenUpgrades={()=>{setCardsMode("upgrades");chooseTab("Cards");}}
              onOpenMeta={()=>chooseTab("Meta")}
            />
            <PlayerProgressPanel player={player} history={localHistory} battles={localBattles}/>
            {player.warnings.length>0&&<details className="ri-disclosure ri-muted ri-tiny"><summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true"/> Data notes ({player.warnings.length})</summary><ul>{player.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
          </div>}
          {tab==="Cards"&&<div className="ri-stack">
            <div className="ri-revamp-subnav">
              <div className="ri-ownership-toggle" role="group" aria-label="Cards view">
                <button type="button" aria-pressed={cardsMode==="catalog"} className={cardsMode==="catalog"?"is-active":""} onClick={()=>setCardsMode("catalog")}>Card Catalog</button>
                <button type="button" aria-pressed={cardsMode==="upgrades"} className={cardsMode==="upgrades"?"is-active":""} onClick={()=>setCardsMode("upgrades")}>Upgrade Priority</button>
              </div>
            </div>
            {mechanicsStatus==="loading"&&<p className="ri-muted ri-tiny">Loading optional combat reference…</p>}
            {replaceId!==null&&<div className="ri-status ri-replace-note">
              Choose a card to replace {deck.find(c=>c.id===replaceId)?.name??"the selected slot"}.
              <button className="ri-text-button" onClick={()=>setReplaceId(null)}>Cancel</button>
            </div>}
            {activeCard&&<CollectionCardDetails key={activeCard.id+"-"+selectedCardForm} card={activeCard} initialForm={selectedCardForm} cap={player.cap}
              initialLevel={tab==="Cards"&&cardsSortMode==="max"?cardMaxDisplayLevel(activeCard,cardsSort,mechanics,player.cap):undefined}
              mechanics={mechanics} mechanicsLoading={mechanicsStatus==="loading"} boostNowMs={boostNowMs}
              boostTargetLevel={Math.min(player.cap,Math.max(2,player.kingLevel??Math.min(11,player.cap)))}
              onApplyBoost={(lvl,hours)=>boostCtl.setCardBoost(activeCard.id,lvl,hours??24*30)}
              onRemoveBoost={()=>boostCtl.removeCardBoost(activeCard.id)}
              onClose={()=>setSelectedCard(null)}
              deckAction={activeCard.owned&&!activeCard.tower ? {
                disabled: deck.some(c=>c.id===activeCard.id)||(deck.length===8&&replaceId===null),
                label: deck.some(c=>c.id===activeCard.id)?"Already in deck":
                  deck.length===8?(replaceId!==null?"Replace selected card":"Choose a slot to replace in Decks"):"Add to deck",
                run: ()=>{replaceDeckCard(activeCard);setSelectedCard(null);chooseTab("Decks");},
              } : undefined}/>}
            {cardsMode==="upgrades" ? (
              <UpgradePriorityPanel playerTag={player.tag} cards={player.cards} catalog={player.catalog} deck={deck} cap={player.cap} battles={localBattles} rawProfile={player.raw}
                onSelectCard={c=>{setSelectedCardForm("base");setSelectedCard(c);}}/>
            ) : <>
            <div className="ri-cards-toolbar">
              <div className="ri-filterbar">
                <div className="ri-card-toolbar-search-row">
                  <label className="ri-card-search">
                    <Search size={17} aria-hidden="true"/>
                    <input aria-label="Search cards" placeholder="Search cards by name…" value={cardsQuery} onChange={e=>setCardsQuery(e.target.value)}/>
                  </label>
                  <div className="ri-filter-count" aria-live="polite"><strong>{visible.length}</strong><span>cards</span></div>
                </div>
                <div className="ri-card-filter-groups">
                  <div className="ri-filter-group">
                    <span className="ri-filter-group-label">Collection</span>
                    <div className="ri-ownership-toggle" role="group" aria-label="Collection filter">
                      {(["All","Owned","Locked"] as const).map(ownership=><button key={ownership} type="button"
                        aria-pressed={cardsOwnership===ownership} className={cardsOwnership===ownership?"is-active":""}
                        onClick={()=>{setCardsOwnership(ownership);setCardsFormStatus("All");setSelectedCard(null);}}>{ownership}</button>)}
                    </div>
                  </div>
                  <div className="ri-filter-group">
                    <span className="ri-filter-group-label">Card type</span>
                    <div className="ri-ownership-toggle ri-card-type-toggle" role="group" aria-label="Card type">
                      {([{value:"",label:"All cards"},{value:"Evolutions",label:"Evolution"},{value:"Heroes",label:"Hero"}] as const).map(option=><button key={option.value||"all"} type="button"
                        aria-pressed={cardsFilter===option.value} className={cardsFilter===option.value?"is-active":""}
                        onClick={()=>{setCardsFilter(option.value);setCardsFormStatus("All");setSelectedCard(null);}}>
                        {option.value && <CardFormIcon form={option.value==="Evolutions"?"evolution":"hero"} className="ri-card-type-icon" decorative/>}
                        <span>{option.label}</span>
                      </button>)}
                    </div>
                  </div>
                  {cardsFilter&&cardsOwnership==="Owned"&&<div className="ri-filter-group ri-form-status-group">
                    <span className="ri-filter-group-label">{cardsFilter==="Evolutions"?"Evolution":"Hero"} status</span>
                    <div className="ri-ownership-toggle ri-form-status-toggle" role="group" aria-label={cardsFilter+" unlock status"}>
                      {(["All","Unlocked","Locked"] as const).map(status=><button key={status} type="button"
                        aria-pressed={cardsFormStatus===status} className={cardsFormStatus===status?"is-active":""}
                        onClick={()=>{setCardsFormStatus(status);setSelectedCard(null);}}>{status}</button>)}
                    </div>
                  </div>}
                </div>
              </div>
              <CardSortControls sort={cardsSort} mode={cardsSortMode} status={mechanicsStatus}
                onSortChange={setCardsSort} onModeChange={setCardsSortMode}/>
            </div>
            <CardBoostManager cards={collection} kingLevel={player.kingLevel} cap={player.cap} nowMs={boostNowMs}
              onApply={boostCtl.setCardBoost} onRemove={boostCtl.removeCardBoost} onClear={boostCtl.clearCardBoosts}/>
            {!visible.length&&((cardsFilter==="Heroes"||cardsFilter==="Evolutions")&&cardsOwnership==="Owned"&&!cardsQuery.trim()
              ? <SpecialFormEmptyState type={cardsFilter} status={cardsFormStatus}
                  onShowAll={()=>{setCardsOwnership("Owned");setCardsFormStatus("All");setSelectedCard(null);}}/>
              : <div className="ri-empty">No cards match these filters.</div>)}
            {cardsGrid}
            </>}
          </div>}
          {tab==="Decks"&&<div className="ri-stack">
            <section className="ri-panel"><div className="ri-section-title"><div><h2>Selected deck</h2>
              <p>{deck.length}/8 cards</p></div>
              {deck.length===8&&<a href={deckLink(deck)} className="ri-button-secondary" target="_blank" rel="noreferrer">Open in game <ExternalLink size={14}/></a>}</div>
              <MiniDeck cards={boostCtl.deck} select={c=>{setSelectedCardForm("base");setSelectedCard(c)}} active={selectedCard?.id}/>
              {deck.length<8&&<button type="button" className="ri-button-secondary" onClick={()=>{setSelectedCard(null);setCardsOwnership("Owned");setCardsFilter("");chooseTab("Cards");}}>Browse owned cards</button>}
              {selectedCard&&deck.some(c=>c.id===selectedCard.id)&&<div className="ri-row ri-selection">
                <span>{selectedCard.name} selected</span>
                <button className="ri-text-button" onClick={()=>{setReplaceId(selectedCard.id);setSelectedCard(null);setCardsOwnership("Owned");setCardsFilter("");chooseTab("Cards");}}>Replace card</button>
                <button className="ri-text-button" onClick={()=>{setDeck(deck.filter(c=>c.id!==selectedCard.id));setSelectedCard(null);setReplaceId(null);}}>Remove <X size={14}/></button>
              </div>}
              <div className="ri-deck-stats-row">
                {strategy&&<div className="ri-mini-metrics"><span>Air defense <strong>{strategy.scenarios.find(x=>x.id==="air")?.score??"—"}/100</strong></span>
                  <span>Tank defense <strong>{strategy.scenarios.find(x=>x.id==="tanks")?.score??"—"}/100</strong></span>
                  <span>Swarm defense <strong>{strategy.scenarios.find(x=>x.id==="swarms")?.score??"—"}/100</strong></span></div>}
                <div className="ri-deck-summary" aria-label="Deck elixir summary">
                  <div className="ri-deck-summary-item">
                    <svg className="ri-deck-summary-elixir" viewBox="0 0 24 24" role="img" aria-label="Average elixir">
                      <path d="M12 2.5C9.2 6.3 5.3 10.3 5.3 14.5a6.7 6.7 0 0 0 13.4 0C18.7 10.3 14.8 6.3 12 2.5Z" fill="currentColor"/>
                      <path d="M9 15.2c.2 1.6 1.2 2.5 2.8 2.8" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round"/>
                    </svg>
                    <span>Average elixir</span><strong>{current?.avg?.toFixed(2)??"—"}</strong>
                    {current?.avg!=null&&<small className={`ri-deck-summary-rating ${current.avg<=3.3?"is-excellent":current.avg<=4?"is-good":"is-slow"}`}>{current.avg<=3.3?"Excellent":current.avg<=4?"Good":"Slow"}</small>}
                  </div>
                  <div className="ri-deck-summary-item">
                    <Repeat2 size={17} strokeWidth={2.2} aria-hidden="true"/>
                    <span>4-card cycle</span><strong>{current?.cycle??"—"}</strong>
                    {current?.cycle!=null&&<small className={`ri-deck-summary-rating ${current.cycle<=10?"is-excellent":current.cycle<=12?"is-good":"is-slow"}`}>{current.cycle<=10?"Excellent":current.cycle<=12?"Good":"Slow"}</small>}
                  </div>
                </div>
              </div>
            </section>
            <DeckAnalysisSection player={builderPlayer??player} deck={boostCtl.playableDeck} mechanics={mechanics} battles={localBattles}/>
            <DeckLaboratory player={builderPlayer??player} deck={boostCtl.playableDeck} onChoose={cards=>{setDeck(boostCtl.restoreDeck(cards));setSelectedCard(null);}} mechanics={mechanics} battles={localBattles} collectionBuilder={<CollectionDeckBuilderPanel cards={boostCtl.playableCards} currentDeck={boostCtl.playableDeck} cap={player.cap} playerTag={player.tag} mechanics={mechanics} mechanicsStatus={mechanicsStatus} battles={localBattles} onChooseDeck={cards=>{setDeck(boostCtl.restoreDeck(cards));setSelectedCard(null);}}/>}/>
          </div>}
          {tab==="Battles"&&<div className="ri-stack">
            <BattleIntelligencePanel battles={localBattles} playerTag={player.tag} mechanics={mechanics} onUseDeck={cards=>{setDeck(cards);chooseTab("Decks");}}/>
            <OpponentThreatsPanel battles={localBattles} onOpenMeta={()=>chooseTab("Meta")}/>
            <section className="ri-panel ri-battle-log-panel" aria-label="Match log">
              <div className="ri-section-title ri-battle-log-head">
                <div><h2><History size={17} aria-hidden="true"/> Match log <span className="ri-count-pill">{matches.length}</span></h2>
                  <p>Tap any match to inspect decks and card levels.</p></div>
                <div className="ri-ownership-toggle" role="group" aria-label="Outcome filter">{["All","Wins","Losses"].map(x=>
                  <button key={x} type="button" className={battleFilter===x?"is-active":""} aria-pressed={battleFilter===x} onClick={()=>{setBattleFilter(x);setBattleLimit(20);}}>{x}</button>)}</div>
              </div>
              <div className="ri-battles">{recent.map(b=>{
              const isTwoVTwo=b.team.length===2&&b.opponent.length===2;
              const ownTeamIndex=b.team.findIndex(person=>person.tag===player?.tag);
              const yourTeamNames=b.team.map((person,index)=>
                index===(ownTeamIndex>=0?ownTeamIndex:0)
                  ?"You"
                  :person.name
              ).join(" + ");
              const opponentNames=b.opponent.map(person=>person.name).join(" + ");
              const singleOpponentName=b.opponent[0]?.name??"Unknown opponent";
              const ownCrowns=(ownTeamIndex>=0?b.team[ownTeamIndex]:b.team[0])?.crowns,oppCrowns=b.opponent[0]?.crowns;
              const outcomeTone=b.outcome==="win"?" is-win":b.outcome==="loss"?" is-loss":" is-unknown";
              const playerDeck=(person:Snapshot["battles"][number]["team"][number],index:number,side:"team"|"opponent")=>
                <article className="ri-battle-player" key={(person.tag||person.name)+"-"+index}>
                  <header className="ri-battle-player-heading">
                    <strong>{side==="team"
                      ? (person.tag===player?.tag || (ownTeamIndex<0&&index===0))?"You · "+person.name:"Teammate · "+person.name
                      : person.name}</strong>
                    <small>{person.tag||"Tag unavailable"} · {person.cards.length}/8</small>
                  </header>
                  {person.cards.length
                    ? <MiniDeck cards={person.cards}/>
                    : <p className="ri-battle-no-deck">No deck cards returned.</p>}
                </article>;
              return <details className={"ri-battle"+(isTwoVTwo?" ri-battle-2v2":"")+outcomeTone} key={b.id}>
                <summary>
                  <span className="ri-battle-name"><strong>{isTwoVTwo
                    ? yourTeamNames+" vs "+opponentNames
                    : singleOpponentName}</strong><small>{formatBattleMode(b.mode,isTwoVTwo)} · {formatBattleDate(b.time)}</small></span>
                  <span className="ri-battle-meta">
                    {ownCrowns!=null&&oppCrowns!=null&&<span className="ri-battle-crowns"><Crown size={12} aria-hidden="true"/>{ownCrowns}–{oppCrowns}</span>}
                    <span className={"ri-battle-result "+(b.outcome==="win"?"is-win":b.outcome==="loss"?"is-loss":"is-unknown")}>
                      {b.outcome==="win" ? <Smile size={14} strokeWidth={2.2} aria-hidden="true"/> :
                        b.outcome==="loss" ? <Frown size={14} strokeWidth={2.2} aria-hidden="true"/> :
                          <Swords size={13} strokeWidth={2.2} aria-hidden="true"/>}
                      <span>{b.outcome.toUpperCase()}</span>
                      {b.trophyChange!=null&&<small className="ri-battle-trophy-change">{(b.trophyChange>0?"+":"")+b.trophyChange}</small>}
                    </span><ChevronRight size={16}/>
                  </span></summary>
                <div className="ri-battle-detail">
                  {isTwoVTwo
                    ? <>
                        <div className="ri-battle-2v2-teams">
                          <section className="ri-battle-team">
                            <header><strong>Your team</strong><small>2 players</small></header>
                            {b.team.map((person,index)=>playerDeck(person,index,"team"))}
                          </section>
                          <section className="ri-battle-team">
                            <header><strong>Opponents</strong><small>2 players</small></header>
                            {b.opponent.map((person,index)=>playerDeck(person,index,"opponent"))}
                          </section>
                        </div>
                      </>
                    : <>
                        <BattleMatchContext battle={b} opponentName={singleOpponentName} onUseDeck={cards=>{setDeck(cards);chooseTab("Decks");}}/>
                        <div className="ri-battle-decks">
                          <section className="ri-battle-deck-panel">
                            <header><strong>Your Deck</strong><small>{b.team[0]?.cards.length??0}/8 cards</small></header>
                            <MiniDeck cards={b.team[0]?.cards??[]}/>
                          </section>
                          <section className="ri-battle-deck-panel">
                            <header><strong>{singleOpponentName==="Unknown opponent"?"Opponent’s Deck":singleOpponentName+"’s Deck"}</strong><small>{b.opponent[0]?.cards.length??0}/8 cards</small></header>
                            <MiniDeck cards={b.opponent[0]?.cards??[]}/>
                          </section>
                        </div>
                      </>}
                </div>
              </details>;
              })}</div>
              {!recent.length&&<div className="ri-empty">No battles match this filter.</div>}
              {matches.length>recent.length&&<button type="button" className="ri-button-secondary" onClick={()=>setBattleLimit(n=>n+20)}>Show more matches ({recent.length} of {matches.length})</button>}
            </section>
          </div>}
          {tab==="Clan"&&<ClanPanel clanTag={clanTag} onInspectPlayer={inspectPlayerTag}/>}
        </>}
      </>}
      <footer className="ri-footer"><span>Unofficial fan project · Not endorsed by Supercell</span>
        <div className="ri-footer-links">
          <button type="button" className="ri-text-button" onClick={()=>chooseTab("Explore")}>API Explorer</button>
          <a href="https://developer.clashroyale.com/#/documentation" target="_blank" rel="noreferrer">Supercell API</a>
        </div></footer>
    </main>
    <nav className="ri-mobile-nav" aria-label="Mobile navigation">{NAV.map(({name})=>
      <button key={name} aria-current={tab===name?"page":undefined} className={tab===name?"is-active":""}
        onClick={()=>chooseTab(name)}><NavGameBadge tab={name} size={24}/><span>{name}</span></button>)}</nav>
  </div>;
}