import { favouriteDecks } from "./favouriteFinder";
import { recommendFromTop100 } from "./liveDeckLab";

/** Calculations heavy enough to freeze the page. They run in a worker; see useDeckJob. */
export const DECK_JOBS = {
  global: recommendFromTop100,
  favourite: favouriteDecks,
};

export type DeckJobName = keyof typeof DECK_JOBS;
export type DeckJobArgs<K extends DeckJobName> = Parameters<(typeof DECK_JOBS)[K]>;
export type DeckJobResult<K extends DeckJobName> = ReturnType<(typeof DECK_JOBS)[K]>;

export function runDeckJob<K extends DeckJobName>(job: K, args: DeckJobArgs<K>): DeckJobResult<K> {
  return (DECK_JOBS[job] as (...values: unknown[]) => unknown)(...args) as DeckJobResult<K>;
}
