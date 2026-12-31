"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Crown, ExternalLink, Frown, History, Layers3, Repeat2, Smile, Swords, X } from "../components/GameGlyphs";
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
import { emptyHistory } from "../lib/localHistory";
import { ElixirIcon } from "../components/ElixirIcon";
import { formatBattleDate, formatBattleMode } from "../lib/battlePresentation";
import { CardFormIcon } from "../components/CardFormIcon";
import { SpecialFormEmptyState } from "../components/SpecialFormEmptyState";
import { applySavedCardBoosts, type SavedCardBoostMap } from "../lib/cardBoost";
import { CardBoostIconOverlay, CollectionCardSummary } from "../components/CardBoostBadge";
import { CardBoostManager, usePlayerCardBoosts } from "../components/CardBoostControls";
import { getCardFormBadges } from "../lib/cardFormBadges";
import { DecksHub } from "../components/DecksHub";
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
import { CommandHeader } from "../components/CommandHeader";
import { HubShowcase } from "../components/HubShowcase";
import { PlayerTagVaultModal } from "../components/PlayerTagVaultModal";
import { VaultNote, VaultProvider } from "../components/VaultKit";
import { useArena } from "../lib/useArena";
import { SectionBanner } from "../components/SectionBanner";
import { OverviewActivity } from "../components/OverviewActivity";
import { CardUsageTag, SignatureProvider } from "../components/CharacterArt";
import { DeckFace, DeckStrip } from "../components/FoeLineup";
import { ArenaGates, ArenaVeil } from "../components/ArenaLoader";
import { BATTLE_PAGES, META_PAGES, PROFILE_VIEWS } from "../components/phonePageTabs";
import { FilterSheet, PhonePage, PhonePages, openPhonePage } from "../components/PhoneKit";
import { PlayerGate } from "../components/PlayerGate";
import { SiteFooter } from "../components/SiteFooter";
import { SquadPanel } from "../components/SquadPanel";
import { GameCrownIcon, GameElixirIcon, cardFrameClass } from "../components/GameIcons";
import { ArenaMotion } from "../components/ArenaMotion";
import { turnPage } from "../lib/arenaMoves";
import { NAV_TABS, isArenaTab } from "../lib/sections";
import { useGameHome } from "../lib/gameHome";
import { ArenaDock, HeadToHead, MyArenaTabs, VisitBar } from "../components/ArenaNav";
import { CardGallery } from "../components/CardGallery";
import { HomePage } from "../components/HomePage";
import { ClanRoom, LeaderboardPage, forgetBoards } from "../components/Leaderboards";
import { placeLabel } from "../lib/leaderboards";
import type { BoardId } from "../lib/sections";
import { safeParseJson } from "../lib/safeFetchJson";
import { DeckSlotGrid } from "../components/DeckSlotUI";
import { Button, ButtonLink, CardImage, EmptyState, Notice, PanelHead, SearchField, Segment, Segmented, Unfold } from "../components/ui";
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
    {image?<CardImage src={image} fallback={fallback}/>:<Crown size={22}/>}
    {!card.tower&&<span className="ri-cost" aria-label={card.elixir==null?"Variable elixir cost":card.elixir+" elixir"}><ElixirIcon cost={card.elixir} size={28} decorative/></span>}
    <CardFormBadges card={card}/>
    <CardBoostIconOverlay card={card} nowMs={nowMs}/>
  </div>;
}
function MiniDeck({cards,select,active,variant,cap,boosts,nowMs}:{cards:Card[];select?:(card:Card)=>void;active?:number;variant?:"default"|"overview";cap?:number;boosts?:SavedCardBoostMap;nowMs?:number}){
  const viewCards=boosts?applySavedCardBoosts(cards,boosts,nowMs):cards;
  if(variant==="overview"&&select){
    return <OverviewCurrentDeck cards={viewCards} cap={cap} boostNowMs={nowMs} select={select} renderArt={(c,form)=><CardArt card={c} form={form} nowMs={nowMs}/>}/>;
  }
  return <DeckSlotGrid cards={viewCards} select={select} active={active} boostNowMs={nowMs} renderArt={(c,form)=><CardArt card={c} form={form} nowMs={nowMs}/>} subLabel={c=>c.evo===true?" · Evo unlocked".slice(3):c.hero===true?" · Hero unlocked".slice(3):""}/>;
}
export default function Home() {
  const mainRef=useRef<HTMLElement|null>(null);
  const [selectedCard,setSelectedCard]=useState<Card|null>(null);
  const [replaceId,setReplaceId]=useState<number|null>(null);
  const [battleLimit,setBattleLimit]=useState(20);
  const openCard=useRef<Card|null>(null);
  useEffect(()=>{openCard.current=selectedCard;});
  /** A page turn closes the card that was open before it, not one picked by the same tap. */
  const onTurn=()=>{const before=openCard.current;return()=>setSelectedCard(now=>now===before?null:now);};
  const arena=useArena({main:mainRef,onTurn,onArrive:()=>{setSelectedCard(null);setReplaceId(null);setBattleLimit(20);}});
  const {tab,player,deck,setDeck,battles:localBattles,mine,visiting,loading,error,setError,target,booted,tagInput,chooseTab,visit:inspectPlayerTag,openTag,refresh,store}=arena;
  const {vault}=store,localHistory=arena.history??emptyHistory();
  const [mechanics,setMechanics]=useState<MechanicsCatalog|null>(null);
  const [mechanicsStatus,setMechanicsStatus]=useState<"idle"|"loading"|"ready"|"unavailable">("idle");
  const [cardsQuery,setCardsQuery]=useState("");
  const [cardsOwnership,setCardsOwnership]=useState<CardOwnership>("Owned");
  const [cardsFilter,setCardsFilter]=useState<CardTypeFilter>("");
  const [cardsFormStatus,setCardsFormStatus]=useState<FormStatusFilter>("All");
  const [cardsSort,setCardsSort]=useState<CardStatSortMetric>("none");
  const [cardsSortMode,setCardsSortMode]=useState<CardStatSortMode>("current");
  const [selectedCardForm,setSelectedCardForm]=useState<CardPreviewForm>("base");
  const [battleFilter,setBattleFilter]=useState("All");
  const [cardsMode,setCardsMode]=useState<"catalog"|"upgrades">("catalog");
  const [apiReady,setApiReady]=useState<boolean|null>(null);
  useEffect(()=>{
    fetch("/api/status",{cache:"no-store"}).then(r=>safeParseJson<{live?:boolean}>(r)).then(x=>setApiReady(!!x?.live)).catch(()=>setApiReady(false));
  },[]);
  useEffect(()=>{
    if((!selectedCard&&tab!=="Profile"&&tab!=="Cards"&&tab!=="Decks")||mechanicsStatus!=="idle")return;
    setMechanicsStatus("loading");
    fetch("/api/mechanics").then(r=>r.ok?safeParseJson<MechanicsCatalog>(r):null)
      .then(x=>{
        if(x&&Array.isArray(x.cards)){setMechanics(x);setMechanicsStatus("ready");}
        else setMechanicsStatus("unavailable");
      }).catch(()=>setMechanicsStatus("unavailable"));
  },[tab,mechanicsStatus,selectedCard]);
  const game=useGameHome(tab==="Home"||booted&&!loading&&!player&&(tab==="Cards"||tab==="Meta"));
  const boostCtl=usePlayerCardBoosts(player?.tag,player?.catalog??[],deck,player?.deck,player?.cards);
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
  function switchCards(mode:"catalog"|"upgrades"){
    if(mode!==cardsMode)turnPage({section:"cards",label:mode==="upgrades"?"Upgrade Priority":"Card Catalog",
      direction:mode==="upgrades"?1:-1},()=>setCardsMode(mode));
  }
  const openTool=(next:Parameters<typeof chooseTab>[0],opts?:{cardsMode?:"catalog"|"upgrades"})=>{if(opts?.cardsMode)setCardsMode(opts.cardsMode);chooseTab(next);};
  const pickCard=(c:Card,form:CardPreviewForm="base")=>{setSelectedCardForm(form);setSelectedCard(c);};
  /** The game pages are about the visitor, whoever is being visited. */
  const me=mine?.player??null,myBattles=mine?.battles??[];
  const winRateOf=(battles:Snapshot["battles"])=>{const x=stats(battles);return x.wins+x.losses?Math.round(100*x.wins/(x.wins+x.losses))+"%":null;};
  const you=visiting&&player?player.name:"You",yours=visiting&&player?player.name+"’s":"Your";
  const openVault=()=>store.setOpen(true);
  const comparison=<PlayerComparisonPanel player={me} rival={visiting&&mine?player:null} mechanics={mechanics} onInspectPlayer={inspectPlayerTag}/>;
  const clanMeta=asObject(asObject(player?.raw).clan);
  const clanTag=text(clanMeta.tag);
  const {room}=arena,myClan=asObject(asObject(me?.raw).clan),ownClan=text(myClan.tag)?{tag:text(myClan.tag),name:text(myClan.name)}:null;
  const openClan=(tag:string,name:string)=>arena.openRoom({clan:tag,name}),openBoard=(board:BoardId)=>{forgetBoards();arena.openRoom({board});};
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
  const cardsGrid=useMemo(()=>tab==="Cards"&&player?<div className="ri-cards">{sortedVisible.map(c=>
    <button type="button" key={c.id} className={"ri-card "+cardFrameClass(c)+" "+(selectedCard?.id===c.id?"is-selected":"")}
      aria-haspopup="dialog" onClick={()=>{setSelectedCardForm(cardsFilter==="Evolutions"?"evolution":cardsFilter==="Heroes"?"hero":"base");setSelectedCard(c);}}>
      <CardArt card={c} form={cardsFilter==="Evolutions"?"evolution":cardsFilter==="Heroes"?"hero":"base"} nowMs={boostNowMs}/><CardUsageTag cardId={c.id}/>
      <strong>{c.name}</strong><small><CollectionCardSummary card={c} form={cardsFilter==="Evolutions"?"evolution":cardsFilter==="Heroes"?"hero":"base"} nowMs={boostNowMs} compareMode={cardsSortMode} sort={cardsSort} mechanics={mechanics} cap={player.cap}/></small></button>)}</div>:null,
    [tab,player,sortedVisible,selectedCard?.id,cardsFilter,boostNowMs,cardsSortMode,cardsSort,mechanics]);
  return <VaultProvider store={store}><SignatureProvider player={player} battles={localBattles}><ArenaGates booted={booted} loading={loading&&tab!=="Home"} target={target} current={player?.tag} accounts={vault.tags}/><ArenaVeil/><div className="ri-shell" data-section={tab.toLowerCase()}><ArenaMotion/>
    <CommandHeader
      brandLabel="Royaleon"
      brandMark="/brand/royaleon-mark.svg"
      navItems={NAV_TABS}
      tab={tab}
      onSelectTab={openTool}
      player={player}
      collection={collection.length?collection:game.data?.cards??[]}
      savedBoosts={boostCtl.savedBoosts}
      battles={localBattles}
      apiReady={apiReady}
      loading={loading}
      error={error}
      nowMs={boostNowMs}
      tagInput={tagInput}
      onTagInputChange={arena.setTagInput}
      own={arena.account}
      onLoadTag={openTag}
      onOwnTag={tag=>void arena.makeMine(tag)}
      onReturn={arena.goHome}
      onRefresh={refresh}
      onLogout={()=>void arena.disconnect()}
      onSelectCard={c=>pickCard(c)}
      vaultTags={vault.tags}
      onOpenVault={openVault}
      onRemoveVaultTag={arena.removeTag}
    />
    {store.open&&<PlayerTagVaultModal open onClose={()=>store.setOpen(false)} tags={vault.tags} activeTag={vault.activeTag} visitingTag={visiting?player?.tag:null}
      loading={loading} busyTags={store.busyTags} onAdd={arena.addTag} onVisit={inspectPlayerTag} onOwn={tag=>void arena.makeMine(tag)}
      onEdit={store.edit} onRemove={arena.removeTag} onClearAll={()=>void arena.disconnect(true)}/>}
    <main ref={mainRef} className="ri-main">
      {error&&<Notice retrying={loading} onRetry={target&&target!==player?.tag?arena.retry:undefined}>{error}</Notice>}
      {player&&visiting&&<VisitBar player={player} own={arena.account} back={arena.cameFrom&&placeLabel(arena.cameFrom)} busy={loading} onBack={arena.goBack} onHome={()=>arena.goHome()} onClaim={()=>void arena.makeMine(player.tag)}/>}
      {!room&&<MyArenaTabs tab={tab} onOpen={chooseTab}/>}
      {activeCard&&(tab==="Home"||(tab==="Cards"&&!player))&&<CollectionCardDetails key={activeCard.id+selectedCardForm} card={activeCard} initialForm={selectedCardForm}
        cap={player?.cap??16} unowned={!player} mechanics={mechanics} mechanicsLoading={mechanicsStatus==="loading"} onClose={()=>setSelectedCard(null)}/>}
      {room?"board" in room?<LeaderboardPage board={room.board} back={placeLabel(room.up)} own={arena.account&&{tag:arena.account.tag,name:arena.account.name??arena.account.tag}} ownClan={ownClan}
        onBoard={arena.switchBoard} onBack={arena.leaveRoom} onVisit={inspectPlayerTag} onOpenClan={openClan}/>:
      <ClanRoom key={room.clan} back={placeLabel(room.up)} onBack={arena.leaveRoom}><ClanPanel clanTag={room.clan} playerTag={mine?.player.tag} ownTag={vault.activeTag} onInspectPlayer={inspectPlayerTag} onOpenClan={openClan}/></ClanRoom>:
      tab==="Home"?<HomePage game={game.data} gameLoading={game.loading} gameError={game.error} onRetry={()=>void game.reload()} player={mine?.player??null} own={arena.account}
        winRate={mine&&winRateOf(mine.battles)}
        loading={loading} visiting={visiting} savedCount={vault.tags.length} onLoad={openTag} onReturn={()=>arena.goHome()} onVisit={inspectPlayerTag} onOpenClan={openClan} onOpenBoard={openBoard} onOpenTab={openTool} onOpenVault={openVault} onSelectCard={pickCard}/>:
      tab==="Explore"?<><SectionBanner tab={tab} player={player}><h1>API Explorer</h1></SectionBanner><ApiExplorer playerTag={player?.tag??tagInput} clanTag={clanTag}/></>:
      tab==="Meta"?<SignatureProvider player={me} battles={myBattles}>
        <SectionBanner tab={tab} player={me}><h1>Meta</h1></SectionBanner>
        <PhonePages group="meta" label="Meta pages" pages={META_PAGES}>
        {visiting&&<PhonePage on="compare">{comparison}</PhonePage>}
        <MetaPanel battles={myBattles} catalog={me?.catalog??game.data?.cards} onInspectPlayer={inspectPlayerTag} onShowAll={()=>openBoard("players")} onUseDeck={player?cards=>{if(visiting&&mine)arena.goHome("Decks",{deck:cards});else{setDeck(cards);chooseTab("Decks");}}:undefined}/>
        {!visiting&&<PhonePage on="compare">{comparison}</PhonePage>}
        </PhonePages>
      </SignatureProvider>:<>
        <SectionBanner tab={tab} player={player} record={battleSummary} deck={current} hidden={tab==="Profile"}><h1>{tab}</h1></SectionBanner>
        {!player?<>{tab==="Cards"&&game.data&&<CardGallery cards={game.data.cards} onSelect={pickCard}/>}
          <PlayerGate tab={tab} loading={loading} tag={tagInput} saved={vault.tags.length} onLoad={openTag} onOpenVault={openVault}/></>:<>
          {tab==="Profile"&&<div className="ri-stack ri-overview-stack">
            <PlayerProfileHeader player={player} metrics={{
              trophies:fmt(player.trophies),
              personalBest:fmt(player.bestTrophies),
              cardsOwned:player.cards.filter(c=>!c.tower).length,
              cardsTotal:player.catalog.filter(c=>!c.tower).length,
              winRate:winRateOf(localBattles)??"—",
            }}/>
            {visiting&&mine&&<HeadToHead mine={mine.player} theirs={player} onCompare={()=>{openPhonePage("meta","compare");chooseTab("Meta");}}/>}
            <PhonePages group={"profile"+player.tag} label="Profile pages" pages={PROFILE_VIEWS}>
            <PhonePage on="overview">
            <HubShowcase player={player} collection={collection} loading={loading} onSearchSubmit={openTag} onOpenTab={openTool} onSelectCard={pickCard}/>
            <SquadPanel player={player} onSelect={c=>{setSelectedCardForm("base");setSelectedCard(c);chooseTab("Cards");}}/>
            </PhonePage>
            <PhonePage on="deck">
            <section className="ri-panel ri-overview-deck" aria-labelledby="ri-overview-deck-heading">
              <div className="ri-section-title ri-overview-deck-heading">
                <div className="ri-overview-deck-title">
                  <div className="ri-overview-deck-title-line">
                    <h2 id="ri-overview-deck-heading"><Layers3 size={17} aria-hidden="true"/> Current deck</h2>
                    <span className="ri-overview-deck-count">{player.deck.length}/8 CARDS</span>
                  </div>
                  <div className="ri-overview-deck-meta">
                    {player.deck.length===8&&<span className="ri-overview-deck-chip is-elixir">
                      <GameElixirIcon size={18} className="ri-overview-elixir-icon"/>
                      <span>{currentDeck?.avg?.toFixed(2)??"—"} average elixir</span>
                    </span>}
                    {player.deck.length===8&&<span className="ri-overview-deck-chip"><Swords size={13} aria-hidden="true"/> {currentWinCondition}</span>}
                    <OverviewSlotSummaryChips cards={player.deck}/>
                    {player.deck.length!==8&&<span className="ri-overview-deck-empty">A complete deck has 8 cards</span>}
                  </div>
                </div>
                <div className="ri-overview-deck-actions">
                  <OverviewDeckShareActions cards={player.deck}/>
                  <Button variant="text" className="ri-overview-edit" onClick={()=>chooseTab("Decks")}>
                    <span>Edit deck</span>
                    <ChevronRight size={15}/>
                  </Button>
                </div>
              </div>
              <MiniDeck cards={player.deck} variant="overview" cap={player.cap} boosts={boostCtl.savedBoosts} nowMs={boostNowMs} select={c=>{setSelectedCardForm("base");setSelectedCard(c);chooseTab("Cards")}}/>
            </section>
            </PhonePage>
            <PhonePage on="recent">
            <OverviewActivity player={player} collection={collection} savedBoosts={boostCtl.savedBoosts} battles={localBattles} nowMs={boostNowMs}
              onOpenBattles={()=>{openPhonePage("battles","matches");chooseTab("Battles");}}
              onOpenAlert={item=>{if(item.cardsMode)setCardsMode(item.cardsMode);chooseTab(item.targetTab);}}/>
            </PhonePage>
            <PhonePage on="next">
            <ProfileQuickActions
              player={player}
              deck={player.deck}
              battles={localBattles}
              battleCounters={battleCounters}
              battleSummary={battleSummary}
              totalBattles={localBattles.length}
              onOpenClan={()=>chooseTab("Clan")}
              onOpenUpgrades={()=>{setCardsMode("upgrades");chooseTab("Cards");}}
              onOpenMeta={()=>chooseTab("Meta")}
            />
            </PhonePage>
            <PhonePage on="progress">
            <PlayerProgressPanel player={player} history={localHistory} battles={localBattles}/>
            {player.warnings.length>0&&<details className="ri-disclosure ri-muted ri-tiny"><summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true"/> Data notes ({player.warnings.length})</summary><ul>{player.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
            </PhonePage>
            </PhonePages>
          </div>}
          {tab==="Cards"&&<div className="ri-stack">
            <div className="ri-revamp-subnav">
              <Segmented label="Cards view">
                <Segment active={cardsMode==="catalog"} onClick={()=>switchCards("catalog")}>Card Catalog</Segment>
                <Segment active={cardsMode==="upgrades"} onClick={()=>switchCards("upgrades")}>Upgrade Priority</Segment>
              </Segmented>
            </div>
            {replaceId!==null&&<div className="ri-status ri-replace-note">
              Choose a card to replace {deck.find(c=>c.id===replaceId)?.name??"the selected slot"}.
              <Button variant="text" onClick={()=>setReplaceId(null)}>Cancel</Button>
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
              <UpgradePriorityPanel playerTag={player.tag} cards={player.cards} catalog={player.catalog} deck={deck} cap={player.cap} battles={localBattles} towers={player.towers} rawProfile={player.raw}
                onSelectCard={c=>pickCard(c)}/>
            ) : <>
            <div className="ri-cards-toolbar">
              <div className="ri-filterbar">
                <div className="ri-card-toolbar-search-row">
                  <SearchField className="ri-card-search" label="Search cards" placeholder="Search cards by name…" value={cardsQuery} onChange={setCardsQuery}/>
                  <div className="ri-filter-count" aria-live="polite"><strong>{visible.length}</strong><span>cards</span></div>
                </div>
                <FilterSheet title="Filters" count={(cardsOwnership!=="Owned"?1:0)+(cardsFilter?1:0)+(cardsFormStatus!=="All"?1:0)} summary={[cardsOwnership,cardsFilter||"all types"].join(" · ")} done={`Show ${visible.length} cards`}>
                <div className="ri-card-filter-groups">
                  <div className="ri-filter-group">
                    <span className="ri-filter-group-label">Collection</span>
                    <Segmented label="Collection filter">
                      {(["All","Owned","Locked"] as const).map(ownership=><Segment
                        active={cardsOwnership===ownership}
                        key={ownership}
                        onClick={()=>{setCardsOwnership(ownership);setCardsFormStatus("All");setSelectedCard(null);}}
                      >{ownership}</Segment>)}
                    </Segmented>
                  </div>
                  <div className="ri-filter-group">
                    <span className="ri-filter-group-label">Card type</span>
                    <Segmented label="Card type" className="ri-card-type-toggle">
                      {([{value:"",label:"All cards"},{value:"Evolutions",label:"Evolution"},{value:"Heroes",label:"Hero"}] as const).map(option=><Segment
                        active={cardsFilter===option.value}
                        key={option.value||"all"}
                        onClick={()=>{setCardsFilter(option.value);setCardsFormStatus("All");setSelectedCard(null);}}
                      >
                        {option.value && <CardFormIcon form={option.value==="Evolutions"?"evolution":"hero"} className="ri-card-type-icon" decorative/>}
                        <span>{option.label}</span>
                      </Segment>)}
                    </Segmented>
                  </div>
                  {cardsFilter&&cardsOwnership==="Owned"&&<div className="ri-filter-group ri-form-status-group">
                    <span className="ri-filter-group-label">{cardsFilter==="Evolutions"?"Evolution":"Hero"} status</span>
                    <Segmented label={cardsFilter+" unlock status"} className="ri-form-status-toggle">
                      {(["All","Unlocked","Locked"] as const).map(status=><Segment
                        active={cardsFormStatus===status}
                        key={status}
                        onClick={()=>{setCardsFormStatus(status);setSelectedCard(null);}}
                      >{status}</Segment>)}
                    </Segmented>
                  </div>}
                </div>
                </FilterSheet>
              </div>
              <CardSortControls sort={cardsSort} mode={cardsSortMode} status={mechanicsStatus}
                onSortChange={setCardsSort} onModeChange={setCardsSortMode}/>
            </div>
            <CardBoostManager cards={collection} kingLevel={player.kingLevel} cap={player.cap} nowMs={boostNowMs}
              onApply={boostCtl.setCardBoost} onRemove={boostCtl.removeCardBoost} onClear={boostCtl.clearCardBoosts}/>
            {!visible.length&&((cardsFilter==="Heroes"||cardsFilter==="Evolutions")&&cardsOwnership==="Owned"&&!cardsQuery.trim()
              ? <SpecialFormEmptyState type={cardsFilter} status={cardsFormStatus}
                  onShowAll={()=>{setCardsOwnership("Owned");setCardsFormStatus("All");setSelectedCard(null);}}/>
              : <EmptyState title="No cards match these filters" action={<Button variant="secondary" onClick={()=>{setCardsQuery("");setCardsOwnership("All");setCardsFilter("");setCardsFormStatus("All");}}>Show every card</Button>}>Try another name, or clear the filters.</EmptyState>)}
            {cardsGrid}
            </>}
          </div>}
          {tab==="Decks"&&<DecksHub deck={boostCtl.playableDeck} inGameDeck={player.deck} summary={current} onRestore={()=>{setDeck(player.deck);setSelectedCard(null);}}
            finder={<DeckLaboratory player={builderPlayer??player} deck={boostCtl.playableDeck} onChoose={cards=>{setDeck(boostCtl.restoreDeck(cards));setSelectedCard(null);}} mechanics={mechanics} battles={localBattles} collectionBuilder={<CollectionDeckBuilderPanel cards={boostCtl.playableCards} catalog={player.catalog} towers={player.towers} currentDeck={boostCtl.playableDeck} inGameDeck={player.deck} cap={player.cap} trophies={player.trophies} playerTag={player.tag} battles={localBattles} onChooseDeck={cards=>{setDeck(boostCtl.restoreDeck(cards));setSelectedCard(null);}}/>}/>}>
            <section className="ri-panel ri-active-deck"><PanelHead
              title="Selected deck"
              sub={<>{deck.length}/8 cards</>}
            >
              {deck.length===8&&<ButtonLink href={deckLink(deck)} target="_blank" rel="noreferrer">Open in game <ExternalLink size={14}/></ButtonLink>}
            </PanelHead>
              <MiniDeck cards={boostCtl.deck} select={c=>{setSelectedCardForm("base");setSelectedCard(c)}} active={selectedCard?.id}/>
              {deck.length<8&&<Button variant="secondary" onClick={()=>{setSelectedCard(null);setCardsOwnership("Owned");setCardsFilter("");chooseTab("Cards");}}>Browse owned cards</Button>}
              {selectedCard&&deck.some(c=>c.id===selectedCard.id)&&<div className="ri-row ri-selection">
                <span>{selectedCard.name} selected</span>
                <Button variant="text" onClick={()=>{setReplaceId(selectedCard.id);setSelectedCard(null);setCardsOwnership("Owned");setCardsFilter("");chooseTab("Cards");}}>Replace card</Button>
                <Button variant="text" onClick={()=>{setDeck(deck.filter(c=>c.id!==selectedCard.id));setSelectedCard(null);setReplaceId(null);}}>Remove <X size={14}/></Button>
              </div>}
              <div className="ri-deck-stats-row">
                {strategy&&<div className="ri-mini-metrics">{([["Air defense","air"],["Tank defense","tanks"],["Swarm defense","swarms"]] as const).map(([label,id])=>{
                  const score=strategy.scenarios.find(x=>x.id===id)?.score;
                  return <span key={id}>{label} <strong>{score??"—"}/100</strong><i aria-hidden="true" style={{["--score" as string]:score??0}}/></span>;})}</div>}
                <div className="ri-deck-summary" aria-label="Deck elixir summary">
                  <div className="ri-deck-summary-item">
                    <GameElixirIcon size={26} className="ri-deck-summary-elixir"/>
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
          </DecksHub>}
          {tab==="Battles"&&<div className="ri-stack">
            <PhonePages group="battles" label="Battle pages" pages={BATTLE_PAGES}>
            <PhonePage on={["summary","decks"]}><BattleIntelligencePanel battles={localBattles} playerTag={player.tag} mechanics={mechanics} onUseDeck={cards=>{setDeck(cards);chooseTab("Decks");}}/></PhonePage>
            <PhonePage on="threats"><OpponentThreatsPanel battles={localBattles} onOpenMeta={()=>{openPhonePage("meta","players");chooseTab("Meta");}}/></PhonePage>
            <PhonePage on="matches">
            <section className="ri-panel ri-battle-log-panel" aria-label="Match log">
              <PanelHead
                className="ri-battle-log-head"
                title={<><History size={17} aria-hidden="true"/> Match log <span className="ri-count-pill">{matches.length}</span></>}
                sub="Tap any match to inspect decks and card levels."
              >
                <Segmented label="Outcome filter">{["All","Wins","Losses"].map(x=>
                  <Segment active={battleFilter===x} key={x} onClick={()=>{setBattleFilter(x);setBattleLimit(20);}}>{x}</Segment>)}</Segmented>
              </PanelHead>
              <div className="ri-battles">{recent.map(b=>{
              const isTwoVTwo=b.team.length===2&&b.opponent.length===2;
              const ownTeamIndex=b.team.findIndex(person=>person.tag===player?.tag);
              const yourTeamNames=b.team.map((person,index)=>
                index===(ownTeamIndex>=0?ownTeamIndex:0)
                  ?you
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
                      ? (person.tag===player?.tag || (ownTeamIndex<0&&index===0))?(visiting?person.name:"You · "+person.name):"Teammate · "+person.name
                      : person.name}</strong>
                    <small>{person.tag||"Tag unavailable"} · {person.cards.length}/8</small>
                  </header>
                  {person.cards.length
                    ? <MiniDeck cards={person.cards}/>
                    : <p className="ri-battle-no-deck">No deck cards returned.</p>}
                </article>;
              return <Unfold className={"ri-battle"+(isTwoVTwo?" ri-battle-2v2":"")+outcomeTone} key={b.id} summary={<>
                  <DeckFace cards={b.opponent[0]?.cards??[]}/>
                  <span className="ri-battle-name"><strong>{isTwoVTwo
                    ? yourTeamNames+" vs "+opponentNames
                    : singleOpponentName}</strong><small>{formatBattleMode(b.mode,isTwoVTwo)} · {formatBattleDate(b.time)}</small></span>
                  <DeckStrip cards={b.opponent[0]?.cards??[]} label="Opponent deck"/>
                  <span className="ri-battle-meta">
                    {ownCrowns!=null&&oppCrowns!=null&&<span className="ri-battle-crowns"><GameCrownIcon size={16}/>{ownCrowns}–{oppCrowns}</span>}
                    <span className={"ri-battle-result "+(b.outcome==="win"?"is-win":b.outcome==="loss"?"is-loss":"is-unknown")}>
                      {b.outcome==="win" ? <Smile size={14} strokeWidth={2.2} aria-hidden="true"/> :
                        b.outcome==="loss" ? <Frown size={14} strokeWidth={2.2} aria-hidden="true"/> :
                          <Swords size={13} strokeWidth={2.2} aria-hidden="true"/>}
                      <span>{b.outcome.toUpperCase()}</span>
                      {b.trophyChange!=null&&<small className="ri-battle-trophy-change">{(b.trophyChange>0?"+":"")+b.trophyChange}</small>}
                    </span><ChevronRight size={16}/>
                  </span></>}>{()=>
                <div className="ri-battle-detail">
                  {isTwoVTwo
                    ? <>
                        <div className="ri-battle-2v2-teams">
                          <section className="ri-battle-team">
                            <header><strong>{yours} team</strong><small>2 players</small></header>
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
                            <header><strong>{yours} Deck</strong><small>{b.team[0]?.cards.length??0}/8 cards</small></header>
                            <MiniDeck cards={b.team[0]?.cards??[]}/>
                          </section>
                          <section className="ri-battle-deck-panel">
                            <header><strong>{singleOpponentName==="Unknown opponent"?"Opponent’s Deck":singleOpponentName+"’s Deck"}</strong><small>{b.opponent[0]?.cards.length??0}/8 cards</small></header>
                            <MiniDeck cards={b.opponent[0]?.cards??[]}/>
                          </section>
                        </div>
                      </>}
                </div>}
              </Unfold>;
              })}</div>
              {!recent.length&&<EmptyState character="P.E.K.K.A" title={localBattles.length?"No battles match this filter":"No battles recorded yet"}>{localBattles.length?"Pick another result to see more matches.":"Play a match, then sync your profile."}</EmptyState>}
              {matches.length>recent.length&&<Button variant="secondary" onClick={()=>setBattleLimit(n=>n+20)}>Show more matches ({recent.length} of {matches.length})</Button>}
            </section>
            </PhonePage>
            </PhonePages>
          </div>}
          {tab==="Clan"&&<ClanPanel clanTag={clanTag} playerTag={player.tag} ownTag={vault.activeTag} onInspectPlayer={inspectPlayerTag} onOpenClan={openClan}/>}
        </>}
      </>}
      <SiteFooter player={player} apiReady={apiReady} loading={loading} onOpenVault={openVault}
        onOpenTab={openTool}
        onRefresh={refresh}
        onScrollTop={()=>{mainRef.current?.scrollTo({top:0,behavior:"smooth"});window.scrollTo({top:0,behavior:"smooth"});}}/>
    </main>
    <ArenaDock visiting={visiting} tab={tab} onOpen={chooseTab}/>
    <VaultNote/>
  </div></SignatureProvider></VaultProvider>;
}