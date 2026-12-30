import { CARD_FACTS } from "./cardFacts";
import { playFor, type Play, type TowerSpec } from "./cards";
import { answerTo, threatOf, type FighterCard } from "./match";

/*
 * The jobs a complete deck has cards for. A card gets a job by doing it in a test fight at its own
 * level, not by being on a list: a Musketeer that is three levels behind no longer stops a Balloon.
 */
type Kind = Play["kind"];
type JobRule = {
  id: "win" | "front" | "tank" | "rush" | "swarm" | "air" | "flock" | "light" | "heavy";
  label: string;
  /** What is missing when no card does it, to complete "No card …". */
  missing: string;
  /** From here on the job counts as done. Scores run from 0 to 1. */
  enough: number;
  /** The card it is tested against, and which kinds of cards may do the job. */
  foe?: string; by?: readonly Kind[];
  score?: (play: Play, tower: TowerSpec) => number;
};
const UNITS: readonly Kind[] = ["troop", "building"], ALL: readonly Kind[] = ["troop", "building", "spell"];
const KNIGHT = 26000000;
/** Walks to buildings but cannot win a tower. */
export const NO_ATTACKER = new Set(["Ice Golem", "Suspicious Bush"]);
export const attacks = (play: Play) => {
  const unit = play.units[0]?.unit;
  return !NO_ATTACKER.has(play.name) && (Boolean(unit?.buildingsOnly) || play.siege || (play.anywhere && Boolean(unit || play.spell?.units.length)));
};

const RULES: readonly JobRule[] = [
  { id: "win", label: "Win condition", missing: "goes for towers", enough: 0.1, score: (play, tower) => (attacks(play) ? Math.max(0.1, Math.min(1, threatOf(play, tower))) : 0) },
  { id: "front", label: "Mini tank", missing: "can stand in front for little elixir", enough: 0.6, score: (play) => {
    const unit = play.units[0]?.unit, knight = playFor(KNIGHT, play.level)!.units[0].unit.hp;
    return play.kind === "troop" && play.cost <= 4 && unit && !unit.air && !unit.once ? Math.min(1, (unit.hp + unit.shield) / knight) : 0;
  } },
  { id: "tank", label: "Stops tanks", missing: "stops a Giant", enough: 0.6, foe: "Giant", by: UNITS },
  { id: "rush", label: "Stops bridge rushes", missing: "stops a Hog Rider", enough: 0.6, foe: "Hog Rider", by: UNITS },
  { id: "swarm", label: "Clears ground swarms", missing: "clears a Skeleton Army", enough: 0.8, foe: "Skeleton Army", by: ALL },
  { id: "air", label: "Stops air attackers", missing: "stops a Balloon", enough: 0.6, foe: "Balloon", by: UNITS },
  { id: "flock", label: "Clears air swarms", missing: "clears a Minion Horde", enough: 0.75, foe: "Minion Horde", by: ALL },
  { id: "light", label: "Small spell", missing: "is a spell for 3 elixir or less", enough: 1, score: (play) => (play.spell && !play.anywhere && play.cost <= 3 && (play.spell.dmg > 0 || play.spell.stun > 0) ? 1 : 0) },
  { id: "heavy", label: "Heavy spell", missing: "is a heavy spell", enough: 1, score: (play) => (play.spell && play.spell.dmg > 0 && (play.cost >= 4 || play.spell.buildings > 1) ? 1 : 0) },
];
export type JobId = JobRule["id"];
export const JOBS: readonly Pick<JobRule, "id" | "label" | "missing" | "enough">[] = RULES;
const FOES = new Map(RULES.flatMap((rule) => (rule.foe ? [[rule.foe, Number(Object.keys(CARD_FACTS).find((id) => CARD_FACTS[Number(id)].name === rule.foe))] as const] : [])));

/** How well a card does each job, from 0 to 1, in the order of JOBS. `level` is the level opponents have. */
export function jobScores(play: Play, level: number, tower: TowerSpec): number[] {
  return RULES.map((rule) => {
    if (rule.score) return rule.score(play, tower);
    const foe = playFor(FOES.get(rule.foe!)!, Math.max(1, Math.min(16, Math.round(level))));
    return foe && rule.by!.includes(play.kind) ? answerTo(play, foe, tower) : 0;
  });
}
/** Bit i is set when a card does job i well enough. */
export const jobBits = (scores: readonly number[]) => scores.reduce((bits, score, i) => (score >= RULES[i].enough ? bits | (1 << i) : bits), 0);
export const ALL_JOBS = (1 << RULES.length) - 1;

export type Cover = { id: JobId; label: string; missing: string; met: boolean; score: number; cards: { card: FighterCard; name: string; score: number }[] };
/** Which cards of a deck do each job, best first. */
export function coverOf(cards: readonly FighterCard[], level: number, tower: TowerSpec): Cover[] {
  const each = cards.flatMap((card) => {
    const play = playFor(card.id, card.level, card.form);
    return play ? [{ card, name: play.name, scores: jobScores(play, level, tower) }] : [];
  });
  return RULES.map((rule, i) => {
    const able = each.map(({ card, name, scores }) => ({ card, name, score: scores[i] })).filter((entry) => entry.score >= rule.enough).sort((a, b) => b.score - a.score);
    return { id: rule.id, label: rule.label, missing: rule.missing, met: able.length > 0, score: Math.max(0, ...each.map((entry) => entry.scores[i])), cards: able };
  });
}
