import { turnPage } from "./arenaMoves";

/** The game itself: open to everyone, no player needed. */
export const GAME_TABS = ["Home", "Meta"] as const;
/** The player's own section. Everything in it is about one player tag. */
export const ARENA_TABS = ["Profile", "Battles", "Clan", "Cards", "Decks"] as const;
/** Side rail order, and the order a swipe moves through. */
export const NAV_TABS = [...GAME_TABS, ...ARENA_TABS] as const;
/** Pages reached through My Arena on a phone, where the dock has no room for all seven. */
export const PROFILE_PAGES = ["Profile", "Battles", "Clan"] as const;
export const DOCK_TABS = ["Home", "Meta", "Profile", "Cards", "Decks"] as const;

export type NavTab = (typeof NAV_TABS)[number];
export type Tab = NavTab | "Explore";

export const isArenaTab = (tab: Tab) => (ARENA_TABS as readonly Tab[]).includes(tab);
export const isProfilePage = (tab: Tab) => (PROFILE_PAGES as readonly Tab[]).includes(tab);

/** Home is the address without a hash, so it is what a first visit opens. */
export function tabFromHash(): Tab {
  const hash = window.location.hash.slice(1).toLowerCase();
  return hash === "explore" ? "Explore" : NAV_TABS.find((name) => name.toLowerCase() === hash) ?? "Home";
}

export type BoardId = "players" | "clans" | "wars";
/** A spot in the app that a way back can return to. */
export type Place = { tab: Tab; y: number; room?: Room | null };
/** A page on top of a section: a whole ranking, or one clan. */
export type Room = ({ board: BoardId } | { clan: string; name: string }) & {
  /** Where it was opened from. */
  up?: Place;
  /** True while that place is also the browser's previous history entry. */
  behind?: boolean;
};
export const sameRoom = (a: Room | null, b: Room | null) =>
  a === b || (!!a && !!b && ("board" in a ? "board" in b && a.board === b.board : "clan" in b && a.clan === b.clan));

type Entry = { visit?: string; room?: Room; y?: number };
/** What a history entry holds. The browser keeps it across reloads, so it is checked before use. */
export function readEntry(state: unknown): Entry {
  const { visit, room, y } = (state && typeof state === "object" ? state : {}) as Record<string, unknown>;
  const held = room && typeof room === "object" ? (room as Record<string, unknown>) : null;
  const sound = held && (["players", "clans", "wars"].includes(held.board as string) || (typeof held.clan === "string" && typeof held.name === "string"));
  return { ...(typeof visit === "string" ? { visit } : {}), ...(sound ? { room: held as Room } : {}), ...(typeof y === "number" ? { y } : {}) };
}

/**
 * `visit` is the player being visited, `room` the page on top of the section. Both ride in the history
 * entry, never in the address, so the browser's Back button leaves them and no tag can leak through a link.
 */
export function writeTabToUrl(tab: Tab, visit: string | null = null, replace = false, room: Room | null = null) {
  const url = new URL(window.location.href);
  url.hash = tab === "Home" ? "" : tab.toLowerCase();
  const entry: Entry | null = visit || room ? { ...(visit ? { visit } : {}), ...(room ? { room } : {}) } : null;
  window.history[replace ? "replaceState" : "pushState"](entry, "", url);
}
/** Remembers how far down this page was, for coming back to it. */
export const keepSpot = (y: number) => window.history.replaceState({ ...window.history.state, y }, "");

export const pageLabel = (tab: Tab) => (tab === "Explore" ? "API Explorer" : tab);

const place = (tab: Tab) => NAV_TABS.indexOf(tab as NavTab);

/** Moves from one section to another behind the veil. */
export function openSection(from: Tab, to: Tab, update: () => void) {
  turnPage({ section: to.toLowerCase(), label: pageLabel(to), direction: place(to) - place(from) }, update);
}
