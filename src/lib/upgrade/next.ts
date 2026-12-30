import type { Battle, Card, Snapshot } from "../model";
import { extractPlayerInventory } from "./inventory";
import { rankLevels, type LevelPick } from "./levels";
import { lastTrials } from "./tested";

/** The upgrades worth their gold for this player, the best first. Short form of the upgrade screen for other places. */
export function nextUpgrades(player: Snapshot, deck: readonly Card[], battles: readonly Battle[] = player.battles): LevelPick[] {
  const { copiesByCardId, kingLevel } = extractPlayerInventory(player.raw, player.cards);
  return rankLevels({
    cards: player.cards, deck, cap: player.cap, battles, playerTag: player.tag, kingLevel: kingLevel ?? player.kingLevel, copies: copiesByCardId,
    tested: lastTrials(player.tag, deck)?.levels,
  }).picks.filter((pick) => pick.when === "now" || pick.when === "collect");
}
