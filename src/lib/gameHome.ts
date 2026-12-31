import type { Card } from "./model";
import { readApiJson } from "./safeFetchJson";
import { useLiveData } from "./useLiveData";

export type RankedPlayer = { tag: string; name: string; rank: number | null; rating: number | null; clan: string | null };
/** `was` is the rank in the ranking before this one. */
export type RankedClan = { tag: string; name: string; rank: number | null; was: number | null; score: number | null; members: number | null; place: string | null; badge: number | null };
export type GameEvent = { id: string; title: string; description: string };
/** What the game looks like for everyone, whoever is signed in. */
export type GameHome = {
  cards: Card[];
  events: GameEvent[];
  players: RankedPlayer[];
  clans: RankedClan[];
  wars: RankedClan[];
  warnings: string[];
  fetchedAt: string;
};

export type CardKind = "Troops" | "Buildings" | "Spells" | "Tower Troops";
/** The game numbers its cards by kind: 26… troops, 27… buildings, 28… spells. */
export function cardKind(card: Pick<Card, "id" | "tower">): CardKind {
  if (card.tower) return "Tower Troops";
  const family = Math.floor(card.id / 1_000_000);
  return family === 27 ? "Buildings" : family === 28 ? "Spells" : "Troops";
}

const RARITIES = ["common", "rare", "epic", "legendary", "champion"];
const rarityPlace = (card: Card) => RARITIES.indexOf(card.rarity.toLowerCase());

export type GalleryFilter = "All" | CardKind | "Evolutions" | "Heroes";
export const GALLERY_FILTERS: readonly GalleryFilter[] = ["All", "Troops", "Buildings", "Spells", "Tower Troops", "Evolutions", "Heroes"];

export function galleryCards(cards: readonly Card[], filter: GalleryFilter, query: string): Card[] {
  const search = query.trim().toLowerCase();
  return cards
    .filter((card) => card.name.toLowerCase().includes(search))
    .filter((card) =>
      filter === "All" ? true
      : filter === "Evolutions" ? card.hasEvolution === true
      : filter === "Heroes" ? card.hasHero === true
      : cardKind(card) === filter)
    .sort((a, b) => Number(a.tower) - Number(b.tower) || rarityPlace(b) - rarityPlace(a) || (a.elixir ?? 99) - (b.elixir ?? 99) || a.name.localeCompare(b.name));
}

/** Public game data, loaded only while something on screen needs it. */
export function useGameHome(needed: boolean) {
  return useLiveData<GameHome>(needed ? "game" : null, () =>
    fetch("/api/game").then((response) => readApiJson<GameHome>(response, "Unable to load the game’s live data.")),
  );
}
