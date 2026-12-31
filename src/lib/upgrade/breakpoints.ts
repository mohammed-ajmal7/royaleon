import { playFor, type Form, type Play } from "../battle/cards";
import type { Rival } from "../battle/forge";
import type { FighterCard } from "../battle/match";

/*
 * One more level often changes nothing, and sometimes a whole fight: a spell that suddenly kills,
 * a troop that lives through one more hit. These are the fights that change, counted over the
 * opponents of this player at the levels those opponents had.
 */

export type Breakpoint = {
  /** What the higher level does. */
  text: string;
  /** Opponents out of `of` for whom it is true. */
  seen: number; of: number;
  /** The card of the opponent it is about. */
  against: { id: number; form: Form; level: number };
};

type Body = { hp: number; shield: number; dmg: number; air: boolean; building: boolean; hitsAir: boolean; buildingsOnly: boolean; range: number };
const bodyOf = (play: Play): Body | null => {
  const unit = (play.units[0] ?? play.spell?.units[0])?.unit;
  return unit && unit.hp > 0 ? { hp: unit.hp, shield: unit.shield, dmg: unit.dmg, air: unit.air, building: unit.building, hitsAir: unit.hitsAir, buildingsOnly: unit.buildingsOnly, range: unit.range } : null;
};
/** Damage of a spell that lands once, or null for everything else. */
const strikeOf = (play: Play) => (play.spell && play.spell.dmg > 0 && play.spell.over <= 1 ? { dmg: play.spell.dmg, groundOnly: play.spell.groundOnly } : null);
const hits = (damage: number, body: Body) => (damage <= 0 ? Infinity : (body.shield > 0 ? Math.ceil(body.shield / damage) : 0) + Math.ceil(body.hp / damage));
/** Longer fights are decided by much more than one hit. */
const SHORT = 4;
const times = (count: number) => (count === 1 ? "one hit" : count + " hits");
const label = (play: Play) => (play.form === "evolution" ? "Evolved " : play.form === "hero" ? "Hero " : "") + play.name;

/** "a Fireball", "Archers", "a level 12 Witch", "a Witch at level 11–13". */
const targetOf = (name: string, levels: number[]) => {
  const from = Math.min(...levels), to = Math.max(...levels), many = /[^s]s$/.test(name);
  if (from === to) return `${many ? "" : "a "}level ${from} ${name}`;
  return `${many ? "" : /^[AEIOU]/.test(name) ? "an " : "a "}${name} at level ${from}–${to}`;
};

/** What changes when `card` goes one level up, the most common change first. */
export function breakpointsOf(card: FighterCard, rivals: readonly Rival[], most = 3): Breakpoint[] {
  const now = playFor(card.id, card.level, card.form), next = playFor(card.id, card.level + 1, card.form);
  if (!now || !next) return [];
  const spellNow = strikeOf(now), spellNext = strikeOf(next), bodyNow = bodyOf(now), bodyNext = bodyOf(next);
  // Decks that were really met say more than typical ones; those only stand in when there are few.
  const met = rivals.filter((rival) => rival.met), field = met.length >= 8 ? met : rivals;
  const found = new Map<string, { foe: FighterCard; name: string; levels: number[]; weight: number; text: (target: string) => string }>();
  const add = (weight: number, foe: FighterCard, name: string, kind: string, text: (target: string) => string) => {
    const key = kind + foe.id + foe.form, entry = found.get(key);
    if (entry) entry.levels.push(foe.level);
    else found.set(key, { foe, name, levels: [foe.level], weight, text });
  };
  for (const { fighter } of field) for (const foe of fighter.cards) {
    const play = playFor(foe.id, foe.level, foe.form);
    if (!play) continue;
    const body = bodyOf(play), strike = strikeOf(play), name = label(play);
    if (spellNow && spellNext && body && !body.shield && !body.building && !(body.air && spellNow.groundOnly) && spellNow.dmg < body.hp && spellNext.dmg >= body.hp)
      add(4, foe, name, "kill", (target) => `Kills ${target} in one cast`);
    if (!bodyNow || !bodyNext) continue;
    if (strike && !bodyNow.building && !bodyNow.shield && !(bodyNow.air && strike.groundOnly) && strike.dmg >= bodyNow.hp && strike.dmg < bodyNext.hp)
      add(4, foe, name, "live", (target) => `Survives ${target}`);
    if (!body) continue;
    if ((!body.air || bodyNow.hitsAir) && !bodyNow.buildingsOnly && bodyNow.dmg > 0) {
      const before = hits(bodyNow.dmg, body), after = hits(bodyNext.dmg, body);
      if (after < before && after <= SHORT) add(before === 2 ? 3 : 1.5, foe, name, `hit${before}.${after}.`, (target) => `Needs ${times(after)} instead of ${before} for ${target}`);
    }
    if ((!bodyNow.air || body.hitsAir) && !body.buildingsOnly && body.dmg > 0 && !bodyNow.building) {
      const before = hits(body.dmg, bodyNow), after = hits(body.dmg, bodyNext);
      if (after > before && before <= SHORT) add(before === 1 ? 3 : 1.5, foe, name, `stand${before}.${after}.`, (target) => `Takes ${after} hits instead of ${before} from ${target}`);
    }
  }
  return [...found.values()].sort((a, b) => b.levels.length * b.weight - a.levels.length * a.weight).slice(0, most).map(({ foe, name, levels, text }) => ({
    text: text(targetOf(name, levels)), seen: levels.length, of: field.length, against: { id: foe.id, form: foe.form, level: Math.round(levels.reduce((sum, level) => sum + level, 0) / levels.length) },
  }));
}
