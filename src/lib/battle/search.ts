import { CARD_FACTS } from "./cardFacts";
import type { Form } from "./cards";
import { Pool, chanceNow, chancesAgainst, fieldAverage, levelOf, settled, skillFrom, type ForgeRequest, type Option, type PlayMatches, type Tally } from "./forge";
import { WIN_WEIGHTS } from "./learned";
import { teamGain, teamOf } from "./partners";
import { dice, type Fighter } from "./match";

/** What the search has learned so far, for the counter on the page. */
export type ForgeProgress = { stage: "scouting" | "improving" | "final"; share: number; matches: number; decks: number; best: { cards: { id: number; form: Form }[]; chance: number } | null };
export type ForgeDeck = {
  fighter: Fighter;
  /** Win chance from 0 to 1 against the whole field, and against each opponent. */
  chance: number; versus: number[];
  tally: Tally;
};
export type ForgeResult = {
  decks: ForgeDeck[];
  current: ForgeDeck | null;
  /** Other tower troops this player owns, tried with the best deck. */
  towers: { id: number; level: number; chance: number }[];
  matches: number; tried: number;
  /** Cards that could be used under these settings. */
  eligible: number;
  skill: number;
  issues: string[];
};

/* ---------- Guessing how a deck will do from the decks that already played ---------- */

const NOISE = 1.5;
/** Prior for the tower lead: how much single cards, pairs and whole decks matter. */
const SHARE = [0.5, 0.35, 0.12] as const;
const OTHER_FORM = 0.7;

/**
 * Gaussian process over decks. Two decks are alike when they share cards; the squared term lets it
 * learn that two cards work well together, not only that each is good.
 */
class Guess {
  decks: Option[][] = [];
  lead: number[] = [];
  games: number[] = [];
  private users = new Map<number, number[]>();
  private weights = new Float64Array(0);
  private lower: Float64Array[] = [];
  mean = 0;
  add(deck: Option[], lead: number, games: number) {
    const at = this.decks.length;
    this.decks.push(deck); this.lead.push(lead); this.games.push(games);
    for (const card of deck) {
      const list = this.users.get(card.id);
      if (list) list.push(at); else this.users.set(card.id, [at]);
    }
  }
  private alike(deck: readonly Option[], out: Float64Array) {
    out.fill(0);
    for (const card of deck) for (const at of this.users.get(card.id) ?? []) if (at < out.length) {
      const other = this.decks[at].find((mate) => mate.id === card.id)!;
      out[at] += other.form === card.form ? 0.125 : 0.125 * OTHER_FORM;
    }
    for (let i = 0; i < out.length; i++) { const s = out[i]; out[i] = s * (SHARE[0] + s * (SHARE[1] + s * SHARE[2])); }
    return out;
  }
  learn() {
    const n = this.decks.length, rows: Float64Array[] = [];
    this.mean = this.lead.reduce((sum, value) => sum + value, 0) / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const row = this.alike(this.decks[i], new Float64Array(n));
      row[i] += NOISE ** 2 / this.games[i];
      rows.push(row);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let sum = rows[i][j];
      for (let k = 0; k < j; k++) sum -= rows[i][k] * rows[j][k];
      rows[i][j] = i === j ? Math.sqrt(Math.max(1e-9, sum)) : sum / rows[j][j];
    }
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) { let sum = this.lead[i] - this.mean; for (let k = 0; k < i; k++) sum -= rows[i][k] * w[k]; w[i] = sum / rows[i][i]; }
    for (let i = n - 1; i >= 0; i--) { let sum = w[i]; for (let k = i + 1; k < n; k++) sum -= rows[k][i] * w[k]; w[i] = sum / rows[i][i]; }
    this.weights = w; this.lower = rows; this.row = new Float64Array(n);
  }
  private row = new Float64Array(0);
  of(deck: readonly Option[]): number {
    const row = this.alike(deck, this.row);
    let sum = this.mean;
    for (let i = 0; i < row.length; i++) sum += row[i] * this.weights[i];
    return sum;
  }
  /** How unsure the guess is, as a standard deviation. */
  doubt(deck: readonly Option[]): number {
    const row = this.alike(deck, this.row), n = row.length, half = new Float64Array(n);
    let left = SHARE[0] + SHARE[1] + SHARE[2];
    for (let i = 0; i < n; i++) { let sum = row[i]; const own = this.lower[i]; for (let k = 0; k < i; k++) sum -= own[k] * half[k]; half[i] = sum / own[i]; left -= half[i] * half[i]; }
    return Math.sqrt(Math.max(1e-6, left));
  }
}

/* ---------- The search ---------- */

const keyOf = (deck: readonly Option[]) => deck.map((card) => card.index).sort((a, b) => a - b).join();
const shared = (a: readonly { id: number }[], b: readonly { id: number }[]) => a.reduce((sum, card) => sum + (b.some((other) => other.id === card.id) ? 1 : 0), 0);

/** Swaps one card at a time until the deck is legal. Returns null when that fails. */
function complete(pool: Pool, start: readonly Option[], worth: (card: Option) => number, roll: () => number, heat: number): Option[] | null {
  const { team = 0 } = pool.request, pick = (deck: Option[], from: readonly Option[]) => {
    let best: Option | null = null, top = -Infinity;
    for (const card of from) {
      if (deck.some((other) => other.id === card.id)) continue;
      // Gumbel noise turns "take the best" into "take in proportion to how good it is".
      const value = (worth(card) + (team ? team * teamGain(deck, card.id) : 0)) / heat - Math.log(-Math.log(roll() + 1e-12) + 1e-12);
      if (value > top) { top = value; best = card; }
    }
    return best;
  };
  const deck: Option[] = [];
  for (const id of pool.must) {
    const forms = pool.byId.get(id)!;
    deck.push(start.find((card) => card.id === id) ?? forms[Math.floor(roll() * forms.length)]);
  }
  for (const card of start) if (deck.length < 8 && !deck.some((other) => other.id === card.id)) deck.push(card);
  while (deck.length < 8) { const card = pick(deck, pool.options); if (!card) return null; deck.push(card); }
  if (pool.legal(deck)) return deck;
  const free = deck.map((_, i) => i).filter((i) => !pool.must.includes(deck[i].id));
  const forms = (at: number) => pool.byId.get(deck[at].id)!;
  let wrong = pool.misses(deck);
  for (let tries = 0; tries < 260; tries++) {
    const next = deck.slice(), at = Math.floor(roll() * 8);
    // Too many special cards: equip fewer of them. Everything else needs other cards.
    if (roll() < 0.25 && forms(at).length > 1) next[at] = forms(at)[Math.floor(roll() * forms(at).length)];
    else if (free.length) {
      const slot = free[Math.floor(roll() * free.length)], card = pick(deck.filter((_, i) => i !== slot), pool.options);
      if (card) next[slot] = card;
    }
    const left = pool.misses(next);
    if (left > wrong) continue;
    deck.splice(0, 8, ...next);
    wrong = left;
    if (!wrong) return deck;
    // The longer it takes, the further down the list it looks.
    heat *= 1.02;
  }
  return null;
}

/** Decks to start from: the player's own, real decks played with this collection, and sensible mixtures. */
function firstDecks(pool: Pool, request: ForgeRequest, templates: readonly { id: number; form: Form }[][], count: number, roll: () => number): Option[][] {
  const out = new Map<string, Option[]>(), add = (deck: Option[] | null) => { if (deck) out.set(keyOf(deck), deck); };
  const inPool = (cards: readonly { id: number; form: Form }[]) => cards.flatMap((card) => {
    const forms = pool.byId.get(card.id);
    return forms ? [forms.find((option) => option.form === card.form) ?? forms[0]] : [];
  });
  if (request.current) add(complete(pool, inPool(request.current.cards), (card) => card.value, roll, 0.1));
  for (const cards of request.start) add(complete(pool, inPool(cards), (card) => card.value, roll, 0.1));
  const best = Math.max(...pool.options.map((card) => card.value));
  // Real decks first, the ones this collection can play at the highest level.
  const ranked = templates.map((cards) => inPool(cards)).filter((deck) => deck.length >= 6)
    .map((deck) => ({ deck, value: deck.reduce((sum, card) => sum + card.value - best, 0) - (8 - deck.length) * 0.1 }))
    .sort((a, b) => b.value - a.value);
  for (const { deck } of ranked.slice(0, Math.round(count * 0.45))) add(complete(pool, deck, (card) => card.value, roll, 0.12));
  for (let i = 0; out.size < count && i < count * 6; i++) {
    const core = ranked.length && roll() < 0.5 ? ranked[Math.floor(roll() ** 2 * ranked.length)].deck.filter(() => roll() < 0.6) : [];
    add(complete(pool, core, (card) => card.value, roll, 0.06 + roll() * 0.14));
  }
  return [...out.values()].slice(0, count);
}

/** Every deck one step away: another card, or another form of the same card. */
function* steps(pool: Pool, deck: readonly Option[]) {
  for (let i = 0; i < 8; i++) {
    const locked = pool.must.includes(deck[i].id);
    for (const card of locked ? pool.byId.get(deck[i].id)! : pool.options) {
      if (card === deck[i]) continue;
      const next = deck.slice();
      next[i] = card;
      yield next;
    }
  }
}

const toFighter = (deck: readonly Option[], tower: { id: number; level: number }): Fighter =>
  ({ cards: deck.map((card) => ({ id: card.id, level: card.level, form: card.form })), tower });
const merge = (a: Tally | undefined, b: Tally): Tally => {
  if (!a) return b;
  const games = a.games + b.games, mix = (x: number[], y: number[]) => x.map((value, i) => (value * a.games + y[i] * b.games) / games);
  return { margins: mix(a.margins, b.margins), games, won: a.won + b.won, wins: a.wins.map((v, i) => v + b.wins[i]), losses: a.losses.map((v, i) => v + b.losses[i]), work: mix(a.work, b.work), harm: mix(a.harm, b.harm) };
};

/** Real decks of every trophy range, as starting points. */
export type Templates = { id: number; form: Form }[][];

export async function forge(request: ForgeRequest, templates: Templates, play: PlayMatches, report: (progress: ForgeProgress) => void = () => {}): Promise<ForgeResult> {
  const { rivals, effort } = request, roll = dice(request.seed), pool = new Pool(request);
  const everyone = rivals.map((_, i) => i), tower = request.towers[0];
  const eligible = pool.byId.size;
  const empty: ForgeResult = { decks: [], current: null, towers: [], matches: 0, tried: 0, eligible, skill: 0, issues: [] };
  let matches = 0;

  const field = fieldAverage(rivals.map((rival) => levelOf(rival.fighter.cards)), rivals);
  const skill = await skillFrom(rivals, request.current ? levelOf(request.current.cards) : field, play, request.seed + 11);
  const guess = new Guess(), tallies = new Map<string, { deck: Option[]; tally: Tally }>();
  const { team = 0, decks: wanted = 8 } = request;
  /** Log-odds up to a constant that is the same for every deck, and what the builder looks for on top. */
  const valueOf = (deck: readonly Option[]) => settled(deck) + WIN_WEIGHTS.margin * guess.of(deck) + (team ? team * teamOf(deck) : 0);
  let best: { deck: Option[]; value: number } | null = null;
  const tell = (stage: ForgeProgress["stage"], share: number) => {
    const lead = best && tallies.get(keyOf(best.deck));
    report({ stage, share, matches, decks: tallies.size, best: best && lead ? {
      cards: best.deck.map(({ id, form }) => ({ id, form })),
      chance: chanceNow(toFighter(best.deck, tower), rivals, lead.tally.margins.length === rivals.length ? lead.tally.margins : everyone.map(() => guess.of(best!.deck)), skill),
    } : null });
  };
  let round = 0;
  const playAll = async (decks: Option[][], rounds: number) => {
    const results = await play({ decks: decks.map((deck) => toFighter(deck, tower)), against: everyone, rounds, seed: request.seed + 7 * ++round * 1000003 });
    results.forEach((tally, i) => {
      matches += tally.games;
      const key = keyOf(decks[i]), before = tallies.get(key);
      tallies.set(key, { deck: decks[i], tally: merge(before?.tally, tally) });
      guess.add(decks[i], fieldAverage(tally.margins, rivals), tally.games);
    });
    guess.learn();
    best = null;
    for (const { deck } of tallies.values()) { const value = valueOf(deck); if (!best || value > best.value) best = { deck, value }; }
    return results;
  };

  /** For builders that show many decks: more of the best ones that differ by at least two cards. */
  const fill = (chosen: Option[][], most: number) => {
    const apart = (deck: readonly Option[]) => chosen.every((other) => shared(other, deck) <= 6);
    const known = [...tallies.values()].map(({ deck }) => ({ deck, value: valueOf(deck) })).sort((a, b) => b.value - a.value);
    for (const { deck } of known) { if (chosen.length >= most) return; if (apart(deck)) chosen.push(deck); }
    // Then new decks, improved card by card with what the search has learned.
    for (let tries = 0; tries < most * 2 && chosen.length < most; tries++) {
      const from = known[Math.floor(roll() ** 2 * known.length)].deck.filter(() => roll() < 0.6);
      let deck = complete(pool, from, (card) => card.value, roll, 0.1);
      for (let round = 0; deck && round < 8; round++) {
        let next: Option[] | null = null, top = apart(deck) ? valueOf(deck) : -Infinity;
        for (const other of steps(pool, deck)) {
          if (!pool.legal(other) || !apart(other)) continue;
          const value = valueOf(other);
          if (value > top) { top = value; next = other; }
        }
        if (!next) break;
        deck = next;
      }
      if (deck && apart(deck)) chosen.push(deck);
    }
  };

  /* Scouting. */
  let scouts = firstDecks(pool, request, templates, Math.round(90 * effort), roll);
  // A small collection may not have a real team yet: then its closest one will do.
  const issues: string[] = [];
  while (scouts.length < 4 && Number.isFinite(pool.team)) {
    pool.team = pool.team > 0 ? pool.team - 0.15 : -Infinity;
    if (!issues.length) issues.push("Your cards cannot make a deck with that much teamwork yet. These come as close as they can.");
    scouts = firstDecks(pool, request, templates, Math.round(90 * effort), roll);
  }
  const untested = request.include.filter((id) => !pool.byId.has(id) && request.cards.some((card) => card.id === id)).map((id) => CARD_FACTS[id]?.name ?? "a new card");
  if (untested.length) issues.push(`Test matches cannot play ${untested.join(" and ")} yet, so these decks leave ${untested.length === 1 ? "it" : "them"} out.`);
  if (pool.lacking.length) issues.push(`None of your cards ${pool.lacking.join(", or ")}. The decks do without it.`);
  if (!scouts.length) {
    empty.issues.push(eligible < 8
      ? `Only ${eligible} of your cards fit these settings. A deck needs 8: lower the minimum card level or allow more cards.`
      : request.rules
        ? "No deck keeps all the rules of this builder with these settings. Lower the minimum card level or remove a card you asked for."
        : "No legal deck fits all of these settings. Raise the elixir limit, choose another playstyle or remove a card you asked for.");
    return empty;
  }
  const rounds = 6, perRound = Math.round(44 * effort);
  await playAll(scouts, 1);
  tell("scouting", 0.2);

  /* Improving: from the best decks so far, try the changes that promise most. */
  for (let step = 0; step < rounds; step++) {
    const known = [...tallies.values()].map(({ deck }) => ({ deck, value: valueOf(deck) })).sort((a, b) => b.value - a.value);
    const parents: typeof known = [];
    for (const entry of known) {
      // Several different ideas are kept alive in the first rounds.
      if (parents.every((other) => shared(other.deck, entry.deck) <= (step < 3 ? 6 : 7))) parents.push(entry);
      if (parents.length >= 14) break;
    }
    const seen = new Set(tallies.keys()), found = new Map<string, { deck: Option[]; value: number; from: number }>();
    parents.forEach((parent, from) => {
      const near: { deck: Option[]; value: number }[] = [];
      for (const deck of steps(pool, parent.deck)) {
        if (!pool.legal(deck)) continue;
        near.push({ deck, value: valueOf(deck) });
      }
      near.sort((a, b) => b.value - a.value);
      for (const item of near.slice(0, 40)) { const key = keyOf(item.deck); if (!seen.has(key)) found.set(key, { ...item, from }); }
      // Two changes at once reach decks that one change cannot improve.
      for (const item of near.slice(0, 5)) for (const deck of steps(pool, item.deck)) {
        if (roll() > 0.12 || !pool.legal(deck)) continue;
        const key = keyOf(deck);
        if (!seen.has(key) && !found.has(key)) found.set(key, { deck, value: valueOf(deck), from });
      }
    });
    const shortlist = [...found.values()].sort((a, b) => b.value - a.value).slice(0, 260)
      .map((item) => ({ ...item, hope: item.value + WIN_WEIGHTS.margin * guess.doubt(item.deck) * (step < rounds - 1 ? 0.8 : 0.2) }))
      .sort((a, b) => b.hope - a.hope);
    const next: Option[][] = [], used = new Map<number, number>();
    for (const item of shortlist) {
      if ((used.get(item.from) ?? 0) >= Math.ceil(perRound / 3)) continue;
      used.set(item.from, (used.get(item.from) ?? 0) + 1);
      next.push(item.deck);
      if (next.length >= perRound) break;
    }
    if (!next.length) break;
    await playAll(next, 1);
    tell("improving", 0.2 + (0.5 * (step + 1)) / rounds);
  }

  /* Final: fresh matches for the best decks, and for really different ones. */
  const order = [...tallies.values()].map(({ deck }) => ({ deck, value: valueOf(deck) })).sort((a, b) => b.value - a.value);
  const finalists: Option[][] = order.slice(0, 10).map((entry) => entry.deck), different: Option[][] = [];
  for (const { deck } of order) {
    if (different.every((other) => shared(other, deck) <= 5)) { different.push(deck); if (!finalists.includes(deck)) finalists.push(deck); }
    if (different.length >= 12) break;
  }
  const seedOf = (n: number) => request.seed + 500000003 + n * 15485863;
  const semi = await play({ decks: finalists.map((deck) => toFighter(deck, tower)), against: everyone, rounds: 2, seed: seedOf(1) });
  semi.forEach((tally, i) => { matches += tally.games; guess.add(finalists[i], fieldAverage(tally.margins, rivals), tally.games); });
  guess.learn();
  tell("final", 0.82);
  const ranked = finalists.map((deck) => ({ deck, value: valueOf(deck) })).sort((a, b) => b.value - a.value);
  const chosen: Option[][] = [];
  // Three may be close relatives of the best deck; after that, only really different ones.
  const fresh = (deck: Option[]) => chosen.every((other) => shared(other, deck) <= (chosen.length < 3 ? 6 : 5));
  for (const { deck } of ranked) {
    if (chosen.length >= Math.min(8, wanted)) break;
    if (fresh(deck)) chosen.push(deck);
  }
  if (wanted > chosen.length) fill(chosen, wanted);
  const entries: Fighter[] = chosen.map((deck) => toFighter(deck, tower));
  if (request.current) entries.push(request.current);
  const last = wanted > 12 ? 2 : Math.max(3, Math.round(5 * effort));
  const results = await play({ decks: entries, against: everyone, rounds: last, seed: seedOf(2) });
  const done = results.map((tally, i): ForgeDeck => {
    matches += tally.games;
    const versus = chancesAgainst(entries[i], rivals, tally.margins, skill);
    return { fighter: entries[i], versus, chance: fieldAverage(versus, rivals), tally };
  });
  const current = request.current ? done.pop()! : null;
  done.sort((a, b) => b.chance - a.chance);
  // A long list ends where decks start to lose more than they win, but never before the tenth.
  while (done.length > 10 && done[done.length - 1].chance < 0.5) done.pop();

  /* The same deck with the player's other tower troops. */
  const towers: ForgeResult["towers"] = [];
  if (request.towers.length > 1 && done[0]) {
    const tries = request.towers.map((own) => ({ ...done[0].fighter, tower: own }));
    const outcome = await play({ decks: tries, against: everyone, rounds: 3, seed: seedOf(3) });
    outcome.forEach((tally, i) => {
      matches += tally.games;
      towers.push({ ...request.towers[i], chance: fieldAverage(chancesAgainst(tries[i], rivals, tally.margins, skill), rivals) });
    });
    towers.sort((a, b) => b.chance - a.chance);
  }
  tell("final", 1);
  return { decks: done, current, towers, matches, tried: tallies.size, eligible, skill, issues };
}

/** The best cards to put in one place of a finished deck, each tested in real simulated matches. */
export type SwapOption = { id: number; form: Form; level: number; chance: number; gain: number };
export async function forgeSwaps(request: ForgeRequest, fighter: Fighter, cardId: number, skill: number, play: PlayMatches): Promise<SwapOption[]> {
  const poolFor = (wish: Partial<ForgeRequest>) => {
    const made = new Pool({ ...request, ...wish, include: request.include.filter((id) => id !== cardId) });
    // A deck that comes from a small collection may already be below the teamwork asked for.
    made.team = Math.min(made.team, teamOf(fighter.cards));
    return made;
  };
  const strict = poolFor({}), now = fighter.cards.flatMap((card) => strict.byId.get(card.id)?.find((option) => option.form === card.form) ?? []);
  // The elixir limit and the playstyle still hold, unless the player's own changes have left them behind.
  const pool = strict.legal(now) ? strict : poolFor({ style: "any", maxElixir: 9 });
  const find = (id: number, form: Form) => pool.byId.get(id)?.find((option) => option.form === form);
  const rest = fighter.cards.filter((card) => card.id !== cardId).flatMap((card) => find(card.id, card.form) ?? []);
  if (rest.length !== 7) return [];
  const old = fighter.cards.find((card) => card.id === cardId)!;
  // Without playing, only a rough order is possible: level, known strength, and the same job as the old card.
  const from = find(old.id, old.form), job = (card: Option) => from
    ? (card.spell === from.spell ? 0.12 : 0) + (card.building === from.building ? 0.06 : 0) + (card.attacker === from.attacker ? 0.12 : 0) + (card.air || !from.air ? 0.05 : 0) - Math.abs(card.cost - from.cost) * 0.02 : 0;
  const options = pool.options
    .filter((card) => card.id !== cardId && !rest.some((other) => other.id === card.id) && pool.legal([...rest, card]))
    .sort((a, b) => b.value + job(b) - a.value - job(a));
  const seen = new Set<number>(), tries = options.filter((card) => !seen.has(card.id) && seen.add(card.id)).slice(0, 14);
  const decks: Fighter[] = [fighter, ...tries.map((card): Fighter => ({ tower: fighter.tower, cards: fighter.cards.map((other) => (other.id === cardId ? { id: card.id, level: card.level, form: card.form } : other)) }))];
  const tallies = await play({ decks, against: request.rivals.map((_, i) => i), rounds: 2, seed: request.seed + 700000001 });
  const chances = tallies.map((tally, i) => fieldAverage(chancesAgainst(decks[i], request.rivals, tally.margins, skill), request.rivals));
  return tries.map((card, i) => ({ id: card.id, form: card.form, level: card.level, chance: chances[i + 1], gain: chances[i + 1] - chances[0] })).sort((a, b) => b.gain - a.gain);
}
/** One deck, tested like the finalists: for a deck the player has changed. */
export async function forgeOne(request: Pick<ForgeRequest, "rivals" | "seed">, fighter: Fighter, skill: number, play: PlayMatches): Promise<ForgeDeck> {
  const [tally] = await play({ decks: [fighter], against: request.rivals.map((_, i) => i), rounds: 5, seed: request.seed + 500000003 + 2 * 15485863 });
  const versus = chancesAgainst(fighter, request.rivals, tally.margins, skill);
  return { fighter, versus, chance: fieldAverage(versus, request.rivals), tally };
}

/**
 * What each change of one deck is worth: the same deck with one card, form or tower better, played
 * against the same opponents with the same dice.
 */
export type TrialResult = {
  chance: number; skill: number; matches: number;
  /** Win chance and simulated tower lead gained by each change, and how unsure the lead is. */
  gains: { chance: number; lead: number; doubt: number }[];
};
export async function forgeTrials(request: Pick<ForgeRequest, "rivals" | "seed" | "effort">, base: Fighter, changes: readonly Fighter[], play: PlayMatches, report: (progress: ForgeProgress) => void = () => {}): Promise<TrialResult> {
  const { rivals, seed } = request, everyone = rivals.map((_, i) => i), skill = await skillFrom(rivals, levelOf(base.cards), play, seed + 11);
  // The deck as it is plays twice as often: every change is measured against it.
  const decks = [base, base, ...changes], parts = 6, rounds = Math.max(2, Math.round(5 * request.effort));
  const totals = decks.map(() => rivals.map(() => 0)), leads: number[][] = decks.map(() => []);
  let matches = 0;
  for (let part = 0; part < parts; part++) {
    // Two halves with different dice, so that the two copies of the deck do not play the same matches.
    const [own, rest] = await Promise.all([
      play({ decks: [base], against: everyone, rounds, seed: seed + 900000011 + part * 1299709 }),
      play({ decks: decks.slice(1) as Fighter[], against: everyone, rounds, seed: seed + 600000007 + part * 1299709 }),
    ]);
    [...own, ...rest].forEach((tally, i) => {
      matches += tally.games;
      leads[i].push(fieldAverage(tally.margins, rivals));
      tally.margins.forEach((margin, k) => { totals[i][k] += margin / parts; });
    });
    report({ stage: "final", share: (part + 1) / parts, matches, decks: changes.length, best: null });
  }
  const normal = totals[0].map((value, i) => (value + totals[1][i]) / 2), usual = fieldAverage(normal, rivals), chance = chanceNow(base, rivals, normal, skill);
  return {
    chance, skill, matches,
    gains: changes.map((fighter, i) => {
      const margins = totals[i + 2], values = leads[i + 2], mean = fieldAverage(margins, rivals);
      const spread = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, parts - 1) / parts);
      return { chance: chanceNow(fighter, rivals, margins, skill) - chance, lead: mean - usual, doubt: spread * Math.sqrt(1.5) };
    }),
  };
}
