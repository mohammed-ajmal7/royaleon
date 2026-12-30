import type { CardFacts, FactTable } from "./readFacts";

/**
 * Official balance changes that the page the card stats come from does not have yet. The card-facts
 * script writes them over what it reads, but only where the old value is still there, so a change
 * stops doing anything once the source has caught up. All values are at level 11.
 */
export const PATCH_SOURCE = "https://supercell.com/en/games/clashroyale/blog/release-notes/december-2026-balance-changes/";
type Value = FactTable[string];
export type FactChange = { id: number; form: "base" | "evolution" | "hero"; table: string; label: string; from: Value | null; to: Value };
const change = (id: number, form: FactChange["form"], table: string, label: string, from: Value | null, to: Value): FactChange => ({ id, form, table, label, from, to });

export const PATCHES: { date: string; changes: FactChange[] }[] = [
  { date: "2026-12-08", changes: [
    change(26000004, "base", "", "Damage", 842, 867), change(26000004, "base", "", "Damage/Sec", 467, 482), change(26000004, "base", "", "Hitpoints", 3760, 3891),
    change(26000011, "hero", "Wild Whirlwind", "Damage/Sec", 388, 348), change(26000011, "hero", "Wild Whirlwind", "Damage Reduction", 15, 10), change(26000011, "hero", "Wild Whirlwind", "Dash Distance", 5.5, 5),
    change(26000023, "hero", "Frosty Fella", "Snowman Hitpoints", 266, 81), change(26000023, "hero", "Frosty Fella", "Freeze Duration", 5, 4.5),
    change(26000034, "base", "", "Speed", "Slow", "Medium"), change(26000034, "hero", "Stone Swish", "Area Damage", 384, 366),
    change(26000036, "evolution", "", "Charge Damage after 1st Bounce", null, 286),
    change(26000043, "evolution", "Spear Attack", "Ranged Damage", 220, 192),
    change(26000045, "base", "", "Area Damage", "179x2", "186x2"),
    change(26000051, "base", "", "Hitpoints", 1766, 1861), change(26000051, "base", "Rider", "Hit Speed", 1.1, 1),
    change(26000061, "base", "", "Hit Speed", 1.3, 1.1), change(26000061, "base", "", "Damage/Sec", 149, 176),
    change(26000069, "base", "", "Area Damage", 204, 222), change(26000069, "base", "", "Damage/Sec", 127, 139),
    change(26000074, "base", "", "Damage", 168, 184), change(26000074, "base", "", "Damage/Sec", 186, 204), change(26000074, "base", "Dashing Dash", "Dash damage", 335, 368),
    change(26000093, "base", "", "Ranged Damage", 104, 110),
    change(27000000, "evolution", "", "Barrage Delay", null, 0.75),
    change(27000001, "base", "", "Spawn Speed", 2.2, 2.4),
    change(27000010, "base", "", "Spawn Speed", 5, 6),
    change(28000023, "base", "", "Damage: 2 – 4 Targets", null, 335), change(28000023, "base", "", "Damage: 5+ Targets", null, 168), change(28000023, "base", "", "First Hit Delay", null, 0.8),
    change(159000004, "base", "", "Cooking Time", [23, 38], [23, 76]),
  ] },
  { date: "2026-12-16", changes: [
    change(26000072, "evolution", "Cloaking Capes", "Sneaky Archer Boost", 180, 0),
    change(26000108, "base", "", "Damage", 384, 419), change(26000108, "base", "", "Hit Speed", 1.5, 1.4), change(26000108, "base", "", "Damage/Sec", 256, 299),
    change(26000108, "base", "Gauntlet Grab", "Crown Tower Damage", null, 419),
  ] },
];

/** Writes the changes over the facts. Returns the date of the newest change that was still missing. */
export function applyPatches(facts: Map<number, CardFacts>): string {
  let newest = "";
  for (const { date, changes } of PATCHES) for (const { id, form, table, label, from, to } of changes) {
    const card = facts.get(id);
    // The source has no table at all for some Evolutions: a new number starts one.
    if (card && from === null) (card[form] ??= {})[table] ??= {};
    const found = card?.[form]?.[table];
    if (!found || JSON.stringify(found[label] ?? null) !== JSON.stringify(from)) continue;
    found[label] = to;
    newest = date;
  }
  return newest;
}

/** Cards whose strength changed lately, "e" for the Evolution and "h" for the Hero. A new level or form is a good or a bad bet right now. */
export type Trend = { change: "buff" | "nerf"; date: string };
const on = (date: string, change: Trend["change"], keys: string) => keys.split(" ").map((key) => [key, { change, date }] as const);
export const TRENDS: Record<string, Trend> = Object.fromEntries([
  ...on("2026-12-08", "nerf", "26000023h 26000011h 26000036e 27000000e 26000043e 27000010 27000001 159000004"),
  ...on("2026-12-08", "buff", "26000061 26000045 26000004 26000051 28000023 26000074 26000093 26000069"),
  ...on("2026-12-16", "nerf", "26000072e"),
  ...on("2026-12-16", "buff", "26000108"),
]);
