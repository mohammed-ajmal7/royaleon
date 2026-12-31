"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { levelOf, PRINCESS_TOWER, rivalsFrom, type Rival } from "../battle/forge";
import { playFor } from "../battle/cards";
import type { Fighter } from "../battle/match";
import { equipOne, formAt } from "../battle/rules";
import { useForge } from "../battle/useForge";
import type { Battle, Card } from "../model";
import { formKey } from "./formWorth";
import type { FormKind } from "./formSources";
import { hasForm, isChampion, liftOf } from "./forms";
import { testedWorth } from "./levelWorth";
import { rememberTrials, type Trials } from "./tested";

/*
 * Plays the deck in use against the opponents this player really meets, once as it is and once for
 * every single upgrade: one card a level higher, one more Evolution or Hero, a better tower.
 */

type Change = { fighter: Fighter; level?: number; form?: string; tower?: true };

const kept = new Map<string, Trials>();
/** How much the leads of different cards really differ, in towers. */
const SPREAD = 0.07;

export function useUpgradeTrials({ deck, battles, trophies, towers, cap, playerTag }: { deck: Card[]; battles: Battle[]; trophies: number | null; towers: Card[]; cap: number; playerTag: string }) {
  const cards = useMemo(() => deck.filter((card) => !card.tower && card.owned && card.level !== null && playFor(card.id, card.level)), [deck]);
  const tower = useMemo(() => {
    const own = towers.filter((card) => card.owned && card.level !== null).sort((a, b) => b.level! - a.level!)[0];
    return own ? { id: own.id, level: own.level! } : { id: PRINCESS_TOWER, level: Math.max(1, Math.round(levelOf(cards.map((card) => ({ level: card.level! }))))) };
  }, [towers, cards]);
  const place = playerTag + "|" + cards.map((card) => card.id + "." + card.level + card.active + card.evo + card.hero).join() + "|" + tower.id + "." + tower.level + "|" + (battles[0]?.id ?? "");
  const [found, setFound] = useState<{ place: string; trials: Trials } | null>(null);
  const { start, cancel, progress, busy, error } = useForge<"trials">();
  const [stopped, setStopped] = useState("");
  const trials = found?.place === place ? found.trials : kept.get(place) ?? null;
  const field = useMemo<{ rivals: Rival[]; met: number; level: number }>(() => rivalsFrom(battles, trophies, levelOf(cards.map((card) => ({ level: card.level! })))), [battles, trophies, cards]);

  const run = useCallback(async () => {
    if (cards.length !== 8) return;
    setStopped("");
    const base: Fighter = { cards: cards.map((card) => ({ id: card.id, level: card.level!, form: formAt(card, deck.indexOf(card)) })), tower };
    const forms = base.cards.map((card) => card.form), slots = cards.map((card) => ({ id: card.id, champion: isChampion(card) }));
    const changes: Change[] = [];
    for (const card of cards) if (card.level! < cap) changes.push({ level: card.id, fighter: { ...base, cards: base.cards.map((item) => (item.id === card.id ? { ...item, level: item.level + 1 } : item)) } });
    for (const card of cards) for (const kind of ["evolution", "hero"] as FormKind[]) {
      if (!hasForm(card, kind) || (kind === "evolution" ? card.evo : card.hero) || !playFor(card.id, card.level!, kind)) continue;
      const next = equipOne(slots, forms, cards.indexOf(card), kind, liftOf);
      if (next) changes.push({ form: formKey(card.id, kind), fighter: { ...base, cards: base.cards.map((item, i) => ({ ...item, form: next.forms[i] })) } });
    }
    if (tower.level < cap) changes.push({ tower: true, fighter: { ...base, tower: { ...tower, level: tower.level + 1 } } });
    const result = await start({ kind: "trials", request: { rivals: field.rivals, seed: 1, effort: 1 }, fighter: base, changes: changes.map((change) => change.fighter) });
    if (!result) return;
    const next: Trials = { chance: 100 * result.chance, matches: result.matches, met: field.met, rivalLevel: field.level, levels: new Map(), forms: new Map(), tower: null };
    // One card's lead is partly luck of the dice, so it is pulled a little towards the usual lead.
    const tested = result.gains.filter((_, i) => changes[i].level), usual = tested.reduce((sum, gain) => sum + gain.lead, 0) / Math.max(1, tested.length);
    changes.forEach((change, i) => {
      const { chance, lead, doubt } = result.gains[i], trust = SPREAD ** 2 / (SPREAD ** 2 + doubt ** 2);
      if (change.level) {
        const at = cards.findIndex((card) => card.id === change.level);
        next.levels.set(change.level, testedWorth(cards[at], forms[at] !== "base", usual + trust * (lead - usual)));
      } else if (change.form) next.forms.set(change.form, 100 * chance);
      else next.tower = 100 * chance;
    });
    kept.set(place, next);
    rememberTrials(playerTag, deck, next);
    setFound({ place, trials: next });
  }, [cards, deck, tower, cap, field, start, place, playerTag]);

  /* Starts by itself once a deck stands still for a moment, and only once for each deck. */
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    if (kept.has(place) || stopped === place || cards.length !== 8) return;
    const timer = window.setTimeout(() => void latest.current(), 500);
    return () => { window.clearTimeout(timer); cancel(); };
  }, [place, stopped, cards.length, cancel]);

  const stop = useCallback(() => { setStopped(place); cancel(); }, [place, cancel]);
  return { trials, field, progress, busy, error, stop, start: run, possible: cards.length === 8 };
}
