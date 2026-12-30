"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchSharedFormUsage, getCachedFormUsage, type FormUsageStats } from "../lib/formUsageClient";
import type { GameEvent, GameHome } from "../lib/gameHome";
import type { Card, Snapshot } from "../lib/model";
import type { BoardId, NavTab } from "../lib/sections";
import { ShapeLoader } from "./ArenaLoader";
import { CardGallery } from "./CardGallery";
import { usePlayerFavourites } from "../lib/playerFavourites";
import { CharacterArt, FavouritePortrait } from "./CharacterArt";
import { Flame, Handshake, Swords, Trophy, Users } from "./GameGlyphs";
import { GameBattleIcon, GameCardsIcon, GameDeckIcon, GameTournamentIcon, GameTrophyIcon, cardFrameClass } from "./GameIcons";
import { HubShowcase } from "./HubShowcase";
import { HomeBoards, type OpenClan } from "./Leaderboards";
import { buildGlobalCardLeaderboard } from "./MetaPanel";
import { TagForm } from "./PlayerGate";
import { Button, CardImage, CountUp, Fill, Notice, PanelHead } from "./ui";

type Form = "base" | "evolution" | "hero";
type OpenTab = (tab: NavTab, opts?: { cardsMode?: "catalog" | "upgrades" }) => void;

const fmt = (value: number | null) => (value == null ? "—" : value.toLocaleString("en-IN"));
const TOP_CARDS = 8;

/** The doorway from the game into the player's own section. */
function ArenaDoor({ player, own, winRate, loading, visiting, onLoad, onReturn, onOpenTab }: {
  player: Snapshot | null;
  own: { name?: string; tag: string; trophies?: number | null } | null;
  winRate: string | null;
  loading: boolean;
  /** Someone else's arena is open, so the tabs lead there. */
  visiting: boolean;
  onLoad: (tag: string) => void;
  onReturn: () => void;
  onOpenTab: OpenTab;
}) {
  const portraits = usePlayerFavourites(own ? [own.tag] : []);
  const mine = player && own?.tag === player.tag ? player : null;
  if (!own) {
    return (
      <section className="ri-door is-guest" aria-label="Your own arena">
        <div className="ri-door-copy">
          <h2>Your own arena</h2>
          <p>Add your tag once. Your profile, battles, clan, cards and decks get a section of their own.</p>
          <TagForm loading={loading} onLoad={onLoad} />
        </div>
        <CharacterArt className="ri-door-character" name="Archer Queen" />
      </section>
    );
  }
  const name = mine?.name ?? own?.name ?? own?.tag ?? "";
  const favourite = own ? portraits.get(own.tag) : undefined;
  const trophies = mine?.trophies ?? own?.trophies ?? null;
  return (
    <section className="ri-door" aria-label="Your own arena" aria-busy={(!mine && loading) || undefined}>
      <FavouritePortrait favourite={favourite} size={84} className="ri-door-portrait" />
      <div className="ri-door-copy">
        <h2>{name ? `${name}’s arena` : "Opening your arena"}</h2>
        <dl>
          {trophies != null && <div><dt>Trophies</dt><dd><CountUp>{fmt(trophies)}</CountUp></dd></div>}
          {mine && winRate && <div><dt>Recent win rate</dt><dd>{winRate}</dd></div>}
          {mine && <div><dt>Cards</dt><dd>{mine.cards.filter((card) => !card.tower).length}/{mine.catalog.filter((card) => !card.tower).length}</dd></div>}
        </dl>
        <div className="ri-door-actions">
          {!visiting
            ? <Button onClick={() => onOpenTab("Profile")}><GameTrophyIcon size={24} /> Enter my arena</Button>
            : <Button onClick={onReturn}><GameTrophyIcon size={24} /> Back to my arena</Button>}
          {mine && !visiting && <>
            <Button variant="secondary" onClick={() => onOpenTab("Battles")}><GameBattleIcon size={22} /> Battles</Button>
            <Button variant="secondary" onClick={() => onOpenTab("Decks")}><GameDeckIcon size={22} /> Decks</Button>
            <Button variant="secondary" onClick={() => onOpenTab("Cards", { cardsMode: "upgrades" })}><GameCardsIcon size={22} /> Upgrades</Button>
          </>}
        </div>
      </div>
      {favourite && <CharacterArt className="ri-door-character" name={favourite.name} image={favourite.image} />}
    </section>
  );
}

/** What the fifty best Ranked players are fielding right now. */
function TopCards({ cards, onSelect, onOpenMeta }: { cards: Card[]; onSelect: (card: Card) => void; onOpenMeta: () => void }) {
  const [usage, setUsage] = useState<FormUsageStats | null>(() => getCachedFormUsage());
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    let live = true;
    fetchSharedFormUsage()
      .then((next) => { if (live) { if (next) setUsage(next); else setFailed(true); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  const missing = !usage;
  useEffect(() => (missing ? load() : undefined), [missing, load]);
  const top = useMemo(() => buildGlobalCardLeaderboard(usage, cards, "all", "usage").slice(0, TOP_CARDS), [usage, cards]);
  return (
    <section className="ri-panel ri-home-top" aria-label="Cards the best players use">
      <PanelHead title={<><Flame size={20} aria-hidden="true" /> Cards the best players use</>}
        sub={usage ? `From ${fmt(usage.matchSampleSize ?? usage.sampleSize)} ${usage.matchSampleSize ? "recent matches" : "decks"} of the top ${usage.sampleSize} Ranked players.` : "Reading the decks of the top Ranked players."}>
        <Button variant="secondary" className="is-small" onClick={onOpenMeta}>Open Meta</Button>
      </PanelHead>
      {top.length ? (
        <ol className="ri-home-cards">
          {top.map((row, index) => {
            const card = cards.find((item) => item.id === row.id);
            return (
              <li key={row.id}>
                <button type="button" className={card ? cardFrameClass(card) : undefined} disabled={!card} aria-haspopup="dialog" onClick={() => card && onSelect(card)}>
                  <b>{index + 1}</b>
                  <CardImage src={row.image ?? ""} fallback={row.fallbackImage} />
                  <strong>{row.name}</strong>
                  <span>{row.pickPct.toFixed(0)}% use it</span>
                  <Fill pct={row.pickPct} />
                  {row.winRate != null && <small>{row.winRate.toFixed(0)}% wins</small>}
                </button>
              </li>
            );
          })}
        </ol>
      ) : failed ? <Notice tone="warn" onRetry={() => load()}>The top players’ decks can’t be read right now.</Notice>
        : <ShapeLoader shape="tiles" count={TOP_CARDS} label="Reading the top players’ decks" />}
    </section>
  );
}

function eventIcon(event: GameEvent) {
  const title = event.title.toLowerCase();
  if (/challenge|tournament/.test(title)) return <GameTournamentIcon size={44} />;
  if (/2v2/.test(title)) return <Users size={44} />;
  if (/trophy/.test(title)) return <GameTrophyIcon size={44} />;
  if (/merge|tactics/.test(title)) return <Handshake size={44} />;
  return <Swords size={44} />;
}

/** The first page: the game itself, for everyone. The player's own things live in My Arena. */
export function HomePage({ game, gameLoading, gameError, onRetry, player, own, winRate, loading, visiting, savedCount, onLoad, onReturn, onVisit, onOpenClan, onOpenBoard, onOpenTab, onOpenVault, onSelectCard }: {
  game: GameHome | null;
  gameLoading: boolean;
  gameError: string;
  onRetry: () => void;
  player: Snapshot | null;
  own: { name?: string; tag: string; trophies?: number | null } | null;
  winRate: string | null;
  loading: boolean;
  /** Someone else's arena is open, so the tabs lead there. */
  visiting: boolean;
  savedCount: number;
  onLoad: (tag: string) => void;
  onReturn: () => void;
  onVisit: (tag: string) => void;
  onOpenClan: OpenClan;
  onOpenBoard: (board: BoardId) => void;
  onOpenTab: OpenTab;
  onOpenVault: () => void;
  onSelectCard: (card: Card, form?: Form) => void;
}) {
  const cards = game?.cards ?? [];
  return (
    <div className="ri-stack ri-home">
      <HubShowcase player={null} collection={cards} loading={loading} vaultCount={savedCount} onOpenVault={savedCount ? onOpenVault : undefined}
        onSearchSubmit={onLoad} onOpenTab={onOpenTab} onSelectCard={onSelectCard} />
      <ArenaDoor player={player} own={own} winRate={winRate} loading={loading} visiting={visiting} onLoad={onLoad} onReturn={onReturn} onOpenTab={onOpenTab} />

      {gameError && <Notice onRetry={onRetry}>{gameError}</Notice>}
      {gameLoading && <section className="ri-panel"><ShapeLoader shape="tiles" count={6} label="Loading the live game" /></section>}
      {game && <>
        {game.warnings.length > 0 && <Notice tone="warn" onRetry={onRetry}>{game.warnings.join(" ")}</Notice>}
        {game.events.length > 0 && (
          <section className="ri-panel ri-home-events" aria-label="Live in the game now">
            <PanelHead title={<><Trophy size={20} aria-hidden="true" /> Live in the game now</>} />
            <ul>
              {game.events.map((event) => (
                <li key={event.id}>
                  {eventIcon(event)}
                  <span><strong>{event.title}</strong>{event.description && <small>{event.description}</small>}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {cards.length > 0 && <TopCards cards={cards} onSelect={onSelectCard} onOpenMeta={() => onOpenTab("Meta")} />}
        {cards.length > 0 && <CardGallery cards={cards} onSelect={onSelectCard} />}
        <HomeBoards game={game} onVisit={onVisit} onOpenClan={onOpenClan} onShowAll={onOpenBoard} />
      </>}
    </div>
  );
}
