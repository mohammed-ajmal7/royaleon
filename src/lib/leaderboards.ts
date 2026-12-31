import type { RankedClan, RankedPlayer } from "./gameHome";
import { readApiJson } from "./safeFetchJson";
import type { BoardId, Place, Room } from "./sections";
import { pageLabel } from "./sections";
import { useLiveData } from "./useLiveData";

/** How far the game publishes each ranking. */
export const BOARD_DEPTH = 1000;
export const BOARD_IDS: readonly BoardId[] = ["players", "clans", "wars"];
export const BOARDS: Record<BoardId, { title: string; short: string; unit: string; about: string }> = {
  players: { title: "Top players", short: "Players", unit: "rating", about: "The best Ranked players in the world." },
  clans: { title: "Top clans", short: "Clans", unit: "score", about: "The clans with the highest clan score in the world." },
  wars: { title: "Top war clans", short: "War clans", unit: "war trophies", about: "The clans with the most war trophies in the world." },
};

export type Board = { board: BoardId; players: RankedPlayer[]; clans: RankedClan[]; warnings: string[]; fetchedAt: string };
export type Standing = { rank: number; was: number | null };
/** Where a clan stands in one ranking. `open` is what the last published place holds, `read` is false when the list could not be loaded. */
export type ClanPlace = { standing: Standing | null; open: number | null; read: boolean };
export type ClanRanks = { country: string | null; score: { world: ClanPlace; country: ClanPlace | null }; war: { world: ClanPlace; country: ClanPlace | null } };

export function useBoard(board: BoardId | null) {
  return useLiveData<Board>(board && "board:" + board, () =>
    fetch("/api/leaderboard?board=" + board).then((response) => readApiJson<Board>(response, "Unable to load this ranking.")));
}
export function useClanRanks(tag: string) {
  return useLiveData<ClanRanks>(tag ? "clan-rank:" + tag : null, () =>
    fetch("/api/clan-rank?tag=" + encodeURIComponent(tag)).then((response) => readApiJson<ClanRanks>(response, "Unable to load this clan’s ranks.")));
}

/** One row of any ranking, so that players and clans share one list. */
export type BoardRow = { tag: string; name: string; rank: number | null; was: number | null; value: number | null; note: string; place: string | null; badge: number | null };
export function boardRows({ board, players, clans }: Board): BoardRow[] {
  return board === "players"
    ? players.map((player) => ({ tag: player.tag, name: player.name, rank: player.rank, was: null, value: player.rating, note: player.clan ?? "No clan", place: null, badge: null }))
    : clans.map((clan) => ({ tag: clan.tag, name: clan.name, rank: clan.rank, was: clan.was, value: clan.score, note: clanNote(clan), place: clan.place, badge: clan.badge }));
}
export const clanNote = (clan: Pick<RankedClan, "place" | "members">) => [clan.place, clan.members != null && clan.members + " members"].filter(Boolean).join(" · ");

export function findRows(rows: readonly BoardRow[], query: string, place: string): BoardRow[] {
  const search = query.trim().toLowerCase();
  return rows.filter((row) =>
    (!place || row.place === place) &&
    (!search || row.name.toLowerCase().includes(search) || row.note.toLowerCase().includes(search) || row.tag.toLowerCase().includes(search)));
}
/** Countries in a ranking, the most frequent first. */
export function boardPlaces(rows: readonly BoardRow[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { place } of rows) if (place) counts.set(place, (counts.get(place) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Places won since the ranking before this one. Null when either is unknown. */
export const placesWon = (rank: number | null, was: number | null) => (rank != null && was != null && was > 0 ? was - rank : null);

/** A player's own world rank this season, as their official profile gives it. */
export function playerStanding(raw: unknown): { rank: number | null; rating: number | null; best: number | null } {
  const season = (key: string) => {
    const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>)[key] : null;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  };
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);
  const now = season("currentPathOfLegendSeasonResult");
  return { rank: count(now.rank), rating: count(now.trophies), best: count(season("bestPathOfLegendSeasonResult").rank) };
}

/** What a page on top of a section is called, for its way back. */
export const roomLabel = (room: Room) => ("board" in room ? BOARDS[room.board].title : room.name);
export const placeLabel = (place: Place | null | undefined) => (!place ? "Home" : place.room ? roomLabel(place.room) : pageLabel(place.tab));
