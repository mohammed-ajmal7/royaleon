import type { Battle } from "../model";
import { CARD_FACTS } from "./cardFacts";
import { playFor, towerFor, type Form, type Play } from "./cards";
import { ALL_JOBS, JOBS, attacks, jobBits, jobScores } from "./cover";
import { CARD_WORTH, FORM_WORTH, TYPICAL_DECKS, WIN_WEIGHTS } from "./learned";
import { playMatch, study, takeNotes, type Fighter, type FighterCard, type Notes } from "./match";
import { teamAt, teamOf } from "./partners";
import { slotsAllow, usesOwnCards } from "./rules";
export { slotsAllow, usesOwnCards };

/*
 * Builds the decks most likely to win for one collection, by playing them.
 *
 * 1. Opponents: the decks this player really met lately, at their real levels, and typical decks
 *    of the same trophy range to fill up.
 * 2. Search: hundreds of decks play simulated matches against those opponents. After every round
 *    the search knows better which cards win for this collection, and builds the next round from it.
 * 3. Final: the best decks play every opponent again, in matches the search has never seen. Only
 *    those count, so a deck cannot win its place by luck.
 *
 * The win chance combines card levels, the simulated tower lead and what the simulator is known to
 * miss about single cards. Their weights come from real matches (see learned.ts).
 */

/* ---------- Opponents ---------- */

export type Rival = {
  fighter: Fighter;
  /** Met in a real match, or typical for the trophy range. */
  met: boolean;
  weight: number;
  /** The deck this player used in that match, and how it ended. */
  match?: { own: Fighter; won: boolean };
};
export const FIELD = 48;
const MOST_MET = 40;
export const PRINCESS_TOWER = 159000000;

const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
export const levelOf = (cards: readonly { level: number }[]) => average(cards.map((card) => card.level));
const deckKey = (cards: readonly { id: number }[]) => cards.map((card) => card.id).sort((a, b) => a - b).join();

/** "26000000e 26000001 …": card numbers, marked e for Evolution and h for Hero. */
export const readDeck = (text: string, level: number): FighterCard[] => text.split(" ").flatMap((part) => {
  const id = Number.parseInt(part, 10);
  const form: Form = part.endsWith("e") ? "evolution" : part.endsWith("h") ? "hero" : "base";
  return CARD_FACTS[id] ? [{ id, level, form }] : [];
});

type Person = Battle["opponent"][number];
/** The deck somebody played in a real match, or null when the log does not say enough. */
export function fighterOf(person: Person | undefined): Fighter | null {
  if (!person) return null;
  const cards = person.cards.flatMap((card): FighterCard[] => card.tower || card.level === null || !playFor(card.id, card.level) ? [] : [
    { id: card.id, level: card.level, form: card.active === "evolution" ? "evolution" : card.active === "hero" ? "hero" : "base" },
  ]);
  return cards.length === 8 ? { cards, tower: { id: PRINCESS_TOWER, level: Math.round(levelOf(cards)) } } : null;
}

export function rivalsFrom(battles: readonly Battle[], trophies: number | null, ownLevel: number): { rivals: Rival[]; met: number; level: number } {
  const rivals: Rival[] = [], seen = new Set<string>();
  for (const battle of [...battles].sort((a, b) => b.time.localeCompare(a.time))) {
    if (rivals.length >= MOST_MET) break;
    if (battle.opponent.length !== 1 || !usesOwnCards(battle)) continue;
    const fighter = fighterOf(battle.opponent[0]);
    if (!fighter || seen.has(deckKey(fighter.cards))) continue;
    seen.add(deckKey(fighter.cards));
    const own = battle.team.length === 1 && battle.outcome !== "unknown" ? fighterOf(battle.team[0]) : null;
    rivals.push({ fighter, met: true, weight: 1, ...(own ? { match: { own, won: battle.outcome === "win" } } : {}) });
  }
  const met = rivals.length;
  // Without enough matches of their own, opponents are assumed to be at the player's level.
  const level = met >= 5 ? average(rivals.map((rival) => levelOf(rival.fighter.cards))) : ownLevel;
  const bracket = TYPICAL_DECKS.find((entry) => (trophies ?? 0) < entry.below) ?? TYPICAL_DECKS[TYPICAL_DECKS.length - 1];
  const flat = Math.max(1, Math.min(16, Math.round(level)));
  for (const text of bracket.decks) {
    if (rivals.length >= FIELD) break;
    const cards = readDeck(text, flat);
    if (cards.length !== 8 || seen.has(deckKey(cards))) continue;
    seen.add(deckKey(cards));
    // The rounded level is corrected in the estimate, which works with the exact average.
    rivals.push({ fighter: { cards, tower: { id: PRINCESS_TOWER, level: flat } }, met: false, weight: met >= 20 ? 0.5 : 1 });
  }
  return { rivals, met, level };
}

/* ---------- The estimate ---------- */

const chanceOf = (logit: number) => 1 / (1 + Math.exp(-logit));
/** What real matches say about a card beyond its level and what the simulator already sees. */
export const cardWorth = (card: Pick<FighterCard, "id" | "form">) =>
  (CARD_WORTH[card.id] ?? 0) + (card.form === "base" ? 0 : FORM_WORTH[card.id + (card.form === "hero" ? "h" : "e")] ?? 0);
const deckWorth = (cards: readonly FighterCard[]) => cards.reduce((sum, card) => sum + cardWorth(card), 0);
/** The same for a card of the player this page builds for. */
const ownWorth = (card: Pick<FighterCard, "id" | "form">) => WIN_WEIGHTS.ownCards * cardWorth(card);
/** Average level, with every card counted by its elixir on top. */
const weightOfLevels = (cards: readonly FighterCard[], byCost: number) => {
  const level = levelOf(cards), costs = cards.map((card) => CARD_FACTS[card.id]?.cost ?? 3), cost = average(costs);
  return level + byCost * average(cards.map((card, i) => (card.level - level) * (costs[i] - cost)));
};
/*
 * Everything but the simulated matches, in log-odds. A player's own level and an opponent's do not
 * count the same: among opponents a higher level also means a player who lost less.
 */
const known = (fighter: Fighter) => WIN_WEIGHTS.level * weightOfLevels(fighter.cards, WIN_WEIGHTS.levelByCost) + WIN_WEIGHTS.tower * fighter.tower.level + fighter.cards.reduce((sum, card) => sum + ownWorth(card), 0);
const rivalKnown = (rival: Fighter) => WIN_WEIGHTS.rivalLevel * weightOfLevels(rival.cards, WIN_WEIGHTS.rivalLevelByCost) + WIN_WEIGHTS.tower * rival.tower.level + deckWorth(rival.cards);
/** Makes a match between two decks at this level even before anything else counts. */
export const levelAnchor = (level: number) => (WIN_WEIGHTS.rivalLevel - WIN_WEIGHTS.level) * level;

/** Win chance per opponent. `margins` are simulated tower leads, from −3 to 3; `skill` includes the level anchor. */
export function chancesAgainst(fighter: Fighter, rivals: readonly Rival[], margins: ArrayLike<number>, skill: number): number[] {
  const own = known(fighter) + skill;
  return rivals.map((rival, i) => chanceOf(own - rivalKnown(rival.fighter) + WIN_WEIGHTS.margin * margins[i]));
}
/** Average over the opponents, by weight. */
export const fieldAverage = (values: readonly number[], rivals: readonly Rival[]) => {
  let sum = 0, all = 0;
  for (let i = 0; i < rivals.length; i++) { sum += values[i] * rivals[i].weight; all += rivals[i].weight; }
  return all ? sum / all : 0;
};
export const chanceNow = (fighter: Fighter, rivals: readonly Rival[], margins: ArrayLike<number>, skill: number) =>
  fieldAverage(chancesAgainst(fighter, rivals, margins, skill), rivals);

/**
 * How much better or worse a player does than the estimate says, from their own matches.
 * Pulled towards zero, so a lucky evening does not count as skill.
 */
export function skillOf(matches: readonly { logit: number; won: boolean }[]): number {
  const prior = 1 / WIN_WEIGHTS.skill ** 2;
  let skill = 0;
  for (let step = 0; step < 12; step++) {
    let slope = -prior * skill, bend = prior;
    for (const match of matches) {
      const p = chanceOf(match.logit + skill);
      slope += (match.won ? 1 : 0) - p;
      bend += p * (1 - p);
    }
    skill += slope / bend;
  }
  return skill;
}

/* ---------- Playing matches ---------- */

/** `decks` play `rounds` matches against each of the opponents numbered in `against`. */
export type PlayJob = { decks: Fighter[]; against: number[]; rounds: number; seed: number };
export const ENDS = ["regular", "double", "triple", "tiebreak"] as const;
export type Tally = {
  /** Average tower lead per opponent, in the order of `against`. */
  margins: number[];
  games: number; won: number;
  /** Wins and losses by the moment the match was decided: 3:00, sudden death ×2, ×3, tiebreaker. */
  wins: number[]; losses: number[];
  /** Per card and match: health taken from towers, and elixir worth of enemy troops destroyed. */
  work: number[]; harm: number[];
};
export type PlayMatches = (job: PlayJob) => Promise<Tally[]>;

/**
 * Before two decks can play, both sides must know how every card does against every other. That
 * takes longer than the matches, so workers share it: each studies some cards and tells the rest.
 */
export type StudyJob = { cards: FighterCard[]; tower: Fighter["tower"] };
export const studyJob = (job: StudyJob, rivals: readonly Rival[]): Notes => study(job, rivals.map((rival) => rival.fighter));
export { takeNotes };
export type { Notes };

export function playJob(job: PlayJob, rivals: readonly Rival[]): Tally[] {
  return job.decks.map((deck) => {
    const tally: Tally = { margins: [], games: 0, won: 0, wins: [0, 0, 0, 0], losses: [0, 0, 0, 0], work: Array(8).fill(0), harm: Array(8).fill(0) };
    for (const index of job.against) {
      const rival = rivals[index].fighter;
      let lead = 0;
      for (let round = 0; round < job.rounds; round++) {
        // The same dice for every deck, so that decks differ by their cards and not by their luck.
        const seed = (job.seed + index * 7919 + round * 104729) | 0, first = (index + round) % 2 === 0;
        const match = first ? playMatch(deck, rival, seed) : playMatch(rival, deck, seed), me = first ? 0 : 1;
        lead += match.towers[me] - match.towers[1 - me];
        tally.games++;
        const end = match.time >= 299.9 ? 3 : match.time > 240 ? 2 : match.time > 180.3 ? 1 : 0;
        if (match.winner === me) { tally.won++; tally.wins[end]++; } else tally.losses[end]++;
        for (let k = 0; k < 8; k++) { tally.work[k] += match.work[me][k]; tally.harm[k] += match.harm[me][k]; }
      }
      tally.margins.push(lead / job.rounds);
    }
    for (let k = 0; k < 8; k++) { tally.work[k] /= tally.games; tally.harm[k] /= tally.games; }
    return tally;
  });
}

/**
 * The player's skill, from the matches among the opponents whose result is known. `level` is the
 * level of the deck they use now, where the estimate is anchored.
 */
export async function skillFrom(rivals: readonly Rival[], level: number, play: PlayMatches, seed: number): Promise<number> {
  const decks = new Map<string, { own: Fighter; against: number[] }>();
  rivals.forEach((rival, i) => {
    if (!rival.match) return;
    const key = rival.match.own.cards.map((card) => card.id + "." + card.level + card.form).sort().join();
    const entry = decks.get(key);
    if (entry) entry.against.push(i); else decks.set(key, { own: rival.match.own, against: [i] });
  });
  const matches = await Promise.all([...decks.values()].map(async ({ own, against }) => {
    const [tally] = await play({ decks: [own], against, rounds: 4, seed });
    return against.map((index, i) => ({
      won: rivals[index].match!.won,
      logit: levelAnchor(level) + known(own) - rivalKnown(rivals[index].fighter) + WIN_WEIGHTS.margin * tally.margins[i],
    }));
  }));
  return levelAnchor(level) + skillOf(matches.flat());
}

/* ---------- The collection ---------- */

export type ForgeCard = { id: number; level: number; champion: boolean; evo: boolean; hero: boolean };
export type ForgeStyle = "any" | "cycle" | "beatdown" | "siege" | "bait" | "bridge" | "control";
export type ForgeRequest = {
  cards: ForgeCard[];
  /** The tower troops this player owns. The first one is used while searching. */
  towers: { id: number; level: number }[];
  rivals: Rival[];
  include: number[]; exclude: number[];
  maxElixir: number; minLevel: number; style: ForgeStyle;
  /** The deck in use, to compare with. */
  current: Fighter | null;
  /** Good decks found earlier, to start from. */
  start: FighterCard[][];
  seed: number;
  /** 1 is the normal length; less for slow devices, more for a longer search. */
  effort: number;
  /** What every deck of this builder must be, whatever else is asked. */
  rules?: ForgeRules;
  /**
   * Log-odds the search gives a deck for each point of teamwork (see partners.ts), to look for
   * decks whose cards belong together. It never counts in the win chance itself.
   */
  team?: number;
  /** How many decks to return, 8 when left out. */
  decks?: number;
};
export type ForgeRules = {
  /** Average elixir, and elixir of the four cheapest cards. */
  cost?: [number, number]; cycle?: [number, number];
  /** Needs a card for every job in cover.ts that this collection has a card for. */
  cover?: boolean;
  /** Needs more teamwork than this many of 100 real decks have, see partners.ts. */
  sync?: number;
};
/** One card in one form: what the search chooses from. */
export type Option = {
  index: number; id: number; level: number; form: Form; champion: boolean;
  cost: number; spell: boolean; heavy: boolean; building: boolean; air: boolean; splash: boolean; attacker: boolean;
  /** Log-odds this card is worth in any deck: its level and what is known about it. */
  value: number;
  /** The jobs of cover.ts it does, one bit each. Only filled in for builders that need them. */
  jobs: number;
  play: Play;
};
export function describe(play: Play) {
  const unit = play.units[0]?.unit;
  return {
    cost: play.cost, spell: play.kind === "spell", heavy: play.kind === "spell" && play.cost >= 4, building: play.kind === "building",
    air: Boolean(unit && unit.hitsAir && unit.dmg > 0 && !unit.once), splash: Boolean(unit && unit.splash > 0),
    attacker: attacks(play),
  };
}
export function optionsFrom(cards: readonly ForgeCard[], minLevel: number, exclude: readonly number[], include: readonly number[]): Option[] {
  const options: Option[] = [];
  for (const card of cards) {
    if (exclude.includes(card.id) || (card.level < minLevel && !include.includes(card.id))) continue;
    for (const form of ["base", ...(card.evo ? ["evolution"] : []), ...(card.hero ? ["hero"] : [])] as Form[]) {
      const play = playFor(card.id, card.level, form);
      if (!play) continue;
      options.push({
        index: options.length, id: card.id, level: card.level, form, champion: card.champion, play, jobs: 0, ...describe(play),
        value: (WIN_WEIGHTS.level * card.level) / 8 + ownWorth({ id: card.id, form }),
      });
    }
  }
  return options;
}

/** `known` for a deck of options: a level counts a little more on an expensive card. */
export function settled(deck: readonly Option[]): number {
  let value = 0, level = 0, cost = 0, both = 0;
  for (const card of deck) { value += card.value; level += card.level; cost += card.cost; both += card.level * card.cost; }
  return value + WIN_WEIGHTS.level * WIN_WEIGHTS.levelByCost * (both / 8 - (level * cost) / 64);
}

export const STYLE_CARDS: Record<"tank" | "siege" | "bait" | "bridge", Set<string>> = {
  tank: new Set(["Golem", "Giant", "Lava Hound", "Electro Giant", "Goblin Giant", "Royal Giant", "Elixir Golem", "Rune Giant", "Minion Giant", "P.E.K.K.A", "Mega Knight"]),
  siege: new Set(["X-Bow", "Mortar"]),
  bait: new Set(["Goblin Barrel", "Princess", "Goblin Gang", "Skeleton Army", "Dart Goblin", "Skeleton Barrel", "Goblin Drill", "Goblins", "Spear Goblins", "Bats", "Minions", "Minion Horde", "Firecracker", "Rascals", "Royal Hogs", "Royal Recruits", "Guards", "Wall Breakers"]),
  bridge: new Set(["Battle Ram", "Bandit", "Royal Ghost", "Dark Prince", "Prince", "Ram Rider", "Hog Rider", "Royal Hogs", "Elite Barbarians", "Mega Knight", "Boss Bandit", "Golden Knight", "Wall Breakers", "Magic Archer", "Lumberjack"]),
};
const has = (deck: readonly Option[], set: Set<string>) => deck.reduce((sum, card) => sum + (set.has(card.play.name) ? 1 : 0), 0);
export function fitsStyle(deck: readonly Option[], style: ForgeStyle): boolean {
  const cost = average(deck.map((card) => card.cost));
  if (style === "cycle") return cost <= 3.3;
  if (style === "beatdown") return cost >= 3.6 && deck.some((card) => card.cost >= 5 && STYLE_CARDS.tank.has(card.play.name));
  if (style === "siege") return has(deck, STYLE_CARDS.siege) >= 1;
  if (style === "bait") return has(deck, STYLE_CARDS.bait) >= 3;
  if (style === "bridge") return has(deck, STYLE_CARDS.bridge) >= 2;
  if (style === "control") return deck.some((card) => card.building && !card.play.siege) && deck.some((card) => card.heavy);
  return true;
}

type Limits = { spells: [number, number]; buildings: number; air: number; attackers: [number, number]; cost: [number, number] };
/**
 * The shape 97 of 100 real decks have. The simulator has only been checked on such decks, so the
 * search stays inside; wishes of the player widen it.
 */
const SHAPE: Limits = { spells: [1, 3], buildings: 2, air: 2, attackers: [1, 3], cost: [2.6, 4.6] };

export class Pool {
  options: Option[];
  byId = new Map<number, Option[]>();
  limits: Limits;
  must: number[];
  /** Jobs every deck needs a card for, and those nobody in this collection can do. */
  jobs = 0;
  lacking: string[] = [];
  /** Teamwork every deck needs. */
  team: number;
  constructor(public request: Pick<ForgeRequest, "cards" | "include" | "exclude" | "minLevel" | "maxElixir" | "style" | "rules" | "team"> & Partial<Pick<ForgeRequest, "rivals" | "towers">>) {
    this.options = optionsFrom(request.cards, request.minLevel, request.exclude, request.include);
    for (const option of this.options) this.byId.set(option.id, [...(this.byId.get(option.id) ?? []), option]);
    this.must = request.include.filter((id) => this.byId.has(id)).slice(0, 8);
    const asked = this.must.map((id) => this.byId.get(id)![0]), { rules } = request;
    const count = (test: (card: Option) => boolean) => asked.filter(test).length, free = 8 - asked.length;
    const cost = asked.reduce((sum, card) => sum + card.cost, 0);
    this.limits = {
      spells: [Math.min(SHAPE.spells[0], count((c) => c.spell) + free), Math.max(SHAPE.spells[1], count((c) => c.spell))],
      buildings: Math.max(SHAPE.buildings, count((c) => c.building)),
      air: Math.min(SHAPE.air, count((c) => c.air) + free),
      attackers: [Math.min(SHAPE.attackers[0], count((c) => c.attacker) + free), Math.max(SHAPE.attackers[1], count((c) => c.attacker))],
      cost: rules?.cost ?? [Math.min(SHAPE.cost[0], request.maxElixir, (cost + free * 4) / 8), Math.min(request.maxElixir, Math.max(SHAPE.cost[1], (cost + free * 2) / 8))],
    };
    this.team = rules?.sync ? teamAt(rules.sync) : -Infinity;
    if (!rules?.cover) return;
    const level = request.rivals?.length ? average(request.rivals.map((rival) => levelOf(rival.fighter.cards))) : average(this.options.map((card) => card.level));
    const own = request.towers?.[0], tower = towerFor(own?.id ?? PRINCESS_TOWER, own?.level ?? Math.round(level));
    for (const option of this.options) { option.jobs = jobBits(jobScores(option.play, level, tower)); this.jobs |= option.jobs; }
    this.lacking = JOBS.filter((_, i) => ALL_JOBS & ~this.jobs & (1 << i)).map((job) => job.missing);
  }
  /** How far eight cards are from a legal deck; 0 is legal. `quick` stops at the first thing that is wrong. */
  misses(deck: readonly Option[], quick = false): number {
    let cost = 0, spells = 0, buildings = 0, air = 0, attackers = 0, jobs = 0, wrong = slotsAllow(deck) ? 0 : 1;
    for (let i = 0; i < deck.length; i++) {
      const card = deck[i];
      for (let k = 0; k < i; k++) if (deck[k].id === card.id) wrong++;
      cost += card.cost;
      jobs |= card.jobs;
      if (card.spell) spells++;
      if (card.building) buildings++;
      if (card.air) air++;
      if (card.attacker) attackers++;
    }
    if (quick && wrong) return wrong;
    const { limits, request: { rules } } = this;
    wrong += Math.max(0, cost - limits.cost[1] * 8 - 1e-6, limits.cost[0] * 8 - 1e-6 - cost) / 2;
    wrong += Math.max(0, limits.spells[0] - spells, spells - limits.spells[1]) + Math.max(0, buildings - limits.buildings);
    wrong += Math.max(0, limits.air - air) + Math.max(0, limits.attackers[0] - attackers, attackers - limits.attackers[1]);
    if (quick && wrong) return wrong;
    if (rules?.cycle) {
      const costs = deck.map((card) => card.cost).sort((a, b) => a - b), cycle = costs[0] + costs[1] + costs[2] + costs[3];
      wrong += Math.max(0, cycle - rules.cycle[1], rules.cycle[0] - cycle) / 2;
    }
    for (let open = this.jobs & ~jobs; open; open &= open - 1) wrong++;
    for (const id of this.must) if (!deck.some((card) => card.id === id)) wrong++;
    if (quick && wrong) return wrong;
    if (rules?.sync) wrong += Math.max(0, this.team - teamOf(deck)) * 10;
    return wrong || fitsStyle(deck, this.request.style) ? wrong : 1;
  }
  legal(deck: readonly Option[]): boolean {
    return deck.length === 8 && this.misses(deck, true) === 0;
  }
}
