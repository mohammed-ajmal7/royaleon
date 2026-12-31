/*
 * What players and trackers said about Evolutions and Heroes at the end of December 2026, copied
 * from the pages below. Names are the game's own. Nothing here is estimated: `formWorth.ts` turns
 * it into a ranking, together with what our own collected matches show.
 *
 * To update: replace the numbers and the dates, then run `pnpm test`. The tests check every name.
 */

export type FormKind = "evolution" | "hero";
export type FormSource = {
  id: string; name: string; url: string;
  /** Last day the numbers or the list were updated. */
  date: string;
  what: string;
};

/** "Name win use, Name win use": win rate and, where known, share of decks, in percent. */
const rates = (text: string) => new Map(text.split(", ").map((entry) => {
  const [, name, win, use] = /^(.+?) ([\d.]+)(?:\/([\d.]+))?$/.exec(entry)!;
  return [name, { win: Number(win), use: use ? Number(use) : null }] as const;
}));
export type WinTable = FormSource & { kind: FormKind; rates: Map<string, { win: number; use: number | null }> };
export const WIN_TABLES: WinTable[] = [
  {
    kind: "evolution", id: "royaletracker", name: "RoyaleTracker", url: "https://royaletracker.gg/tier-lists/evolutions", date: "2026-12-29",
    what: "Win rates in 5.3 million Ranked battles of three weeks",
    rates: rates("Witch 48.1/10.6, Archer Queen 52.3/10.2, Mega Knight 48.3/9.8, Royal Hogs 50.8/8.2, Battle Ram 53.6/7.2, Lumberjack 52.8/7.1, Skeleton Barrel 51.4/7.0, Firecracker 47.0/6.6, Cannon 49.0/6.0, Tesla 47.4/5.8, Goblin Barrel 49.5/5.7, Baby Dragon 53.5/5.4, Skeleton Army 52.0/5.2, Zap 53.7/5.0, Elite Barbarians 51.3/4.8, Royal Ghost 53.1/4.5, Giant Snowball 51.6/4.4, Skeletons 48.4/4.1, Furnace 49.0/4.1, Inferno Dragon 52.0/4.0, Musketeer 49.3/3.8, Mortar 52.9/3.7, Valkyrie 45.9/3.6, P.E.K.K.A 51.8/3.5, Knight 50.2/3.2, Wizard 49.7/3.2, Bats 49.9/3.1, Electro Dragon 50.2/2.9, Executioner 49.5/2.9, Princess 49.5/2.8, Electro Giant 52.1/2.7, Archers 48.7/2.7, Royal Recruits 51.8/2.5, Goblin Drill 49.1/2.5, Wall Breakers 48.9/2.5, Dart Goblin 46.9/2.4, Minion Horde 51.4/2.1, Goblin Cage 53.0/2.1, Royal Giant 50.1/2.0, Mirror 40.6/1.4, Barbarians 51.5/1.3, Hunter 49.5/1.0, Goblin Giant 51.6/0.8, Giant 51.0/0.6, Bomber 49.9/0.6, Ice Spirit 44.9/0.5"),
  },
  {
    kind: "evolution", id: "seemeta", name: "SeeMeta", url: "https://seemeta.com/en/clash-royale/evolutions", date: "2026-12-30",
    what: "Win rates in 670,364 battles of top players, 25 to 30 December",
    rates: rates("Battle Ram 52.9, Zap 52.5, Royal Ghost 52.2, Mortar 52.2, Lumberjack 52.0, Goblin Giant 51.8, Goblin Cage 51.7, Baby Dragon 51.7, Skeleton Barrel 51.6, Electro Giant 51.5, Skeleton Army 51.5, Archer Queen 51.3, P.E.K.K.A 51.1, Wizard 51.1, Royal Recruits 51.1, Inferno Dragon 51.1, Barbarians 51.1, Royal Hogs 50.4, Giant 50.4, Executioner 50.2, Elite Barbarians 50.2, Goblin Barrel 49.9, Electro Dragon 49.9, Minion Horde 49.8, Bats 49.7, Musketeer 49.6, Giant Snowball 49.5, Mega Knight 49.5, Knight 49.3, Witch 49.1, Princess 48.9, Cannon 48.9, Dart Goblin 48.8, Archers 48.5, Furnace 48.4, Hunter 48.3, Royal Giant 48.3, Valkyrie 48.3, Firecracker 48.0, Tesla 47.7, Wall Breakers 47.6, Skeletons 47.4, Bomber 47.1, Ice Spirit 46.9, Goblin Drill 46.8, Mirror 42.4"),
  },
  {
    kind: "hero", id: "royaletracker", name: "RoyaleTracker", url: "https://royaletracker.gg/tier-lists/heroes", date: "2026-12-29",
    what: "Win rates in 5.3 million Ranked battles of three weeks",
    rates: rates("Valkyrie 45.9/10.1, Knight 48.4/8.6, Electro Wizard 52.3/8.1, Mini P.E.K.K.A 49.1/7.0, Bowler 52.9/6.4, Ice Wizard 51.1/5.5, Balloon 51.1/3.4, Wizard 45.6/2.9, Musketeer 46.9/2.8, Barbarian Barrel 51.8/2.8, Mega Minion 52.2/2.5, Dark Prince 50.5/2.5, Giant 51.9/2.1, Tombstone 48.6/1.8, Berserker 49.3/1.7, Ice Golem 48.2/1.5, Goblins 52.5/1.4, Magic Archer 46.8/1.1"),
  },
  {
    kind: "hero", id: "seemeta", name: "SeeMeta", url: "https://seemeta.com/en/clash-royale/heroes", date: "2026-12-30",
    what: "Win rates in 670,364 battles of top players, 25 to 30 December",
    rates: rates("Bowler 52.2, Goblins 51.7, Giant 51.4, Balloon 51.2, Electro Wizard 50.9, Mega Minion 50.8, Barbarian Barrel 50.3, Ice Wizard 50.2, Dark Prince 49.5, Mini P.E.K.K.A 49.3, Knight 48.4, Magic Archer 48.2, Tombstone 48.1, Ice Golem 48.0, Musketeer 47.9, Berserker 47.6, Valkyrie 47.4, Wizard 47.0"),
  },
];

export const TIERS = ["S", "A", "B", "C", "D"] as const;
export type Tier = (typeof TIERS)[number];
const tiers = (lists: Partial<Record<Tier, string>>) => new Map(TIERS.flatMap((tier) => (lists[tier] ?? "").split(", ").filter(Boolean).map((name) => [name, tier] as const)));
export type TierList = FormSource & { kind: FormKind; tiers: Map<string, Tier> };
export const TIER_LISTS: TierList[] = [
  {
    kind: "evolution", id: "trophycoach", name: "TrophyCoach", url: "https://trophycoach.com/guides/evolution-tier-list-december-2026", date: "2026-12-29", what: "Tier list of a coaching site",
    tiers: tiers({
      S: "Knight, Skeletons, Royal Giant", A: "Valkyrie, Archers, Executioner, Bats, Goblin Barrel",
      B: "Cannon, Electro Giant, Royal Ghost, Witch, Barbarians, Skeleton Barrel",
      C: "Elite Barbarians, Battle Ram, Mega Knight, Tesla, Wall Breakers, Royal Hogs, Furnace, Giant Snowball, Wizard, Giant, Mirror", D: "Goblin Drill",
    }),
  },
  {
    kind: "evolution", id: "boostingmarket", name: "Boosting Market", url: "https://boostingmarket.com/blogs/clash-royale-best-evolutions/", date: "2026-12-22", what: "Tier list of a player service",
    tiers: tiers({
      S: "Baby Dragon, Lumberjack, Inferno Dragon",
      A: "Royal Ghost, Archer Queen, Battle Ram, Mortar, Electro Giant, Zap, Goblin Cage, Royal Recruits, Skeleton Barrel, Skeleton Army, Elite Barbarians",
      B: "Mega Knight, P.E.K.K.A, Minion Horde, Goblin Giant, Barbarians, Giant, Royal Hogs, Electro Dragon, Giant Snowball, Knight, Goblin Barrel",
      C: "Furnace, Princess, Royal Giant, Bats, Musketeer, Bomber, Cannon, Wizard, Executioner, Hunter, Wall Breakers, Archers, Witch, Skeletons",
      D: "Firecracker, Dart Goblin, Tesla, Goblin Drill, Valkyrie, Ice Spirit, Mirror",
    }),
  },
  {
    kind: "evolution", id: "skycoach", name: "Skycoach", url: "https://skycoach.gg/blog/clash-royale/articles/evolution-cards-tier-list", date: "2026-12-13", what: "Tier list of a player service",
    tiers: tiers({
      S: "Royal Ghost, Skeleton Barrel, Giant Snowball, Zap, Royal Hogs, Skeleton Army, Tesla, Inferno Dragon, Royal Giant, Valkyrie",
      A: "Elite Barbarians, Electro Giant, Cannon, Wall Breakers, Minion Horde, Goblin Drill, Giant, Baby Dragon, Executioner, Furnace, Archers",
      B: "Princess, Archer Queen, Battle Ram, Witch, P.E.K.K.A, Barbarians, Firecracker, Mega Knight, Musketeer",
      C: "Skeletons, Mortar, Goblin Cage, Bomber, Goblin Barrel, Wizard, Royal Recruits",
      D: "Mirror, Electro Dragon, Lumberjack, Bats, Hunter, Ice Spirit, Knight, Dart Goblin, Goblin Giant",
    }),
  },
  {
    kind: "evolution", id: "axeetech", name: "AxeeTech", url: "https://axeetech.com/clash-royale-evolution-tier-list/", date: "2026-12-18", what: "Tier list from 14 days of deck data",
    tiers: tiers({
      S: "Battle Ram, Archer Queen",
      A: "Skeleton Barrel, Goblin Barrel, Mortar, Goblin Giant, Royal Recruits, Royal Ghost, Lumberjack, Knight, P.E.K.K.A, Princess, Mega Knight, Goblin Cage, Zap",
      B: "Goblin Drill, Royal Hogs, Electro Giant, Wall Breakers, Skeleton Army, Electro Dragon, Firecracker, Musketeer, Inferno Dragon, Valkyrie, Bats, Baby Dragon, Elite Barbarians, Hunter, Witch, Skeletons, Dart Goblin, Archers, Cannon, Furnace, Giant Snowball",
      C: "Royal Giant, Giant, Executioner, Ice Spirit, Wizard, Minion Horde, Tesla", D: "Bomber, Barbarians, Mirror",
    }),
  },
  {
    kind: "hero", id: "trophycoach", name: "TrophyCoach", url: "https://trophycoach.com/guides/hero-cards-guide", date: "2026-12-14", what: "Tier list of a coaching site",
    tiers: tiers({ S: "Wizard, Dark Prince", A: "Mini P.E.K.K.A, Bowler, Balloon, Barbarian Barrel", B: "Knight, Musketeer, Magic Archer", C: "Mega Minion, Ice Golem, Goblins" }),
  },
  {
    kind: "hero", id: "skycoach", name: "Skycoach", url: "https://skycoach.gg/blog/clash-royale/articles/hero-cards-tier-list", date: "2026-12-13", what: "Tier list of a player service",
    tiers: tiers({
      S: "Ice Wizard, Knight, Valkyrie", A: "Mega Minion, Balloon, Electro Wizard, Barbarian Barrel, Musketeer", B: "Tombstone, Wizard, Bowler, Berserker, Giant",
      C: "Dark Prince, Goblins, Mini P.E.K.K.A", D: "Ice Golem, Magic Archer",
    }),
  },
  {
    kind: "hero", id: "gamesgg", name: "GAMES.GG", url: "https://games.gg/clash-royale/guides/best-hero-in-clash-royale-tier-list-which-to-unlock/", date: "2026-12-12", what: "Tier list from Ranked win rates",
    tiers: tiers({
      S: "Goblins, Barbarian Barrel, Electro Wizard, Bowler, Ice Wizard", A: "Mega Minion, Dark Prince, Balloon",
      B: "Ice Golem, Mini P.E.K.K.A, Tombstone, Berserker, Giant, Knight", C: "Musketeer, Valkyrie, Magic Archer, Wizard",
    }),
  },
  {
    kind: "hero", id: "timesaver", name: "Timesaver", url: "https://timesaver.gg/blog/best-clash-royale-hero-to-unlock-first", date: "2026-12-29", what: "Guide to the first Hero to unlock",
    tiers: tiers({
      S: "Bowler, Goblins, Electro Wizard, Mega Minion, Giant, Barbarian Barrel", A: "Ice Wizard, Balloon, Dark Prince", B: "Berserker",
      C: "Mini P.E.K.K.A, Tombstone, Knight, Ice Golem", D: "Musketeer, Magic Archer, Valkyrie, Wizard",
    }),
  },
];

/** How many of 38 players in 14 r/ClashRoyale threads named a Hero as the one to unlock first. */
export const HERO_VOTES: FormSource & { voters: number; votes: Map<string, number> } = {
  id: "reddit", name: "r/ClashRoyale", url: "https://timesaver.gg/blog/best-clash-royale-hero-to-unlock-first", date: "2026-12-29",
  what: "38 players in 14 threads, counted by Timesaver", voters: 38,
  votes: new Map([["Electro Wizard", 12], ["Knight", 11], ["Ice Wizard", 10], ["Valkyrie", 10], ["Bowler", 7], ["Barbarian Barrel", 4], ["Giant", 0]]),
};
