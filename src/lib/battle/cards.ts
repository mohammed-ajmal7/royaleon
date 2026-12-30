import { CARD_FACTS } from "./cardFacts";
import { FACTS_LEVEL, type CardFacts, type FactTable } from "./readFacts";

/**
 * What every card does in a battle: its troops, how they move and hit, and what they leave behind.
 * All numbers a balance update can change come from the fact table. What is written here is
 * behaviour, plus sizes the game does not publish (splash width, collision size).
 */
export type Form = "base" | "evolution" | "hero";
export type Blast = { dmg: number; towerDmg: number; radius: number; stun: number; slow: number };
export type Arm = { dmg: number; hit: number; range: number; min: number; splash: number; air: boolean; slow: number };
export type Birth = { unit: Spec; count: number; when: "death" | "time" | "half" | "hit"; every: number; first: number; max: number; near: boolean };
export type Ability = {
  cost: number; wait: number; once: boolean;
  blast: Blast | null; shield: number; heal: number;
  /** For `time` seconds: damage dealt × power, damage taken × guard. */
  time: number; power: number; guard: number;
  /** Seconds during which enemies nearby must attack this troop. */
  taunt: number;
  units: { unit: Spec; count: number }[];
};
export type Spec = {
  name: string; hp: number; shield: number;
  dmg: number; towerDmg: number; hit: number; first: number; ramp: number[] | null; speedUp: number;
  range: number; min: number; speed: number; size: number;
  air: boolean; hitsAir: boolean; hitsGround: boolean; buildingsOnly: boolean; building: boolean; life: number; deploy: number;
  splash: number; chain: number; stun: number; slow: number; slowFor: number;
  charge: number; dash: number; once: boolean; hop: boolean; hidden: boolean;
  guard: number; thorns: number; parry: number; killHeal: number; hitHeal: number; mend: number; enrage: number; keepRamp: boolean;
  landing: Blast | null; death: Blast | null; births: Birth[]; arm: Arm | null; ability: Ability | null;
  /** Elixir the opponent earns when it dies; elixir its owner earns over its life. */
  gift: number; income: number; rageOnDeath: number; stopsAtHalf: boolean; chargesAtHalf: boolean; pull: number;
};
export type SpellSpec = {
  dmg: number; towerDmg: number; radius: number; hits: number; over: number; delay: number;
  stun: number; slow: number; slowFor: number; groundOnly: boolean; most: number; buildings: number;
  pull: boolean; rage: number; clone: boolean; crowd: number[] | null; curse: Spec | null; heal: number;
  units: { unit: Spec; count: number; over: number; spread: number }[];
};
export type Play = {
  /** Unique per card, level and form, and the same in every worker. */
  uid: number;
  id: number; name: string; level: number; cost: number; form: Form; kind: "troop" | "building" | "spell";
  units: { unit: Spec; count: number; spread: number }[];
  spell: SpellSpec | null;
  /** May be placed anywhere, next to the enemy tower too. */
  anywhere: boolean;
  /** Reaches a tower from its own side of the river. */
  siege: boolean;
};

const SPEED: Record<string, number> = { "Very Slow": 0.5, Slow: 0.75, Medium: 1, Fast: 1.5, "Very Fast": 2, "Ultra Fast": 2.5 };
const MELEE: Record<string, number> = { "Melee: Short": 0.8, "Melee: Medium": 1.2, "Melee: Long": 1.6 };
const FLYING = new Set(["Minions", "Minion Horde", "Baby Dragon", "Balloon", "Lava Hound", "Lava Pups", "Mega Minion", "Inferno Dragon", "Bats", "Bat",
  "Flying Machine", "Skeleton Barrel", "Electro Dragon", "Skeleton Dragons", "Phoenix", "Minion Giant", "Spirit Empress"]);
/** Width of splash attacks in tiles. The reference has no numbers for these. */
const SPLASH: Record<string, number> = {
  Valkyrie: 2, Witch: 1.1, Bomber: 1.5, "Baby Dragon": 1.5, Wizard: 1.5, "Ice Wizard": 1.5, Princess: 2, "Dark Prince": 1.1, Sparky: 1.8, Bowler: 1.9,
  Executioner: 1.5, "Mega Knight": 1.3, "Royal Ghost": 1, Souldiers: 1, "Magic Archer": 1.1, "Skeleton Dragons": 0.8, "Skeleton King": 1.3,
  "Goblin Demolisher": 1.5, "Bomb Tower": 1.5, Mortar: 2, "Ice Spirit": 1.5, "Fire Spirit": 2.3, "Heal Spirit": 1.5, "Wall Breakers": 1.5, Runner: 1.5,
};
const HOPS = new Set(["Hog Rider", "Royal Hogs", "Ram Rider", "Royal Ghost", "Cursed Hog", "Rhino"]);
const BIG = new Set(["Giant", "Golem", "Royal Giant", "Electro Giant", "Goblin Giant", "Mega Knight", "P.E.K.K.A", "Giant Skeleton", "Lava Hound", "Elixir Golem", "Rune Giant", "Barbarian King", "Monster", "Regal Revival"]);

const low = (value: FactTable[string] | undefined) => Array.isArray(value) ? value[0] : typeof value === "number" ? value : value ? Number.parseFloat(value) || 0 : 0;
const high = (value: FactTable[string] | undefined) => Array.isArray(value) ? value[1] : low(value);
/** "84x10" deals its number ten times. */
const whole = (value: FactTable[string] | undefined) => {
  const times = typeof value === "string" ? value.match(/^([\d.]+)x(\d+)$/) : null;
  return times ? Number(times[1]) * Number(times[2]) : low(value);
};
const blast = (dmg: number, radius: number, extra: Partial<Blast> = {}): Blast => ({ dmg, towerDmg: dmg, radius, stun: 0, slow: 0, ...extra });
const born = (unit: Spec, count: number, when: Birth["when"], every = 0, extra: Partial<Birth> = {}): Birth =>
  ({ unit, count, when, every, first: when === "time" ? 1 : 0, max: 99, near: false, ...extra });
const ability = (cost: number, extra: Partial<Ability> = {}): Ability =>
  ({ cost, wait: 8, once: false, blast: null, shield: 0, heal: 0, time: 0, power: 1, guard: 1, taunt: 0, units: [], ...extra });

/** One troop or building read from its table. */
function unitFrom(name: string, table: FactTable, patch: Partial<Spec> = {}): Spec {
  const area = table["Area Damage"], main = table.Damage ?? area ?? table["Ranged Damage"] ?? table["Melee Damage"];
  const targets = String(table.Targets ?? "Ground"), hit = high(table["Hit Speed"]) && Array.isArray(table["Hit Speed"]) ? low(table["Hit Speed"]) : low(table["Hit Speed"]) || 1.5;
  const range = typeof table.Range === "string" ? MELEE[table.Range] ?? 0.8 : low(table.Range) || 0.8;
  const damage = Array.isArray(main) ? main[0] : whole(main);
  const crown = table["Crown Tower Damage"];
  const flies = FLYING.has(name);
  return {
    name, hp: low(table.Hitpoints), shield: low(table["Shield Hitpoints"]), dmg: damage, towerDmg: crown === undefined ? damage : whole(crown),
    hit, first: Math.min(0.7, hit * 0.45), ramp: Array.isArray(main) ? [main[0], main[0] + (main[1] - main[0]) * 0.27, main[1]] : null,
    speedUp: Array.isArray(table["Hit Speed"]) ? high(table["Hit Speed"]) : 0,
    range, min: 0, speed: SPEED[String(table.Speed)] ?? 0, size: BIG.has(name) ? 0.75 : 0.5,
    air: flies, hitsAir: /Air/.test(targets), hitsGround: true, buildingsOnly: targets === "Buildings", building: false,
    life: 0, deploy: low(table["Deploy Time"]) || 1, splash: SPLASH[name] ?? 0, chain: 0,
    stun: low(table["Stun Duration"]), slow: 0, slowFor: 0, charge: 0, dash: 0, once: false, hop: flies || HOPS.has(name), hidden: false,
    guard: 0, thorns: 0, parry: 0, killHeal: 0, hitHeal: 0, mend: 0, enrage: 0, keepRamp: false,
    landing: null, death: null, births: [], arm: null, ability: null, gift: 0, income: 0, rageOnDeath: 0, stopsAtHalf: false, chargesAtHalf: false, pull: 0,
    ...patch,
  };
}

type Tables = Record<string, FactTable>;
type Kit = { b: Tables; own: FactTable; unit: (section: string, patch?: Partial<Spec>) => Spec; main: (patch?: Partial<Spec>) => Spec };
const kitOf = (facts: CardFacts): Kit => ({
  b: facts.base, own: facts.base[""] ?? {},
  unit: (section, patch) => unitFrom(section, facts.base[section] ?? {}, patch),
  main: (patch) => unitFrom(facts.name, facts.base[""] ?? {}, patch),
});
type Group = { unit: Spec; count: number; spread: number };
const one = (unit: Spec): Group[] => [{ unit, count: 1, spread: 0 }];

/** Skeletons and Goblins come out of many cards; every page repeats their numbers. */
const small = (kit: Kit, section: string) => kit.unit(section);

/** Cards that are more than one troop hitting at one speed. Everything else is read straight from the table. */
const TROOPS: Record<string, (kit: Kit) => Group[]> = {
  Balloon: ({ own, main }) => one(main({ death: blast(low(own["Death Damage"]), 3), first: 0.2 })),
  Witch: ({ own, main, unit }) => one(main({ births: [born(unit("Skeleton"), 4, "time", low(own["Spawn Speed"]))] })),
  Golem: ({ own, b, main, unit }) => one(main({ death: blast(low(own["Death Damage"]), 2), births: [born(unit("Golemite", { hit: 2.5, death: blast(low(b.Golemite["Death Damage"]), 1.5) }), 2, "death")] })),
  "Skeleton Army": ({ own, unit }) => [{ unit: unit("Skeleton"), count: low(own["Skeleton Count"]), spread: 2.2 }],
  Prince: ({ own, main }) => one(main({ charge: low(own["Charge Damage"]) / low(own.Damage) })),
  "Dark Prince": ({ own, main }) => one(main({ charge: low(own["Charge Damage"]) / low(own["Area Damage"]) })),
  "Giant Skeleton": ({ own, main }) => one(main({ death: blast(low(own["Death Damage"]), 3) })),
  "Ice Wizard": ({ own, main }) => one(main({ slow: 0.35, slowFor: low(own["Slowdown Duration"]), landing: blast(low(own["Spawn Damage"]), 2.5) })),
  "Lava Hound": ({ main, unit }) => one(main({ births: [born(unit("Lava Pups"), 6, "death")] })),
  "Ice Spirit": ({ own, main }) => one(main({ once: true, stun: low(own["Freeze Duration"]), hit: 0.3, first: 0.1 })),
  "Fire Spirit": ({ main }) => one(main({ once: true, hit: 0.3, first: 0.1 })),
  "Heal Spirit": ({ own, main }) => one(main({ once: true, hit: 0.3, first: 0.1, mend: low(own.Healing) })),
  "Electro Spirit": ({ own, main }) => one(main({ once: true, hit: 0.3, first: 0.1, chain: low(own["Chained Attacks"]) - 1 })),
  Sparky: ({ main }) => one(main({ first: 3 })),
  Lumberjack: ({ main }) => one(main({ rageOnDeath: 5.5 })),
  "Battle Ram": ({ own, main, unit }) => one(main({ charge: low(own["Charge Damage"]) / low(own.Damage), once: true, hit: 1, first: 0.1, births: [born(unit("Barbarian"), 2, "death")] })),
  "Ice Golem": ({ own, main }) => one(main({ death: blast(low(own["Death Damage"]), 2, { slow: 2 }) })),
  "Goblin Gang": ({ own, unit }) => [{ unit: unit("Goblin"), count: low(own["Goblin Count"]), spread: 1.2 }, { unit: unit("Spear Goblin"), count: low(own["Spear Goblin Count"]), spread: 1.2 }],
  "Electro Wizard": ({ own, main }) => one(main({ dmg: whole(own.Damage) / 2, towerDmg: whole(own.Damage) / 2, chain: 1, landing: blast(low(own["Spawn Damage"]), 2.5, { stun: 0.5 }) })),
  // Ten pellets spread out: point-blank all of them land, at range about half.
  Hunter: ({ own, main }) => one(main({ dmg: whole(own["Ranged Damage"]) * 0.75, towerDmg: whole(own["Ranged Damage"]) * 0.6 })),
  Executioner: ({ own, main }) => one(main({ dmg: whole(own["Area Damage"]), towerDmg: whole(own["Area Damage"]), first: 0.9 })),
  Bandit: ({ own, main }) => one(main({ dash: low(own["Dash Damage"]) })),
  "Boss Bandit": ({ own, main }) => one(main({ dash: low(own["Dash Damage"]), ability: ability(1, { wait: 3, time: 1, guard: 0 }) })),
  "Night Witch": ({ own, main, unit }) => one(main({ births: [born(unit("Bat"), 2, "time", low(own["Spawn Speed"])), born(unit("Bat"), 1, "death")] })),
  "Royal Ghost": ({ main }) => one(main({ hidden: true })),
  "Ram Rider": ({ own, b, main }) => one(main({ charge: low(own["Charge Damage"]) / low(own.Damage),
    arm: { dmg: low(b.Rider.Damage), hit: low(b.Rider["Hit Speed"]), range: low(b.Rider.Range), min: 0, splash: 0, air: true, slow: low(b.Rider["Snare Duration"]) } })),
  Rascals: ({ own, unit }) => [{ unit: unit("Rascal Boy"), count: low(own["Rascal Boy Count"]), spread: 0 }, { unit: unit("Rascal Girl"), count: low(own["Rascal Girl Count"]), spread: 1.6 }],
  "Cannon Cart": ({ main }) => one(main({ stopsAtHalf: true })),
  "Mega Knight": ({ own, main }) => one(main({ dash: low(own["Jump Damage"]), landing: blast(low(own["Spawn Damage"]), 2.2) })),
  "Skeleton Barrel": ({ own, main, unit }) => one(main({ once: true, dmg: 0, towerDmg: 0, hit: 0.3, first: 0, death: blast(low(own["Death Damage"]), 2), births: [born(unit("Skeleton"), low(own["Skeleton Count"]), "death")] })),
  "Wall Breakers": ({ main }) => [{ unit: main({ once: true, hit: 0.3, first: 0.05 }), count: 2, spread: 0.8 }],
  "Goblin Giant": ({ b, main, unit }) => one(main({ births: [born(unit("Spear Goblin"), 2, "death")],
    arm: { dmg: 2 * low(b["Spear Goblin"].Damage), hit: low(b["Spear Goblin"]["Hit Speed"]), range: 5, min: 0, splash: 0, air: true, slow: 0 } })),
  Fisherman: ({ main }) => one(main({ pull: 7 })),
  "Electro Dragon": ({ own, main }) => one(main({ chain: low(own["Chained Attacks"]) - 1 })),
  // The sparks fly on behind the target: a lone target takes about one of five.
  Firecracker: ({ own, main }) => one(main({ dmg: whole(own["Ranged Damage"]) * 0.8, towerDmg: whole(own["Ranged Damage"]) * 0.8, splash: 1.4 })),
  "Mighty Miner": ({ b, main }) => one(main({ ability: ability(1, { once: true, blast: blast(low(b["Explosive Escape"]["Area Damage"]), 2.5) }) })),
  "Elixir Golem": ({ main, unit }) => one(main({ gift: 1, births: [born(unit("Elixir Golemite", { gift: 0.5, births: [born(unit("Elixir Blob", { gift: 0.5 }), 2, "death")] }), 2, "death")] })),
  "Battle Healer": ({ own, main }) => one(main({ mend: low(own["Heal per Attack"]) })),
  "Skeleton King": ({ b, main }) => one(main({ ability: ability(low(b["Soul Summoning"]["Ability elixir"]), { wait: 20, units: [{ unit: unitFrom("Skeleton", { "Hit Speed": 1.1, Speed: "Fast", Range: "Melee: Short", Targets: "Ground", Hitpoints: 81, Damage: 81 }), count: 10 }] }) })),
  "Archer Queen": ({ b, main }) => one(main({ ability: ability(1, { wait: 14, time: low(b["Cloaking Cape"]["Invisibility Duration"]), power: 1 + low(b["Cloaking Cape"]["Damage/sec Boost"]) / 100, guard: 0.25 }) })),
  "Golden Knight": ({ b, main }) => one(main({ ability: ability(1, { wait: 9, blast: blast(low(b["Dashing Dash"]["Dash damage"]), 3.5), time: 1, guard: 0.3 }) })),
  Monk: ({ own, b, main }) => one(main({ dmg: (2 * low(own.Damage) + low(own["Combo Damage"])) / 3, towerDmg: (2 * low(own.Damage) + low(own["Combo Damage"])) / 3,
    ability: ability(1, { wait: 14, time: low(b["Pensive Protection"].Duration), guard: 1 - low(b["Pensive Protection"]["Damage Reduction"]) / 100 }) })),
  "Mother Witch": ({ b, main }) => one(main({ splash: 0, births: [born(unitFrom("Cursed Hog", b["Cursed Hog"]), 1, "hit", 6, { max: 6 })] })),
  "Electro Giant": ({ own, main }) => one(main({ stun: 0, thorns: low(own["Reflected Damage"]) })),
  Phoenix: ({ main, unit }) => one(main({ births: [born(unit("Phoenix Egg", { speed: 0, dmg: 0, towerDmg: 0, life: 3.8, births: [born(main(), 1, "death", 0, { near: false })] }), 1, "death")] })),
  "Little Prince": ({ own, b, main }) => one(main({ speedUp: high(own["Hit Speed"]), hit: low(own["Hit Speed"]),
    ability: ability(3, { wait: 40, once: true, blast: blast(low(b["Royal Rescue"]["Charge Damage"]), 2),
      units: [{ unit: unitFrom("Guardian", { ...b["Royal Rescue"], Speed: "Medium", Range: "Melee: Medium", Targets: "Ground" }), count: 1 }] }) })),
  "Goblin Demolisher": ({ own, main }) => one(main({ chargesAtHalf: true, death: blast(low(own["Area Damage"]), 1.5) })),
  "Goblin Machine": ({ b, main }) => one(main({ arm: { dmg: low(b.Rocket["Area Damage"]), hit: low(b.Rocket["Hit Speed"]), range: 5, min: 2.5, splash: 1.5, air: true, slow: 0 } })),
  "Suspicious Bush": ({ own, main, unit }) => one(main({ once: true, hidden: true, dmg: 0, towerDmg: 0, hit: 0.3, first: 0, births: [born(unit("Bush Goblin"), low(own["Bush Goblin Count"]), "death")] })),
  Goblinstein: ({ b, main, unit }) => [{ unit: unit("Monster"), count: 1, spread: 0 },
    { unit: main({ ability: ability(2, { wait: 14, time: 3.5, blast: blast(low(b["Lightning Link"]["Damage/Sec"]) * 3.5, 3) }) }), count: 1, spread: 2.5 }],
  "Rune Giant": ({ main }) => one(main()),
  Ronin: ({ own, main }) => one(main({ parry: low(own["Parry Cooldown"]) })),
  "Barbarian King": ({ b, main }) => one(main({ ability: ability(3, { wait: 15, blast: blast(low(b["Gauntlet Grab"]["Area Damage"]), low(b["Gauntlet Grab"].Radius), { stun: 0.5, towerDmg: low(b["Gauntlet Grab"]["Crown Tower Damage"]) }) }) })),
  "Spirit Empress": ({ main }) => one(main()),
  Furnace: ({ own, main, unit }) => one(main({ births: [born(unit("Fire Spirit", { once: true, hit: 0.3, first: 0.1 }), 1, "time", low(own["Spawn Speed"]))] })),
};

const BUILDINGS: Record<string, (kit: Kit) => Partial<Spec>> = {
  "Goblin Hut": ({ own, unit }) => ({ dmg: 0, towerDmg: 0, births: [born(unit("Spear Goblin"), 1, "time", low(own["Spawn Speed"]), { near: true }), born(unit("Spear Goblin"), 1, "death")] }),
  Mortar: () => ({ min: 3.5, first: 1 }),
  "Bomb Tower": ({ own }) => ({ death: blast(low(own["Death Damage"]), 1.5) }),
  "Barbarian Hut": ({ own, unit }) => ({ dmg: 0, towerDmg: 0, births: [born(unit("Barbarian"), 3, "time", low(own["Spawn Speed"])), born(unit("Barbarian"), 1, "death")] }),
  Tesla: () => ({ hidden: true }),
  "Elixir Collector": ({ own }) => ({ dmg: 0, towerDmg: 0, income: low(own["Production Speed"]) }),
  Tombstone: ({ own, unit }) => ({ dmg: 0, towerDmg: 0, births: [born(unit("Skeleton"), 2, "time", low(own["Spawn Speed"])), born(unit("Skeleton"), 4, "death")] }),
  "Goblin Cage": ({ unit }) => ({ dmg: 0, towerDmg: 0, births: [born(unit("Goblin Brawler"), 1, "death")] }),
  "Goblin Drill": ({ own }) => ({ dmg: 0, towerDmg: 0, landing: blast(low(own["Area Damage"]), 1.5),
    births: [born(GOBLIN(), 1, "time", low(own["Spawn Speed"])), born(GOBLIN(), 2, "death")] }),
};
const GOBLIN = () => unitFrom("Goblin", CARD_FACTS[28000004].base.Goblin);
const SKELETON = () => unitFrom("Skeleton", CARD_FACTS[26000012].base.Skeleton);

const spell = (table: FactTable, extra: Partial<SpellSpec> = {}): SpellSpec => {
  const dmg = whole(table["Area Damage"] ?? table.Damage);
  return {
    dmg, towerDmg: table["Crown Tower Damage"] === undefined ? dmg : whole(table["Crown Tower Damage"]), radius: low(table.Radius) || 2, hits: 1, over: 0, delay: 1,
    stun: low(table["Stun Duration"]), slow: 0, slowFor: 0, groundOnly: false, most: 99, buildings: 1, pull: false, rage: 0, clone: false, crowd: null, curse: null, heal: 0, units: [], ...extra,
  };
};
const perSecond = (table: FactTable, seconds: number, extra: Partial<SpellSpec> = {}) =>
  spell(table, { dmg: low(table["Damage/Sec"]) * seconds, towerDmg: low(table["Crown Tower Damage/Sec"]) * seconds, hits: Math.max(1, Math.round(seconds)), over: seconds, ...extra });
const SPELLS: Record<string, (kit: Kit) => SpellSpec> = {
  Fireball: ({ own }) => spell(own, { delay: 1.2 }),
  Arrows: ({ own }) => spell(own, { hits: 3, over: 0.4 }),
  Rage: ({ own }) => spell(own, { rage: low(own.Duration) + 2, delay: 0.5 }),
  Rocket: ({ own }) => spell(own, { delay: 1.8 }),
  "Goblin Barrel": ({ own, unit }) => spell(own, { dmg: 0, towerDmg: 0, delay: 1.6, units: [{ unit: unit("Goblin", { deploy: 0.6 }), count: low(own["Goblin Count"]), over: 0, spread: 1.2 }] }),
  Freeze: ({ own }) => spell(own, { stun: low(own["Freeze Duration"]), delay: 0.6 }),
  Lightning: ({ own }) => spell(own, { most: low(own.Count) }),
  Zap: ({ own }) => spell(own, { delay: 0.4 }),
  Poison: ({ own }) => perSecond(own, low(own.Duration), { slow: 0.15, slowFor: 1 }),
  Graveyard: ({ own }) => spell(own, { dmg: 0, towerDmg: 0, units: [{ unit: { ...SKELETON(), deploy: 0.2, first: 0.3 }, count: low(own["Skeleton Count"]), over: low(own.Duration), spread: 3 }] }),
  "The Log": ({ own }) => spell(own, { groundOnly: true, radius: 3, delay: 0.8 }),
  Tornado: ({ own }) => spell(own, { radius: low(own.Radius), pull: true, stun: 0.6, over: 1 }),
  Clone: ({ own }) => spell(own, { clone: true, dmg: 0, towerDmg: 0 }),
  Earthquake: ({ own }) => perSecond(own, low(own.Duration), { groundOnly: true, slow: 0.5, slowFor: 1, buildings: low(own["Building Damage/Sec"]) / low(own["Damage/Sec"]) }),
  "Barbarian Barrel": ({ own, unit }) => spell(own, { towerDmg: 0, radius: 1.8, groundOnly: true, delay: 0.5, units: [{ unit: unit("Barbarian"), count: 1, over: 0, spread: 0 }] }),
  "Giant Snowball": ({ own }) => spell(own, { slow: 0.35, slowFor: low(own["Slowdown Duration"]), stun: 0.3 }),
  "Royal Delivery": ({ own, unit }) => spell(own, { towerDmg: 0, delay: 2.2, units: [{ unit: unit("Royal Recruits"), count: 1, over: 0, spread: 0 }] }),
  Void: ({ own }) => spell(own, { dmg: low(own["Damage: 1 Target"]) * 3, towerDmg: low(own["Crown Tower: 1 Target"]) * 3, hits: 3, over: 4, delay: low(own["First Hit Delay"]) || 1,
    crowd: [1, low(own["Damage: 2 – 4 Targets"]) / low(own["Damage: 1 Target"]), low(own["Damage: 5+ Targets"]) / low(own["Damage: 1 Target"])] }),
  "Goblin Curse": ({ own, unit }) => perSecond(own, low(own.Duration), { slow: 0.15, slowFor: 1, curse: unit("Goblin") }),
  Vines: ({ own }) => perSecond(own, low(own.Duration), { stun: low(own.Duration), most: low(own.Count), hits: 1 }),
};

/** What an Evolution or Hero form adds. Receives the finished base troop and changes it. */
const FORMS: Record<string, Partial<Record<"evolution" | "hero", (play: Play, form: Tables, own: FactTable) => void>>> = {
  Knight: { evolution: (p, f) => { u(p).guard = low(f[""]["Damage Reduction"]) / 100; },
    hero: (p, f) => { const t = f["Triumphant Taunt"]; u(p).ability = ability(low(t["Ability elixir"]), { wait: 12, shield: low(t["Shield Hitpoints"]), taunt: low(t["Taunt Duration"]) }); } },
  Archers: { evolution: (p, f, own) => { u(p).range = low(f[""].Range); u(p).dmg = u(p).towerDmg = (low(f[""]["Power Shot Damage"]) + low(own["Ranged Damage"])) / 2; } },
  Goblins: { hero: (p, f) => { u(p).ability = ability(1, { once: true, wait: 99, units: [{ unit: unitFrom("Goblin", f["Goblin Brigade"]), count: 0.5 }] }); } },
  Giant: { evolution: (p) => { u(p).enrage = 1.3; },
    hero: (p, f) => { const t = f["Heroic Hurl"]; u(p).ability = ability(low(t["Ability elixir"]), { wait: 12, blast: blast(low(t["Landing Damage"]), 1.5, { stun: 4, towerDmg: 0 }) }); } },
  "P.E.K.K.A": { evolution: (p, f) => { u(p).killHeal = high(f[""]["Heal per Death"]) * 0.6; } },
  Balloon: { hero: (p, f) => { u(p).ability = ability(2, { wait: 12, blast: blast(low(f["Coffin Cadets"]["Landing Damage"]), 1.5, { towerDmg: 25 }), units: [{ unit: unitFrom("Skeletrooper", f.Skeletroopers), count: 1 }] }); } },
  Witch: { evolution: (p, f) => { u(p).hitHeal = low(f[""]["Heal per Skeleton"]) * 0.35; } },
  Barbarians: { evolution: (p) => { u(p).hit /= 1.3; } },
  Skeletons: { evolution: (p, f) => { const s = { ...u(p) }; u(p).births = [born(s, 1, "hit", 1, { max: Math.round((low(f[""]["Max Count"]) - 3) / 3) })]; } },
  Valkyrie: { evolution: (p, f) => { u(p).splash = 3.2; u(p).dmg += low(f[""]["Tornado Damage"]); },
    hero: (p, f) => { const t = f["Wild Whirlwind"]; u(p).ability = ability(3, { wait: 14, time: low(t.Duration), power: 1.4, guard: 1 - low(t["Damage Reduction"]) / 100, blast: blast(low(t["Damage/Sec"]) * 2.4, low(t.Radius), { towerDmg: low(t["Crown Tower Damage/Sec"]) * 2.4 }) }); } },
  "Skeleton Army": { evolution: (p) => { u(p).shield = u(p).hp; } },
  Bomber: { evolution: (p) => { u(p).splash = 2.4; } },
  Musketeer: { evolution: (p, f) => { u(p).range = 7.5; u(p).dmg += (low(f[""]["Sniper Damage"]) - u(p).dmg) * 0.35; },
    hero: (p, f) => { const t = f["Trusty Turret"]; u(p).ability = ability(3, { wait: 20, blast: blast(low(t["Spawn Damage"]), 1.5),
      units: [{ unit: unitFrom("Turret", { ...t, Hitpoints: t["Turret Hitpoints"], Damage: t["Turret Damage"] }, { building: true, life: low(t.Lifetime), speed: 0 }), count: 1 }] }); } },
  "Baby Dragon": { evolution: (p) => { u(p).slow = 0.3; u(p).slowFor = 1.5; } },
  Wizard: { evolution: (p, f) => { u(p).shield = low(f[""]["Shield Hitpoints"]); u(p).landing = null; u(p).thorns = 0; u(p).death = blast(low(f[""]["Explosion Damage"]), 2); },
    hero: (p, f) => { u(p).ability = ability(1, { wait: 14, time: low(f["Fiery Flight"]["Flight Duration"]), power: 1.3, guard: 0.5 }); } },
  "Mini P.E.K.K.A": { hero: (p) => { u(p).ability = ability(1, { wait: 9, heal: 0.3, time: 30, power: 1.21 }); } },
  "Minion Horde": { evolution: (p) => { u(p).shield = u(p).hp * 0.8; } },
  "Ice Wizard": { hero: (p, f) => { u(p).ability = ability(2, { wait: 14, blast: blast(low(f["Frosty Fella"]["Area Damage"]), low(f["Frosty Fella"].Radius), { stun: 0.7 * low(f["Frosty Fella"]["Freeze Duration"]) }) }); } },
  "Royal Giant": { evolution: (p, f) => { u(p).arm = { dmg: low(f[""]["Recoil Damage"]), hit: u(p).hit, range: 2.5, min: 0, splash: 2.5, air: false, slow: 0 }; } },
  Princess: { evolution: (p, f) => { u(p).slow = 0.35; u(p).slowFor = 2.5; u(p).death = blast(low(f[""]["Death Damage"]), 2, { slow: 2.5 }); } },
  "Dark Prince": { hero: (p, f) => { u(p).ability = ability(3, { once: true, blast: blast(low(f["Destructive Dismount"]["Spawn Damage"]), 2), units: [{ unit: unitFrom("Rhino", f.Rhino, { charge: 2 }), count: 1 }] }); } },
  "Ice Spirit": { evolution: (p) => { u(p).stun *= 1.8; u(p).dmg *= 1.5; } },
  Bowler: { hero: (p, f) => { const t = f["Stone Swish"]; u(p).range = 5.5; u(p).ability = ability(2, { wait: 14, time: low(t.Duration), power: (low(t["Area Damage"]) / u(p).dmg) * (u(p).hit / low(t["Hit Speed"])) }); } },
  Lumberjack: { evolution: (p, f) => { const g = f["Lumberjack's Ghost"]; u(p).births = [born(unitFrom("Lumberjack's Ghost", { ...g, Hitpoints: 9999 }, { life: 5, deploy: 0.1 }), 1, "death")]; } },
  // It bounces off and charges again, with less damage from the second time on.
  "Battle Ram": { evolution: (p, f, own) => { const again = 1 + (0.8 * low(f[""]["Charge Damage after 1st Bounce"])) / low(own["Charge Damage"]); u(p).dmg *= again; u(p).towerDmg *= again; } },
  "Inferno Dragon": { evolution: (p) => { u(p).keepRamp = true; } },
  "Ice Golem": { hero: (p, f) => { const t = f.Snowstorm; u(p).ability = ability(2, { wait: 14, blast: blast(low(t["Damage per Blast"]) * low(t.Blasts), low(t["Blizzard Radius"]), { slow: 5 }) }); } },
  "Mega Minion": { hero: (p, f) => { u(p).ability = ability(2, { wait: 12, blast: blast(low(f["Wounding Warp"]["Warp Damage"]), 0.4) }); } },
  "Dart Goblin": { evolution: (p, f) => { u(p).splash = 1.5; u(p).dmg += low(f[""]["Poison Damage/Sec"]) * 1.4 * u(p).hit; } },
  "Electro Wizard": { hero: (p, f) => { const t = f["Surging Strikes"]; u(p).ability = ability(2, { wait: 14, blast: blast(whole(t["Damage/Sec"]) * 1.6, 3, { stun: 1.5, towerDmg: whole(t["Damage/Sec"]) * 0.8 }), time: 2 }); } },
  "Elite Barbarians": { evolution: (p, f) => { u(p).arm = { dmg: low(f["Spear Attack"]["Ranged Damage"]), hit: low(f["Spear Attack"].Cooldown), range: 4.5, min: 2, splash: 0, air: false, slow: 0 }; u(p).hit /= 1.12; } },
  Hunter: { evolution: (p, f) => { u(p).stun = (low(f[""]["Net Duration"]) / low(f[""]["Net Cooldown"])) * 1.5; } },
  Executioner: { evolution: (p, f) => { u(p).dmg = (u(p).dmg + 2 * whole(f[""]["Close Quarters Damage"])) / 3; } },
  "Royal Recruits": { evolution: (p, f) => { u(p).charge = low(f[""]["Charge Damage"]) / u(p).dmg; } },
  Bats: { evolution: (p, f) => { u(p).hp = low(f[""].Hitpoints); u(p).hitHeal = low(f[""].Healing); } },
  "Royal Ghost": { evolution: (p, f) => { p.units.push({ unit: unitFrom("Souldiers", f.Souldiers, { life: 9 }), count: 2, spread: 1 }); } },
  "Mega Knight": { evolution: (p, f, own) => { u(p).dmg = (low(own["Area Damage"]) + low(f[""].Damage)) / 2; u(p).stun = 0.5; } },
  "Skeleton Barrel": { evolution: (p, f) => { u(p).hp = low(f[""].Hitpoints); p.units[0].count = 2; p.units[0].spread = 1; } },
  "Wall Breakers": { evolution: (p, f) => { u(p).births = [born(unitFrom("Runner", f.Runner, { once: true, hit: 0.3, first: 0.05, deploy: 0.1 }), 1, "death")]; } },
  "Royal Hogs": { evolution: (p, f) => { u(p).hp *= 1.2; u(p).death = blast(low(f[""]["Landing Damage"]), 1); } },
  "Goblin Giant": { evolution: (p, f) => { u(p).births.push(born(unitFrom("Goblin", f.Goblin), 1, "half", low(f[""]["Spawn Speed"]))); } },
  "Magic Archer": { hero: (p, f) => { const t = f["Triple Threat"]; u(p).ability = ability(2, { wait: 12, shield: low(t["Decoy Hitpoints"]), blast: blast(whole(t["Triple Shot Damage"]) * 2, 2) }); } },
  "Electro Dragon": { evolution: (p) => { u(p).chain = 6; } },
  Firecracker: { evolution: (p, f) => { u(p).dmg += low(f[""]["Damage/Sec"]) * 1.6; u(p).splash = 2; } },
  "Archer Queen": { evolution: (p, f) => { p.units.push({ unit: unitFrom("Sneaky Archer", f["Sneaky Archer"]), count: 2, spread: 1.6 }); } },
  "Electro Giant": { evolution: (p) => { u(p).hp *= 1.2; u(p).thorns *= 1.2; } },
  Berserker: { hero: (p, f) => { const t = f["Savage Survival"]; u(p).ability = ability(3, { once: true, wait: 99, time: low(t.Duration), power: (low(t.Damage) / low(t["Hit Speed"])) / (u(p).dmg / u(p).hit), guard: 0 }); } },
  Cannon: { evolution: (p, f) => { u(p).landing = blast(low(f[""]["Barrage Damage"]), 4); } },
  Mortar: { evolution: (p, f) => { u(p).births = [born(unitFrom("Goblin", f.Goblin), 1, "hit", 1, { max: 7 })]; } },
  Tesla: { evolution: (p, f) => { u(p).landing = blast(low(f[""]["Pulse Damage"]), 6, { stun: 0.5 }); u(p).arm = { dmg: low(f[""]["Pulse Damage"]), hit: 6, range: 6, min: 0, splash: 6, air: true, slow: 0 }; } },
  Tombstone: { hero: (p, f) => { const t = f["Regal Revival"]; u(p).ability = ability(low(t["Ability elixir"]), { once: true, wait: 99, units: [{ unit: unitFrom("Regal Revival", t, { births: [born(SKELETON(), 4, "death")] }), count: 1 }] }); } },
  Furnace: { evolution: (p, f) => { u(p).births[0].every = low(f[""]["Hot Spawn Speed"]) * 1.2; } },
  "Goblin Cage": { evolution: (p, f) => { u(p).arm = { dmg: low(f[""]["Damage/Sec"]), hit: 1, range: low(f[""]["Capture Range"]), min: 0, splash: 0, air: false, slow: 1 }; } },
  "Goblin Drill": { evolution: (p) => { u(p).births = u(p).births.map((b) => (b.when === "death" ? { ...b, count: 5 } : b)); } },
  "Goblin Barrel": { evolution: (p) => { p.spell!.delay = 1.4; p.spell!.units[0].count += 0.6; } },
  Zap: { evolution: (p) => { Object.assign(p.spell!, { dmg: p.spell!.dmg * 2, towerDmg: p.spell!.towerDmg * 2, hits: 2, over: 1, radius: 3 }); } },
  "Giant Snowball": { evolution: (p) => { Object.assign(p.spell!, { stun: 1.6, radius: 3.2 }); } },
  "Barbarian Barrel": { hero: (p, f) => { p.spell!.units[0].unit.ability = ability(1, { once: true, wait: 1, heal: 0.5, blast: blast(low(f["Rowdy Reroll"]["Area Damage"]), 1.8, { towerDmg: low(f["Rowdy Reroll"]["Crown Tower Damage"]) }) }); } },
};
/** The troop a card is about. */
const u = (play: Play) => play.units[0].unit;

const SPREAD: Record<string, number> = { "Royal Recruits": 7, Barbarians: 1.8, "Royal Hogs": 2, Zappies: 1.6, "Three Musketeers": 1.6, "Minion Horde": 2 };
const ANYWHERE = new Set(["Miner", "Goblin Barrel", "Graveyard", "Goblin Drill"]);

function build(id: number, form: Form): Play | null {
  const facts = CARD_FACTS[id];
  // Mirror copies another card, so it has nothing of its own to fight with.
  if (!facts || facts.type === "Tower Troop" || facts.name === "Mirror") return null;
  const kit = kitOf(facts), { name } = facts;
  const play: Play = { uid: 0, id, name, level: FACTS_LEVEL, cost: facts.cost, form, kind: "troop", units: [], spell: null, anywhere: ANYWHERE.has(name), siege: name === "X-Bow" || name === "Mortar" };
  if (facts.type === "Spell") {
    if (!SPELLS[name]) return null;
    play.kind = "spell";
    play.spell = SPELLS[name](kit);
  } else if (facts.type === "Building" && name !== "Furnace") {
    play.kind = "building";
    play.units = one(kit.main({ building: true, speed: 0, size: 1, life: low(kit.own.Lifetime), ...BUILDINGS[name]?.(kit) }));
  } else {
    play.units = TROOPS[name]?.(kit) ?? [{ unit: kit.main(), count: Math.max(1, low(kit.own.Count)), spread: SPREAD[name] ?? 1.2 }];
  }
  if (form !== "base") {
    const tables = facts[form] ?? {};
    // A new form this code does not know yet still counts for something.
    const known = FORMS[name]?.[form];
    if (known) known(play, tables, kit.own);
    else if (play.units[0]) play.units[0].unit.hp *= 1.1;
  }
  return play;
}

/** How card stats grow, as published for levels 1–20. Every card follows this curve to within half a percent. */
export const LEVEL_CURVE = [0.391, 0.43, 0.4724, 0.5194, 0.5701, 0.625, 0.6874, 0.7539, 0.8281, 0.9101, 1, 1.0976, 1.207, 1.3243, 1.4531, 1.5977, 1.7581, 1.9338, 2.1291, 2.3444];
export const levelFactor = (level: number) => LEVEL_CURVE[Math.max(1, Math.min(LEVEL_CURVE.length, Math.round(level))) - 1] / LEVEL_CURVE[FACTS_LEVEL - 1];

const grownBlast = (b: Blast | null, f: number) => b && { ...b, dmg: b.dmg * f, towerDmg: b.towerDmg * f };
export function grownSpec(s: Spec, f: number): Spec {
  return {
    ...s, hp: s.hp * f, shield: s.shield * f, dmg: s.dmg * f, towerDmg: s.towerDmg * f, ramp: s.ramp && s.ramp.map((d) => d * f), dash: s.dash * f,
    thorns: s.thorns * f, killHeal: s.killHeal * f, hitHeal: s.hitHeal * f, mend: s.mend * f,
    landing: grownBlast(s.landing, f), death: grownBlast(s.death, f), arm: s.arm && { ...s.arm, dmg: s.arm.dmg * f },
    births: s.births.map((b) => ({ ...b, unit: grownSpec(b.unit, f) })),
    ability: s.ability && { ...s.ability, blast: grownBlast(s.ability.blast, f), shield: s.ability.shield * f, units: s.ability.units.map((x) => ({ ...x, unit: grownSpec(x.unit, f) })) },
  };
}

const plays = new Map<string, Play | null>();
const ORDER = new Map(Object.keys(CARD_FACTS).map((id, i) => [Number(id), i]));
const FORM_ORDER: Record<Form, number> = { base: 0, evolution: 1, hero: 2 };
/** A card at one level, in one form. Null for Mirror and for cards the fact table does not know yet. */
export function playFor(id: number, level: number, form: Form = "base"): Play | null {
  const key = `${id}:${level}:${form}`;
  let play = plays.get(key);
  if (play === undefined) {
    play = build(id, form);
    if (play) {
      const f = levelFactor(level);
      play.uid = 1 + ((ORDER.get(id)! * LEVEL_CURVE.length + Math.max(1, Math.min(LEVEL_CURVE.length, Math.round(level))) - 1) * 3 + FORM_ORDER[form]);
      play.level = level;
      play.units = play.units.map((g) => ({ ...g, unit: grownSpec(g.unit, f) }));
      const s = play.spell;
      if (s) play.spell = { ...s, dmg: s.dmg * f, towerDmg: s.towerDmg * f, curse: s.curse && grownSpec(s.curse, f), units: s.units.map((x) => ({ ...x, unit: grownSpec(x.unit, f) })) };
    }
    plays.set(key, play);
  }
  return play;
}
export const cyclesOf = (id: number) => CARD_FACTS[id]?.cycles ?? 2;

export type TowerSpec = { uid: number; id: number; level: number; name: string; hp: number; dmg: number; hit: number; range: number; kingHp: number; kingDmg: number };
/** Towers grow more slowly than cards below level 9: about 8 % a level instead of 10 %. */
export const towerHpFactor = (level: number) => (level >= 9 ? levelFactor(level) : levelFactor(9) * (1 - 0.076 * (9 - Math.max(1, level))));
export function towerFor(id: number, level: number): TowerSpec {
  const facts = CARD_FACTS[id]?.type === "Tower Troop" ? CARD_FACTS[id] : CARD_FACTS[159000000];
  const t = facts.base[""], f = levelFactor(level);
  // The Duchess empties eight daggers quickly and then waits for new ones.
  const pace = facts.name === "Dagger Duchess" ? 0.72 : low(t["Hit Speed"]);
  return { uid: (id % 100) * 32 + level, id, level, name: facts.name, hp: low(t.Hitpoints) * towerHpFactor(level), dmg: low(t.Damage) * f, hit: pace, range: 7.5, kingHp: 4824 * towerHpFactor(level), kingDmg: 109 * f };
}
