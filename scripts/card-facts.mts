/*
 * Reads every card's current stats again after a balance update and rewrites src/lib/battle/cardFacts.ts.
 *
 *   npm run card-facts            shows what changed and writes the file
 *   npm run card-facts -- --dry   shows what changed and writes nothing
 *
 * Needs CLASH_API_BASE and CLASH_API_TOKEN, the same as the app.
 */
import { writeFileSync } from "node:fs";
import { CARD_FACTS } from "../src/lib/battle/cardFacts";
import { applyPatches, PATCH_SOURCE } from "../src/lib/battle/patches";
import { factsFrom, type CardFacts } from "../src/lib/battle/readFacts";
import { parseCurrentReference, REFERENCE_BASE, referenceSlug } from "../src/lib/liveCardReference";

type ApiCard = { id: number; name: string; elixirCost?: number } & Parameters<typeof parseCurrentReference>[1];
const { CLASH_API_BASE, CLASH_API_TOKEN } = process.env;
if (!CLASH_API_BASE || !CLASH_API_TOKEN) throw new Error("Set CLASH_API_BASE and CLASH_API_TOKEN first.");
const response = await fetch(CLASH_API_BASE + "/cards", { headers: { Authorization: "Bearer " + CLASH_API_TOKEN } });
if (!response.ok) throw new Error("The card list answered " + response.status);
const list = await response.json() as { items: ApiCard[]; supportItems?: ApiCard[] };
const cards = [...list.items, ...(list.supportItems ?? [])], facts = new Map<number, CardFacts>(), failed: string[] = [];
let version = "", date = "", next = 0;

await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < cards.length) {
    const card = cards[next++], slug = referenceSlug(card.name);
    const page = slug ? await fetch(REFERENCE_BASE + slug + "/", { headers: { "User-Agent": "Mozilla/5.0" } }).catch(() => null) : null;
    const reference = page?.ok ? parseCurrentReference(await page.text(), card, REFERENCE_BASE + slug + "/") : null;
    if (!reference?.profile) { failed.push(card.name); continue; }
    facts.set(card.id, factsFrom(card.name, card.elixirCost ?? 0, reference.profile));
    if ((reference.version ?? "") > version) version = reference.version!;
    if ((reference.updatedAt ?? "") > date) date = reference.updatedAt!;
  }
}));

/* Balance changes the source does not have yet, see patches.ts. */
const patched = applyPatches(facts);
if (patched > date) date = patched;

/* A page that could not be read keeps its old numbers; a page that reads very differently is suspicious. */
const suspicious: string[] = [];
for (const [id, old] of Object.entries(CARD_FACTS)) {
  const now = facts.get(Number(id));
  if (!now) { facts.set(Number(id), old); continue; }
  for (const [table, before] of Object.entries(old.base)) for (const [label, value] of Object.entries(before)) {
    const after = now.base[table]?.[label];
    if (after === undefined) suspicious.push(`${old.name}: ${table} ${label} is gone`);
    else if (JSON.stringify(after) !== JSON.stringify(value)) {
      console.log(`${old.name}: ${table ? table + " " : ""}${label} ${JSON.stringify(value)} → ${JSON.stringify(after)}`);
      if (typeof after === "number" && typeof value === "number" && value && Math.abs(after / value - 1) > 0.6) suspicious.push(`${old.name}: ${label} ${value} → ${after}`);
    }
  }
}
for (const [id, card] of facts) if (!CARD_FACTS[id]) console.log(`New card: ${card.name}. Describe how it moves and fights in src/lib/battle/cards.ts.`);
if (failed.length) console.log("Could not read, kept as before:", failed.join(", "));
if (suspicious.length > 5 || failed.length > 12) {
  console.error("Too many surprises, so nothing was written:\n" + suspicious.join("\n"));
  process.exit(1);
}
if (process.argv.includes("--dry")) process.exit(0);
const rows = [...facts].sort((a, b) => a[0] - b[0]).map(([id, card]) => `  ${id}: ${JSON.stringify(card)},`).join("\n");
writeFileSync(new URL("../src/lib/battle/cardFacts.ts", import.meta.url), `import type { CardFacts } from "./readFacts";

/**
 * Card stats at level 11 for every card, Evolution, Hero and Tower Troop, read from
 * https://crtool.app/en/units/ (game data ${version}), with the official balance changes up to ${date} from
 * ${PATCH_SOURCE}
 * Other levels follow LEVEL_CURVE.
 * Written by scripts/card-facts.mts: run \`npm run card-facts\` after a balance update.
 */
export const FACTS_VERSION = ${JSON.stringify(version)};
export const FACTS_DATE = ${JSON.stringify(date)};
export const CARD_FACTS: Record<number, CardFacts> = {
${rows}
};
`);
console.log(`Wrote ${facts.size} cards, game data ${version} of ${date}.`);
