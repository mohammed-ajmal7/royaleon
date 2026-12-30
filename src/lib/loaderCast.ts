import type { PlayerSignature } from "./playerSignature";
import { cardCutout, signatureSquad } from "./playerSignature";
import type { Card } from "./model";

/** Characters that take the field while the app does not know the player yet. */
export const DEFAULT_CAST = ["Mega Knight", "Valkyrie", "Hog Rider"] as const;

const STORAGE_KEY = "royaleon:cast";
const MAX_PLAYERS = 24;
const tidy = (tag: string) => "#" + tag.trim().toUpperCase().replace(/^#/, "");

function readCasts(): Record<string, string[]> {
  if (typeof window === "undefined") return {};
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

/** Favourite first, then the cards fielded most. Only cards with a cut-out character can drop in. */
export function castFrom(signature: PlayerSignature | null, deck: Card[] = []): string[] {
  if (!signature) return [];
  const names = [
    ...(signature.favourite ? [signature.favourite.card.name] : []),
    ...signatureSquad(signature, deck, 12).map((entry) => entry.card.name),
  ];
  return [...new Set(names)].filter((name) => cardCutout(name)).slice(0, 3);
}

/** Fills a short cast with the default characters, so three always take turns. */
export function fullCast(names: readonly string[]): string[] {
  return [...new Set([...names, ...DEFAULT_CAST])].slice(0, 3);
}

/** Keeps a player's own characters for their next loading screen. */
export function rememberCast(tag: string, names: string[]) {
  if (typeof window === "undefined" || !names.length) return;
  try {
    const { [tidy(tag)]: _previous, ...others } = readCasts();
    const kept = Object.entries(others).slice(0, MAX_PLAYERS - 1);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries([[tidy(tag), names], ...kept])));
  } catch {
    // Storage is optional; the default cast covers for it.
  }
}

export function recallCast(tag: string): string[] {
  const names = tag.trim() ? readCasts()[tidy(tag)] : undefined;
  return Array.isArray(names) ? names.filter((name) => typeof name === "string" && cardCutout(name)) : [];
}
