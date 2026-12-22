import { buildBattleDeckCoaching } from "./battleCoaching";
import { formatBattleMode } from "./battlePresentation";
import { key } from "./engine";
import type { MechanicsCatalog } from "./mechanics";
import type { Battle, Card } from "./model";

export type BattleStreak = {
  type: "win" | "loss" | "none";
  count: number;
};

export type BattleTrendSummary = {
  recentDecided: number;
  recentWinRate: number | null;
  baselineWinRate: number | null;
  deltaPct: number | null;
  direction: "up" | "down" | "flat" | "insufficient";
  recentForm: ("win" | "loss" | "unknown")[];
};

export type CrownStats = {
  sampleSize: number;
  crownsFor: number;
  crownsAgainst: number;
  avgCrownsFor: number | null;
  avgCrownsAgainst: number | null;
  threeCrownWins: number;
};

export type ModePerformance = {
  mode: string;
  battles: number;
  wins: number;
  losses: number;
  unknown: number;
  decided: number;
  winRate: number | null;
  avgCrownsFor: number | null;
  crownSampleSize: number;
  netTrophies: number | null;
  trophySampleSize: number;
};

export type DeckPerformance = {
  deckKey: string;
  cards: Card[];
  label: string;
  battles: number;
  wins: number;
  losses: number;
  unknown: number;
  decided: number;
  winRate: number | null;
  avgCrownsFor: number | null;
  avgCrownsAgainst: number | null;
  crownSampleSize: number;
  netTrophies: number | null;
  trophySampleSize: number;
  modes: string[];
  lastPlayedAt: string;
  weaknesses: string[];
  winTips: string[];
};

export type ModeDeckGroup = {
  mode: string;
  battles: number;
  wins: number;
  losses: number;
  unknown: number;
  decided: number;
  winRate: number | null;
  lastPlayedAt: string;
  decks: DeckPerformance[];
};

export type BattleIntelligenceReport = {
  total: number;
  wins: number;
  losses: number;
  unknown: number;
  decided: number;
  winRate: number | null;
  netTrophies: number | null;
  trophySampleSize: number;
  currentStreak: BattleStreak;
  longestWinStreak: number;
  longestLossStreak: number;
  trend: BattleTrendSummary;
  crowns: CrownStats;
  modes: ModePerformance[];
  decks: DeckPerformance[];
  decksByMode: ModeDeckGroup[];
  skippedDecksCount: number;
};

function normalizeTag(tag?: string | null): string {
  return (tag ?? "").replace(/^#/, "").trim().toUpperCase();
}

function resolveOwnPerson(battle: Battle, playerTag?: string) {
  const target = normalizeTag(playerTag);
  if (target) {
    const matched = battle.team.find((p) => normalizeTag(p.tag) === target);
    if (matched) return matched;
  }
  return battle.team[0];
}

function crownTotals(battle: Battle, playerTag?: string): { own: number; opp: number } | null {
  const ownPerson = resolveOwnPerson(battle, playerTag);
  const oppPrimary = battle.opponent[0];
  if (
    !ownPerson ||
    !oppPrimary ||
    typeof ownPerson.crowns !== "number" ||
    !Number.isFinite(ownPerson.crowns) ||
    typeof oppPrimary.crowns !== "number" ||
    !Number.isFinite(oppPrimary.crowns)
  ) {
    return null;
  }
  return { own: ownPerson.crowns, opp: oppPrimary.crowns };
}

function parseBattleTimestamp(time: string): number {
  if (!time) return 0;
  const compact = time.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  const normalized = compact
    ? `${compact[1]}-${compact[2]}-${compact[3]}T${compact[4]}:${compact[5]}:${compact[6]}Z`
    : time;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function compareBattleTimeDesc(a: string, b: string): number {
  const ta = parseBattleTimestamp(a);
  const tb = parseBattleTimestamp(b);
  if (ta !== tb) return tb - ta;
  return b.localeCompare(a);
}

function exactDeckKey(cards: Card[]): string {
  const base = key(cards);
  const hasMissingId = cards.some((c) => !c.id || c.id <= 0);
  if (!hasMissingId) return base;
  return cards
    .map((c) => `${c.id > 0 ? c.id : 0}:${c.name.toLowerCase()}`)
    .sort()
    .join(";");
}

function buildDeckLabel(cards: Card[]): string {
  const winCon = cards.find((c) => c.roles.includes("Win condition"));
  if (winCon) return winCon.name + " deck";
  const highest = [...cards].sort((a, b) => (b.elixir ?? 0) - (a.elixir ?? 0))[0];
  return highest ? highest.name + " list" : "8-card deck";
}

/**
 * Computes battle intelligence metrics strictly from observed Battle records.
 * Missing fields (crowns, trophy deltas, partial <8-card decks) are tracked with
 * explicit sample sizes and never fabricated.
 */
export function analyzeBattleIntelligence(
  battles: Battle[],
  playerTag?: string,
  options: { trendWindow?: number; mechanics?: MechanicsCatalog | null } = {},
): BattleIntelligenceReport {
  const sorted = [...battles].sort((a, b) => compareBattleTimeDesc(a.time, b.time));
  const trendWindow = Math.max(3, options.trendWindow ?? 10);
  const mechanics = options.mechanics ?? null;

  let wins = 0;
  let losses = 0;
  let unknown = 0;
  let netTrophySum = 0;
  let trophySampleSize = 0;
  let crownsFor = 0;
  let crownsAgainst = 0;
  let crownSampleSize = 0;
  let threeCrownWins = 0;

  const modeMap = new Map<
    string,
    {
      battles: number;
      wins: number;
      losses: number;
      unknown: number;
      crownsFor: number;
      crownSamples: number;
      netTrophies: number;
      trophySamples: number;
    }
  >();

  type DeckAcc = {
    cards: Card[];
    battles: number;
    wins: number;
    losses: number;
    unknown: number;
    crownsFor: number;
    crownsAgainst: number;
    crownSamples: number;
    netTrophies: number;
    trophySamples: number;
    modes: Set<string>;
    lastPlayedAt: string;
    lossOppCards: Map<string, number>;
    deckBattles: Battle[];
  };

  const deckMap = new Map<string, DeckAcc>();
  const modeDeckMap = new Map<string, Map<string, DeckAcc>>();

  let skippedDecksCount = 0;

  for (const b of sorted) {
    if (b.outcome === "win") wins += 1;
    else if (b.outcome === "loss") losses += 1;
    else unknown += 1;

    if (typeof b.trophyChange === "number" && Number.isFinite(b.trophyChange)) {
      netTrophySum += b.trophyChange;
      trophySampleSize += 1;
    }

    const crownInfo = crownTotals(b, playerTag);
    if (crownInfo) {
      crownsFor += crownInfo.own;
      crownsAgainst += crownInfo.opp;
      crownSampleSize += 1;
      if (b.outcome === "win" && crownInfo.own >= 3) threeCrownWins += 1;
    }

    const isTwoVTwo = b.team.length === 2 && b.opponent.length === 2;
    const modeLabel = formatBattleMode(b.mode || "Unknown", isTwoVTwo);
    const mEntry = modeMap.get(modeLabel) ?? {
      battles: 0,
      wins: 0,
      losses: 0,
      unknown: 0,
      crownsFor: 0,
      crownSamples: 0,
      netTrophies: 0,
      trophySamples: 0,
    };
    mEntry.battles += 1;
    if (b.outcome === "win") mEntry.wins += 1;
    else if (b.outcome === "loss") mEntry.losses += 1;
    else mEntry.unknown += 1;
    if (crownInfo) {
      mEntry.crownsFor += crownInfo.own;
      mEntry.crownSamples += 1;
    }
    if (typeof b.trophyChange === "number" && Number.isFinite(b.trophyChange)) {
      mEntry.netTrophies += b.trophyChange;
      mEntry.trophySamples += 1;
    }
    modeMap.set(modeLabel, mEntry);

    const ownPerson = resolveOwnPerson(b, playerTag);
    if (ownPerson && ownPerson.cards.length === 8) {
      const deckKey = exactDeckKey(ownPerson.cards);
      const recordIntoDeckAcc = (map: Map<string, DeckAcc>) => {
        const entry = map.get(deckKey) ?? {
          cards: ownPerson.cards,
          battles: 0,
          wins: 0,
          losses: 0,
          unknown: 0,
          crownsFor: 0,
          crownsAgainst: 0,
          crownSamples: 0,
          netTrophies: 0,
          trophySamples: 0,
          modes: new Set<string>(),
          lastPlayedAt: b.time,
          lossOppCards: new Map<string, number>(),
          deckBattles: [],
        };
        entry.battles += 1;
        entry.deckBattles.push(b);
        if (b.outcome === "win") entry.wins += 1;
        else if (b.outcome === "loss") {
          entry.losses += 1;
          const seenOpp = new Set(b.opponent.flatMap((o) => o.cards.map((c) => c.name)));
          for (const cardName of seenOpp) {
            entry.lossOppCards.set(cardName, (entry.lossOppCards.get(cardName) ?? 0) + 1);
          }
        } else entry.unknown += 1;
        if (crownInfo) {
          entry.crownsFor += crownInfo.own;
          entry.crownsAgainst += crownInfo.opp;
          entry.crownSamples += 1;
        }
        if (typeof b.trophyChange === "number" && Number.isFinite(b.trophyChange)) {
          entry.netTrophies += b.trophyChange;
          entry.trophySamples += 1;
        }
        if (compareBattleTimeDesc(b.time, entry.lastPlayedAt) < 0) {
          entry.lastPlayedAt = b.time;
          entry.cards = ownPerson.cards;
        }
        entry.modes.add(modeLabel);
        map.set(deckKey, entry);
      };

      recordIntoDeckAcc(deckMap);

      const perMode = modeDeckMap.get(modeLabel) ?? new Map<string, DeckAcc>();
      recordIntoDeckAcc(perMode);
      modeDeckMap.set(modeLabel, perMode);
    } else {
      skippedDecksCount += 1;
    }
  }

  const decided = wins + losses;
  const winRate = decided > 0 ? (wins / decided) * 100 : null;

  // Compute streaks chronologically (oldest -> newest for longest, newest -> older for current).
  const decidedNewestFirst = sorted.filter(
    (b): b is Battle & { outcome: "win" | "loss" } =>
      b.outcome === "win" || b.outcome === "loss",
  );

  let currentStreak: BattleStreak = { type: "none", count: 0 };
  if (decidedNewestFirst.length > 0) {
    const lead = decidedNewestFirst[0].outcome;
    let count = 0;
    for (const b of decidedNewestFirst) {
      if (b.outcome === lead) count += 1;
      else break;
    }
    currentStreak = { type: lead, count };
  }

  let longestWinStreak = 0;
  let longestLossStreak = 0;
  let runWins = 0;
  let runLosses = 0;
  for (let i = decidedNewestFirst.length - 1; i >= 0; i--) {
    const outcome = decidedNewestFirst[i].outcome;
    if (outcome === "win") {
      runWins += 1;
      runLosses = 0;
      if (runWins > longestWinStreak) longestWinStreak = runWins;
    } else {
      runLosses += 1;
      runWins = 0;
      if (runLosses > longestLossStreak) longestLossStreak = runLosses;
    }
  }

  // Recent trend: compare latest window vs earlier matches (or overall if < window + 3).
  const recentSlice = decidedNewestFirst.slice(0, trendWindow);
  const priorSlice = decidedNewestFirst.slice(trendWindow);
  const recentDecided = recentSlice.length;
  const recentWins = recentSlice.filter((b) => b.outcome === "win").length;
  const recentWinRate = recentDecided > 0 ? (recentWins / recentDecided) * 100 : null;
  const baselineSlice = priorSlice.length >= 3 ? priorSlice : decidedNewestFirst;
  const baselineWins = baselineSlice.filter((b) => b.outcome === "win").length;
  const baselineWinRate =
    baselineSlice.length > 0 ? (baselineWins / baselineSlice.length) * 100 : null;

  let deltaPct: number | null = null;
  let direction: BattleTrendSummary["direction"] = "insufficient";
  if (recentDecided >= 3 && recentWinRate != null && baselineWinRate != null && decidedNewestFirst.length > recentDecided) {
    deltaPct = recentWinRate - baselineWinRate;
    direction = Math.abs(deltaPct) < 2 ? "flat" : deltaPct > 0 ? "up" : "down";
  }

  const modes: ModePerformance[] = Array.from(modeMap.entries())
    .map(([mode, m]) => {
      const mDecided = m.wins + m.losses;
      return {
        mode,
        battles: m.battles,
        wins: m.wins,
        losses: m.losses,
        unknown: m.unknown,
        decided: mDecided,
        winRate: mDecided > 0 ? (m.wins / mDecided) * 100 : null,
        avgCrownsFor: m.crownSamples > 0 ? m.crownsFor / m.crownSamples : null,
        crownSampleSize: m.crownSamples,
        netTrophies: m.trophySamples > 0 ? m.netTrophies : null,
        trophySampleSize: m.trophySamples,
      };
    })
    .sort((a, b) => b.battles - a.battles || a.mode.localeCompare(b.mode));

  const toDeckList = (map: Map<string, DeckAcc>): DeckPerformance[] =>
    Array.from(map.entries())
      .map(([deckKey, d]) => {
        const dDecided = d.wins + d.losses;
        const avgCrownsFor = d.crownSamples > 0 ? d.crownsFor / d.crownSamples : null;
        const avgCrownsAgainst = d.crownSamples > 0 ? d.crownsAgainst / d.crownSamples : null;
        const coaching = buildBattleDeckCoaching({
          cards: d.cards,
          lossOppCards: d.lossOppCards,
          avgCrownsFor,
          avgCrownsAgainst,
          mechanics,
          battles: d.deckBattles,
        });
        return {
          deckKey,
          cards: d.cards,
          label: buildDeckLabel(d.cards),
          battles: d.battles,
          wins: d.wins,
          losses: d.losses,
          unknown: d.unknown,
          decided: dDecided,
          winRate: dDecided > 0 ? (d.wins / dDecided) * 100 : null,
          avgCrownsFor,
          avgCrownsAgainst,
          crownSampleSize: d.crownSamples,
          netTrophies: d.trophySamples > 0 ? d.netTrophies : null,
          trophySampleSize: d.trophySamples,
          modes: Array.from(d.modes).sort(),
          lastPlayedAt: d.lastPlayedAt,
          weaknesses: coaching.weaknesses,
          winTips: coaching.winTips,
        };
      })
      .sort(
        (a, b) =>
          compareBattleTimeDesc(a.lastPlayedAt, b.lastPlayedAt) ||
          b.battles - a.battles ||
          (b.winRate ?? -1) - (a.winRate ?? -1) ||
          a.label.localeCompare(b.label),
      );

  const decks = toDeckList(deckMap);

  const decksByMode: ModeDeckGroup[] = Array.from(modeDeckMap.entries())
    .map(([mode, map]) => {
      const m = modeMap.get(mode);
      const groupDecks = toDeckList(map);
      const groupWins = m?.wins ?? groupDecks.reduce((acc, d) => acc + d.wins, 0);
      const groupLosses = m?.losses ?? groupDecks.reduce((acc, d) => acc + d.losses, 0);
      const groupUnknown = m?.unknown ?? groupDecks.reduce((acc, d) => acc + d.unknown, 0);
      const groupBattles = m?.battles ?? groupDecks.reduce((acc, d) => acc + d.battles, 0);
      const groupDecided = groupWins + groupLosses;
      return {
        mode,
        battles: groupBattles,
        wins: groupWins,
        losses: groupLosses,
        unknown: groupUnknown,
        decided: groupDecided,
        winRate: groupDecided > 0 ? (groupWins / groupDecided) * 100 : null,
        lastPlayedAt: groupDecks[0]?.lastPlayedAt ?? "",
        decks: groupDecks,
      };
    })
    .sort(
      (a, b) =>
        compareBattleTimeDesc(a.lastPlayedAt, b.lastPlayedAt) ||
        b.battles - a.battles ||
        a.mode.localeCompare(b.mode),
    );

  return {
    total: sorted.length,
    wins,
    losses,
    unknown,
    decided,
    winRate,
    netTrophies: trophySampleSize > 0 ? netTrophySum : null,
    trophySampleSize,
    currentStreak,
    longestWinStreak,
    longestLossStreak,
    trend: {
      recentDecided,
      recentWinRate,
      baselineWinRate,
      deltaPct,
      direction,
      recentForm: sorted.slice(0, 10).map((b) => b.outcome),
    },
    crowns: {
      sampleSize: crownSampleSize,
      crownsFor,
      crownsAgainst,
      avgCrownsFor: crownSampleSize > 0 ? crownsFor / crownSampleSize : null,
      avgCrownsAgainst: crownSampleSize > 0 ? crownsAgainst / crownSampleSize : null,
      threeCrownWins,
    },
    modes,
    decks,
    decksByMode,
    skippedDecksCount,
  };
}
