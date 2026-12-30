import type { Card } from "../model";

/** What the test matches of the upgrade screen found, so that other places name the same next card. */

export type Trials = {
  /** Win chance now, from 0 to 100, and the number of matches behind all of this. */
  chance: number; matches: number; met: number; rivalLevel: number;
  /** Matches won more, of 100: by card, by form key, and for the next tower level. */
  levels: Map<number, number>; forms: Map<string, number>; tower: number | null;
};

const deckKey = (deck: readonly Card[]) => deck.filter((card) => !card.tower).map((card) => card.id + "." + card.level).sort().join();
const latest = new Map<string, { deck: string; trials: Trials }>();
export const rememberTrials = (playerTag: string, deck: readonly Card[], trials: Trials) => void latest.set(playerTag, { deck: deckKey(deck), trials });
/** Null when this deck, at these levels, has not been tested. */
export const lastTrials = (playerTag: string, deck: readonly Card[]): Trials | null => {
  const entry = latest.get(playerTag);
  return entry && entry.deck === deckKey(deck) ? entry.trials : null;
};
