import { PARTNER_IDS, PARTNER_ROWS, TEAMWORK_STEPS } from "./partnerTable";

/*
 * Which cards belong together, as real players see it. Two cards are partners when they share decks
 * more often than chance would put them there. This is a fact about decks, not a promise to win:
 * among players who changed decks, more teamwork alone did not win more matches.
 */
const at = new Map(PARTNER_IDS.map((id, i) => [id, i]));
const size = PARTNER_IDS.length, table = new Float32Array(size * size);
PARTNER_ROWS.forEach((row, i) => { for (let j = 0; j < i; j++) table[i * size + j] = table[j * size + i] = (row.charCodeAt(j) - 80) / 8; });

/** Logarithm of how many times as often as chance two cards share a deck; 0 for cards too new to tell. */
const pull = (a: number, b: number) => { const i = at.get(a), j = at.get(b); return i === undefined || j === undefined ? 0 : table[i * size + j]; };

/** Average pull between all cards of a deck. */
export function teamOf(deck: readonly { id: number }[]): number {
  let sum = 0;
  for (let i = 1; i < deck.length; i++) {
    const row = at.get(deck[i].id);
    if (row === undefined) continue;
    for (let k = 0; k < i; k++) { const other = at.get(deck[k].id); if (other !== undefined) sum += table[row * size + other]; }
  }
  return (2 * sum) / Math.max(1, deck.length * (deck.length - 1));
}
/** The teamwork that more than `sync` of 100 real decks stay below. */
export const teamAt = (sync: number) => TEAMWORK_STEPS[Math.max(0, Math.min(TEAMWORK_STEPS.length - 1, Math.round((sync / 100) * (TEAMWORK_STEPS.length - 1))))];
/** What one more card adds to the teamwork of a full deck. */
export const teamGain = (deck: readonly { id: number }[], id: number) => deck.reduce((sum, card) => sum + pull(card.id, id), 0) / 28;
/** Teamwork compared with real decks: 80 means more than 80 of 100 of them have. */
export function syncOf(deck: readonly { id: number }[]): number {
  const team = teamOf(deck), last = TEAMWORK_STEPS.length - 1;
  if (team >= TEAMWORK_STEPS[last]) return 100;
  const next = TEAMWORK_STEPS.findIndex((step) => team < step);
  if (next <= 0) return 0;
  const from = TEAMWORK_STEPS[next - 1];
  return (100 * (next - 1 + (team - from) / (TEAMWORK_STEPS[next] - from))) / last;
}

export type Pair = { a: number; b: number; /** How many times as often as chance they share a deck. */ times: number };
/** From here on two cards count as partners. */
export const PARTNERS_AT = 1.5;
/** All pairs of a deck, closest first. */
export const pairsOf = (deck: readonly { id: number }[]): Pair[] =>
  deck.flatMap((card, i) => deck.slice(0, i).map((other) => ({ a: other.id, b: card.id, times: Math.exp(pull(other.id, card.id)) }))).sort((x, y) => y.times - x.times);
/** The partners one card has in its deck, closest first. */
export const partnersIn = (deck: readonly { id: number }[], id: number) =>
  deck.filter((card) => card.id !== id).map((card) => ({ id: card.id, times: Math.exp(pull(card.id, id)) })).filter((card) => card.times >= PARTNERS_AT).sort((a, b) => b.times - a.times);
