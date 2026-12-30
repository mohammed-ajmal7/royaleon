import type { CardReferenceProfile } from "../liveCardReference";

/** One table of a card's page: numbers where the page has numbers, `[low, high]` for ranges, text otherwise. */
export type FactTable = Record<string, number | [number, number] | string>;
export type CardFacts = {
  name: string;
  cost: number;
  type: "Troop" | "Building" | "Spell" | "Tower Troop";
  /** Tables per form. The card's own table is called "". */
  base: Record<string, FactTable>;
  evolution?: Record<string, FactTable>;
  hero?: Record<string, FactTable>;
  /** Plays needed before the evolved form comes out. */
  cycles?: number;
};

/** The level the fact table is kept at. */
export const FACTS_LEVEL = 11;

/** "1.5sec" → 1.5, "84 x10" → "84x10", "43–409" → [43, 409], "Air & Ground" stays text. */
function readValue(text: string): FactTable[string] {
  const value = text.replace(/,/g, "").trim();
  const times = value.match(/^(\d+(?:\.\d+)?)\s*x\s*(\d+)$/i);
  if (times) return `${times[1]}x${times[2]}`;
  const range = value.match(/^\+?(\d+(?:\.\d+)?)\s*(?:sec|%)?\s*(?:–|-|to \+?)\s*(\d+(?:\.\d+)?)\s*(?:sec|%)?$/);
  if (range) return [Number(range[1]), Number(range[2])];
  const single = value.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:sec|%)?$/);
  if (single) return Number(single[1]);
  const minutes = value.match(/^(\d+)min(?: (\d+)sec)?$/);
  return minutes ? Number(minutes[1]) * 60 + Number(minutes[2] ?? 0) : value;
}

export function factsFrom(name: string, cost: number, profile: CardReferenceProfile): CardFacts {
  const tables = (form: "base" | "evolution" | "hero") => {
    const found = profile.forms[form];
    if (!found) return undefined;
    const result: Record<string, FactTable> = {};
    for (const section of found.sections) {
      const table: FactTable = {};
      for (const [label, text] of Object.entries({ ...section.facts, ...section.levels[FACTS_LEVEL] })) table[label] = readValue(text);
      if (Object.keys(table).length) result[section.name === "Card stats" ? "" : section.name] = table;
    }
    return Object.keys(result).length ? result : undefined;
  };
  return {
    name, cost, type: (profile.type ?? "Troop") as CardFacts["type"], base: tables("base") ?? {},
    ...(tables("evolution") ? { evolution: tables("evolution") } : {}),
    ...(tables("hero") ? { hero: tables("hero") } : {}),
    ...(profile.forms.evolution?.cycles ? { cycles: profile.forms.evolution.cycles } : {}),
  };
}
