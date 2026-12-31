import type { Board, ClanPlace, ClanRanks } from "../src/lib/leaderboards";
import type { BoardId } from "../src/lib/sections";
import { clan, isRow, number, player, rows, text } from "./publicGame";

type Load = (path: string) => Promise<{ at: number; value: unknown }>;
const DEPTH = 1000;
const PLAYERS = `/locations/global/pathoflegend/players?limit=${DEPTH}`;
const clanPath = (place: string | number, kind: "clans" | "clanwars") => `/locations/${place}/rankings/${kind}?limit=${DEPTH}`;

export const isBoard = (value: string | null): value is BoardId => value === "players" || value === "clans" || value === "wars";

/** One whole ranking, as far as the game publishes it. */
export async function leaderboard(board: BoardId, load: Load): Promise<Board> {
  const answer = await load(board === "players" ? PLAYERS : clanPath("global", board === "clans" ? "clans" : "clanwars"));
  const list = rows(answer.value);
  return {
    board,
    players: board === "players" ? list.flatMap(player) : [],
    clans: board === "players" ? [] : list.flatMap(clan),
    warnings: [],
    fetchedAt: new Date(answer.at).toISOString(),
  };
}

/** Where a clan stands in the world and in its own country. A list that cannot be read says so. */
export async function clanRanks(clanTag: string, load: Load): Promise<ClanRanks> {
  const profile = (await load("/clans/" + encodeURIComponent(clanTag))).value;
  const location = isRow(profile) && isRow(profile.location) ? profile.location : null;
  const home = location?.isCountry === true ? number(location.id) : null;
  const find = async (path: string): Promise<ClanPlace> => {
    try {
      const list = rows((await load(path)).value).flatMap(clan);
      const row = list.find((item) => item.tag === clanTag);
      return { standing: row?.rank != null ? { rank: row.rank, was: row.was } : null, open: list.length >= DEPTH - 1 ? list.at(-1)!.score : null, read: true };
    } catch {
      return { standing: null, open: null, read: false };
    }
  };
  const [score, war, homeScore, homeWar] = await Promise.all([
    find(clanPath("global", "clans")),
    find(clanPath("global", "clanwars")),
    home === null ? null : find(clanPath(home, "clans")),
    home === null ? null : find(clanPath(home, "clanwars")),
  ]);
  return { country: home === null ? null : text(location!.name) || null, score: { world: score, country: homeScore }, war: { world: war, country: homeWar } };
}
