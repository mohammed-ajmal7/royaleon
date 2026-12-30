import type { Blast, Play, Spec, SpellSpec, TowerSpec } from "./cards";

/**
 * A Clash Royale match, played out: 18 × 32 tiles, two lanes, a river with two bridges, six towers.
 * Side 0 defends low y, side 1 high y. The arena knows only the rules; `Brain` decides what is played.
 */
const STEP = 0.2;
/** How the two simulated players behave. Chosen so that simulated matches agree best with real ones. */
export const STYLE = {
  tower: 10, price: [0.85, 0.7, 0.55], full: 0.35, high: 0.7, dice: 0.05,
  through: 0.1, rush: 0.035, push: 0.03, helper: 0, danger: 1.5, survivor: 0.12,
  chip: 1, partly: 0.8, spells: 1, notice: 19.5, ability: 1.1, early: 1.6, wall: 0.6, reserve: 0.25,
};
export const LANES = [3.5, 14.5] as const;
const RIVER = [15, 17] as const;
const TOWER_Y = 6.5;
const KING_Y = 3;
export type Side = 0 | 1;

/** One card on the field: all troops that came from it, so its owner and the opponent can judge what is left of it. */
export type Unit = {
  side: Side; play: Play; slot: number; lane: 0 | 1;
  /** Health of all its troops when it was played, and now. */
  full: number; alive: Ent[];
  tower: number; value: number;
};

export class Ent {
  x: number; y: number; hp: number; max: number; shield: number;
  wait: number; target: Ent | null = null; active: number;
  stunned = 0; slowed = 0; slowBy = 0; raged = 0; run = 0; focus = 0; lane: 0 | 1; dead = false;
  fighting = false; seen = false; half = false; stopped = false;
  born: number[]; made = 0; armWait = 0; parryAt = 0; scan = 0;
  power = 1; guard = 1; boost = 0; abilityAt: number; spent = false; taunted = 0; cursed = 0; curse: Spec | null = null; curser: Side = 0;
  ox: number; oy: number;
  constructor(public side: Side, public spec: Spec, x: number, y: number, now: number, public unit: Unit | null, public tower: 0 | 1 | 2 = 0) {
    this.x = x; this.y = y; this.hp = spec.hp; this.max = spec.hp; this.shield = spec.shield;
    this.active = now + spec.deploy; this.wait = spec.first; this.lane = x < 9 ? 0 : 1;
    this.born = spec.births.map((b) => now + spec.deploy + (b.when === "time" ? b.first : 0));
    this.abilityAt = now + spec.deploy + 1.5; this.armWait = spec.arm?.hit ?? 0;
    this.ox = 0; this.oy = 0;
  }
}

type Cast = { at: number; side: Side; spell: SpellSpec; x: number; y: number; hits: number; every: number; unit: Unit | null; drops: { unit: Spec; left: number; every: number; next: number; spread: number }[] };
export type Outcome = {
  winner: Side | -1; crowns: [number, number]; time: number;
  /** Tower health left, 0–3 per side. */
  towers: [number, number];
  /** Tower damage and elixir value destroyed per deck slot. */
  work: [Float64Array, Float64Array]; harm: [Float64Array, Float64Array];
};

const towerSpec = (hp: number, dmg: number, hit: number, range: number): Spec => ({
  name: "Tower", hp, shield: 0, dmg, towerDmg: 0, hit, first: 0.3, ramp: null, speedUp: 0, range, min: 0, speed: 0, size: 1.4, air: false, hitsAir: true, hitsGround: true,
  buildingsOnly: false, building: true, life: 0, deploy: 0, splash: 0, chain: 0, stun: 0, slow: 0, slowFor: 0, charge: 0, dash: 0, once: false, hop: false, hidden: false,
  guard: 0, thorns: 0, parry: 0, killHeal: 0, hitHeal: 0, mend: 0, enrage: 0, keepRamp: false, landing: null, death: null, births: [], arm: null, ability: null,
  gift: 0, income: 0, rageOnDeath: 0, stopsAtHalf: false, chargesAtHalf: false, pull: 0,
});

export class Arena {
  now = 0;
  /** Left tower, right tower, king, then everything else. */
  ents: [Ent[], Ent[]] = [[], []];
  units: [Unit[], Unit[]] = [[], []];
  casts: Cast[] = [];
  elixir: [number, number] = [5, 5];
  leaked: [number, number] = [0, 0];
  crowns: [number, number] = [0, 0];
  over = false;
  work: [Float64Array, Float64Array] = [new Float64Array(8), new Float64Array(8)];
  harm: [Float64Array, Float64Array] = [new Float64Array(8), new Float64Array(8)];
  constructor(public towers: [TowerSpec, TowerSpec]) {
    for (const s of [0, 1] as const) {
      const t = towers[s], side = towerSpec(t.hp, t.dmg, t.hit, t.range), king = towerSpec(t.kingHp, t.kingDmg, 1, 7);
      this.ents[s].push(new Ent(s, side, LANES[0], this.fy(s, TOWER_Y), 0, null, 1), new Ent(s, side, LANES[1], this.fy(s, TOWER_Y), 0, null, 1), new Ent(s, king, 9, this.fy(s, KING_Y), 0, null, 2));
    }
  }
  /** A row counted from a side's own end of the arena. */
  fy(side: Side, y: number) { return side ? 32 - y : y; }
  /** 1 for two minutes, 2 up to minute four, 3 for the last one. */
  pace() { return this.now < 120 ? 1 : this.now < 240 ? 2 : 3; }

  deploy(side: Side, play: Play, slot: number, x: number, y: number) {
    const unit: Unit = { side, play, slot, lane: x < 9 ? 0 : 1, full: 0, alive: [], tower: 0, value: play.cost };
    if (play.spell) {
      const s = play.spell;
      this.casts.push({ at: this.now + s.delay, side, spell: s, x, y, hits: s.hits, every: s.hits > 1 ? s.over / s.hits : 0, unit,
        drops: s.units.map((d) => ({ unit: d.unit, left: d.count, every: d.over ? d.over / d.count : 0, next: this.now + s.delay, spread: d.spread })) });
    }
    for (const group of play.units) this.spawn(side, group.unit, group.count, x, y, unit, group.spread);
    this.units[side].push(unit);
    return unit;
  }

  spawn(side: Side, spec: Spec, count: number, x: number, y: number, unit: Unit | null, spread = 0.8) {
    const n = Math.max(1, Math.round(count)), part = count / n;
    for (let i = 0; i < n; i++) {
      const turn = (i / n) * 6.283 + 0.7, r = n > 1 ? spread * (i % 2 ? 1 : 0.6) : 0;
      const ent = new Ent(side, spec, Math.max(0.5, Math.min(17.5, x + Math.cos(turn) * r)), Math.max(0.5, Math.min(31.5, y + Math.sin(turn) * r)), this.now, unit);
      ent.lane = x < 9 ? 0 : 1;
      if (n > 1) { ent.ox = Math.cos(turn) * Math.min(0.9, r); ent.oy = Math.sin(turn) * Math.min(0.9, r); }
      if (part !== 1) { ent.hp *= part; ent.max *= part; }
      if (unit) { unit.alive.push(ent); unit.full += ent.hp + ent.shield; }
      this.ents[side].push(ent);
    }
  }

  private blast(side: Side, b: Blast, x: number, y: number, air: boolean, unit: Unit | null) {
    const foes = this.ents[side ? 0 : 1];
    for (let i = 0; i < foes.length; i++) {
      const foe = foes[i];
      if (foe.dead || (foe.spec.air && !air)) continue;
      const dx = foe.x - x, dy = foe.y - y, reach = b.radius + foe.spec.size;
      if (dx * dx + dy * dy > reach * reach) continue;
      if (b.stun && !foe.tower) this.stun(foe, b.stun);
      if (b.slow && !foe.tower) { foe.slowed = this.now + b.slow; foe.slowBy = 0.35; }
      this.hurt(foe, foe.tower ? b.towerDmg : b.dmg, unit);
    }
  }
  private stun(ent: Ent, time: number) {
    if (this.now + time > ent.stunned) ent.stunned = this.now + time;
    ent.focus = 0; ent.run = 0;
    // A stun makes most troops start their next hit again.
    if (ent.spec.hit > 1.5) ent.wait = Math.max(ent.wait, ent.spec.first);
  }

  hurt(ent: Ent, amount: number, by: Unit | null) {
    if (ent.dead || amount <= 0) return;
    if (ent.boost > this.now) amount *= ent.guard;
    if (ent.spec.guard && !ent.fighting) amount *= 1 - ent.spec.guard;
    if (ent.shield > 0) { ent.shield -= amount; if (ent.shield < 0) ent.shield = 0; ent.seen = true; return; }
    const dealt = amount < ent.hp ? amount : ent.hp;
    ent.hp -= amount;
    if (by && by.slot >= 0) {
      if (ent.tower) { this.work[by.side][by.slot] += dealt; by.tower += dealt; }
      else if (ent.unit && ent.unit.full > 0) this.harm[by.side][by.slot] += (dealt / ent.unit.full) * ent.unit.play.cost;
    }
    if (ent.hp <= 0) this.kill(ent);
  }

  kill(ent: Ent, quiet = false) {
    if (ent.dead) return;
    ent.dead = true;
    const { spec, side } = ent, foe = (side ? 0 : 1) as Side;
    if (ent.tower) {
      this.crowns[foe] = ent.tower === 2 ? 3 : this.crowns[foe] + 1;
      if (ent.tower === 2 || this.now >= 180) this.over = true;
      return;
    }
    if (ent.unit) ent.unit.alive = ent.unit.alive.filter((other) => other !== ent);
    if (spec.gift) this.elixir[foe] = Math.min(10, this.elixir[foe] + spec.gift);
    if (ent.cursed > this.now && ent.curse) this.spawn(ent.curser, ent.curse, 1, ent.x, ent.y, null);
    if (quiet) return;
    if (spec.death) this.blast(side, spec.death, ent.x, ent.y, true, ent.unit);
    if (spec.rageOnDeath) for (const mate of this.ents[side]) if (!mate.dead && (mate.x - ent.x) ** 2 + (mate.y - ent.y) ** 2 < 9) mate.raged = this.now + spec.rageOnDeath;
    for (const b of spec.births) if (b.when === "death") {
      const from = this.ents[side].length;
      this.spawn(side, b.unit, b.count, ent.x, ent.y, ent.unit, 0.9);
      for (let i = from; i < this.ents[side].length; i++) { this.ents[side][i].lane = ent.lane; this.ents[side][i].active = this.now + 0.3; }
    }
  }

  private canHit(ent: Ent, foe: Ent) {
    const s = ent.spec;
    if (foe.dead || (foe.spec.air && !s.hitsAir) || (s.buildingsOnly && !foe.spec.building)) return false;
    return !(foe.spec.hidden && !foe.fighting && !foe.seen);
  }

  private look(ent: Ent, foes: Ent[]) {
    const s = ent.spec, sight = ent.tower || s.building ? s.range : s.buildingsOnly ? 7.5 : Math.max(5.5, s.range);
    let best: Ent | null = null, near = sight + 1e-6;
    for (let i = 0; i < foes.length; i++) {
      const foe = foes[i];
      if (!this.canHit(ent, foe)) continue;
      const dx = foe.x - ent.x, dy = foe.y - ent.y;
      if (dx > near + 2 || dx < -near - 2 || dy > near + 2 || dy < -near - 2) continue;
      const d = Math.sqrt(dx * dx + dy * dy) - foe.spec.size - (ent.tower ? 0 : s.size * 0.5);
      if (d < near && (!s.min || d >= s.min)) { near = d; best = foe; }
    }
    return best;
  }

  private goal(ent: Ent, foes: Ent[]) {
    const lane = foes[ent.lane];
    return lane.dead ? foes[2] : lane;
  }

  private strike(ent: Ent, target: Ent) {
    const s = ent.spec, foes = this.ents[ent.side ? 0 : 1], { now } = this;
    let base = s.dmg, crown = s.towerDmg;
    if (s.ramp) { const d = ent.focus < 1.6 ? s.ramp[0] : ent.focus < 3.4 ? s.ramp[1] : s.ramp[2]; crown *= d / s.dmg; base = d; }
    if (s.charge && ent.run >= 2.5) { base *= s.charge; crown *= s.charge; }
    if (ent.boost > now) { base *= ent.power; crown *= ent.power; }
    if (target.spec.parry && !s.building && s.range < 2 && target.parryAt <= now) {
      target.parryAt = now + target.spec.parry;
      this.hurt(ent, base * 1.25, target.unit);
      return;
    }
    const chance = base > 0;
    if (chance && s.splash) {
      const { x, y } = target;
      for (let i = 0; i < foes.length; i++) {
        const foe = foes[i];
        if (foe.dead || (foe.spec.air && !s.hitsAir)) continue;
        const dx = foe.x - x, dy = foe.y - y, reach = s.splash + (foe === target ? 9 : foe.spec.size * 0.6);
        if (dx * dx + dy * dy > reach * reach) continue;
        if (foe.tower) { this.hurt(foe, crown, ent.unit); continue; }
        if (s.stun) this.stun(foe, s.stun);
        if (s.slow) { foe.slowed = now + s.slowFor; foe.slowBy = s.slow; }
        this.hurt(foe, base, ent.unit);
      }
    } else if (chance) {
      if (!target.tower) {
        if (s.stun) this.stun(target, s.stun);
        if (s.slow) { target.slowed = now + s.slowFor; target.slowBy = s.slow; }
      }
      const hp = target.hp;
      this.hurt(target, target.tower ? crown : base, ent.unit);
      if (target.dead && s.killHeal && hp > 0) ent.hp = Math.min(ent.max * 1.5, ent.hp + s.killHeal * Math.min(1, target.max / 700));
      if (s.chain) {
        let left = s.chain;
        for (let i = 0; i < foes.length && left > 0; i++) {
          const foe = foes[i];
          if (foe === target || foe.tower || !this.canHit(ent, foe)) continue;
          const dx = foe.x - target.x, dy = foe.y - target.y;
          if (dx * dx + dy * dy > 16) continue;
          left--;
          if (s.stun) this.stun(foe, s.stun);
          this.hurt(foe, base, ent.unit);
        }
        // Electro Wizard's second bolt lands on the same target when it is alone.
        if (left && s.chain === 1) this.hurt(target, target.tower ? crown : base, ent.unit);
      }
    }
    if (target.spec.thorns && !target.dead && !ent.tower) {
      const dx = ent.x - target.x, dy = ent.y - target.y;
      if (dx * dx + dy * dy < 9) { this.stun(ent, 0.5); this.hurt(ent, target.spec.thorns, target.unit); }
    }
    if (s.hitHeal) ent.hp = Math.min(ent.max * 1.7, ent.hp + s.hitHeal);
    if (s.mend) for (const mate of this.ents[ent.side]) if (!mate.dead && !mate.tower && (mate.x - ent.x) ** 2 + (mate.y - ent.y) ** 2 < 12) mate.hp = Math.min(mate.max, mate.hp + s.mend);
    for (const b of s.births) if (b.when === "hit" && ent.made < b.max && now >= ent.born[0]) {
      ent.made++;
      ent.born[0] = now + b.every;
      this.spawn(ent.side, b.unit, b.count, target.x, target.y, ent.unit, 0.5);
    }
    if (s.once) this.kill(ent);
    ent.run = 0;
  }

  private move(ent: Ent, gx: number, gy: number, speed: number) {
    const { x, y } = ent;
    if (!ent.spec.hop && !(ent.spec.charge && ent.run >= 2.5)) {
      const below = y < RIVER[0], above = y > RIVER[1];
      if ((below && gy > RIVER[0]) || (above && gy < RIVER[1]) || (!below && !above)) {
        const bridge = LANES[!below && !above ? (x < 9 ? 0 : 1) : ent.lane];
        if (Math.abs(x - bridge) > 1.1) { gx = bridge; gy = below ? RIVER[0] - 0.1 : above ? RIVER[1] + 0.1 : y; }
        else gx = Math.max(bridge - 1, Math.min(bridge + 1, gx));
      }
    }
    const dx = gx - x, dy = gy - y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-3) return;
    const go = Math.min(d, speed * STEP);
    ent.x += (dx / d) * go; ent.y += (dy / d) * go; ent.run += go;
  }

  private useAbility(ent: Ent, target: Ent, foes: Ent[]) {
    const a = ent.spec.ability!, { now } = this;
    if (ent.spent || now < ent.abilityAt || this.elixir[ent.side] < a.cost + 1) return;
    // Worth its elixir only when enough stands around: troops for a blast or a taunt, anything for damage and helpers.
    let near = target.tower && (a.units.length || a.power > 1) ? 2.5 : 0;
    for (let i = 3; i < foes.length; i++) {
      const foe = foes[i];
      if (!foe.dead && foe.unit?.full && (foe.x - ent.x) ** 2 + (foe.y - ent.y) ** 2 < 25) near += ((foe.hp + foe.shield) / foe.unit.full) * foe.unit.play.cost;
    }
    if (near < a.cost * STYLE.ability || (a.heal && ent.hp > ent.max * 0.75 && a.power === 1)) { ent.abilityAt = now + 0.6; return; }
    this.elixir[ent.side] -= a.cost;
    ent.abilityAt = now + a.wait;
    if (a.once) ent.spent = true;
    ent.shield += a.shield;
    ent.hp = Math.min(ent.max, ent.hp + ent.max * a.heal);
    if (a.time) { ent.boost = now + a.time; ent.power = a.power; ent.guard = a.guard; }
    if (a.taunt) for (const foe of foes) if (!foe.dead && !foe.tower && !foe.spec.buildingsOnly && (foe.x - ent.x) ** 2 + (foe.y - ent.y) ** 2 < 42 && this.canHit(foe, ent)) { foe.target = ent; foe.taunted = now + a.taunt; foe.fighting = false; }
    if (a.blast) this.blast(ent.side, a.blast, target.x, target.y, true, ent.unit);
    for (const group of a.units) this.spawn(ent.side, group.unit, group.count, ent.x, ent.y, ent.unit, 1.2);
  }

  private act(ent: Ent, foes: Ent[]) {
    const s = ent.spec, { now } = this;
    if (s.life) { ent.hp -= (ent.max / s.life) * STEP; if (ent.hp <= 0) { this.kill(ent); return; } }
    if (s.income && now >= ent.active) this.elixir[ent.side] = Math.min(10, this.elixir[ent.side] + STEP / s.income);
    if (now < ent.active) return;
    if (s.landing && !ent.made) { ent.made = 1; this.blast(ent.side, s.landing, ent.x, ent.y, true, ent.unit); }
    if (now < ent.stunned) { ent.fighting = false; return; }
    let haste = 1;
    if (now < ent.raged) haste = 1.3;
    if (now < ent.slowed) haste *= 1 - ent.slowBy;
    if (!ent.half && ent.hp < ent.max / 2 && (s.enrage || s.stopsAtHalf || s.chargesAtHalf || s.births.length)) {
      ent.half = true;
      if (s.stopsAtHalf) ent.stopped = true;
    }
    if (ent.half && s.enrage) haste *= s.enrage;
    for (let i = 0; i < s.births.length; i++) {
      const b = s.births[i];
      if ((b.when !== "time" && !(b.when === "half" && ent.half)) || now < ent.born[i]) continue;
      if (b.near && !this.company(ent, foes)) continue;
      ent.born[i] = now + b.every;
      this.spawn(ent.side, b.unit, b.count, ent.x, ent.y, ent.unit, 0.8);
    }
    if (s.arm) {
      ent.armWait -= STEP * haste;
      if (ent.armWait <= 0) this.sideArm(ent, foes);
    }
    let target = ent.target;
    if (target && (target.dead || !this.canHit(ent, target))) { target = null; if (!s.keepRamp) ent.focus = 0; }
    if (ent.half && s.chargesAtHalf) target = this.goal(ent, foes);
    else if (now >= ent.scan && (!target || (!ent.fighting && now >= ent.taunted))) {
      ent.scan = now + (ent.tower ? 0.2 : 0.4);
      const seen = this.look(ent, foes);
      if (seen !== target && !s.keepRamp) ent.focus = 0;
      // Arrows still in the air at a dead target are lost, so towers need a moment for the next one.
      if (ent.tower && seen && seen !== ent.target) ent.wait = Math.max(ent.wait, 0.4) + 0.2;
      target = seen;
    }
    ent.target = target;
    if (!target) {
      ent.fighting = false;
      if (ent.wait > s.first) ent.wait -= STEP * haste;
      if (!s.speed || ent.stopped) return;
      const goal = this.goal(ent, foes);
      this.move(ent, goal.x + ent.ox, goal.y + ent.oy, s.speed * haste * (s.charge && ent.run >= 2.5 ? 1.8 : 1));
      return;
    }
    const dx = target.x - ent.x, dy = target.y - ent.y, d = Math.sqrt(dx * dx + dy * dy) - target.spec.size - (ent.tower ? 0 : s.size * 0.5);
    if (s.dash && d > 2.5 && d < 5 && !target.tower) {
      // A leap: lands beside the target with a bigger hit.
      const r = target.spec.size + 0.6, k = Math.sqrt(dx * dx + dy * dy) || 1;
      ent.x = target.x - (dx / k) * r; ent.y = target.y - (dy / k) * r;
      if (s.splash) this.blast(ent.side, { dmg: s.dash, towerDmg: s.dash, radius: 2.2, stun: 0, slow: 0 }, target.x, target.y, false, ent.unit);
      else this.hurt(target, s.dash, ent.unit);
      ent.wait = s.hit; ent.fighting = true;
      return;
    }
    if (s.pull && d > 2.5 && d < s.pull && !target.tower && !target.spec.building) {
      target.x = ent.x + dx * 0.25; target.y = ent.y + dy * 0.25; target.run = 0;
      ent.wait = s.first;
      return;
    }
    const kamikaze = ent.half && s.chargesAtHalf;
    if (d <= (kamikaze ? 1 : s.range) + 0.15) {
      if (!ent.fighting) { ent.fighting = true; ent.wait = Math.max(ent.wait, s.first); }
      if (kamikaze) { this.kill(ent); return; }
      ent.focus += STEP * haste;
      ent.wait -= STEP * haste;
      if (s.ability) this.useAbility(ent, target, foes);
      if (ent.wait <= 0) {
        this.strike(ent, target);
        ent.wait += s.speedUp ? Math.max(s.speedUp, s.hit - ent.focus * 0.13) : s.hit;
        if (ent.wait < 0) ent.wait = 0;
      }
      return;
    }
    ent.fighting = false;
    if (ent.wait > s.first) ent.wait -= STEP * haste;
    if (!s.speed || ent.stopped) { ent.target = null; return; }
    this.move(ent, target.x + ent.ox, target.y + ent.oy, s.speed * haste * (kamikaze ? 2 : s.charge && ent.run >= 2.5 ? 1.8 : 1));
  }

  private company(ent: Ent, foes: Ent[]) {
    for (let i = 3; i < foes.length; i++) if (!foes[i].dead && (foes[i].x - ent.x) ** 2 + (foes[i].y - ent.y) ** 2 < 49) return true;
    return false;
  }

  private sideArm(ent: Ent, foes: Ent[]) {
    const arm = ent.spec.arm!;
    let best: Ent | null = null, near = arm.range + 0.5;
    for (const foe of foes) {
      if (foe.dead || (foe.spec.air && !arm.air) || (foe.spec.hidden && !foe.fighting)) continue;
      const d = Math.sqrt((foe.x - ent.x) ** 2 + (foe.y - ent.y) ** 2) - foe.spec.size;
      if (d < near && d >= arm.min) { near = d; best = foe; }
    }
    if (!best) { ent.armWait = 0; return; }
    ent.armWait = arm.hit;
    if (arm.slow && !best.tower) { best.slowed = this.now + arm.slow; best.slowBy = 0.7; }
    if (arm.splash) this.blast(ent.side, { dmg: arm.dmg, towerDmg: arm.dmg, radius: arm.splash, stun: 0, slow: 0 }, arm.splash > 2 ? ent.x : best.x, arm.splash > 2 ? ent.y : best.y, arm.air, ent.unit);
    else this.hurt(best, arm.dmg, ent.unit);
  }

  private cast(c: Cast) {
    const s = c.spell, foes = this.ents[c.side ? 0 : 1], reach = s.radius;
    if (s.rage || s.clone) {
      const mates = this.ents[c.side], count = mates.length;
      for (let i = 0; i < count; i++) {
        const mate = mates[i];
        if (mate.dead || mate.tower || (mate.x - c.x) ** 2 + (mate.y - c.y) ** 2 > (reach + 0.5) ** 2) continue;
        if (s.rage) mate.raged = this.now + s.rage;
        if (s.clone && !mate.spec.building) { this.spawn(c.side, mate.spec, 1, mate.x + 0.6, mate.y, null); const twin = mates[mates.length - 1]; twin.hp = twin.max = 1; twin.shield = Math.min(1, twin.shield); twin.lane = mate.lane; twin.unit = c.unit; }
      }
    }
    if (!s.dmg && !s.stun) return;
    const hit: Ent[] = [];
    for (const foe of foes) {
      if (foe.dead || (foe.spec.air && s.groundOnly)) continue;
      const r = reach + foe.spec.size * 0.6;
      if ((foe.x - c.x) ** 2 + (foe.y - c.y) ** 2 <= r * r) hit.push(foe);
    }
    if (hit.length > s.most) { hit.sort((a, b) => b.hp - a.hp); hit.length = s.most; }
    const crowd = s.crowd ? s.crowd[hit.length <= 1 ? 0 : hit.length < 5 ? 1 : 2] : 1, share = crowd / s.hits;
    for (const foe of hit) {
      if (foe.tower) { this.hurt(foe, s.towerDmg * share, c.unit); continue; }
      if (s.stun) this.stun(foe, s.stun);
      if (s.slow) { foe.slowed = this.now + s.slowFor; foe.slowBy = s.slow; }
      if (s.pull && !foe.spec.building) { foe.x += (c.x - foe.x) * 0.7; foe.y += (c.y - foe.y) * 0.7; foe.target = null; }
      if (s.curse) { foe.cursed = this.now + 1.2; foe.curse = s.curse; foe.curser = c.side; }
      this.hurt(foe, s.dmg * share * (foe.spec.building ? s.buildings : 1), c.unit);
    }
  }

  step() {
    this.now += STEP;
    const gain = (STEP / 2.8) * this.pace();
    for (const s of [0, 1] as const) {
      this.elixir[s] += gain;
      if (this.elixir[s] > 10) { this.leaked[s] += this.elixir[s] - 10; this.elixir[s] = 10; }
    }
    if (this.casts.length) {
      for (const c of this.casts) {
        while (c.hits > 0 && this.now >= c.at) { this.cast(c); c.hits--; c.at += c.every; if (!c.every) break; }
        for (const d of c.drops) while (d.left > 0 && this.now >= d.next) {
          const turn = d.left * 2.4;
          if (!d.every) { this.spawn(c.side, d.unit, d.left, c.x, c.y, c.unit, d.spread); d.left = 0; }
          else { this.spawn(c.side, d.unit, Math.min(1, d.left), c.x + Math.cos(turn) * d.spread, c.y + Math.sin(turn) * d.spread, c.unit); d.left--; d.next += d.every; }
        }
      }
      this.casts = this.casts.filter((c) => c.hits > 0 || c.drops.some((d) => d.left > 0));
    }
    for (const s of [0, 1] as const) {
      const mine = this.ents[s], foes = this.ents[s ? 0 : 1], count = mine.length;
      const awake = mine[0].dead || mine[1].dead || mine[2].hp < mine[2].max;
      for (let i = 0; i < count; i++) {
        const ent = mine[i];
        if (ent.dead || (i === 2 && !awake)) continue;
        this.act(ent, foes);
      }
    }
    for (const s of [0, 1] as const) {
      const list = this.ents[s];
      let keep = 3;
      for (let i = 3; i < list.length; i++) if (!list[i].dead) list[keep++] = list[i];
      list.length = keep;
      if (this.units[s].length > 24) this.units[s] = this.units[s].filter((unit) => unit.alive.length);
    }
  }

  /** Health left in a side's three towers, each counted from 0 to 1. */
  left(side: Side) { return this.ents[side].slice(0, 3).reduce((sum, t) => sum + Math.max(0, t.hp) / t.max, 0); }

  /** The rules at the end of regular time, during sudden death and at the tiebreaker. */
  finished() {
    if (this.over) return true;
    if (this.now >= 180 && this.crowns[0] !== this.crowns[1]) return true;
    return this.now >= 300;
  }
  outcome(): Outcome {
    let winner: Side | -1 = this.crowns[0] > this.crowns[1] ? 0 : this.crowns[1] > this.crowns[0] ? 1 : -1;
    if (winner === -1) {
      // Tiebreaker: every tower loses health at the same speed, so the lowest tower decides.
      const lowest = ([0, 1] as const).map((s) => Math.min(...this.ents[s].slice(0, 3).filter((t) => !t.dead).map((t) => t.hp)));
      if (Math.abs(lowest[0] - lowest[1]) > 1) winner = lowest[0] > lowest[1] ? 0 : 1;
    }
    return { winner, crowns: this.crowns, time: this.now, towers: [this.left(0), this.left(1)], work: this.work, harm: this.harm };
  }
}
