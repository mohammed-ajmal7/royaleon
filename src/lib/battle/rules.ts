import type { Battle, Card } from "../model";
import type { Form } from "./cards";

/** Rules of the game that small parts of the app need without the whole match engine. */

/** Matches played with the players' own cards at their own levels. */
const OWN_CARD_MODES = new Set(["PvP", "pathOfLegend", "rankedPvP", "riverRacePvP", "riverRaceDuel", "riverRaceDuelColosseum", "clanMate"]);
export const usesOwnCards = (battle: Pick<Battle, "battleType">) => !battle.battleType || OWN_CARD_MODES.has(battle.battleType);

export const ARCHER_QUEEN = 26000072;
/**
 * Evolution, Hero and Wild slot: three special cards, at most two Evolutions, and at most two
 * Heroes and Champions together. An evolved Archer Queen leaves room for one more.
 */
export function slotsAllow(deck: readonly { id: number; form: Form; champion: boolean }[]): boolean {
  let evolutions = 0, heroes = 0, special = 0, queen = false;
  for (const card of deck) {
    if (card.form === "evolution") { evolutions++; if (card.id === ARCHER_QUEEN) queen = true; }
    else if (card.form === "hero" || card.champion) heroes++;
    if (card.form !== "base" || card.champion) special++;
  }
  return queen ? special <= 2 : evolutions <= 2 && heroes <= 2 && special <= 3;
}

/**
 * The form a card of the deck in use is really played in. Only the first three places of a deck are
 * special slots; the profile marks unlocked Evolutions further back as well, but the matches of
 * those players show the plain card there.
 */
export const formAt = (card: Pick<Card, "active">, place: number): Form =>
  place < 3 && (card.active === "evolution" || card.active === "hero") ? card.active : "base";

/**
 * Equips one more form and changes as little as possible: when no slot is free, the special card
 * that is worth least leaves its slot. Null when only Champions are in the way.
 */
export function equipOne(deck: readonly { id: number; champion: boolean }[], forms: readonly Form[], at: number, form: Form, worth: (id: number, form: Form) => number): { forms: Form[]; lost: number } | null {
  const next = forms.map((old, i) => (i === at ? form : old)), legal = (list: readonly Form[]) => slotsAllow(deck.map((card, i) => ({ ...card, form: list[i] })));
  if (legal(next)) return { forms: next, lost: -1 };
  let best: { forms: Form[]; lost: number } | null = null;
  next.forEach((old, i) => {
    if (i === at || old === "base") return;
    const other = next.map((item, k): Form => (k === i ? "base" : item));
    if (legal(other) && (!best || worth(deck[i].id, old) < worth(deck[best.lost].id, next[best.lost]))) best = { forms: other, lost: i };
  });
  return best;
}
