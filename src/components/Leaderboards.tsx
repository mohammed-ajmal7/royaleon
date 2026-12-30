"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GameHome } from "../lib/gameHome";
import { useClanBadges } from "../lib/clanBadges";
import {
  BOARD_DEPTH, BOARD_IDS, BOARDS, boardPlaces, boardRows, findRows, placesWon, useBoard, useClanRanks,
  type BoardRow, type ClanPlace,
} from "../lib/leaderboards";
import { usePlayerFavourites } from "../lib/playerFavourites";
import type { BoardId } from "../lib/sections";
import { ShapeLoader, SyncStrip } from "./ArenaLoader";
import { CharacterArt } from "./CharacterArt";
import { ChevronLeft, ChevronUp, Globe2 } from "./GameGlyphs";
import { GameClanShieldIcon, NavGameBadge } from "./GameIcons";
import { GraphicalSelect } from "./GraphicalSelect";
import { Button, CardImage, EmptyState, Notice, PanelHead, SearchField, Segment, Segmented } from "./ui";
import { KeepButton } from "./VaultKit";

const fmt = (value: number | null) => (value == null ? "—" : value.toLocaleString("en-IN"));
const TOP_ROWS = 5;
const FIRST = 50;
const STEP = 100;

export type OpenPlayer = (tag: string) => void;
export type OpenClan = (tag: string, name: string) => void;

const boardIcon = (board: BoardId, size: number) =>
  board === "wars" ? <Globe2 size={size} aria-hidden="true" /> : <NavGameBadge tab={board === "players" ? "Meta" : "Clan"} size={size} />;

/** The clan's own badge, or a plain shield while it loads and when it is unknown. */
export function ClanBadge({ id, size = 40 }: { id: number | null | undefined; size?: number }) {
  const art = useClanBadges(id != null)(id);
  return (
    <span className="ri-clan-badge" style={{ width: size, height: size }} aria-hidden="true">
      {art ? <CardImage src={art} alt="" /> : <GameClanShieldIcon size={size} />}
    </span>
  );
}

/** How many places were won or lost since the ranking before this one. Says nothing when the place is the same. */
function Moved({ rank, was }: { rank: number | null; was: number | null }) {
  const won = placesWon(rank, was);
  if (!won) return null;
  const text = `${won > 0 ? "Up" : "Down"} ${Math.abs(won)} from #${fmt(was)}`;
  return <i className={"ri-moved " + (won > 0 ? "is-up" : "is-down")} title={text}><ChevronUp size={11} aria-hidden="true" /><span aria-hidden="true">{fmt(Math.abs(won))}</span><span className="ri-sr-only">{text}</span></i>;
}

/** One place in a ranking. Tapping it opens the profile of that player or clan. */
function RankRow({ board, row, mine = false, onOpen }: { board: BoardId; row: BoardRow; mine?: boolean; onOpen: (row: BoardRow) => void }) {
  return (
    <li className={"ri-rank-row" + (mine ? " is-mine" : "")} data-tag={row.tag}>
      <button type="button" onClick={() => onOpen(row)} aria-label={`${board === "players" ? "Visit" : "Open"} ${row.name}, number ${row.rank ?? "unknown"}, ${fmt(row.value)} ${BOARDS[board].unit}`}>
        <b className={row.rank != null && row.rank <= 3 ? "is-top-" + row.rank : undefined}>{row.rank == null ? "–" : fmt(row.rank)}<Moved rank={row.rank} was={row.was} /></b>
        {board !== "players" && <ClanBadge id={row.badge} size={34} />}
        <span><strong>{row.name}{mine && <span className="ri-you-pill">You</span>}</strong><small>{row.note}</small></span>
        <em>{fmt(row.value)}<small>{BOARDS[board].unit}</small></em>
      </button>
      {board === "players" && <KeepButton compact player={{ tag: row.tag, name: row.name }} />}
    </li>
  );
}

/** The three rankings on Home: the first five of each, and the way to the rest. */
export function HomeBoards({ game, onVisit, onOpenClan, onShowAll }: {
  game: Pick<GameHome, "players" | "clans" | "wars">;
  onVisit: OpenPlayer;
  onOpenClan: OpenClan;
  onShowAll: (board: BoardId) => void;
}) {
  return (
    <div className="ri-home-boards">
      {BOARD_IDS.map((board) => {
        const { title } = BOARDS[board];
        const rows = boardRows({ board, players: game.players, clans: board === "wars" ? game.wars : game.clans, warnings: [], fetchedAt: "" }).slice(0, TOP_ROWS);
        return (
          <section key={board} className="ri-panel ri-home-board" aria-label={title}>
            <PanelHead level={3} title={<>{boardIcon(board, 24)} {title}</>}>
              <Button variant="secondary" className="is-small" aria-label={`Show all: ${title}`} onClick={() => onShowAll(board)}>Show all</Button>
            </PanelHead>
            {rows.length
              ? <ol className="ri-ranks">{rows.map((row) => <RankRow key={row.tag} board={board} row={row} onOpen={(item) => (board === "players" ? onVisit(item.tag) : onOpenClan(item.tag, item.name))} />)}</ol>
              : <p className="ri-muted">The game isn’t publishing this list right now.</p>}
          </section>
        );
      })}
    </div>
  );
}

/** The bar at the top of a page that lies on top of a section: the way back, and what this is. */
function RoomBar({ back, icon, title, sub, onBack, children }: { back: string; icon: ReactNode; title: string; sub: ReactNode; onBack: () => void; children?: ReactNode }) {
  return (
    <header className="ri-panel ri-room-bar">
      <Button variant="secondary" className="ri-room-back" aria-label={`Back to ${back}`} title={`Back to ${back}`} onClick={onBack}><ChevronLeft size={20} aria-hidden="true" /><span>{back}</span></Button>
      {icon}
      <div><h1>{title}</h1><p>{sub}</p></div>
      {children}
    </header>
  );
}

type Kept = { query: string; place: string; count: number };
const BLANK: Kept = { query: "", place: "", count: FIRST };
/** What was searched and how far the list was open, so that coming back from a profile finds the same row. */
const kept = new Map<BoardId, Kept>();
export const forgetBoards = () => kept.clear();

type Self = { tag: string; name: string } | null;

/** A whole ranking, with the visitor's own place in it. */
export function LeaderboardPage({ board, back, own, ownClan, onBoard, onBack, onVisit, onOpenClan }: {
  board: BoardId;
  /** What the page behind this one is called. */
  back: string;
  own: Self;
  ownClan: Self;
  onBoard: (board: BoardId) => void;
  onBack: () => void;
  onVisit: OpenPlayer;
  onOpenClan: OpenClan;
}) {
  return (
    <div className="ri-stack ri-room">
      <RoomBar back={back} icon={boardIcon(board, 46)} title={BOARDS[board].title} sub={BOARDS[board].about} onBack={onBack}>
        <Segmented label="Ranking" className="ri-room-switch">
          {BOARD_IDS.map((id) => <Segment key={id} active={id === board} onClick={() => { if (id !== board) onBoard(id); }}>{BOARDS[id].short}</Segment>)}
        </Segmented>
      </RoomBar>
      <RankList key={board} board={board} self={board === "players" ? own : ownClan} onOpen={(row) => (board === "players" ? onVisit(row.tag) : onOpenClan(row.tag, row.name))} />
    </div>
  );
}

function RankList({ board, self, onOpen }: { board: BoardId; self: Self; onOpen: (row: BoardRow) => void }) {
  const { data, loading, refreshing, error, reload } = useBoard(board);
  const [view, setView] = useState<Kept>(() => kept.get(board) ?? BLANK);
  useEffect(() => void kept.set(board, view), [board, view]);
  const list = useRef<HTMLOListElement>(null);
  const [jump, setJump] = useState(0);
  const rows = useMemo(() => (data ? boardRows(data) : []), [data]);
  const places = useMemo(() => boardPlaces(rows), [rows]);
  const found = useMemo(() => findRows(rows, view.query, view.place), [rows, view.query, view.place]);
  const whole = !view.query.trim() && !view.place;
  const podium = whole ? found.slice(0, 3) : [];
  const listed = found.slice(podium.length, view.count);
  const favourites = usePlayerFavourites(board === "players" ? podium.map((row) => row.tag) : []);
  const mine = self ? rows.find((row) => row.tag === self.tag) : undefined;
  const last = rows.at(-1);
  const { title, unit } = BOARDS[board];

  useEffect(() => {
    if (!jump || !self) return;
    list.current?.parentElement?.querySelector(`[data-tag="${CSS.escape(self.tag)}"]`)?.scrollIntoView({ block: "center" });
  }, [jump, self]);

  if (loading) return <section className="ri-panel"><ShapeLoader count={10} label={`Loading the ${title.toLowerCase()}`} /></section>;
  if (!data) return <Notice title="This ranking could not be loaded" onRetry={() => void reload()}>{error}</Notice>;
  if (!rows.length) return <section className="ri-panel"><EmptyState character="Goblins" title="No ranking right now">The game isn’t publishing this list at the moment. It is usually empty for a short time when a season starts.</EmptyState></section>;
  return (
    <section className="ri-panel ri-ranking" aria-label={title}>
      <SyncStrip active={refreshing} />
      {self && (
        <div className={"ri-ranking-self" + (mine ? " is-in" : "")}>
          <p>{mine
            ? <><strong>{self.name}</strong> is <b>#{fmt(mine.rank)}</b> of {fmt(rows.length)} <Moved rank={mine.rank} was={mine.was} /></>
            : <><strong>{self.name}</strong> is not in the top {fmt(rows.length)} yet.{last?.value != null && <> The last place has <b>{fmt(last.value)}</b> {unit}.</>}</>}</p>
          {mine && <Button variant="secondary" className="is-small" onClick={() => { setView({ query: "", place: "", count: Math.max(FIRST, rows.indexOf(mine) + 11) }); setJump((value) => value + 1); }}>Show me</Button>}
        </div>
      )}
      <div className="ri-ranking-tools">
        <SearchField label={`Search the ${title.toLowerCase()}`} placeholder={board === "players" ? "Player, clan or #tag…" : "Clan, country or #tag…"} value={view.query} onChange={(query) => setView({ ...view, query, count: FIRST })} />
        {places.length > 1 && (
          <GraphicalSelect ariaLabel="Country" value={view.place || "all"} searchable searchPlaceholder="Find a country…"
            options={[{ value: "all", label: "All countries", badge: fmt(rows.length) }, ...places.map((place) => ({ value: place.name, label: place.name, badge: fmt(place.count) }))]}
            onChange={(place) => setView({ ...view, place: place === "all" ? "" : place, count: FIRST })} />
        )}
      </div>
      {podium.length === 3 && (
        <ol className="ri-podium" aria-label="First three places">
          {podium.map((row, index) => (
            <li key={row.tag} className={"is-place-" + row.rank} data-tag={row.tag}>
              <button type="button" onClick={() => onOpen(row)} aria-label={`${board === "players" ? "Visit" : "Open"} ${row.name}, number ${row.rank}`}>
                <b>{row.rank}</b>
                {board === "players"
                  ? <CharacterArt className="ri-podium-art" name={favourites.get(row.tag)?.name ?? ["Prince", "Knight", "Bandit"][index]} image={favourites.get(row.tag)?.image} eager />
                  : <ClanBadge id={row.badge} size={84} />}
                <strong>{row.name}</strong>
                <small>{row.place ?? row.note}</small>
                <em>{fmt(row.value)} <small>{unit}</small></em>
              </button>
            </li>
          ))}
        </ol>
      )}
      {!whole && <p className="ri-ranking-count" aria-live="polite">{found.length ? `${fmt(found.length)} of ${fmt(rows.length)}. The numbers are world ranks.` : ""}</p>}
      {found.length
        ? <ol className="ri-ranks" ref={list}>{listed.map((row) => <RankRow key={row.tag} board={board} row={row} mine={row.tag === self?.tag} onOpen={onOpen} />)}</ol>
        : <EmptyState title="Nobody here by that name" action={<Button variant="secondary" onClick={() => setView(BLANK)}>Clear the search</Button>}>This ranking holds the first {fmt(rows.length)} places only.</EmptyState>}
      {found.length > view.count && (
        <Button variant="secondary" className="ri-ranking-more" onClick={() => setView({ ...view, count: view.count + STEP })}>
          Show {fmt(Math.min(STEP, found.length - view.count))} more <small>{fmt(view.count)} of {fmt(found.length)}</small>
        </Button>
      )}
      <p className="ri-ranking-note">{rows.length >= BOARD_DEPTH ? `The game publishes the first ${fmt(BOARD_DEPTH)} places. ` : ""}Read from the game at {new Date(data.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.</p>
    </section>
  );
}

/** The bar above a clan that was opened from a list. The clan itself is the same page as in My Arena. */
export function ClanRoom({ back, onBack, children }: { back: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="ri-stack ri-room">
      <RoomBar back={back} icon={boardIcon("clans", 46)} title="Clan profile" sub="Ranks, River Race, leadership and every member." onBack={onBack} />
      {children}
    </div>
  );
}

/** A clan's place in the world and at home, for its score and for its wars. */
export function ClanStanding({ tag }: { tag: string }) {
  const { data, loading, error, reload } = useClanRanks(tag);
  if (error && !data) return <Notice tone="warn" onRetry={() => void reload()}>The clan’s ranks can’t be read right now.</Notice>;
  const tiles: [label: string, unit: string, place: ClanPlace | null][] = [
    ["World", "clan score", data?.score.world ?? null],
    ...(data?.score.country ? [[data.country ?? "Country", "clan score", data.score.country] as [string, string, ClanPlace]] : []),
    ["World, wars", "war trophies", data?.war.world ?? null],
    ...(data?.war.country ? [[`${data.country ?? "Country"}, wars`, "war trophies", data.war.country] as [string, string, ClanPlace]] : []),
  ];
  return (
    <dl className="ri-standing" aria-label="Clan ranks" aria-busy={loading || undefined}>
      {tiles.map(([label, unit, place]) => (
        <div key={label} className={place?.standing ? "is-ranked" : undefined}>
          <dt>{label}</dt>
          <dd>
            {place?.standing ? <><b>#{fmt(place.standing.rank)}</b> <Moved rank={place.standing.rank} was={place.standing.was} /></> : <b>{loading ? "…" : "–"}</b>}
            <small>{loading ? "Looking it up" : place?.standing ? `by ${unit}` : !place?.read ? "Not available now" : place.open != null ? `Top ${fmt(BOARD_DEPTH)} starts at ${fmt(place.open)}` : "Not ranked"}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}
