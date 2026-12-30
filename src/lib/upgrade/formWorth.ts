import { CARD_FACTS } from "../battle/cardFacts";
import type { Form } from "../battle/cards";
import { FORM_MATCHES } from "./formMatches";
import { HERO_VOTES, TIER_LISTS, TIERS, WIN_TABLES, type FormKind, type FormSource, type Tier } from "./formSources";

/*
 * One number for how strong an Evolution or a Hero is, from everything we know:
 *   our own matches, with the players' skill, card levels and the other cards taken out;
 *   win rates of two trackers; tier lists of December 2026; and what players on Reddit recommend.
 * Each source is put on the same scale first: matches won of 100, above or below the average form.
 */

export type Opinion = { source: FormSource; /** Above or below average, on the common scale. */ points: number; text: string };
export type FormPower = {
  id: number; kind: FormKind;
  /** Matches of 100 won above or below the average form. */
  points: number;
  /** Matches of 100 won more than with the plain card in the same deck. */
  lift: number;
  tier: Tier; rank: number; of: number;
  opinions: Opinion[];
};
export const formKey = (id: number, form: Form) => id + (form === "hero" ? "h" : "e");
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const signed = (value: number) => (value >= 0 ? "+" : "−") + Math.abs(value).toFixed(1);

/** How much each kind of source counts. */
export const WEIGHTS = { own: 0.3, wins: 0.4, lists: 0.2, votes: 0.1 };
/** A tier is worth about as much as the win rates of its cards differ. */
const TIER_POINTS: Record<Tier, number> = { S: 2, A: 1, B: 0, C: -1, D: -2 };

function build(): Map<string, FormPower> {
  const out = new Map<string, FormPower>(), idOf = new Map(Object.entries(CARD_FACTS).map(([id, card]) => [card.name, Number(id)]));
  for (const kind of ["evolution", "hero"] as const) {
    const tables = WIN_TABLES.filter((table) => table.kind === kind), lists = TIER_LISTS.filter((list) => list.kind === kind);
    const usual = new Map(tables.map((table) => [table.id, average([...table.rates.values()].map((rate) => rate.win))]));
    const names = new Set([...tables.flatMap((table) => [...table.rates.keys()]), ...lists.flatMap((list) => [...list.tiers.keys()])]);
    const entries = [...names].flatMap((name) => {
      const id = idOf.get(name);
      if (!id) return [];
      const opinions: Opinion[] = [], parts: [number, number][] = [], own = FORM_MATCHES.forms[formKey(id, kind)];
      if (own) {
        const points = Math.max(-5, Math.min(5, own.points));
        // A form seen in few matches says less.
        parts.push([points, WEIGHTS.own * Math.min(1, own.games / 1500)]);
        opinions.push({ source: FORM_MATCHES.source, points, text: `${signed(own.points)} wins of 100, ${own.games.toLocaleString("en-US")} decks` });
      }
      const rated = tables.flatMap((table) => { const rate = table.rates.get(name); return rate ? [{ table, rate, points: rate.win - usual.get(table.id)! }] : []; });
      for (const { table, rate, points } of rated) {
        parts.push([points, WEIGHTS.wins / tables.length]);
        opinions.push({ source: table, points, text: `${rate.win.toFixed(1)}% wins` + (rate.use ? `, in ${rate.use}% of decks` : "") });
      }
      const placed = lists.flatMap((list) => { const tier = list.tiers.get(name); return tier ? [{ list, tier }] : []; });
      for (const { list, tier } of placed) {
        parts.push([TIER_POINTS[tier], WEIGHTS.lists / lists.length]);
        opinions.push({ source: list, points: TIER_POINTS[tier], text: tier + " tier" });
      }
      const votes = kind === "hero" ? HERO_VOTES.votes.get(name) : undefined;
      if (votes !== undefined) {
        const points = (10 * votes) / HERO_VOTES.voters - 1;
        parts.push([points, WEIGHTS.votes]);
        opinions.push({ source: HERO_VOTES, points, text: `${votes} of ${HERO_VOTES.voters} players would take it first` });
      }
      const weight = parts.reduce((sum, [, share]) => sum + share, 0);
      return [{ id, kind, opinions, own, points: parts.reduce((sum, [points, share]) => sum + points * share, 0) / weight }];
    }).sort((a, b) => b.points - a.points);
    entries.forEach(({ own, ...entry }, i) => {
      // What the form itself adds: measured in our matches, corrected by what everybody else sees. The
      // average Hero added nothing we could measure, so a Hero starts from zero and not below it.
      const usual = FORM_MATCHES.usual[kind], lift = Math.max(0, usual) + 0.5 * (own ? own.lift - usual : 0) + 0.5 * entry.points;
      const tier: Tier = entry.points >= 1.2 ? "S" : entry.points >= 0.4 ? "A" : entry.points >= -0.5 ? "B" : entry.points >= -1.5 ? "C" : TIERS[4];
      out.set(formKey(entry.id, kind), { ...entry, lift, tier, rank: i + 1, of: entries.length });
    });
  }
  return out;
}
export const FORM_POWER = build();
