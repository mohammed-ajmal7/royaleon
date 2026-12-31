export type DeckBuilderId = "global" | "favourite" | "collection" | "syncing" | "excellent";

const EVENT = "royaleon:open-builder";
/** The builder asked for, until the deck finder has shown it. The Decks page may not be built yet. */
let wanted: DeckBuilderId | null = null;

/** Opens one builder tab, now or as soon as the Decks page is there. */
export function openDeckBuilder(id: DeckBuilderId) {
  if (typeof window === "undefined") return;
  wanted = id;
  window.dispatchEvent(new Event(EVENT));
}

/** Runs for a builder asked for already, and for each one asked for later. `done` takes it off the list. */
export function onDeckBuilder(open: (id: DeckBuilderId, done: () => void) => void) {
  const answer = () => { if (wanted) open(wanted, () => { wanted = null; }); };
  answer();
  window.addEventListener(EVENT, answer);
  return () => window.removeEventListener(EVENT, answer);
}
