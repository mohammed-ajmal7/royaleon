import type { ForgeRequest, PlayMatches } from "./forge";
import { readDeck } from "./forge";
import { TYPICAL_DECKS } from "./learned";
import type { Fighter } from "./match";
import { forge, forgeOne, forgeSwaps, forgeTrials, type ForgeDeck, type ForgeProgress, type ForgeResult, type SwapOption, type TrialResult } from "./search";

/** Everything the page can ask the test matches for. */
export type ForgeTask =
  | { kind: "decks"; request: ForgeRequest }
  | { kind: "swaps"; request: ForgeRequest; fighter: Fighter; cardId: number; skill: number }
  | { kind: "one"; request: ForgeRequest; fighter: Fighter; skill: number }
  | { kind: "trials"; request: Pick<ForgeRequest, "rivals" | "seed" | "effort">; fighter: Fighter; changes: Fighter[] };
export type ForgeAnswer<K extends ForgeTask["kind"]> = K extends "decks" ? ForgeResult : K extends "swaps" ? SwapOption[] : K extends "trials" ? TrialResult : ForgeDeck;

export function runForge(task: ForgeTask, play: PlayMatches, report?: (progress: ForgeProgress) => void): Promise<ForgeAnswer<ForgeTask["kind"]>> {
  if (task.kind === "swaps") return forgeSwaps(task.request, task.fighter, task.cardId, task.skill, play);
  if (task.kind === "one") return forgeOne(task.request, task.fighter, task.skill, play);
  if (task.kind === "trials") return forgeTrials(task.request, task.fighter, task.changes, play, report);
  return forge(task.request, TYPICAL_DECKS.flatMap((bracket) => bracket.decks.map((text) => readDeck(text, 1))), play, report);
}
