/**
 * What real games say about decks.
 *
 * The global finder used to rank decks by hand-written rules. Checked on 16,000 games of players who
 * changed decks, that score predicted wins only through its card levels: its tactics, combo and
 * popularity parts added next to nothing. These signals held up on the same question, for players
 * the model had never seen: when the SAME player changes deck, do they win more?
 *   - card levels compared with the opponents met: by far the strongest
 *   - how popular the cards are among players of the same rating
 *   - which cards and pairs win for the world's top players, with the player's own skill removed
 *   - having two air defenders and a card that stops tanks (first seen in one sample, then confirmed
 *     on 28,000 games of 1,500 other players)
 * The estimate is as right for decks no known player uses as for famous ones (54,000 games).
 * Popularity among the pros, average matchups, how often cards are played together, how close a deck
 * is to a pro's, and the number of spells or win conditions were tried too, and added nothing.
 */
export type GameCard = { id: number; form: number; level: number | null };
export type GameSide = { tag: string; name: string; rating: number | null; cards: GameCard[] };
export type RankedGame = { time: number; sides: [GameSide, GameSide]; winner: 0 | 1 };

export type EvidenceDeck = {
  /** Where the deck was seen: with a top player, with someone near the visitor, or it is their own. */
  origin: "global" | "nearby" | "yours";
  ids: number[];
  games: number;
  wins: number;
  players: number;
  /** The best-ranked account seen with this deck. Rank 0 outside the leaderboard. */
  rank: number;
  name: string;
  tag: string;
  lastPlayed: string;
};
/** Learned from top players' results. Log-odds, centred so that 0 is an average choice. */
export type ResultStrength = {
  cards: Record<string, number>;
  forms: Record<string, number>;
  pairs: Record<string, number>;
};
export type NearbyPlayers = {
  mode: "Trophy Road" | "Ranked";
  players: number;
  games: number;
  averageLevel: number;
  lowRating: number | null;
  highRating: number | null;
  /** Share of decks that hold each card. */
  popularity: Record<string, number>;
  /** The average deck met here, measured the same way as a recommendation. */
  typical: { popularity: number; results: number };
};
export type GlobalEvidence = {
  games: number;
  decks: EvidenceDeck[];
  strength: ResultStrength;
  /** Cards that real players exchange for one another while keeping the other seven. */
  swaps: Record<string, number>;
  /** The same, among top players only. */
  topSwaps: Record<string, number>;
  nearby: NearbyPlayers | null;
};

/**
 * Log-odds per unit, pooled from held-out players on Trophy Road (5,000 and 13,000 trophies) and in
 * the global top 300. One level on every card is worth about 20 win points at an even match.
 */
export const EVIDENCE_WEIGHTS = {
  level: 0.9,
  popularity: 0.6,
  results: 0.9,
  /** For a deck without two reliable air defenders. */
  airGap: 0.1,
  /** For a deck without a card made to stop tanks. */
  tankGap: 0.15,
  /** For each card the player is not using now. Small and uncertain: it settles near-ties. */
  newCard: 0.025,
  /** For each card changed in a deck that was really played. Not measured: a cost against pointless swaps. */
  changedCard: 0.03,
} as const;
/** The top 200 players give about this many games. From the top 100 alone, the result signal was only noise. */
export const RESULTS_NEED_GAMES = 3500;

export const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
export const idsKey = (ids: readonly number[]) => [...ids].sort((a, b) => a - b).join(";");
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
export const averageLevel = (cards: readonly { level: number | null }[]) => mean(cards.map((card) => card.level ?? 0));
export const winChance = (logit: number) => 100 / (1 + Math.exp(-logit));

type Raw = Record<string, unknown>;
const object = (value: unknown): Raw => (value && typeof value === "object" ? (value as Raw) : {});
const integer = (value: unknown) => (Number.isInteger(value) ? (value as number) : null);

export function battleTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/, "$1-$2-$3T$4:$5:$6Z"));
  return Number.isFinite(time) ? time : null;
}

/** One battle-log entry, or null unless it is a decided 1v1 between two complete decks of the players' own cards. */
export function readGame(input: unknown, type: string, known: ReadonlySet<number>, cap = 16): RankedGame | null {
  const battle = object(input);
  if (battle.type !== type || (battle.deckSelection !== undefined && battle.deckSelection !== "collection")) return null;
  const time = battleTime(battle.battleTime);
  if (time === null || !Array.isArray(battle.team) || !Array.isArray(battle.opponent) || battle.team.length !== 1 || battle.opponent.length !== 1) return null;
  const raw = [object(battle.team[0]), object(battle.opponent[0])];
  const crowns = raw.map((side) => integer(side.crowns));
  if (crowns[0] === null || crowns[1] === null || crowns[0] === crowns[1]) return null;
  const sides: GameSide[] = [];
  for (const side of raw) {
    if (typeof side.tag !== "string" || !Array.isArray(side.cards) || side.cards.length !== 8) return null;
    const cards: GameCard[] = [];
    for (const value of side.cards) {
      const card = object(value);
      const id = integer(card.id);
      if (id === null || !known.has(id) || cards.some((other) => other.id === id)) return null;
      const level = integer(card.level);
      const max = integer(card.maxLevel);
      cards.push({ id, form: integer(card.evolutionLevel) ?? 0, level: level !== null && max !== null && level > 0 && level <= max && max <= cap ? level + cap - max : null });
    }
    const rating = side.startingTrophies;
    sides.push({ tag: side.tag, name: typeof side.name === "string" ? side.name : side.tag, rating: typeof rating === "number" && Number.isFinite(rating) ? rating : null, cards });
  }
  return { time, sides: [sides[0], sides[1]], winner: crowns[0] > crowns[1] ? 0 : 1 };
}

/** The same game appears in both players' logs. */
export const gameKey = (game: RankedGame) => `${game.time}|${game.sides.map((side) => side.tag).sort().join("|")}`;

/** Average log share of a deck's cards. A never-seen card counts as rare, not impossible. */
export function deckPopularity(ids: readonly number[], popularity: Record<string, number>): number {
  return mean(ids.map((id) => Math.log((popularity[id] ?? 0) + POPULARITY_FLOOR)));
}
export const POPULARITY_FLOOR = 0.0065;

export function cardPopularity(games: readonly RankedGame[]): Record<string, number> {
  const counts = new Map<number, number>();
  for (const game of games) for (const side of game.sides) for (const card of side.cards) counts.set(card.id, (counts.get(card.id) ?? 0) + 1);
  const decks = Math.max(1, games.length * 2);
  return Object.fromEntries([...counts].sort((a, b) => b[1] - a[1]).map(([id, count]) => [id, Math.round((count / decks) * 1e5) / 1e5]));
}

/** Pairs of real decks that differ by a single card show which cards stand in for each other. */
export function observedSwaps(decks: readonly (readonly number[])[]): Record<string, number> {
  const sevens = new Map<string, Set<number>>();
  for (const ids of decks) {
    const sorted = [...ids].sort((a, b) => a - b);
    for (let index = 0; index < 8; index++) {
      const rest = sorted.filter((_, position) => position !== index).join(";");
      const found = sevens.get(rest);
      if (found) found.add(sorted[index]);
      else sevens.set(rest, new Set([sorted[index]]));
    }
  }
  const swaps: Record<string, number> = {};
  for (const cards of sevens.values()) {
    const list = [...cards];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) swaps[pairKey(list[i], list[j])] = (swaps[pairKey(list[i], list[j])] ?? 0) + 1;
  }
  return swaps;
}

/** Every deck of the tracked accounts with its record. Without `ranks`, everyone's decks. */
export function deckRecords(games: readonly RankedGame[], ranks?: ReadonlyMap<string, { rank: number; name: string }>): EvidenceDeck[] {
  const decks = new Map<string, EvidenceDeck & { tags: Set<string>; last: number }>();
  for (const game of games) {
    game.sides.forEach((side, index) => {
      const ranked = ranks ? ranks.get(side.tag) : { rank: 0, name: side.name };
      if (!ranked) return;
      const id = idsKey(side.cards.map((card) => card.id));
      let deck = decks.get(id);
      if (!deck) decks.set(id, (deck = { origin: ranks ? "global" : "nearby", ids: side.cards.map((card) => card.id), games: 0, wins: 0, players: 0, rank: ranked.rank, name: ranked.name, tag: side.tag, lastPlayed: "", tags: new Set(), last: 0 }));
      deck.games++;
      if (game.winner === index) deck.wins++;
      deck.tags.add(side.tag);
      deck.last = Math.max(deck.last, game.time);
      if (ranked.rank < deck.rank) Object.assign(deck, { rank: ranked.rank, name: ranked.name, tag: side.tag });
    });
  }
  return [...decks.values()]
    .map(({ tags, last, ...deck }) => ({ ...deck, players: tags.size, lastPlayed: new Date(last).toISOString() }))
    .sort((a, b) => b.players - a.players || b.games - a.games || a.rank - b.rank);
}

type Rows = { index: Int32Array[]; value: Float64Array[]; won: number[]; precision: number[] };

/** Ridge logistic regression by L-BFGS. A few thousand games take a fraction of a second. */
function fitLogistic({ index, value, won, precision }: Rows, iterations: number): Float64Array {
  const size = precision.length;
  const dot = (a: Float64Array, b: Float64Array) => {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += a[i] * b[i];
    return sum;
  };
  const loss = (weights: Float64Array, gradient: Float64Array) => {
    let total = 0;
    for (let i = 0; i < size; i++) {
      total += (precision[i] * weights[i] * weights[i]) / 2;
      gradient[i] = precision[i] * weights[i];
    }
    for (let row = 0; row < won.length; row++) {
      const at = index[row], x = value[row];
      let logit = 0;
      for (let k = 0; k < at.length; k++) logit += weights[at[k]] * x[k];
      const chance = 1 / (1 + Math.exp(-logit));
      total -= Math.log((won[row] ? chance : 1 - chance) + 1e-12);
      const error = chance - won[row];
      for (let k = 0; k < at.length; k++) gradient[at[k]] += error * x[k];
    }
    return total;
  };
  const scale = Float64Array.from(precision);
  for (let row = 0; row < won.length; row++) for (let k = 0; k < index[row].length; k++) scale[index[row][k]] += 0.25 * value[row][k] ** 2;
  let weights = new Float64Array(size), gradient = new Float64Array(size), current = loss(weights, gradient);
  const steps: Float64Array[] = [], changes: Float64Array[] = [];
  for (let round = 0; round < iterations; round++) {
    const direction = Float64Array.from(gradient);
    const memory: [number, number][] = [];
    for (let i = steps.length - 1; i >= 0; i--) {
      const rho = 1 / dot(changes[i], steps[i]), alpha = rho * dot(steps[i], direction);
      memory[i] = [alpha, rho];
      for (let j = 0; j < size; j++) direction[j] -= alpha * changes[i][j];
    }
    for (let j = 0; j < size; j++) direction[j] /= scale[j];
    for (let i = 0; i < steps.length; i++) {
      const beta = memory[i][1] * dot(changes[i], direction);
      for (let j = 0; j < size; j++) direction[j] += steps[i][j] * (memory[i][0] - beta);
    }
    const slope = -dot(gradient, direction);
    if (slope > -1e-7) break;
    let length = 1, nextWeights = weights, nextGradient = gradient, next = current;
    for (let tries = 0; tries < 20; tries++, length /= 2) {
      nextWeights = new Float64Array(size);
      for (let j = 0; j < size; j++) nextWeights[j] = weights[j] - length * direction[j];
      nextGradient = new Float64Array(size);
      next = loss(nextWeights, nextGradient);
      if (next <= current + 1e-4 * length * slope) break;
    }
    if (!(next < current)) break;
    const step = new Float64Array(size), change = new Float64Array(size);
    for (let j = 0; j < size; j++) {
      step[j] = nextWeights[j] - weights[j];
      change[j] = nextGradient[j] - gradient[j];
    }
    if (dot(step, change) > 1e-10) {
      steps.push(step);
      changes.push(change);
      if (steps.length > 8) { steps.shift(); changes.shift(); }
    }
    const gained = current - next;
    weights = nextWeights; gradient = nextGradient; current = next;
    if (gained < 1e-5 * Math.max(1, Math.abs(current))) break;
  }
  return weights;
}

/**
 * Which cards and pairs win for the tracked players, once their own skill, the levels, the ratings
 * and the strength of the opponent's cards are accounted for. Every effect is pulled towards zero,
 * so a card seen in a handful of games cannot look brilliant by luck.
 */
export function fitResultStrength(games: readonly RankedGame[], tracked: { has(tag: string): boolean }, iterations = 20): ResultStrength {
  const names = new Map<string, number>(), precision: number[] = [];
  const index: Int32Array[] = [], value: Float64Array[] = [], won: number[] = [];
  const seen = new Map<number, number>();
  let decks = 0;
  for (const game of games) {
    for (const own of [0, 1] as const) {
      const side = game.sides[own], other = game.sides[1 - own];
      if (!tracked.has(side.tag)) continue;
      const row = new Map<number, number>();
      const add = (name: string, spread: number, amount: number) => {
        if (!amount) return;
        let at = names.get(name);
        if (at === undefined) { at = names.size; names.set(name, at); precision.push(1 / (spread * spread)); }
        row.set(at, (row.get(at) ?? 0) + amount);
      };
      add("start", 5, 1);
      add("level", 50, averageLevel(side.cards) - averageLevel(other.cards));
      if (side.rating !== null && other.rating !== null) add("rating", 50, (side.rating - other.rating) / 100);
      add("player:" + side.tag, 0.6, 1);
      side.cards.forEach((card, i) => {
        add("card:" + card.id, 0.08, 1);
        if (card.form) add(`form:${card.id}:${card.form}`, 0.08, 1);
        add("against:" + other.cards[i].id, 0.15, 1);
        for (let j = i + 1; j < 8; j++) add("pair:" + pairKey(card.id, side.cards[j].id), 0.05, 1);
        seen.set(card.id, (seen.get(card.id) ?? 0) + 1);
      });
      decks++;
      index.push(Int32Array.from(row.keys()));
      value.push(Float64Array.from(row.values()));
      won.push(game.winner === own ? 1 : 0);
    }
  }
  const strength: ResultStrength = { cards: {}, forms: {}, pairs: {} };
  if (!decks) return strength;
  const weights = fitLogistic({ index, value, won, precision }, iterations);
  let centre = 0;
  for (const [id, count] of seen) centre += (weights[names.get("card:" + id)!] * count) / (decks * 8);
  for (const [name, at] of names) {
    const cut = name.indexOf(":"), kind = name.slice(0, cut), id = name.slice(cut + 1);
    const effect = Math.round((weights[at] - (kind === "card" ? centre : 0)) * 1e4) / 1e4;
    if (kind === "card") strength.cards[id] = effect;
    else if (kind === "form" && effect) strength.forms[id] = effect;
    else if (kind === "pair" && Math.abs(effect) >= 0.001) strength.pairs[id] = effect;
  }
  return strength;
}

export function deckStrength(ids: readonly number[], strength: ResultStrength, forms?: ReadonlyMap<number, number>): number {
  let total = 0;
  for (let i = 0; i < ids.length; i++) {
    total += strength.cards[ids[i]] ?? 0;
    const form = forms?.get(ids[i]);
    if (form) total += strength.forms[`${ids[i]}:${form}`] ?? 0;
    for (let j = i + 1; j < ids.length; j++) total += strength.pairs[pairKey(ids[i], ids[j])] ?? 0;
  }
  return total;
}

export function describeNearby(games: readonly RankedGame[], mode: NearbyPlayers["mode"], players: number, strength: ResultStrength): NearbyPlayers | null {
  if (games.length < 60) return null;
  const sides = games.flatMap((game) => game.sides);
  const levels = sides.filter((side) => side.cards.every((card) => card.level !== null)).map((side) => averageLevel(side.cards));
  if (!levels.length) return null;
  const popularity = cardPopularity(games);
  const decks = sides.map((side) => side.cards.map((card) => card.id));
  const ratings = sides.flatMap((side) => (side.rating === null ? [] : [side.rating])).sort((a, b) => a - b);
  return {
    mode,
    players,
    games: games.length,
    averageLevel: Math.round(mean(levels) * 100) / 100,
    lowRating: ratings.length ? ratings[Math.floor(ratings.length * 0.1)] : null,
    highRating: ratings.length ? ratings[Math.floor(ratings.length * 0.9)] : null,
    popularity,
    typical: {
      popularity: mean(decks.map((ids) => deckPopularity(ids, popularity))),
      results: mean(sides.map((side, index) => deckStrength(decks[index], strength, new Map(side.cards.map((card) => [card.id, card.form]))))),
    },
  };
}

export function buildEvidence(
  games: readonly RankedGame[],
  ranks: ReadonlyMap<string, { rank: number; name: string }>,
  local: { games: readonly RankedGame[]; players: number; mode: NearbyPlayers["mode"] },
): GlobalEvidence {
  const top = deckRecords(games, ranks), around = deckRecords(local.games);
  const strength = fitResultStrength(games, ranks);
  const lists = new Map([...top, ...around].map((deck) => [idsKey(deck.ids), deck.ids]));
  return {
    games: games.length,
    decks: [...top, ...around.filter(isProven).slice(0, NEARBY_DECKS)],
    strength,
    swaps: observedSwaps([...lists.values()]),
    topSwaps: observedSwaps(top.map((deck) => deck.ids)),
    nearby: describeNearby(local.games, local.mode, local.players, strength),
  };
}
const NEARBY_DECKS = 250;
/** Played by several people or often enough, and not a deck that mostly loses. Decks without known results pass. */
export const isProven = (deck: Pick<EvidenceDeck, "players" | "games" | "wins">) =>
  deck.games === 0 || ((deck.players >= 2 || deck.games >= 5) && deck.wins >= deck.games * 0.4);

/** For a sample that holds decks but no battle outcomes: the decks still count, nothing is learned from them. */
export function evidenceWithoutResults(players: readonly { cards: readonly { id: number }[]; rank: number; name: string; tag: string; battleTime: string }[]): GlobalEvidence {
  const decks = new Map<string, EvidenceDeck>();
  for (const player of players) {
    const ids = player.cards.map((card) => card.id), id = idsKey(ids), known = decks.get(id);
    if (known) known.players++;
    else decks.set(id, { origin: "global", ids, games: 0, wins: 0, players: 1, rank: player.rank, name: player.name, tag: player.tag, lastPlayed: player.battleTime });
  }
  const list = [...decks.values()], swaps = observedSwaps(list.map((deck) => deck.ids));
  return { games: 0, decks: list, strength: { cards: {}, forms: {}, pairs: {} }, swaps, topSwaps: swaps, nearby: null };
}
