import { card, rawCard, type Card } from "../src/lib/model";
import type { GameHome, RankedClan, RankedPlayer } from "../src/lib/gameHome";

type Row = Record<string, unknown>;
export const isRow = (value: unknown): value is Row => !!value && typeof value === "object" && !Array.isArray(value);
export const rows = (value: unknown): Row[] => (Array.isArray(value) ? value : isRow(value) && Array.isArray(value.items) ? value.items : []).filter(isRow);
export const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
export const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const SHOWN = 10;

const cards = (list: unknown, tower: boolean): Card[] =>
  rows(list).flatMap((item) => (rawCard.safeParse(item).success ? [card(item, false, false, tower)] : []));

export function player(item: Row): RankedPlayer[] {
  const tag = text(item.tag);
  if (!tag || !text(item.name)) return [];
  return [{ tag, name: text(item.name), rank: number(item.rank), rating: number(item.eloRating) ?? number(item.trophies), clan: isRow(item.clan) ? text(item.clan.name) || null : null }];
}
export function clan(item: Row): RankedClan[] {
  const tag = text(item.tag);
  if (!tag || !text(item.name)) return [];
  return [{ tag, name: text(item.name), rank: number(item.rank), was: number(item.previousRank), score: number(item.clanScore), members: number(item.members), badge: number(item.badgeId), place: isRow(item.location) ? text(item.location.name) || null : null }];
}

/**
 * Everything the Home page says about the game itself, from public endpoints only. No player tag is
 * involved. A source that fails leaves its part empty and adds a warning; nothing is made up for it.
 */
export async function publicGame(load: (path: string) => Promise<{ at: number; value: unknown }>): Promise<GameHome> {
  const sources = [
    ["/cards", "Cards"],
    ["/events", "Events"],
    ["/locations/global/pathoflegend/players?limit=25", "Top players"],
    [`/locations/global/rankings/clans?limit=${SHOWN}`, "Top clans"],
    [`/locations/global/rankings/clanwars?limit=${SHOWN}`, "Top war clans"],
  ] as const;
  const answers = await Promise.allSettled(sources.map(([path]) => load(path)));
  const warnings: string[] = [];
  const [cardData, eventData, playerData, clanData, warData] = answers.map((answer, index) => {
    if (answer.status === "fulfilled") return answer.value.value;
    warnings.push(sources[index][1] + " are unavailable right now.");
    return null;
  });
  return {
    cards: isRow(cardData) ? [...cards(cardData.items, false), ...cards(cardData.supportItems, true)] : [],
    events: rows(eventData).flatMap((item) => (text(item.title) ? [{ id: text(item.eventTag) || text(item.title), title: text(item.title), description: text(item.description) }] : [])),
    players: rows(playerData).flatMap(player).slice(0, SHOWN),
    clans: rows(clanData).flatMap(clan).slice(0, SHOWN),
    wars: rows(warData).flatMap(clan).slice(0, SHOWN),
    warnings,
    fetchedAt: new Date(Math.min(Date.now(), ...answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value.at] : [])))).toISOString(),
  };
}
