import { Arena, LANES, STYLE, type Ent, type Outcome, type Side, type Unit } from "./arena";
import { cyclesOf, playFor, towerFor, type Form, type Play, type TowerSpec } from "./cards";

/** A deck ready to fight: eight cards with their level and the form they are equipped in. */
export type FighterCard = { id: number; level: number; form: Form };
export type Fighter = { cards: FighterCard[]; tower: { id: number; level: number } };

/* ---------- One card against one other ---------- */

/** Damage a card does to a tower when nobody answers it, as a share of that tower. More than 1 is overkill. */
const alone = new Map<number, number>();
/** Share of that damage a defender prevents, from 0 to 1. */
const against = new Map<number, number>();

function placeAttack(arena: Arena, play: Play) {
  const x = LANES[0];
  if (play.anywhere) return arena.deploy(1, play, 0, x, 8.2);
  return arena.deploy(1, play, 0, x, play.siege ? 18 : 17.6);
}
function duel(attacker: Play, defender: Play | null, tower: TowerSpec): number {
  // The tower gets spare health, so that stopping half of an overwhelming attack still counts as half.
  const arena = new Arena([{ ...tower, hp: tower.hp * SPARE }, tower]);
  arena.elixir = [4, 4];
  const unit = placeAttack(arena, attacker), mine = arena.ents[0][0];
  let placed = !defender;
  for (let tick = 0; tick < 150; tick++) {
    if (!placed && tick >= 5) {
      const lead = front(unit, 0);
      if (defender!.kind === "building") { arena.deploy(0, defender!, 0, 7.5, 10.5); placed = true; }
      else if (lead && (lead.y < 15.5 || tick > 22 || attacker.siege)) {
        if (defender!.spell) arena.deploy(0, defender!, 0, lead.x, lead.y - (lead.spec.speed ? 0.8 : 0));
        else if (defender!.siege) arena.deploy(0, defender!, 0, 6.5, 9);
        else {
          const far = defender!.units[0].unit.range > 3;
          arena.deploy(0, defender!, 0, far ? 7 : Math.min(8, lead.x + 1), far ? 8 : Math.max(7, Math.min(14, lead.y - 1)));
        }
        placed = true;
      }
    }
    arena.step();
    if (mine.dead) break;
    if (tick > 20 && !unit.alive.length && !arena.casts.length) break;
  }
  return (1 - Math.max(0, mine.hp) / mine.max) * SPARE;
}
const SPARE = 2;
export function threatOf(play: Play, tower: TowerSpec): number {
  const key = play.uid * 1024 + tower.uid;
  let value = alone.get(key);
  if (value === undefined) {
    alone.set(key, (value = play.spell && !play.spell.units.length ? 0 : duel(play, null, tower)));
    // Notes on a card alone are kept under a negative key.
    log?.keys.push(-key); log?.values.push(value);
  }
  return value;
}
export function answerTo(play: Play, threat: Play, tower: TowerSpec): number {
  const key = (play.uid * 16384 + threat.uid) * 1024 + tower.uid;
  let value = against.get(key);
  if (value === undefined) {
    const open = threatOf(threat, tower);
    value = open < 0.02 ? 0 : Math.max(0, Math.min(1, 1 - duel(threat, play, tower) / open));
    against.set(key, value);
    log?.keys.push(key); log?.values.push(value);
  }
  return value;
}

/** Fights are judged at a tower of an even level: close enough, and far fewer different fights to work out. */
const judged = (tower: TowerSpec) => towerFor(tower.id, Math.max(2, 2 * Math.round(tower.level / 2)));

/** What one player has worked out about fights, so others need not do it again. */
export type Notes = { keys: number[]; values: number[] };
let log: Notes | null = null;
/** Judges every fight between the cards of two decks, both ways, and returns what was new. */
export function study(own: Fighter, foes: readonly Fighter[]): Notes {
  const plays = (fighter: Fighter) => fighter.cards.flatMap((card) => (card.form === "evolution" ? ["base", "evolution"] as Form[] : [card.form]).flatMap((form) => playFor(card.id, card.level, form) ?? []));
  const notes: Notes = { keys: [], values: [] }, mine = plays(own), home = judged(towerFor(own.tower.id, own.tower.level));
  log = notes;
  for (const foe of foes) {
    const away = judged(towerFor(foe.tower.id, foe.tower.level));
    for (const theirs of plays(foe)) for (const card of mine) { answerTo(card, theirs, home); answerTo(theirs, card, away); }
  }
  log = null;
  return notes;
}
export function takeNotes({ keys, values }: Notes) {
  for (let i = 0; i < keys.length; i++) if (keys[i] < 0) alone.set(-keys[i], values[i]); else against.set(keys[i], values[i]);
}

/** The troop of a card that is closest to a side's towers. */
function front(unit: Unit, side: Side): Ent | null {
  let best: Ent | null = null;
  for (const ent of unit.alive) if (!best || (side ? ent.y > best.y : ent.y < best.y)) best = ent;
  return best;
}
const health = (unit: Unit) => { let sum = 0; for (const ent of unit.alive) sum += ent.hp + ent.shield; return unit.full ? Math.min(1, sum / unit.full) : 0; };

/* ---------- A player ---------- */

type Slot = { base: Play; special: Play | null; form: Form; cycles: number; played: number };
/** 32-bit generator, so a match can be repeated exactly. */
export const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

class Brain {
  slots: Slot[];
  queue: number[];
  /** The tower as this player judges fights at it, see `judged`. */
  eye: TowerSpec;
  constructor(public side: Side, fighter: Fighter, public tower: TowerSpec, private roll: () => number) {
    this.eye = judged(tower);
    this.slots = fighter.cards.flatMap((card) => {
      const base = playFor(card.id, card.level, card.form === "hero" ? "hero" : "base");
      if (!base) return [];
      const special = card.form === "evolution" ? playFor(card.id, card.level, "evolution") : null;
      return [{ base, special, form: card.form, cycles: cyclesOf(card.id), played: 0 }];
    });
    this.queue = this.slots.map((_, i) => i);
    for (let i = this.queue.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; }
  }
  /** The next copy of a card: evolved once it has been played often enough. */
  copy(slot: Slot) { return slot.special && slot.played >= slot.cycles ? slot.special : slot.base; }

  think(arena: Arena, foe: Brain) {
    const { side } = this, other = (side ? 0 : 1) as Side, elixir = arena.elixir[side], pace = arena.pace();
    const hand = this.queue.slice(0, 4);
    if (!hand.some((i) => this.slots[i].base.cost <= elixir)) return;
    const mineAt = (ent: Ent) => (side ? 32 - ent.y : ent.y);
    const ownTowers = arena.ents[side], foeTowers = arena.ents[other];
    const worth = (tower: Ent) => (tower.dead ? 0 : STYLE.tower * (arena.now >= 180 ? STYLE.early : 1) * (0.7 + 0.6 * (1 - tower.hp / tower.max)));
    // Elixir gets cheaper as it flows faster and as the bar fills up.
    const price = STYLE.price[pace - 1] * (elixir > 9 ? STYLE.full : elixir > 7.5 ? STYLE.high : 1);

    /* What is coming at us, per lane, after what already defends. */
    const threats: { unit: Unit; lane: 0 | 1; size: number; lead: Ent; left: number }[] = [];
    for (const unit of arena.units[other]) {
      if (!unit.alive.length || unit.slot < 0) continue;
      const lead = front(unit, side)!, at = mineAt(lead);
      if (at > STYLE.notice && !(unit.play.siege && at < 20.5)) continue;
      const base = threatOf(unit.play, this.eye);
      const size = Math.min(1.3, Math.max(base, 0.12)) * health(unit) * worth(ownTowers[lead.lane].dead ? ownTowers[2] : ownTowers[lead.lane]);
      if (size > 0.25) threats.push({ unit, lane: lead.lane, size, lead, left: 1 });
    }
    if (threats.length) for (const unit of arena.units[side]) {
      if (!unit.alive.length || unit.slot < 0 || unit.play.kind === "spell") continue;
      const lead = unit.alive[0], at = mineAt(lead);
      if (at > 16.5) continue;
      const strength = health(unit);
      // One defender cannot stop everything at once: it is spent on the biggest threat first.
      let spare = 1;
      for (const t of threats) {
        if (t.lane !== lead.lane && !(unit.play.kind === "building")) continue;
        const stops = answerTo(unit.play, t.unit.play, this.eye) * strength * spare;
        t.left *= 1 - stops;
        spare *= 1 - 0.6 * stops;
      }
    }

    let best: { slot: number; play: Play; x: number; y: number; use: number } | null = null;
    const offer = (slot: number, play: Play, x: number, y: number, use: number) => {
      use += this.roll() * STYLE.dice;
      if (use > (best?.use ?? 0.15)) best = { slot, play, x, y, use };
    };
    const rush = arena.elixir[side] - arena.elixir[other];
    for (const i of hand) {
      const slot = this.slots[i], play = this.copy(slot);
      if (play.cost > elixir) continue;
      const cost = play.cost * price * (play.spell && !play.spell.units.length ? STYLE.spells : 1);

      if (play.spell) {
        const s = play.spell;
        if (s.dmg || s.stun) {
          for (const unit of arena.units[other]) for (let k = 0; k < unit.alive.length; k += 3) {
            const at = unit.alive[k];
            const value = this.spellValue(arena, play, at.x, at.y, worth);
            const lead = at.spec.speed && !at.fighting ? at.spec.speed * s.delay * 0.8 : 0;
            offer(i, play, at.x, at.y + (side ? lead : -lead) * (mineAt(at) > 8 ? 1 : 0), value - cost);
          }
          // Chip damage, and finishing a tower that one spell can take.
          for (const tower of foeTowers.slice(0, 3)) {
            if (tower.dead || (tower.tower === 2 && !foeTowers[0].dead && !foeTowers[1].dead)) continue;
            if (s.towerDmg >= tower.hp) offer(i, play, tower.x, tower.y, 40);
            else if (!s.units.length) offer(i, play, tower.x, tower.y, (s.towerDmg / tower.max) * worth(tower) * (pace === 3 ? 1.5 : 1) * STYLE.chip - cost);
          }
        }
        if (s.rage || s.clone) {
          for (const unit of arena.units[side]) {
            const lead = unit.alive[0];
            if (!lead || unit.play.kind !== "troop" || mineAt(lead) < 13) continue;
            let near = 0;
            for (const mate of arena.units[side]) if (mate.alive.length && Math.abs(mate.alive[0].x - lead.x) + Math.abs(mate.alive[0].y - lead.y) < 4) near += mate.play.cost * health(mate);
            offer(i, play, lead.x, lead.y, near * (s.clone ? 0.45 : 0.4) - cost);
          }
        }
        if (!s.units.length) continue;
      }

      const defends = play.kind !== "spell" ? threats : [];
      for (const lane of [0, 1] as const) {
        let saved = 0, lead: Ent | null = null, biggest = 0, spare = 1;
        for (const t of defends) {
          if (t.lane !== lane && play.kind !== "building") continue;
          const open = t.size * t.left;
          const stops = answerTo(play, t.unit.play, this.eye) * spare;
          saved += open * stops;
          spare *= 1 - 0.5 * stops;
          if (open > biggest) { biggest = open; lead = t.lead; }
        }
        if (lead && saved > 0.2) {
          const at = this.guardSpot(play, lead, lane, mineAt(lead));
          // A troop that defends well usually survives and walks on.
          offer(i, play, at.x, arena.fy(side, at.y), saved - cost + (play.kind === "troop" ? play.cost * STYLE.survivor : 0));
        }
      }

      if (play.name === "Elixir Collector") { if (!threats.length && elixir > 7 && pace < 3) offer(i, play, 9, arena.fy(side, 5), 1.6); continue; }
      if (play.kind === "building" && !play.siege && !play.anywhere) {
        // With a full bar a building may as well stand ready.
        if (elixir > 9.6 && !threats.length) offer(i, play, 9 + (arena.now % 2 > 1 ? 1.5 : -1.5), arena.fy(side, 10.5), 0.25);
        continue;
      }

      /* Attack. */
      const danger = threats.reduce((sum, t) => sum + t.size * t.left, 0);
      for (const lane of [0, 1] as const) {
        const goal = foeTowers[lane].dead ? foeTowers[2] : foeTowers[lane];
        const reach = Math.min(1.2, threatOf(play, foe.eye));
        let push = 0, wall = 0, tank: Ent | null = null;
        for (const unit of arena.units[other]) if (unit.alive.length && unit.slot >= 0) {
          const lead = unit.alive[0], at = mineAt(lead);
          if (at > 14 && (lead.lane === lane || unit.play.kind === "building")) wall += health(unit) * answerTo(unit.play, play, foe.eye);
        }
        for (const unit of arena.units[side]) {
          if (!unit.alive.length || unit.play.kind !== "troop") continue;
          const lead = unit.alive[0];
          if (lead.lane !== lane) continue;
          push += health(unit) * unit.play.cost;
          if (lead.hp > 900 && lead.spec.speed && (!tank || mineAt(lead) > mineAt(tank))) tank = lead;
        }
        const through = Math.min(0.85, STYLE.through + STYLE.rush * rush + STYLE.push * push + (pace === 3 ? 0.08 : 0)) * (1 - STYLE.wall * Math.min(1, wall));
        const helper = tank && mineAt(tank) > 8 && !play.anywhere && !play.siege ? play.cost * STYLE.helper : 0;
        const slow = play.kind === "troop" && play.units[0].unit.speed < 1 && play.units[0].unit.hp > 1500;
        const use = reach * worth(goal) * through + helper - cost - danger * STYLE.danger - STYLE.reserve * Math.max(0, 3 - (elixir - play.cost)) * (pace === 1 ? 1 : 0.5);
        const spot = this.attackSpot(play, lane, slow && pace < 3 && elixir > 8.5, tank ? mineAt(tank) : 0);
        offer(i, play, spot.x, arena.fy(side, spot.y), use);
        // Nothing useful to do and a full bar: start something at the back instead of wasting elixir.
        if (elixir > 9.6 && !threats.length && play.kind === "troop" && !play.anywhere) offer(i, play, lane ? 12 : 6, arena.fy(side, 2), 0.3 + reach * 2 - play.cost * 0.05);
      }
    }
    if (!best) return;
    const { slot, play, x, y } = best as { slot: number; play: Play; x: number; y: number };
    arena.elixir[side] -= play.cost;
    arena.deploy(side, play, slot, x, y);
    const card = this.slots[slot];
    card.played = play === card.special ? 0 : card.played + 1;
    this.queue.splice(this.queue.indexOf(slot), 1);
    this.queue.push(slot);
  }

  private spellValue(arena: Arena, play: Play, x: number, y: number, worth: (tower: Ent) => number) {
    const s = play.spell!, foes = arena.ents[this.side ? 0 : 1];
    let value = 0, count = 0;
    for (const ent of foes) {
      if (ent.dead || (ent.spec.air && s.groundOnly)) continue;
      const reach = s.radius + ent.spec.size * 0.5;
      if ((ent.x - x) ** 2 + (ent.y - y) ** 2 > reach * reach) continue;
      count++;
      if (count > s.most) break;
      if (ent.tower) { value += (s.towerDmg / ent.max) * worth(ent); continue; }
      if (!ent.unit?.full) continue;
      const share = ((ent.hp + ent.shield) / ent.unit.full) * ent.unit.play.cost;
      const done = Math.min(1, (s.dmg * (ent.spec.building ? s.buildings : 1)) / (ent.hp + ent.shield));
      value += share * (done >= 1 ? 1 : done * STYLE.partly);
      if (s.stun >= 1) value += Math.min(3, share) * 0.2 * s.stun;
      if (s.pull || s.slow) value += share * 0.12;
    }
    return s.crowd && count > 1 ? value * (count < 5 ? 0.45 : 0.22) : value;
  }

  private guardSpot(play: Play, lead: Ent, lane: 0 | 1, at: number) {
    const inward = lane ? -1 : 1;
    if (play.kind === "building") return { x: 9 - inward * 1.5, y: play.siege ? 9 : 10.5 };
    if (play.units[0].unit.range > 3) return { x: LANES[lane] + inward * 3.5, y: Math.max(3, Math.min(8, at - 5)) };
    return { x: Math.max(1, Math.min(17, lead.x + inward * 0.8)), y: Math.max(4, Math.min(14.5, at - 1)) };
  }
  private attackSpot(play: Play, lane: 0 | 1, back: boolean, tank: number) {
    if (play.anywhere) return { x: LANES[lane] + (lane ? 1 : -1), y: 24.6 };
    if (play.siege) return { x: LANES[lane] + (lane ? -1 : 1), y: 14.3 };
    if (tank > 8) return { x: LANES[lane], y: Math.max(3, Math.min(14.5, tank - 3)) };
    return back ? { x: lane ? 12 : 6, y: 2 } : { x: LANES[lane], y: 14.5 };
  }
}

/** Plays one full match. The same seed gives the same match. */
export function playMatch(a: Fighter, b: Fighter, seed = 1): Outcome {
  const roll = dice(seed), towers: [TowerSpec, TowerSpec] = [towerFor(a.tower.id, a.tower.level), towerFor(b.tower.id, b.tower.level)];
  const arena = new Arena(towers);
  const brains = [new Brain(0, a, towers[0], roll), new Brain(1, b, towers[1], roll)] as const;
  let tick = Math.floor(roll() * 3);
  while (!arena.finished()) {
    arena.step();
    tick++;
    if (tick % 3 === 0) {
      const first = (tick / 3) % 2;
      brains[first].think(arena, brains[1 - first]);
      brains[1 - first].think(arena, brains[first]);
    }
  }
  return arena.outcome();
}
