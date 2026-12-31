import { playFor, towerFor, type Form, type Play } from "./cards";
import { describe, type Rival } from "./forge";
import { answerTo, threatOf, type Fighter, type FighterCard } from "./match";
import type { ForgeDeck } from "./search";

/** Turns the numbers of the test matches into things a player can use. */

const playOf = (card: FighterCard): Play | null => playFor(card.id, card.level, card.form);
type Face = { id: number; form: Form; level: number };
const called = (play: Play) => (play.form === "evolution" ? "Evolved " : play.form === "hero" ? "Hero " : "") + play.name;

/* ---------- When matches end ---------- */

export type Moment = { id: "regular" | "double" | "triple" | "tiebreak"; label: string; clock: string; count: number; share: number; won: number };
const MOMENTS = [
  { id: "regular", label: "Regular time", clock: "0:00 to 3:00" },
  { id: "double", label: "Sudden death, 2× elixir", clock: "3:00 to 4:00" },
  { id: "triple", label: "Sudden death, 3× elixir", clock: "4:00 to 5:00" },
  { id: "tiebreak", label: "Tiebreaker", clock: "after 5:00" },
] as const;
/** `count`: test matches that end in this part. `share`: how many of 100 test matches end in this part. `won`: how many of 100 of those are wins. */
export const momentsOf = ({ tally }: Pick<ForgeDeck, "tally">): Moment[] => MOMENTS.map((moment, i) => {
  const all = tally.wins[i] + tally.losses[i];
  return { ...moment, count: all, share: (100 * all) / Math.max(1, tally.games), won: all ? (100 * tally.wins[i]) / all : 0 };
});

/* ---------- What the opponents bring, and what stops it ---------- */

export type Threat = {
  card: Face; name: string; air: boolean;
  /** How many of 100 opponents play it. */
  seen: number;
  /** Share of a tower it takes alone, 1 being the whole tower. */
  danger: number;
  /** Cards that stop it best, with the share of its damage they prevent, from 0 to 1. */
  answers: { card: Face; name: string; stops: number; cost: number }[];
  cost: number;
};
export function threatsTo(fighter: Fighter, rivals: readonly Rival[], most = 8): Threat[] {
  const tower = towerFor(fighter.tower.id, fighter.tower.level), all = rivals.reduce((sum, rival) => sum + rival.weight, 0);
  const seen = new Map<string, { cards: FighterCard[]; weight: number }>();
  for (const rival of rivals) for (const card of rival.fighter.cards) {
    const key = card.id + card.form, entry = seen.get(key);
    if (entry) { entry.cards.push(card); entry.weight += rival.weight; } else seen.set(key, { cards: [card], weight: rival.weight });
  }
  const own = fighter.cards.flatMap((card) => { const play = playOf(card); return play ? [{ card, play }] : []; });
  return [...seen.values()].flatMap(({ cards, weight }): (Threat & { order: number })[] => {
    // Judged at the level most opponents have it.
    const levels = cards.map((card) => card.level).sort((a, b) => a - b), card = { ...cards[0], level: levels[levels.length >> 1] }, play = playOf(card);
    const danger = play ? threatOf(play, tower) : 0;
    if (!play || danger < 0.2) return [];
    const answers = own.map(({ card: mine, play: answer }) => ({ card: mine, name: answer.name, cost: answer.cost, stops: answerTo(answer, play, tower) }))
      .filter((answer) => answer.stops >= 0.15).sort((a, b) => b.stops - a.stops || a.cost - b.cost).slice(0, 3);
    return [{ card, name: called(play), air: Boolean(play.units[0]?.unit.air), seen: (100 * weight) / all, danger, answers, cost: play.cost, order: (weight / all) * Math.min(1.4, danger) }];
  }).sort((a, b) => b.order - a.order).slice(0, most);
}

/* ---------- The cards themselves ---------- */

export type CardWork = {
  card: Face; name: string; cost: number; kind: Play["kind"];
  hp: number; damage: number; hitEvery: number; hitsPerSecond: number; dps: number; count: number;
  targets: "Air & ground" | "Ground" | "Buildings" | "—"; splash: boolean; towerDamage: number;
  /** Per test match. */
  work: number; harm: number;
};
export function workOf({ fighter, tally }: Pick<ForgeDeck, "fighter" | "tally">): CardWork[] {
  return fighter.cards.flatMap((card, i) => {
    const play = playOf(card);
    if (!play) return [];
    const { spell } = play;
    // A barrel is a spell that brings troops: the troops are what counts.
    const groups = play.units.length ? play.units : spell && !spell.dmg ? spell.units : [], unit = groups[0]?.unit;
    const count = groups.reduce((sum, item) => sum + item.count, 0), damage = unit ? unit.dmg : spell?.dmg ?? 0, hitEvery = unit && unit.dmg > 0 ? unit.hit : 0;
    return [{
      card, name: play.name, cost: play.cost, kind: play.kind, count: Math.round(count),
      hp: unit ? Math.round(unit.hp + unit.shield) : 0, damage: Math.round(damage), hitEvery, hitsPerSecond: hitEvery ? 1 / hitEvery : 0,
      dps: hitEvery ? Math.round((damage * Math.max(1, count)) / hitEvery) : 0,
      targets: unit ? (unit.buildingsOnly ? "Buildings" : unit.hitsAir ? "Air & ground" : unit.dmg > 0 ? "Ground" : "—") : spell ? (spell.groundOnly ? "Ground" : "Air & ground") : "—",
      splash: Boolean(unit ? unit.splash : spell?.dmg && spell.radius), towerDamage: Math.round(spell && !unit ? spell.towerDmg : 0),
      work: tally.work[i], harm: tally.harm[i],
    } satisfies CardWork];
  });
}

/* ---------- Levels that decide a hit ---------- */

export type LevelCheck = { spell: Face; spellName: string; target: Face; targetName: string; kills: boolean; left: number; /** A level more would kill it. */ almost: boolean };
/** Which common troops this deck's spells kill in one cast, at the levels met. */
export function levelChecks(fighter: Fighter, rivals: readonly Rival[], most = 8): LevelCheck[] {
  const common = new Map<number, { cards: FighterCard[]; weight: number }>();
  for (const rival of rivals) for (const card of rival.fighter.cards) {
    const entry = common.get(card.id);
    if (entry) { entry.cards.push(card); entry.weight += rival.weight; } else common.set(card.id, { cards: [card], weight: rival.weight });
  }
  const checks: (LevelCheck & { order: number })[] = [];
  for (const card of fighter.cards) {
    const play = playOf(card), spell = play?.spell;
    if (!play || !spell || !spell.dmg) continue;
    const better = playFor(card.id, card.level + 1, card.form)?.spell?.dmg ?? spell.dmg;
    for (const { cards, weight } of common.values()) {
      const levels = cards.map((item) => item.level).sort((a, b) => a - b), target = { ...cards[0], form: "base" as const, level: levels[levels.length >> 1] };
      const foe = playOf(target), unit = foe?.units[0]?.unit;
      if (!foe || !unit || unit.building || (unit.air && spell.groundOnly) || unit.shield) continue;
      const ratio = spell.dmg / unit.hp;
      // Only close calls teach something: nobody wonders whether Zap kills a Golem.
      if (ratio < 0.8 || ratio > 1.6) continue;
      checks.push({ spell: card, spellName: play.name, target, targetName: foe.name, kills: ratio >= 1, left: Math.max(0, Math.ceil(unit.hp - spell.dmg)), almost: ratio < 1 && better >= unit.hp, order: weight * (1 - Math.abs(1 - ratio)) });
    }
  }
  return checks.sort((a, b) => b.order - a.order).slice(0, most);
}

/* ---------- How to play it ---------- */

export type Plan = { title: string; clock: string; text: string }[];
const list = (names: string[]) => names.length < 2 ? names[0] ?? "" : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
export function planFor(deck: Pick<ForgeDeck, "fighter" | "tally">, threats: readonly Threat[]): Plan {
  const work = workOf(deck), byTower = [...work].sort((a, b) => b.work - a.work), byHarm = [...work].sort((a, b) => b.harm - a.harm);
  const main = byTower[0], second = byTower[1], guard = byHarm.find((card) => card.name !== main.name && card.kind !== "spell") ?? byHarm[0];
  const plays = deck.fighter.cards.flatMap((card) => playOf(card) ?? []), costs = plays.map((play) => play.cost).sort((a, b) => a - b);
  const cycle = costs.slice(0, 4).reduce((sum, cost) => sum + cost, 0), seconds = (pace: number) => Math.round((cycle * 2.8) / pace);
  const cheap = work.filter((card) => card.cost <= 3 && card.kind !== "spell").sort((a, b) => a.cost - b.cost).slice(0, 2).map((card) => card.name);
  const spells = plays.filter((play) => describe(play).spell && play.spell!.towerDmg > 0).sort((a, b) => b.spell!.towerDmg - a.spell!.towerDmg);
  const keep = threats.filter((threat) => threat.answers.length && threat.answers[0].stops - (threat.answers[1]?.stops ?? 0) > 0.2).slice(0, 2);
  const kept = [...new Set(keep.map((threat) => threat.answers[0].name))].map((name) => `Keep ${name} for their ${list(keep.filter((threat) => threat.answers[0].name === name).map((threat) => threat.name))}`);
  return [
    { title: "Single elixir", clock: "first 2 minutes", text: `${cheap.length ? `Open with ${list(cheap)}, never with ${main.name}. ` : ""}Defend with ${guard.name} and let what survives walk on. You are back at the same card after about ${seconds(1)} seconds.` },
    { title: "Double elixir", clock: "2:00 to 3:00", text: `Now send ${main.name}${second && second.work > main.work * 0.35 ? ` together with ${second.name}` : ""}: ${main.name} does the most tower damage in this deck. The same card returns every ${seconds(2)} seconds.` },
    { title: "Sudden death", clock: "3:00 to 5:00", text: `The next tower wins. First 2×, then 3× elixir for the last minute, when ${main.name} can come back every ${seconds(3)} seconds.${spells[0] ? ` ${spells[0].name} takes ${Math.round(spells[0].spell!.towerDmg)} from a tower, enough to finish one that is nearly down.` : ""}` },
    ...(keep.length ? [{ title: "Do not spend early", clock: "whole match", text: `${kept.join(". ")}. No other card here stops ${keep.length > 1 ? "them" : "it"} as well.` }] : []),
  ];
}
