import type { Form } from "../battle/cards";
import { equipOne, formAt } from "../battle/rules";
import type { Battle, Card } from "../model";
import { FORM_MATCHES } from "./formMatches";
import { FORM_POWER, formKey, type FormPower } from "./formWorth";
import type { FormKind } from "./formSources";
import { playShares } from "./levels";

/*
 * Which Evolution to spend shards on, and which Hero to spend coins on.
 *
 * `power` says how strong a form is for anybody. What it is worth to one player depends on two more
 * things: whether they play the card, and whether their deck still has a slot for it. A deck holds
 * two Evolutions and two Heroes or Champions, three special cards in all, so a third Evolution only
 * helps by the difference to the one it replaces.
 */

export const FORM_COST: Record<FormKind, number> = { evolution: 6, hero: 200 };

export type FormPick = {
  card: Card; kind: FormKind;
  status: "open" | "unlocked" | "no-card";
  power: FormPower | null;
  inDeck: boolean; share: number;
  /** Matches won more, of 100 with the deck in use, when it is unlocked. Zero when the deck cannot use it. */
  value: number;
  /** What the order for this player goes by. Also compares cards the deck does not hold. */
  score: number;
  /** For cards of the deck in use: a slot is free, it replaces a weaker form, or it cannot help. */
  slot: "free" | "replaces" | "full" | null;
  replaces: { card: Card; form: FormKind } | null;
  /** When the slots are full with something as good: the cards in them. */
  holders: string[];
  /** Shards or coins this card already has, and how many it needs. */
  have: number; need: number;
  /** Levels this card is behind the deck in use. */
  behind: number;
};

export const isChampion = (card: Card) => card.rarity.toLowerCase() === "champion";
/** Matches of 100 won more with this form than with the plain card. */
export const liftOf = (id: number, form: Form) => (form === "base" ? 0 : FORM_POWER.get(formKey(id, form))?.lift ?? 0);

export type FormInput = {
  kind: FormKind;
  cards: readonly Card[]; catalog?: readonly Card[]; deck: readonly Card[];
  battles?: readonly Battle[]; playerTag?: string;
  /** Shards or coins a card already has. */
  progress?: ReadonlyMap<number, number>;
  /** Shards or coins that can go to any card. */
  wild?: number;
  /** Matches won more of 100, from test matches with the deck in use, by form key. */
  tested?: ReadonlyMap<string, number>;
  /** "you" puts what helps this player first, "all" the strongest form for anybody. */
  order?: "you" | "all";
};

/** Whether a card has this form in the game. */
export const hasForm = (card: Card, kind: FormKind) => kind === "evolution"
  ? card.hasEvolution === true || card.evo === true || Boolean(card.evolutionImage)
  : card.hasHero === true || card.hero === true || Boolean(card.heroImage);
const owns = (card: Card, kind: FormKind) => (kind === "evolution" ? card.evo === true : card.hero === true);

export function rankForms({ kind, cards, catalog = [], deck: used, battles = [], playerTag, progress = new Map(), wild = 0, tested, order = "you" }: FormInput): FormPick[] {
  const mine = new Map(cards.map((card) => [card.id, card])), deck = used.filter((card) => !card.tower).map((card): Card => ({ ...card, ...(mine.get(card.id) ?? {}), active: card.active }));
  const shares = playShares(deck, battles, playerTag);
  const forms = deck.map(formAt), slots = deck.map((card) => ({ id: card.id, champion: isChampion(card) }));
  const levels = deck.flatMap((card) => (card.level === null ? [] : [card.level])), usual = levels.length ? levels.reduce((sum, level) => sum + level, 0) / levels.length : null;
  // What the weakest form in the slots adds, when a new one would push it out.
  const usualLift = Math.max(0, FORM_MATCHES.usual[kind]), stranger = [...slots, { id: 0, champion: false }], probe = equipOne(stranger, [...forms, "base"], deck.length, kind, liftOf);
  const taken = probe && probe.lost >= 0 ? liftOf(deck[probe.lost].id, forms[probe.lost]) : 0;
  const holders = deck.filter((card, place) => forms[place] !== "base" || isChampion(card)).map((card) => card.name);
  // Shards and coins are rarer than levels, so how strong a form is counts more than how far its card is behind today.
  const later = (points: number, behind: number) => points + 0.5 * (usualLift - taken) - 0.5 * behind;
  const everything = [...cards, ...catalog.filter((card) => !mine.has(card.id))].filter((card) => !card.tower && hasForm(card, kind));
  const picks = everything.map((card): FormPick => {
    const power = FORM_POWER.get(formKey(card.id, kind)) ?? null, at = deck.findIndex((other) => other.id === card.id), share = Math.round(shares.get(card.id) ?? 0), need = FORM_COST[kind];
    const status = owns(card, kind) ? "unlocked" : card.owned ? "open" : "no-card", behind = usual !== null && card.level !== null ? Math.max(0, usual - card.level) : 0;
    let slot: FormPick["slot"] = null, replaces: FormPick["replaces"] = null, value = 0, score = -99;
    if (at >= 0 && status === "open") {
      const next = equipOne(slots, forms, at, kind, liftOf);
      if (next) {
        value = liftOf(card.id, kind) - liftOf(card.id, forms[at]) - (next.lost < 0 ? 0 : liftOf(deck[next.lost].id, forms[next.lost]));
        // Half from what everybody knows about this form, half from this deck against these opponents.
        const measured = tested?.get(formKey(card.id, kind));
        if (measured !== undefined) value = (value + measured) / 2;
      }
      // It may not fit the deck today. The card is still one this player has and plays, so another
      // order of the special slots is all it takes.
      score = Math.max(next ? value : -9, power ? later(power.points, behind) - 0.5 : -9);
      slot = !next || value <= 0.05 ? "full" : next.lost < 0 ? "free" : "replaces";
      if (next && slot === "replaces") replaces = { card: deck[next.lost], form: forms[next.lost] as FormKind };
    } else if (status !== "unlocked" && power) {
      // Not in the deck: the whole deck has to change for it.
      score = later(power.points, behind) - 1.5 - (status === "open" ? 0 : 3);
    }
    return { card, kind, status, power, inDeck: at >= 0, share, value: Math.max(0, value), score, slot, replaces, holders: slot === "full" ? holders : [], have: status === "unlocked" ? need : Math.min(need, (progress.get(card.id) ?? 0) + wild), need, behind };
  });
  const strength = (pick: FormPick) => pick.power?.points ?? -99;
  return picks.sort((a, b) => order === "all"
    ? strength(b) - strength(a) || a.card.name.localeCompare(b.card.name)
    : Number(a.status === "unlocked") - Number(b.status === "unlocked") || b.score - a.score || strength(b) - strength(a) || a.card.name.localeCompare(b.card.name));
}
