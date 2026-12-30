/** The favourite cards a player chose, remembered on this device for each tag. */
export type FavouriteChoice = { picks: number[]; banned: number[]; sets: number[][] };

const PREFIX = "royaleon:favourite-cards:";
export const MOST_SETS = 6;
const ids = (value: unknown, most: number): number[] =>
  Array.isArray(value) ? [...new Set(value.filter((id): id is number => Number.isInteger(id)))].slice(0, most) : [];

export function readFavouriteChoice(tag: string): FavouriteChoice | null {
  if (typeof window === "undefined" || !tag) return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(PREFIX + tag) ?? "null") as Partial<Record<keyof FavouriteChoice, unknown>> | null;
    if (!saved || typeof saved !== "object") return null;
    return {
      picks: ids(saved.picks, 8),
      banned: ids(saved.banned, 200),
      sets: (Array.isArray(saved.sets) ? saved.sets : []).map((set) => ids(set, 8)).filter((set) => set.length > 0).slice(0, MOST_SETS),
    };
  } catch {
    return null;
  }
}

export function writeFavouriteChoice(tag: string, choice: FavouriteChoice): void {
  if (typeof window === "undefined" || !tag) return;
  try {
    window.localStorage.setItem(PREFIX + tag, JSON.stringify(choice));
  } catch {
    // Storage is optional; the choice still works until the page closes.
  }
}

export const sameCards = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((id) => b.includes(id));
