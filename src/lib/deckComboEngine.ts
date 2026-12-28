import type { Card } from "./model";
import { resolveMechanics, type MechanicsCatalog } from "./mechanics";
import type { StrategyFocus } from "./deckStrategy";

export type ComboCategory =
  | "Win Core"
  | "Defense Combo"
  | "Spell Synergy"
  | "Bait Overload"
  | "Counterpush";

export type PairComboDetail = {
  weight: number;
  category: ComboCategory;
  reason: string;
};

export type DetectedCombo = {
  id: string;
  title: string;
  category: ComboCategory;
  cards: string[];
  strength: number;
  reason: string;
};

export type DeckComboSummary = {
  comboScore: number;
  strongPairCount: number;
  combos: DetectedCombo[];
  conflicts: string[];
};

type SynergySpec = {
  partner: string;
  weight: number;
  category: ComboCategory;
  reason: string;
};

const clamp = (value: number) => Math.max(0, Math.min(100, value));
const round1 = (value: number) => Math.round(value * 10) / 10;
const hasRole = (card: Card, roleName: string) => card.roles.includes(roleName);

const LOG_BAIT_CARDS = new Set([
  "Goblin Barrel",
  "Princess",
  "Dart Goblin",
  "Goblin Gang",
  "Rascals",
  "Skeleton Barrel",
  "Wall Breakers",
  "Suspicious Bush",
  "Firecracker",
]);

const ZAP_BAIT_CARDS = new Set([
  "Sparky",
  "Inferno Dragon",
  "Inferno Tower",
  "Bats",
  "Minions",
  "Minion Horde",
  "Skeleton Army",
  "Goblin Gang",
  "Skeleton Barrel",
  "Mighty Miner",
  "Spear Goblins",
]);

const FIREBALL_BAIT_CARDS = new Set([
  "Royal Hogs",
  "Flying Machine",
  "Zappies",
  "Mother Witch",
  "Magic Archer",
  "Three Musketeers",
  "Barbarians",
  "Elixir Collector",
  "Goblin Cage",
  "Wizard",
  "Furnace",
]);

const SPLASH_FOR_TORNADO = new Set([
  "Executioner",
  "Baby Dragon",
  "Electro Dragon",
  "Magic Archer",
  "Ice Wizard",
  "Wizard",
  "Sparky",
  "Bowler",
  "Dark Prince",
  "Valkyrie",
  "Rocket",
  "Giant Skeleton",
  "Cannon Cart",
  "Bomber",
  "Firecracker",
]);

const RESET_OR_ZAP_CARDS = new Set([
  "Zap",
  "Electro Wizard",
  "Electro Spirit",
  "Lightning",
  "Arrows",
  "Freeze",
]);

const HEAVY_THREAT_CARDS = new Set([
  "P.E.K.K.A",
  "Mega Knight",
  "Golem",
  "Giant",
  "Goblin Giant",
  "Electro Giant",
  "Royal Giant",
  "Sparky",
  "Prince",
  "Hog Rider",
  "Ram Rider",
  "Battle Ram",
]);

const FRONTLINE_TANKS = new Set([
  "Knight",
  "Valkyrie",
  "Ice Golem",
  "Dark Prince",
  "Bowler",
  "Mega Knight",
  "Giant",
  "Golem",
  "Mighty Miner",
  "Golden Knight",
  "Skeleton King",
  "Miner",
]);

const BACKLINE_SHOOTERS = new Set([
  "Musketeer",
  "Archers",
  "Dart Goblin",
  "Firecracker",
  "Flying Machine",
  "Princess",
  "Archer Queen",
  "Little Prince",
  "Electro Wizard",
  "Baby Dragon",
  "Wizard",
  "Witch",
  "Ice Wizard",
  "Minions",
  "Bats",
]);

const SLOW_BEATDOWN_WINS = new Set([
  "Golem",
  "Lava Hound",
  "Electro Giant",
  "Elixir Golem",
]);

const SIEGE_WINS = new Set(["X-Bow", "Mortar"]);

/**
 * Curated bidirectional Clash Royale combo matrix. Storing directed specs
 * once and mirroring them keeps maintenance single-source and symmetric.
 */
const DIRECTED_COMBOS: Record<string, SynergySpec[]> = {
  "Lava Hound": [
    { partner: "Balloon", weight: 10, category: "Win Core", reason: "LavaLoon air tank + tower-crushing follow-up." },
    { partner: "Flying Machine", weight: 8, category: "Counterpush", reason: "Long-range air DPS protected behind Lava Hound." },
    { partner: "Inferno Dragon", weight: 8, category: "Defense Combo", reason: "Melts tanks then counterpushes safely under Lava Hound." },
    { partner: "Skeleton Dragons", weight: 8, category: "Counterpush", reason: "Splash air damage behind Lava Hound & Lava Pups." },
    { partner: "Baby Dragon", weight: 7, category: "Counterpush", reason: "Durable air splash shields pups from swarms." },
    { partner: "Phoenix", weight: 8, category: "Counterpush", reason: "High-HP air brawler thriving behind Lava Hound." },
    { partner: "Mega Minion", weight: 7, category: "Defense Combo", reason: "Cheap spell-resistant air DPS behind tank." },
    { partner: "Minions", weight: 6, category: "Counterpush", reason: "Fast air swarm punishing spent anti-air." },
    { partner: "Guards", weight: 7, category: "Defense Combo", reason: "Spell-proof ground distraction while air push builds." },
    { partner: "Tombstone", weight: 7, category: "Defense Combo", reason: "Cheap anti-ground pull while saving elixir for Lava Hound." },
    { partner: "Arrows", weight: 7, category: "Spell Synergy", reason: "Clears Minion Horde & swarms off Balloon/Lava Pups." },
    { partner: "Zap", weight: 6, category: "Spell Synergy", reason: "Resets Inferno Tower/Dragon locks on Lava Hound." },
  ],
  Golem: [
    { partner: "Night Witch", weight: 10, category: "Win Core", reason: "Spawns stacked bats behind Golem for overwhelming beatdown." },
    { partner: "Lumberjack", weight: 9, category: "Win Core", reason: "Fast tank killer whose Rage drop supercharges Golemites." },
    { partner: "Baby Dragon", weight: 9, category: "Counterpush", reason: "Splash air escort sweeping swarms off Golem." },
    { partner: "Electro Dragon", weight: 9, category: "Win Core", reason: "Chain stun shuts down Inferno defenders behind Golem." },
    { partner: "Dark Prince", weight: 7, category: "Counterpush", reason: "Shielded ground splash clearing bridge blockers." },
    { partner: "Lightning", weight: 9, category: "Spell Synergy", reason: "Snipes Inferno Tower, Wizard, and buildings mid-push." },
    { partner: "Tornado", weight: 8, category: "Spell Synergy", reason: "Pulls defenders onto Golem death damage & splashers." },
    { partner: "Barbarian Barrel", weight: 7, category: "Spell Synergy", reason: "Cheap log-sweep + mini tank distraction on counterpush." },
    { partner: "Elixir Collector", weight: 8, category: "Win Core", reason: "Generates the elixir advantage required to launch Golem pushes." },
    { partner: "Bomber", weight: 7, category: "Counterpush", reason: "Cheap heavy ground splash tucked behind Golem." },
  ],
  Giant: [
    { partner: "Prince", weight: 9, category: "Win Core", reason: "Giant absorbs hits while charging Prince melts defenders & tower." },
    { partner: "Dark Prince", weight: 9, category: "Win Core", reason: "Classic Giant Double Prince splash + charge bridge threat." },
    { partner: "Sparky", weight: 9, category: "Win Core", reason: "5-elixir tank shield giving Sparky free lock-ons." },
    { partner: "Graveyard", weight: 9, category: "Win Core", reason: "Giant soaks tower fire cleanly while Graveyard surrounds it." },
    { partner: "Bowler", weight: 8, category: "Counterpush", reason: "Knockback clears swarm/ground walls cleanly in front of Giant." },
    { partner: "Night Witch", weight: 8, category: "Counterpush", reason: "Rolling bat buildup behind Giant beatdown." },
    { partner: "Mega Minion", weight: 7, category: "Defense Combo", reason: "Affordable air defense converting into Giant escort." },
    { partner: "Musketeer", weight: 7, category: "Counterpush", reason: "Sustained single-target range behind Giant." },
    { partner: "Lightning", weight: 8, category: "Spell Synergy", reason: "Removes defensive buildings and medium supports blocking Giant." },
    { partner: "Zap", weight: 7, category: "Spell Synergy", reason: "Instant swarm clear & Inferno reset for Giant pushes." },
    { partner: "Arrows", weight: 7, category: "Spell Synergy", reason: "Sweeps Minion Horde & Guards before Giant crosses." },
  ],
  "Goblin Giant": [
    { partner: "Sparky", weight: 10, category: "Win Core", reason: "Spear Goblins + Gob Giant kite fast units right into Sparky blasts." },
    { partner: "Dark Prince", weight: 8, category: "Counterpush", reason: "Speed-matched splash escort clearing cheap ground distractors." },
    { partner: "Rage", weight: 9, category: "Spell Synergy", reason: "Accelerates Goblin Giant + Sparky/supports into deadly bursts." },
    { partner: "Mini P.E.K.K.A", weight: 8, category: "Counterpush", reason: "Destroys Mega Knight/Valkyrie defenders targeting Goblin Giant." },
    { partner: "Mother Witch", weight: 8, category: "Counterpush", reason: "Curses swarms defenders try against Goblin Giant into Cursed Hogs." },
    { partner: "Phoenix", weight: 8, category: "Counterpush", reason: "Durable air partner breaking air/ground counters together." },
    { partner: "Zap", weight: 8, category: "Spell Synergy", reason: "Resets Infernos & deletes skeletons mid-charge." },
    { partner: "Arrows", weight: 7, category: "Spell Synergy", reason: "Clean sweep against air swarms & Guard shields." },
  ],
  "Electro Giant": [
    { partner: "Tornado", weight: 10, category: "Win Core", reason: "Pulls ranged attackers directly into Electro Giant's zap aura." },
    { partner: "Dark Prince", weight: 8, category: "Counterpush", reason: "Handles ground bruisers while E-Giant fries swarms." },
    { partner: "Bowler", weight: 8, category: "Defense Combo", reason: "Locks down counterpushes and pushes defenders into zap range." },
    { partner: "Golden Knight", weight: 8, category: "Counterpush", reason: "Dash chains cleared troops directly onto tower behind E-Giant." },
    { partner: "Mother Witch", weight: 8, category: "Counterpush", reason: "Punishes swarm attempts with counter-hogs." },
    { partner: "Lightning", weight: 9, category: "Spell Synergy", reason: "Deletes Tesla, Inferno Tower, and Cannons before E-Giant slows." },
    { partner: "Barbarian Barrel", weight: 7, category: "Spell Synergy", reason: "Cheap swarm clear & anti-dash distraction." },
  ],
  "Elixir Golem": [
    { partner: "Battle Healer", weight: 10, category: "Win Core", reason: "Healer sustains E-Golem blobs into unstoppable stacked pushes." },
    { partner: "Electro Dragon", weight: 9, category: "Win Core", reason: "Chain stun disables Inferno & splash threats behind Healer/E-Golem." },
    { partner: "Night Witch", weight: 8, category: "Counterpush", reason: "Bat tide reinforced by Battle Healer aura." },
    { partner: "Rage", weight: 8, category: "Spell Synergy", reason: "Speeds blob damage & Healer heal rate simultaneously." },
    { partner: "Phoenix", weight: 8, category: "Counterpush", reason: "High-threat air partner soaking heals beside E-Golem." },
    { partner: "Skeleton King", weight: 8, category: "Win Core", reason: "Summons massive graveyard wave off Elixir Golem & blob deaths." },
  ],
  "Royal Giant": [
    { partner: "Fisherman", weight: 10, category: "Win Core", reason: "Hooks P.E.K.K.A, Mini P.E.K.K.A & Hunter straight away from Royal Giant." },
    { partner: "Hunter", weight: 9, category: "Defense Combo", reason: "Point-blank tank melter completing Fisherman pull + RG core." },
    { partner: "Mother Witch", weight: 8, category: "Counterpush", reason: "Turns Skarmy/Goblin Gang counters on RG into tower-running pigs." },
    { partner: "Phoenix", weight: 8, category: "Counterpush", reason: "Air survivability supporting RG siege range." },
    { partner: "Royal Ghost", weight: 8, category: "Counterpush", reason: "Cheap invisible bridge/defense pressure forcing answers before RG." },
    { partner: "Electro Spirit", weight: 8, category: "Spell Synergy", reason: "1-elixir Inferno/Sparky reset + swarm sweep." },
    { partner: "Lightning", weight: 9, category: "Spell Synergy", reason: "Snipes Inferno Tower, Cannon & Musketeer defending RG." },
    { partner: "Fireball", weight: 7, category: "Spell Synergy", reason: "Pushes back barbs/supports so RG gets extra tower shots." },
    { partner: "The Log", weight: 7, category: "Spell Synergy", reason: "Chips ground swarms at the bridge for clean RG locks." },
    { partner: "Barbarian Barrel", weight: 7, category: "Spell Synergy", reason: "Removes cheap ground swarms & tanks a shot for RG." },
  ],
  "Hog Rider": [
    { partner: "Ice Golem", weight: 9, category: "Win Core", reason: "Classic 2-elixir Hog shield that tanks shots & pops Skeletons/Bats." },
    { partner: "Musketeer", weight: 8, category: "Defense Combo", reason: "Backbone single-target anti-air fueling Hog cycle counterpushes." },
    { partner: "Firecracker", weight: 9, category: "Win Core", reason: "Hog pushes & tanks while Firecracker clips tower behind defenders." },
    { partner: "Earthquake", weight: 10, category: "Spell Synergy", reason: "Melts defensive buildings blocking Hog Rider for positive trades." },
    { partner: "Fireball", weight: 8, category: "Spell Synergy", reason: "Prediction-clears swarms & damages defensive buildings + tower." },
    { partner: "The Log", weight: 8, category: "Spell Synergy", reason: "Cheap knockback + skeleton/goblin sweep keeping Hog hitting." },
    { partner: "Cannon", weight: 8, category: "Defense Combo", reason: "3-elixir building pull keeping 2.6/EQ cycle tight and cheap." },
    { partner: "Tesla", weight: 8, category: "Defense Combo", reason: "All-around air/ground pull keeping Hog rotation fast." },
    { partner: "Bomb Tower", weight: 8, category: "Defense Combo", reason: "Locks ground lanes cleanly inside Hog Earthquake cycles." },
    { partner: "Valkyrie", weight: 7, category: "Counterpush", reason: "Tanky splash pivot launching into counterpush Hog." },
    { partner: "Ice Spirit", weight: 8, category: "Win Core", reason: "1-elixir cycle freeze stealing 1–2 extra Hog hammer hits." },
    { partner: "Skeletons", weight: 7, category: "Defense Combo", reason: "Ultra-cheap defense & rapid Hog rotation accelerant." },
    { partner: "Mighty Miner", weight: 8, category: "Defense Combo", reason: "3-card champion cycle boost + heavy tank melting." },
  ],
  "Battle Ram": [
    { partner: "P.E.K.K.A", weight: 10, category: "Win Core", reason: "Iconic PEKKA Bridge Spam pairing forcing dual-lane elixir splits." },
    { partner: "Bandit", weight: 9, category: "Counterpush", reason: "Split-lane bridge dash punishing defensive commitments to Ram." },
    { partner: "Royal Ghost", weight: 9, category: "Counterpush", reason: "Invisible splash flank protecting Battle Ram charge." },
    { partner: "Magic Archer", weight: 8, category: "Win Core", reason: "Geometry pierce snipes defenders & tower together behind Ram." },
    { partner: "Electro Wizard", weight: 8, category: "Defense Combo", reason: "Stuns Inferno/Sparky & resets charges on both defense and push." },
    { partner: "Poison", weight: 8, category: "Spell Synergy", reason: "Denies swarms & huts defending Battle Ram pushes." },
    { partner: "Zap", weight: 8, category: "Spell Synergy", reason: "Instant reset/swarm clear timed right as Battle Ram hits charge speed." },
    { partner: "Mother Witch", weight: 8, category: "Counterpush", reason: "Turns swarm answers against Ram/Bandit into tower hogs." },
  ],
  "Ram Rider": [
    { partner: "P.E.K.K.A", weight: 9, category: "Win Core", reason: "Snare + tank destroyer bridge spam wall." },
    { partner: "Bandit", weight: 8, category: "Counterpush", reason: "Dual fast bridge threats overwhelming single buildings." },
    { partner: "Royal Ghost", weight: 8, category: "Counterpush", reason: "Clears ground swarms in front of charging Ram Rider." },
    { partner: "Magic Archer", weight: 8, category: "Win Core", reason: "Lines up through buildings/defenders snared by Ram Rider." },
    { partner: "Electro Wizard", weight: 8, category: "Defense Combo", reason: "Double stun/snare shutdown against Balloons, Hogs, and Infernos." },
    { partner: "Lightning", weight: 8, category: "Spell Synergy", reason: "Shatters Inferno/Tesla defenses for guaranteed Ram connection." },
    { partner: "Barbarian Barrel", weight: 7, category: "Spell Synergy", reason: "Clean goblin/skeleton sweep clearing Ram's path." },
  ],
  Balloon: [
    { partner: "Lumberjack", weight: 10, category: "Win Core", reason: "LumberLoon: Lumberjack tanks & drops Rage straight under Balloon." },
    { partner: "Miner", weight: 9, category: "Win Core", reason: "Miner tanks tower/snipes Musketeer while Balloon drops massive bombs." },
    { partner: "Freeze", weight: 9, category: "Spell Synergy", reason: "Locks anti-air defenders mid-flight for devastating Balloon hits." },
    { partner: "Giant Snowball", weight: 8, category: "Spell Synergy", reason: "Knocks Minions/Bats aside & slows anti-air long enough for a bomb." },
    { partner: "Arrows", weight: 8, category: "Spell Synergy", reason: "Instant clear on Minion Horde, Firecracker & Princess." },
    { partner: "Ice Golem", weight: 8, category: "Win Core", reason: "Tanks air/tower focus & death-frost pops Bats shielding Balloon." },
    { partner: "Musketeer", weight: 7, category: "Defense Combo", reason: "Long-range anchor in fast 2.9 Miner Loon cycles." },
    { partner: "Barbarian Barrel", weight: 7, category: "Defense Combo", reason: "Cheap distraction while Balloon pressure stays active." },
  ],
  Graveyard: [
    { partner: "Knight", weight: 9, category: "Win Core", reason: "3-elixir tank holding tower aggro while Graveyard shreds." },
    { partner: "Valkyrie", weight: 9, category: "Win Core", reason: "Full 360 splash tank enabling Graveyard safely." },
    { partner: "Giant", weight: 9, category: "Win Core", reason: "Heavy HP shield absorbing all tower shots for Giant Graveyard." },
    { partner: "Bowler", weight: 9, category: "Defense Combo", reason: "Boulders stall defenders + soak tower for Splashyard locks." },
    { partner: "Baby Dragon", weight: 9, category: "Win Core", reason: "Air splash tanking tower cleanly as Graveyard spawns." },
    { partner: "Ice Wizard", weight: 9, category: "Defense Combo", reason: "Slows entire enemy counterpushes in classic Splashyard." },
    { partner: "Tornado", weight: 9, category: "Spell Synergy", reason: "Synergizes with Ice Wiz/Baby Dragon/Bowler & guards King/counterpush." },
    { partner: "Poison", weight: 10, category: "Spell Synergy", reason: "Melts Skeletons, Goblins, Bats, Witch & Poison-ticks tower during Graveyard." },
    { partner: "Freeze", weight: 8, category: "Spell Synergy", reason: "Instant shutdown of tower + Poisoned defenders over Graveyard." },
    { partner: "Tombstone", weight: 8, category: "Defense Combo", reason: "Steady skeleton stall fueling Splashyard defense." },
    { partner: "Barbarian Barrel", weight: 8, category: "Spell Synergy", reason: "Cheap Barb tank + swarm clear rolled into Graveyard push." },
  ],
  Miner: [
    { partner: "Poison", weight: 10, category: "Win Core", reason: "Miner Poison control chips tower reliably & denies defenders." },
    { partner: "Wall Breakers", weight: 10, category: "Win Core", reason: "Miner tanks tower shots so both Wall Breakers detonate cleanly." },
    { partner: "Bats", weight: 8, category: "Counterpush", reason: "Miner distracts tower while 2-elixir Bats melt it if unzapped." },
    { partner: "Magic Archer", weight: 8, category: "Counterpush", reason: "Tornado/Miner geometry chipping towers through frontline drops." },
    { partner: "Bomb Tower", weight: 8, category: "Defense Combo", reason: "Rock-solid splash ground anchor in Miner Control." },
    { partner: "Mortar", weight: 9, category: "Win Core", reason: "Mortar Bait / Miner dual chip pressure." },
    { partner: "Valkyrie", weight: 8, category: "Defense Combo", reason: "Defensive tank pivot shielding Miner chip rotations." },
  ],
  "Goblin Barrel": [
    { partner: "Princess", weight: 10, category: "Bait Overload", reason: "Classic Log Bait duo: force Log on Princess, punish with Barrel." },
    { partner: "Dart Goblin", weight: 9, category: "Bait Overload", reason: "Must-spell ranged DPS draining small spells for Barrel." },
    { partner: "Goblin Gang", weight: 9, category: "Bait Overload", reason: "Fast ground/air swarm forcing Log/Arrows before Barrel." },
    { partner: "Rocket", weight: 9, category: "Spell Synergy", reason: "Finishes towers & deletes pumps/sparky inside Log Bait." },
    { partner: "Inferno Tower", weight: 9, category: "Defense Combo", reason: "Stops beatdown pushes cold inside Log Bait control." },
    { partner: "Knight", weight: 8, category: "Defense Combo", reason: "3-elixir tanky pivot protecting Princess & soaking tower for Barrel." },
    { partner: "Valkyrie", weight: 8, category: "Defense Combo", reason: "Clears bridge spam while threatening tanked Goblin Barrel." },
    { partner: "The Log", weight: 8, category: "Spell Synergy", reason: "Cheap cycle sweep keeping defensive pressure airtight." },
    { partner: "Wall Breakers", weight: 8, category: "Bait Overload", reason: "Hyper-bait dual split-spell overload." },
    { partner: "Rascals", weight: 8, category: "Bait Overload", reason: "Rascals Boy tanks while Rascal Girls bait Log." },
  ],
  "Skeleton Barrel": [
    { partner: "Goblin Barrel", weight: 8, category: "Bait Overload", reason: "Double-barrel bait forcing two instant spell answers." },
    { partner: "Dart Goblin", weight: 8, category: "Bait Overload", reason: "Forces Log/Arrows so Skeleton Barrel lands unchecked." },
    { partner: "Goblin Gang", weight: 8, category: "Bait Overload", reason: "Ground swarm bait stacking alongside air barrel." },
    { partner: "Miner", weight: 9, category: "Win Core", reason: "Miner tanks princess tower cleanly for Skeleton Barrel drop swarms." },
    { partner: "Mega Knight", weight: 8, category: "Counterpush", reason: "MK Zap-Bait pressure converting defense into massive counterpush." },
    { partner: "Clone", weight: 7, category: "Spell Synergy", reason: "Doubles Skeleton Barrel death bombs & swarm bursts." },
  ],
  "Goblin Drill": [
    { partner: "Poison", weight: 10, category: "Spell Synergy", reason: "Denies Goblins/Skeletons/Valkyrie counters straight over Drill." },
    { partner: "Wall Breakers", weight: 8, category: "Counterpush", reason: "Dual 2-lane pressure splitting opponent's small spells." },
    { partner: "Bomb Tower", weight: 8, category: "Defense Combo", reason: "Controls ground swarms & anchors Drill defense." },
    { partner: "Demolisher", weight: 7, category: "Counterpush", reason: "High splash pressure supporting Drill locks." },
    { partner: "Magic Archer", weight: 8, category: "Counterpush", reason: "Snipes Drill defenders directly into tower pierce." },
  ],
  "Wall Breakers": [
    { partner: "Magic Archer", weight: 8, category: "Counterpush", reason: "Pushes fast cycle + pierce angle behind Miner/Breakers." },
    { partner: "Bats", weight: 8, category: "Bait Overload", reason: "Punishes spent Zap/Snowball cleanly at 2 elixir." },
    { partner: "Bomb Tower", weight: 7, category: "Defense Combo", reason: "Keeps cycle defense tight in Miner Wall Breakers." },
  ],
  "X-Bow": [
    { partner: "Tesla", weight: 10, category: "Win Core", reason: "Core X-Bow Siege wall protecting X-Bow from tanks & air." },
    { partner: "Knight", weight: 9, category: "Defense Combo", reason: "3-elixir frontline bodyguard standing in front of locked X-Bow." },
    { partner: "Archers", weight: 9, category: "Defense Combo", reason: "Split behind X-Bow to defend air & bridge rushes simultaneously." },
    { partner: "Fireball", weight: 9, category: "Spell Synergy", reason: "Deletes defensive buildings & clusters trying to stop X-Bow." },
    { partner: "Rocket", weight: 9, category: "Spell Synergy", reason: "IceBow spell-cycle finisher behind impenetrable Rocket/Tesla defense." },
    { partner: "Ice Wizard", weight: 9, category: "Defense Combo", reason: "Slows entire enemy pushes in IceBow control." },
    { partner: "Tornado", weight: 8, category: "Spell Synergy", reason: "Clumps push into Ice Wiz + Rocket inside IceBow." },
    { partner: "The Log", weight: 8, category: "Spell Synergy", reason: "Knocks back ground troops off fragile X-Bow locks." },
    { partner: "Skeletons", weight: 7, category: "Defense Combo", reason: "1-elixir cycle & cheap DPS shield on siege defense." },
    { partner: "Ice Spirit", weight: 7, category: "Defense Combo", reason: "Quick cycle reset keeping X-Bow rotation ahead of counters." },
    { partner: "Electro Spirit", weight: 7, category: "Defense Combo", reason: "Instant swarm/Inferno reset while maintaining rapid X-Bow cycle." },
  ],
  Mortar: [
    { partner: "Tesla", weight: 8, category: "Defense Combo", reason: "Twin building lock defending Mortar from tank pushes." },
    { partner: "Knight", weight: 8, category: "Defense Combo", reason: "Affordable tank soaking enemy pushes outside Mortar blind spot." },
    { partner: "Archers", weight: 8, category: "Defense Combo", reason: "Anti-air & swarm clear defending Mortar lock windows." },
    { partner: "Skeleton King", weight: 9, category: "Win Core", reason: "Mortar Bait harvests souls off swarms & floods the lane." },
    { partner: "Goblin Gang", weight: 8, category: "Bait Overload", reason: "Swarm defense feeding Mortar + Bait counterpressure." },
    { partner: "Rocket", weight: 8, category: "Spell Synergy", reason: "Heavy finisher paired with Mortar siege chip." },
    { partner: "Tornado", weight: 8, category: "Spell Synergy", reason: "Pulls troops into Mortar blind-spot or splash shots." },
  ],
  "Royal Hogs": [
    { partner: "Earthquake", weight: 10, category: "Spell Synergy", reason: "Erases Cannon/Bomb Tower counters before split Hogs connect." },
    { partner: "Royal Delivery", weight: 9, category: "Defense Combo", reason: "Clears entire mid-field pushes inside classic Hogs Cycle." },
    { partner: "Archer Queen", weight: 9, category: "Win Core", reason: "3-card cycle threat anchoring defensive Royal Hogs EQ." },
    { partner: "Flying Machine", weight: 9, category: "Bait Overload", reason: "Fireball-bait air sniper pairing behind split Royal Hogs." },
    { partner: "Zappies", weight: 9, category: "Bait Overload", reason: "Twin Fireball-bait stun wall shutting down tanks while Hogs split." },
    { partner: "Goblin Cage", weight: 8, category: "Defense Combo", reason: "Brawler pops straight into counterpush in front of Royal Hogs." },
    { partner: "Hunter", weight: 8, category: "Defense Combo", reason: "Shreds balloons/tanks guarding classic Royal Hogs defense." },
    { partner: "Mother Witch", weight: 8, category: "Bait Overload", reason: "Punishes swarms defending Hogs + shares Fireball bait." },
  ],
  "Three Musketeers": [
    { partner: "Elixir Collector", weight: 10, category: "Win Core", reason: "Forces spells out of hand & funds 9-elixir split Musketeer pushes." },
    { partner: "Heal Spirit", weight: 8, category: "Counterpush", reason: "Recovers split Musketeers through Fireball/Poison chip." },
    { partner: "Royal Ghost", weight: 8, category: "Counterpush", reason: "Split-lane frontline tank shielding Musketeer bursts." },
    { partner: "Bandit", weight: 8, category: "Counterpush", reason: "Cheap split pressure forcing elixir away from spell answers." },
    { partner: "Battle Ram", weight: 9, category: "Win Core", reason: "Lightning rod + tank soak right in front of split Musketeers." },
    { partner: "Ice Golem", weight: 8, category: "Defense Combo", reason: "2-elixir tank protecting split Musketeers at the bridge." },
  ],
  "Giant Skeleton": [
    { partner: "Tornado", weight: 9, category: "Defense Combo", reason: "Pulls entire push directly into Giant Skeleton death bomb." },
    { partner: "Clone", weight: 8, category: "Spell Synergy", reason: "Spawns an extra bomb & doubles barrel pressure cleanly." },
    { partner: "Skeleton Barrel", weight: 8, category: "Counterpush", reason: "Pushes Giant Skeleton forward fast & baits swarms." },
    { partner: "Mother Witch", weight: 8, category: "Counterpush", reason: "Punishes swarm counters trying to stall Giant Skeleton." },
    { partner: "Hog Rider", weight: 8, category: "Win Core", reason: "Giant Skeleton controls bridge & bomb clears defenders for Hog." },
  ],
  Tornado: [
    { partner: "Executioner", weight: 10, category: "Defense Combo", reason: "Exenado shuts down unlimited stacked beatdown & Lava pushes." },
    { partner: "Baby Dragon", weight: 9, category: "Defense Combo", reason: "Tornado clumps attackers tightly into Baby Dragon splash." },
    { partner: "Electro Dragon", weight: 9, category: "Defense Combo", reason: "Chains stun across every pulled defender." },
    { partner: "Magic Archer", weight: 9, category: "Win Core", reason: "Pulls defenders straight onto Magic Archer tower geometry." },
    { partner: "Ice Wizard", weight: 9, category: "Defense Combo", reason: "Perma-slow Splashnado defense halting fast pushes." },
    { partner: "Wizard", weight: 8, category: "Defense Combo", reason: "Draws enemy units right into high-damage Wizard fireballs." },
    { partner: "Sparky", weight: 9, category: "Win Core", reason: "Pulls distracted defenders together into one Sparky blast + tower clip." },
    { partner: "Bowler", weight: 8, category: "Defense Combo", reason: "Lines up troops across Bowler lane knockback." },
    { partner: "Valkyrie", weight: 8, category: "Defense Combo", reason: "Groups ranged supports inside Valkyrie's 360 axe cleave." },
    { partner: "Rocket", weight: 9, category: "Spell Synergy", reason: "Clumps huge pushes into single-shot Rocket value." },
    { partner: "Dark Prince", weight: 7, category: "Counterpush", reason: "Pulls units onto Dark Prince splash charge." },
  ],
  Fisherman: [
    { partner: "Hunter", weight: 10, category: "Defense Combo", reason: "Hooks tanks straight onto Hunter's devastating point-blank spread." },
    { partner: "P.E.K.K.A", weight: 8, category: "Defense Combo", reason: "Pulls ranged units & tanks right into P.E.K.K.A melee." },
    { partner: "Mini P.E.K.K.A", weight: 8, category: "Defense Combo", reason: "Yanks hogs/tanks off tower straight into Mini P.E.K.K.A." },
    { partner: "Zappies", weight: 8, category: "Defense Combo", reason: "Hooks threats into permanent stun lock." },
  ],
  "P.E.K.K.A": [
    { partner: "Electro Wizard", weight: 9, category: "Defense Combo", reason: "Resets Infernos targeting P.E.K.K.A & stops charge threats together." },
    { partner: "Bandit", weight: 9, category: "Counterpush", reason: "Fast bridge punish capitalizing while opponent answers P.E.K.K.A." },
    { partner: "Royal Ghost", weight: 9, category: "Counterpush", reason: "Cheap splash clears swarms walking in front of P.E.K.K.A." },
    { partner: "Magic Archer", weight: 9, category: "Win Core", reason: "Geometry pierce snipes towers behind stalled P.E.K.K.A defenders." },
    { partner: "Minions", weight: 7, category: "Defense Combo", reason: "Hovering anti-air DPS peeling Balloons & Valkyrie off P.E.K.K.A." },
    { partner: "Poison", weight: 8, category: "Spell Synergy", reason: "Burns swarms, Tombstone & defending ranged units slowly." },
    { partner: "Zap", weight: 8, category: "Spell Synergy", reason: "Instant Skeleton Army wipe & Inferno Tower reset mid-push." },
  ],
  "Mega Knight": [
    { partner: "Inferno Dragon", weight: 9, category: "Defense Combo", reason: "Mega Knight crushes swarms while Inferno Dragon melts opposing tanks." },
    { partner: "Bandit", weight: 8, category: "Counterpush", reason: "Split-lane bridge dash forcing defenders out of formation." },
    { partner: "Miner", weight: 8, category: "Win Core", reason: "Miner tanks or chips defenders while jumping Mega Knight lands." },
    { partner: "Bats", weight: 8, category: "Bait Overload", reason: "Zap-bait air swarm thriving under Mega Knight spawn pressure." },
    { partner: "Wall Breakers", weight: 8, category: "Win Core", reason: "High-speed pressure forcing instant spells on counterpush." },
    { partner: "Prince", weight: 8, category: "Counterpush", reason: "MK Zap-Bait double heavy counterpush wrecking mid-ladder builds." },
    { partner: "Goblin Gang", weight: 7, category: "Bait Overload", reason: "Swarm defense stacking Zap/Log bait behind Mega Knight." },
  ],
  Sparky: [
    { partner: "Rage", weight: 9, category: "Spell Synergy", reason: "Accelerates Sparky charge rate to overwhelm Zap/distraction timing." },
    { partner: "Dark Prince", weight: 8, category: "Counterpush", reason: "Shielded splash clears Skeleton/Goblin surrounds before Sparky fires." },
    { partner: "Mini P.E.K.K.A", weight: 8, category: "Defense Combo", reason: "Deletes tanks/valkyries trying to absorb Sparky's blast." },
    { partner: "Electro Wizard", weight: 7, category: "Defense Combo", reason: "Covers air & mirrors reset utility alongside Sparky defense." },
    { partner: "Mother Witch", weight: 8, category: "Counterpush", reason: "Turns swarm distractions fed to Sparky into cursed hog waves." },
  ],
  "Rune Giant": [
    { partner: "Dart Goblin", weight: 9, category: "Win Core", reason: "Fast attack speed triggers enchanted bonus damage every third shot." },
    { partner: "Hunter", weight: 9, category: "Counterpush", reason: "Multi-pellet burst amplified sharply behind Rune Giant tanking." },
    { partner: "Bats", weight: 8, category: "Counterpush", reason: "High-hit-rate air swarm triggering Rune Giant buff rapidly." },
    { partner: "Lumberjack", weight: 8, category: "Win Core", reason: "Rapid swings + Rage drop accelerate Rune Giant tower push." },
    { partner: "Phoenix", weight: 8, category: "Counterpush", reason: "Durable enchanted air threat riding in behind Rune Giant." },
    { partner: "Flying Machine", weight: 8, category: "Counterpush", reason: "Rapid long-range enchanted sniping from behind the tank." },
  ],
  "Archer Queen": [
    { partner: "Goblin Cage", weight: 8, category: "Defense Combo", reason: "3-card cycle anchor defending reliably alongside Queen cloak." },
    { partner: "Cannon", weight: 8, category: "Defense Combo", reason: "Ultra-cheap pull fueling 3-card Queen cycle speeds." },
    { partner: "Hog Rider", weight: 8, category: "Win Core", reason: "3-card champion cycle out-speeds Hog counters cleanly." },
    { partner: "Miner", weight: 8, category: "Counterpush", reason: "Dual 3-card chip & cloaked bridge cleanup." },
  ],
  "Mighty Miner": [
    { partner: "Hog Rider", weight: 9, category: "Win Core", reason: "3-card champion cycle + tank buster lane swap bomb clearance." },
    { partner: "Firecracker", weight: 9, category: "Counterpush", reason: "Core 3-card Hog/Drill cycle pair tearing through slow pushes." },
    { partner: "Goblin Drill", weight: 8, category: "Win Core", reason: "Explosive lane pressure splitting opponent lane commitments." },
    { partner: "Bomb Tower", weight: 8, category: "Defense Combo", reason: "Locks ground swarms while Mighty Miner melts heavy beatdown tanks." },
  ],
  "Skeleton King": [
    { partner: "Graveyard", weight: 9, category: "Win Core", reason: "Massive summoned skeleton wave tanked cleanly by Skeleton King." },
    { partner: "Goblin Gang", weight: 8, category: "Bait Overload", reason: "Swarm deaths directly charge Skeleton King soul bar." },
    { partner: "Skeleton Army", weight: 8, category: "Bait Overload", reason: "Instant max soul charge when baited onto defense." },
    { partner: "Night Witch", weight: 8, category: "Counterpush", reason: "Spawned Bats continuously refill Skeleton King souls behind pushes." },
    { partner: "Tombstone", weight: 9, category: "Defense Combo", reason: "Passive skeleton trickle keeps Skeleton King permanently charged." },
  ],
  Monk: [
    { partner: "Royal Giant", weight: 9, category: "Win Core", reason: "Reflects Sparky/projectile damage & protects RG from mid-range snipers." },
    { partner: "Phoenix", weight: 8, category: "Counterpush", reason: "Classic spell-deflection + air revival pressure." },
    { partner: "Electro Spirit", weight: 7, category: "Defense Combo", reason: "Cheap cycle reset while Monk controls the bridge." },
  ],
  Goblinstein: [
    { partner: "Graveyard", weight: 9, category: "Win Core", reason: "Monster soaks tower while Doctor Lightning Link fries swarm counters." },
    { partner: "Hog Rider", weight: 8, category: "Win Core", reason: "Lightning Link clears cheap lane defenders chasing Hog Rider." },
    { partner: "Royal Hogs", weight: 8, category: "Win Core", reason: "Splits bridge attention while Monster tanks & link zaps swarms." },
    { partner: "Earthquake", weight: 8, category: "Spell Synergy", reason: "Clears buildings cleanly to keep Goblinstein pushes advancing." },
  ],
  "Golden Knight": [
    { partner: "Tornado", weight: 9, category: "Win Core", reason: "Pulls entire defense chain right onto Golden Knight's dash path to tower." },
    { partner: "Battle Ram", weight: 8, category: "Counterpush", reason: "Dash clears lane blockers right ahead of charging Battle Ram." },
  ],
  "Little Prince": [
    { partner: "Knight", weight: 8, category: "Defense Combo", reason: "Layered 3-card defensive anchor protecting Guardian push setups." },
    { partner: "Poison", weight: 8, category: "Spell Synergy", reason: "Denies medium counters sniping ramping Little Prince behind Guardian." },
  ],
  "Boss Bandit": [
    { partner: "Ram Rider", weight: 8, category: "Counterpush", reason: "Double fast bridge-dash threats straining single-target defense." },
    { partner: "Bandit", weight: 8, category: "Counterpush", reason: "Twin dash-pressure lanes forcing awkward defensive elixir splits." },
  ],
  "Spirit Empress": [
    { partner: "Lava Hound", weight: 8, category: "Counterpush", reason: "Aerial mode thrives behind Lava Hound tanking anti-air." },
    { partner: "Knight", weight: 7, category: "Counterpush", reason: "Flexible ground/air pressure backed by solid frontline soak." },
  ],
  Firecracker: [
    { partner: "Knight", weight: 8, category: "Defense Combo", reason: "Knight anchors frontline so Firecracker fires safely down the lane." },
    { partner: "Earthquake", weight: 8, category: "Spell Synergy", reason: "Clears buildings & cheap swarms shielding Hog/Drill + Firecracker pushes." },
    { partner: "Tornado", weight: 8, category: "Counterpush", reason: "Pulls units tight into Firecracker splash cones." },
    { partner: "Goblin Drill", weight: 8, category: "Counterpush", reason: "Clips Drill defenders while Drill forces instant lane answers." },
    { partner: "Mortar", weight: 8, category: "Counterpush", reason: "Protects Mortar from swarms & punishes bridge blocks." },
  ],
  "Inferno Dragon": [
    { partner: "Freeze", weight: 7, category: "Defense Combo", reason: "Holds tanks & tower long enough for Inferno Dragon's ramp beam." },
    { partner: "Barbarian Barrel", weight: 7, category: "Defense Combo", reason: "Clears cheap swarm distractions chasing Inferno Dragon." },
    { partner: "Valkyrie", weight: 7, category: "Defense Combo", reason: "Ground cleave stops swarms while Inferno Dragon melts the tank." },
  ],
  Executioner: [
    { partner: "Valkyrie", weight: 8, category: "Defense Combo", reason: "Classic Exe-Valkyrie-Nado ground/air brick wall." },
    { partner: "Hog Rider", weight: 8, category: "Counterpush", reason: "Surviving Executioner converts straight into a lethal Hog counterpush." },
    { partner: "Rocket", weight: 8, category: "Spell Synergy", reason: "Paired with Tornado to punish any heavy beatdown stack." },
  ],
  "Ice Wizard": [
    { partner: "Knight", weight: 8, category: "Defense Combo", reason: "Ice Wiz slow doubles Knight's tanking uptime on defense." },
    { partner: "Barbarian Barrel", weight: 7, category: "Defense Combo", reason: "Delivers distracted frontline tank inside Ice Wiz chill zone." },
    { partner: "Tesla", weight: 8, category: "Defense Combo", reason: "IceBow lock wall freezing pushes in front of Tesla DPS." },
  ],
  "Flying Machine": [
    { partner: "Zappies", weight: 9, category: "Bait Overload", reason: "Double Fireball-bait defense locking both lanes down." },
    { partner: "Goblin Cage", weight: 8, category: "Defense Combo", reason: "Snipes ranged threats over Goblin Cage pulls + counterpush Brawler." },
    { partner: "Mother Witch", weight: 8, category: "Bait Overload", reason: "Triples Fireball bait pressure in Recruits/Hogs control." },
  ],
  "Royal Recruits": [
    { partner: "Royal Hogs", weight: 9, category: "Win Core", reason: "Dual-lane split Recruits + Royal Hogs overwhelm single-lane defenses." },
    { partner: "Flying Machine", weight: 9, category: "Bait Overload", reason: "Fireball-bait air sniper tucked cleanly behind split Recruits." },
    { partner: "Zappies", weight: 9, category: "Bait Overload", reason: "Dual-lane stun wall shielding split Recruits counterpushes." },
    { partner: "Goblin Cage", weight: 8, category: "Defense Combo", reason: "Brawler anchors center while Recruits counterpush both lanes." },
    { partner: "Arrows", weight: 8, category: "Spell Synergy", reason: "Sweeps swarms & Firecrackers trying to snipe Recruits." },
  ],
  "Elite Barbarians": [
    { partner: "Heal Spirit", weight: 8, category: "Counterpush", reason: "Keeps surviving Elite Barbarians healthy right into tower hits." },
    { partner: "Rage", weight: 8, category: "Spell Synergy", reason: "Sudden bridge speed burst paired with instant skeleton/bat wipe." },
    { partner: "Zap", weight: 7, category: "Spell Synergy", reason: "Instant Skeleton Army / Inferno reset mid-bridge rush." },
  ],
  "Mini P.E.K.K.A": [
    { partner: "Ice Spirit", weight: 7, category: "Defense Combo", reason: "Stops swarms & freezes bridge blockers for clean Mini P.E.K.K.A swings." },
    { partner: "The Log", weight: 7, category: "Spell Synergy", reason: "Sweeps ground skeletons/goblins so Mini P.E.K.K.A stays locked." },
    { partner: "Electro Wizard", weight: 7, category: "Defense Combo", reason: "Clears air + resets charges while Mini P.E.K.K.A shreds tanks." },
  ],
  Witch: [
    { partner: "Giant", weight: 8, category: "Counterpush", reason: "Skeleton spawns distract Inferno/Mini PEKKA behind Giant." },
    { partner: "Graveyard", weight: 7, category: "Counterpush", reason: "Double skeleton pressure overwhelming splash cooldowns." },
    { partner: "Knight", weight: 7, category: "Defense Combo", reason: "Absorbs single-target focus while Witch ramps skeleton waves." },
  ],
  Knight: [
    { partner: "Archers", weight: 8, category: "Defense Combo", reason: "3-elixir tank-and-range backbone guarding every lane cleanly." },
    { partner: "The Log", weight: 7, category: "Spell Synergy", reason: "Budget ground control core in fast cycle & Siege builds." },
    { partner: "Ice Spirit", weight: 7, category: "Defense Combo", reason: "Ultra-cheap defense duo halting bridge pushes for positive trades." },
  ],
  Valkyrie: [
    { partner: "Tesla", weight: 8, category: "Defense Combo", reason: "Airtight ground-cleave + air-building defense pairing." },
    { partner: "Firecracker", weight: 8, category: "Counterpush", reason: "Valkyrie soaks while Firecracker snipes from behind." },
    { partner: "Bomber", weight: 7, category: "Defense Combo", reason: "Locks down heavy ground bridge spam cleanly." },
  ],
  Musketeer: [
    { partner: "Ice Golem", weight: 8, category: "Defense Combo", reason: "2.6 defense staple: Ice Golem kites while Musketeer clears safely." },
    { partner: "Cannon", weight: 8, category: "Defense Combo", reason: "Classic 7-elixir anti-tank + anti-air defense duo." },
    { partner: "Skeletons", weight: 7, category: "Defense Combo", reason: "Buys extra shots for Musketeer against single-target threats." },
  ],
  "Electro Wizard": [
    { partner: "Inferno Dragon", weight: 7, category: "Defense Combo", reason: "Covers air/ground stuns while Inferno Dragon burns heavy tanks." },
    { partner: "Dark Prince", weight: 7, category: "Counterpush", reason: "Resets + shielded splash clearing fast bridge spam paths." },
  ],
};

type SymmetricEdge = {
  weight: number;
  category: ComboCategory;
  reason: string;
};

const PAIR_LOOKUP = new Map<string, SymmetricEdge>();
const NEIGHBORS = new Map<string, { partner: string; weight: number; category: ComboCategory; reason: string }[]>();

const edgeKey = (a: string, b: string) => (a < b ? `${a}||${b}` : `${b}||${a}`);

for (const [source, specs] of Object.entries(DIRECTED_COMBOS)) {
  for (const spec of specs) {
    const k = edgeKey(source, spec.partner);
    const existing = PAIR_LOOKUP.get(k);
    if (!existing || spec.weight > existing.weight) {
      PAIR_LOOKUP.set(k, {
        weight: spec.weight,
        category: spec.category,
        reason: spec.reason,
      });
    }
    const listA = NEIGHBORS.get(source) ?? [];
    if (!listA.some((item) => item.partner === spec.partner)) {
      listA.push({ ...spec });
      NEIGHBORS.set(source, listA);
    }
    const listB = NEIGHBORS.get(spec.partner) ?? [];
    if (!listB.some((item) => item.partner === source)) {
      listB.push({
        partner: source,
        weight: spec.weight,
        category: spec.category,
        reason: spec.reason,
      });
      NEIGHBORS.set(spec.partner, listB);
    }
  }
}

for (const list of NEIGHBORS.values()) {
  list.sort((a, b) => b.weight - a.weight || a.partner.localeCompare(b.partner));
}

/** Returns top curated Clash Royale combo partners for a given card name. */
export function topComboPartnersFor(cardName: string, limit = 10): string[] {
  return (NEIGHBORS.get(cardName) ?? []).slice(0, limit).map((item) => item.partner);
}

/** Returns explicit curated or role-based synergy detail between two cards. */
export function getPairComboDetail(cardA: Card, cardB: Card): PairComboDetail | null {
  if (cardA.id === cardB.id) return null;
  const explicit = PAIR_LOOKUP.get(edgeKey(cardA.name, cardB.name));
  const w = pairComboWeight(cardA, cardB);
  if (w <= 0) return null;
  if (explicit) {
    return {
      weight: Math.max(w, explicit.weight),
      category: explicit.category,
      reason: explicit.reason,
    };
  }
  if (
    (hasRole(cardA, "Small spell") && hasRole(cardB, "Heavy spell")) ||
    (hasRole(cardB, "Small spell") && hasRole(cardA, "Heavy spell"))
  ) {
    return {
      weight: w,
      category: "Spell Synergy",
      reason: `${cardA.name} clears swarms while ${cardB.name} removes buildings & supports.`,
    };
  }
  if (
    (LOG_BAIT_CARDS.has(cardA.name) && LOG_BAIT_CARDS.has(cardB.name)) ||
    (ZAP_BAIT_CARDS.has(cardA.name) && ZAP_BAIT_CARDS.has(cardB.name)) ||
    (FIREBALL_BAIT_CARDS.has(cardA.name) && FIREBALL_BAIT_CARDS.has(cardB.name))
  ) {
    return {
      weight: w,
      category: "Bait Overload",
      reason: `Both force the same defensive spell, letting the second threat run unchecked.`,
    };
  }
  if (
    (HEAVY_THREAT_CARDS.has(cardA.name) && RESET_OR_ZAP_CARDS.has(cardB.name)) ||
    (HEAVY_THREAT_CARDS.has(cardB.name) && RESET_OR_ZAP_CARDS.has(cardA.name))
  ) {
    return {
      weight: w,
      category: "Spell Synergy",
      reason: `Instant stun/reset keeps Inferno Towers and swarms from stopping the push.`,
    };
  }
  if (
    (cardA.name === "Tornado" && SPLASH_FOR_TORNADO.has(cardB.name)) ||
    (cardB.name === "Tornado" && SPLASH_FOR_TORNADO.has(cardA.name))
  ) {
    return {
      weight: w,
      category: "Defense Combo",
      reason: `Tornado groups enemy troops tightly inside overlapping splash hits.`,
    };
  }
  if (
    (FRONTLINE_TANKS.has(cardA.name) && BACKLINE_SHOOTERS.has(cardB.name)) ||
    (FRONTLINE_TANKS.has(cardB.name) && BACKLINE_SHOOTERS.has(cardA.name))
  ) {
    return {
      weight: w,
      category: "Counterpush",
      reason: `Frontline tank absorbs hits cleanly while ranged support clears safely.`,
    };
  }
  return null;
}

/**
 * Fast O(1) pairwise teamwork score between two individual cards.
 * Combines explicit Clash Royale combo synergy, complementary role pairing,
 * and anti-synergy conflict deductions.
 */
export function pairComboWeight(cardA: Card, cardB: Card): number {
  if (cardA.id === cardB.id) return 0;

  const explicit = PAIR_LOOKUP.get(edgeKey(cardA.name, cardB.name));
  let score = explicit ? explicit.weight : 0;

  // Anti-synergy checks
  if (
    (SIEGE_WINS.has(cardA.name) && SLOW_BEATDOWN_WINS.has(cardB.name)) ||
    (SIEGE_WINS.has(cardB.name) && SLOW_BEATDOWN_WINS.has(cardA.name))
  ) {
    return -12;
  }
  if (
    (cardA.name === "Lightning" && cardB.name === "Rocket") ||
    (cardA.name === "Rocket" && cardB.name === "Lightning")
  ) {
    return -8;
  }
  if (
    (cardA.name === "Freeze" && cardB.name === "Poison") ||
    (cardA.name === "Poison" && cardB.name === "Freeze")
  ) {
    return -4;
  }
  if (
    (cardA.name === "Elixir Collector" && (cardB.name === "X-Bow" || cardB.name === "Mortar")) ||
    (cardB.name === "Elixir Collector" && (cardA.name === "X-Bow" || cardA.name === "Mortar"))
  ) {
    return -5;
  }

  // Complementary role teamwork even outside named combos
  if (
    (hasRole(cardA, "Small spell") && hasRole(cardB, "Heavy spell")) ||
    (hasRole(cardB, "Small spell") && hasRole(cardA, "Heavy spell"))
  ) {
    score += 3;
  }
  if (
    (HEAVY_THREAT_CARDS.has(cardA.name) && RESET_OR_ZAP_CARDS.has(cardB.name)) ||
    (HEAVY_THREAT_CARDS.has(cardB.name) && RESET_OR_ZAP_CARDS.has(cardA.name))
  ) {
    score += explicit ? 1 : 3.5;
  }
  if (
    (FRONTLINE_TANKS.has(cardA.name) && BACKLINE_SHOOTERS.has(cardB.name)) ||
    (FRONTLINE_TANKS.has(cardB.name) && BACKLINE_SHOOTERS.has(cardA.name))
  ) {
    score += explicit ? 0.8 : 2.5;
  }
  if (LOG_BAIT_CARDS.has(cardA.name) && LOG_BAIT_CARDS.has(cardB.name)) {
    score += explicit ? 0.8 : 3;
  }
  if (ZAP_BAIT_CARDS.has(cardA.name) && ZAP_BAIT_CARDS.has(cardB.name)) {
    score += explicit ? 0.8 : 2.5;
  }
  if (FIREBALL_BAIT_CARDS.has(cardA.name) && FIREBALL_BAIT_CARDS.has(cardB.name)) {
    score += explicit ? 0.8 : 3.2;
  }
  if (
    (cardA.name === "Tornado" && SPLASH_FOR_TORNADO.has(cardB.name)) ||
    (cardB.name === "Tornado" && SPLASH_FOR_TORNADO.has(cardA.name))
  ) {
    score += explicit ? 0.5 : 4;
  }
  if (
    hasRole(cardA, "Win condition") &&
    hasRole(cardB, "Win condition") &&
    !explicit
  ) {
    // Non-synergistic double win conditions compete for push elixir
    score -= 2.5;
  }

  return score;
}

/**
 * Fast incremental teamwork delta when adding `candidate` to `existing` cards.
 * Used inside beam search of Global, Favourite, and Collection builders so
 * high-synergy combo cores survive pruning.
 */
export function incrementalComboGain(candidate: Card, existing: Card[]): number {
  if (existing.length === 0) return 0;
  let pairTotal = 0;
  let strongMatches = 0;
  for (const teammate of existing) {
    const w = pairComboWeight(candidate, teammate);
    pairTotal += w;
    if (w >= 6) strongMatches += 1;
  }

  // Bait cluster acceleration once >=2 bait pieces align
  let baitMomentum = 0;
  if (LOG_BAIT_CARDS.has(candidate.name)) {
    const logPeers = existing.filter((c) => LOG_BAIT_CARDS.has(c.name)).length;
    if (logPeers >= 1) baitMomentum += Math.min(4, logPeers * 1.6);
  }
  if (ZAP_BAIT_CARDS.has(candidate.name)) {
    const zapPeers = existing.filter((c) => ZAP_BAIT_CARDS.has(c.name)).length;
    if (zapPeers >= 1) baitMomentum += Math.min(3.5, zapPeers * 1.4);
  }
  if (FIREBALL_BAIT_CARDS.has(candidate.name)) {
    const fbPeers = existing.filter((c) => FIREBALL_BAIT_CARDS.has(c.name)).length;
    if (fbPeers >= 1) baitMomentum += Math.min(4.2, fbPeers * 1.6);
  }

  // Discourage stacking >= 2 heavy spells unless explicit combo (e.g. Exenado+Rocket)
  let redundancyPenalty = 0;
  if (hasRole(candidate, "Heavy spell")) {
    const heavySpells = existing.filter((c) => hasRole(c, "Heavy spell")).length;
    if (heavySpells >= 1) redundancyPenalty += heavySpells * 5;
  }
  if (hasRole(candidate, "Building") && !SIEGE_WINS.has(candidate.name)) {
    const otherDefBuildings = existing.filter(
      (c) => hasRole(c, "Building") && !SIEGE_WINS.has(c.name),
    ).length;
    if (otherDefBuildings >= 1) redundancyPenalty += otherDefBuildings * 4.5;
  }

  return pairTotal * 0.48 + strongMatches * 1.1 + baitMomentum - redundancyPenalty;
}

/** Returns teammates inside `deck` that have strong combo chemistry with `card`. */
export function comboPartnersInDeck(card: Card, deck: Card[]): { name: string; weight: number }[] {
  return deck
    .filter((other) => other.id !== card.id)
    .map((other) => ({ name: other.name, weight: pairComboWeight(card, other) }))
    .filter((entry) => entry.weight >= 3)
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
}

/**
 * Evaluates full 8-card deck teamwork, returning detected named combos,
 * strong pair links, anti-synergy conflicts, and an overall 0-100 comboScore.
 */
export function evaluateDeckCombos(
  cards: Card[],
  mechanics: MechanicsCatalog | null = null,
  focus: StrategyFocus = "balanced",
  observedPairs?: Map<string, number>,
): DeckComboSummary {
  const combos: DetectedCombo[] = [];
  const conflicts: string[] = [];

  let positiveWeightSum = 0;
  let strongPairCount = 0;
  let conflictPenalty = 0;
  let observedCohesionPairs = 0;

  const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i];
      const b = cards[j];
      const explicit = PAIR_LOOKUP.get(edgeKey(a.name, b.name));
      const w = pairComboWeight(a, b);

      if (w > 0) {
        positiveWeightSum += w;
        if (w >= 6 || (explicit && explicit.weight >= 6)) {
          strongPairCount += 1;
        }
      } else if (w < 0) {
        conflictPenalty += Math.abs(w);
      }

      if (explicit && explicit.weight >= 7) {
        combos.push({
          id: `pair-${edgeKey(a.name, b.name)}`,
          title: `${a.name} + ${b.name}`,
          category: explicit.category,
          cards: [a.name, b.name],
          strength: Math.min(100, explicit.weight * 10),
          reason: explicit.reason,
        });
      }

      if (observedPairs) {
        const obs = observedPairs.get(pairKey(a.id, b.id)) ?? 0;
        if (obs >= 3) observedCohesionPairs += 1;
      }
    }
  }

  // Multi-card combo structures
  const logBait = cards.filter((c) => LOG_BAIT_CARDS.has(c.name));
  if (logBait.length >= 3) {
    combos.push({
      id: "cluster-log-bait",
      title: `Log Bait cluster (${logBait.length} threats)`,
      category: "Bait Overload",
      cards: logBait.map((c) => c.name),
      strength: Math.min(100, 72 + logBait.length * 7),
      reason: `${logBait.map((c) => c.name).join(", ")} overload small ground spells in every rotation.`,
    });
    positiveWeightSum += logBait.length * 3.5;
  }

  const zapBait = cards.filter((c) => ZAP_BAIT_CARDS.has(c.name));
  if (zapBait.length >= 3) {
    combos.push({
      id: "cluster-zap-bait",
      title: `Zap / Arrows bait core (${zapBait.length} cards)`,
      category: "Bait Overload",
      cards: zapBait.map((c) => c.name),
      strength: Math.min(100, 70 + zapBait.length * 6.5),
      reason: `${zapBait.map((c) => c.name).join(", ")} force the opponent to burn reset spells early.`,
    });
    positiveWeightSum += zapBait.length * 3;
  }

  const fbBait = cards.filter((c) => FIREBALL_BAIT_CARDS.has(c.name));
  if (fbBait.length >= 3) {
    combos.push({
      id: "cluster-fireball-bait",
      title: `Fireball bait cluster (${fbBait.length} threats)`,
      category: "Bait Overload",
      cards: fbBait.map((c) => c.name),
      strength: Math.min(100, 72 + fbBait.length * 6.8),
      reason: `${fbBait.map((c) => c.name).join(", ")} exhaust medium spells so surviving supports take towers.`,
    });
    positiveWeightSum += fbBait.length * 3.4;
  }

  const tornado = cards.find((c) => c.name === "Tornado");
  if (tornado) {
    const splashPartners = cards.filter(
      (c) => c.id !== tornado.id && SPLASH_FOR_TORNADO.has(c.name),
    );
    if (splashPartners.length >= 2) {
      combos.push({
        id: "cluster-nado-splash",
        title: `Tornado + ${splashPartners.slice(0, 2).map((c) => c.name).join(" & ")}`,
        category: "Defense Combo",
        cards: [tornado.name, ...splashPartners.map((c) => c.name)],
        strength: 92,
        reason: "Clumps stacked pushes into overlapping splash fire + enables King Tower pulls.",
      });
      positiveWeightSum += 6;
    }
  }

  const frontline = cards.filter((c) => FRONTLINE_TANKS.has(c.name));
  const backline = cards.filter((c) => BACKLINE_SHOOTERS.has(c.name));
  if (frontline.length >= 1 && backline.length >= 1) {
    const hasNamedAnchor = combos.some((c) => c.category === "Counterpush" || c.category === "Win Core");
    if (!hasNamedAnchor || combos.length < 3) {
      combos.push({
        id: "cluster-front-back",
        title: `${frontline[0].name} + ${backline[0].name} push shield`,
        category: "Counterpush",
        cards: [frontline[0].name, backline[0].name],
        strength: 76,
        reason: `${frontline[0].name} absorbs focus cleanly so ${backline[0].name} survives to counterpush.`,
      });
    }
    positiveWeightSum += 4;
  }

  const smallSpells = cards.filter((c) => hasRole(c, "Small spell"));
  const heavySpells = cards.filter((c) => hasRole(c, "Heavy spell"));
  if (smallSpells.length >= 1 && heavySpells.length >= 1) {
    combos.push({
      id: "cluster-dual-spell",
      title: `${smallSpells[0].name} + ${heavySpells[0].name} spell kit`,
      category: "Spell Synergy",
      cards: [smallSpells[0].name, heavySpells[0].name],
      strength: 82,
      reason: "Instant swarm clear paired with tower/building removal keeps win-condition lanes open.",
    });
    positiveWeightSum += 5;
  }

  const buildings = cards.filter((c) => hasRole(c, "Building") && c.name !== "Elixir Collector");
  const cycleCards = cards.filter((c) => (c.elixir ?? 99) <= 2 && !hasRole(c, "Spell"));
  if (buildings.length === 1 && cycleCards.length >= 2) {
    combos.push({
      id: "cluster-kite-cycle",
      title: `${buildings[0].name} + ${cycleCards.slice(0, 2).map((c) => c.name).join(" / ")} kite defense`,
      category: "Defense Combo",
      cards: [buildings[0].name, ...cycleCards.slice(0, 2).map((c) => c.name)],
      strength: 80,
      reason: "Pulls heavy threats center while cheap cycle stalls them for rapid card rotation.",
    });
    positiveWeightSum += 4.5;
  }

  // Anti-synergy conflict checks
  const hasSiege = cards.some((c) => SIEGE_WINS.has(c.name));
  const hasBeatdown = cards.some((c) => SLOW_BEATDOWN_WINS.has(c.name));
  if (hasSiege && hasBeatdown) {
    conflicts.push("Siege building conflicts with slow Beatdown tank for elixir windows.");
    conflictPenalty += 18;
  }
  if (heavySpells.length >= 2 && !(heavySpells.some((c) => c.name === "Tornado"))) {
    conflicts.push(`Stacked heavy spells (${heavySpells.map((c) => c.name).join(" + ")}) slow rotation.`);
    conflictPenalty += (heavySpells.length - 1) * 12;
  }
  const winCons = cards.filter((c) => hasRole(c, "Win condition"));
  if (winCons.length === 0) {
    conflicts.push("No dedicated Win condition to anchor push combos.");
    conflictPenalty += 22;
  } else if (winCons.length >= 3) {
    conflicts.push("Too many win conditions dilute defensive & spell combo slots.");
    conflictPenalty += 14;
  }
  if (buildings.length >= 2 && !hasSiege) {
    conflicts.push("Double defensive buildings reduce active counterpush teamwork.");
    conflictPenalty += 10;
  }

  // Verify sustained anti-air exists behind heavy ground tanks
  const hasSlowGroundTank = cards.some((c) => ["Golem", "Giant", "Goblin Giant", "Electro Giant"].includes(c.name));
  const airDefenders = cards.filter((c) => {
    const m = resolveMechanics(c, mechanics);
    return hasRole(c, "Air defense") && !hasRole(c, "Spell") && m?.targetsAir !== false && m?.buildingsOnly !== true;
  });
  const hasAirSpellReinforcement = cards.some(
    (c) => c.name === "Tornado" || c.name === "Lightning" || c.name === "Night Witch",
  );
  if (hasSlowGroundTank && (airDefenders.length === 0 || (airDefenders.length === 1 && !hasAirSpellReinforcement))) {
    conflicts.push("Heavy tank lacks enough anti-air escorts to protect counterpushes.");
    conflictPenalty += 8;
  }

  if (focus === "heavy-push" && combos.some((c) => c.category === "Win Core" || c.category === "Counterpush")) {
    positiveWeightSum += 4;
  } else if (focus === "spell-bait" && combos.some((c) => c.category === "Bait Overload")) {
    positiveWeightSum += 5;
  }

  const obsBoost = Math.min(12, observedCohesionPairs * 1.6);
  const rawScore =
    34 +
    Math.min(46, positiveWeightSum * 0.92) +
    Math.min(16, strongPairCount * 4) +
    obsBoost -
    conflictPenalty;

  combos.sort((a, b) => b.strength - a.strength || a.title.localeCompare(b.title));

  return {
    comboScore: round1(clamp(rawScore)),
    strongPairCount,
    combos: combos.slice(0, 6),
    conflicts,
  };
}
