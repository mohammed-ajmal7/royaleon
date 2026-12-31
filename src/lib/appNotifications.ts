import type { Battle, Card, Snapshot } from "./model";
import { formatBoostRemaining, resolveActiveBoost, type SavedCardBoostMap } from "./cardBoost";
import { deckFace } from "./playerSignature";
import { nextUpgrades } from "./upgrade/next";

export type AppNotificationCategory = "boost" | "upgrade" | "battle" | "system";
export type AppNotificationTone = "purple" | "emerald" | "amber" | "crimson" | "indigo";

export type AppNotificationItem = {
  id: string;
  category: AppNotificationCategory;
  tone: AppNotificationTone;
  title: string;
  detail: string;
  actionLabel: string;
  targetTab: "Profile" | "Cards" | "Decks" | "Battles" | "Clan" | "Meta";
  cardsMode?: "catalog" | "upgrades";
  cardId?: number;
  /** Card pictured beside the alert. */
  art?: { name: string; image?: string };
  read: boolean;
  priority: number;
};

const READ_STORAGE_PREFIX = "royaleon:notifications:read:";

export function readDismissedNotificationIds(playerTag?: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const key = READ_STORAGE_PREFIX + (playerTag || "guest");
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function writeDismissedNotificationIds(playerTag: string | undefined, ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    const key = READ_STORAGE_PREFIX + (playerTag || "guest");
    window.localStorage.setItem(key, JSON.stringify([...ids].slice(-80)));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Generates live, source-backed Royaleon notifications from active player
 * boosts, upgrade readiness, recent battle outcomes/streaks, and API state.
 */
export function buildAppNotifications(params: {
  player: Snapshot | null;
  collection: Card[];
  savedBoosts: SavedCardBoostMap;
  battles: Battle[];
  apiReady: boolean | null;
  error?: string;
  nowMs?: number;
  readIds?: Set<string>;
}): AppNotificationItem[] {
  const {
    player,
    collection,
    savedBoosts,
    battles,
    apiReady,
    error,
    nowMs = Date.now(),
    readIds = new Set<string>(),
  } = params;

  const items: Omit<AppNotificationItem, "read">[] = [];

  if (error) {
    items.push({
      id: `sys:error:${error.slice(0, 32)}`,
      category: "system",
      tone: "crimson",
      title: "Player sync issue",
      detail: error,
      actionLabel: "Check player tag",
      targetTab: "Profile",
      priority: 100,
    });
  } else if (apiReady === false) {
    items.push({
      id: "sys:api-unavailable",
      category: "system",
      tone: "amber",
      title: "Official Clash Royale API unavailable",
      detail: "Live lookups may be temporarily rate-limited or offline.",
      actionLabel: "Open Meta",
      targetTab: "Meta",
      priority: 95,
    });
  }

  if (!player) {
    items.push({
      id: "sys:connect-tag",
      category: "system",
      tone: "indigo",
      title: "Load a Player Tag to unlock live alerts",
      detail: "Enter any #TAG in the top search bar or hub input to sync your deck, upgrades & battle feed.",
      actionLabel: "Go to Profile",
      targetTab: "Profile",
      priority: 60,
    });
    return items.map((item) => ({ ...item, read: readIds.has(item.id) }));
  }

  // 1. Boost status & expiration notifications
  const cardById = new Map(collection.map((c) => [c.id, c]));
  for (const [idStr, boost] of Object.entries(savedBoosts)) {
    const id = Number(idStr);
    const card = cardById.get(id);
    if (!card) continue;
    const resolved = resolveActiveBoost(card, nowMs);
    if (resolved) {
      const remainingMs = Date.parse(resolved.expiresAt) - nowMs;
      const expiringSoon = remainingMs <= 24 * 3_600_000;
      items.push({
        id: `boost:${card.id}:${resolved.level}:${expiringSoon ? "soon" : "active"}`,
        category: "boost",
        tone: expiringSoon ? "amber" : "purple",
        title: expiringSoon
          ? `${card.name} boost expiring soon`
          : `${card.name} boosted to Lv ${resolved.level}`,
        detail: `${formatBoostRemaining(resolved.expiresAt, nowMs)} · Actual owned Lv ${card.level ?? "?"}. Builders use Lv ${resolved.level}.`,
        actionLabel: "Inspect card",
        targetTab: "Cards",
        cardsMode: "catalog",
        cardId: card.id,
        art: card,
        priority: expiringSoon ? 92 : 76,
      });
    } else {
      items.push({
        id: `boost:expired:${card.id}:${boost.expiresAt}`,
        category: "boost",
        tone: "crimson",
        title: `${card.name} level boost expired`,
        detail: `Restored to your owned Lv ${card.level ?? "?"}. Re-apply days if still boosted in game.`,
        actionLabel: "Manage boosts",
        targetTab: "Cards",
        cardsMode: "catalog",
        cardId: card.id,
        art: card,
        priority: 85,
      });
    }
  }

  // 2. Top upgrade priority suggestion
  const topUpgrade = nextUpgrades({ ...player, cards: collection }, player.deck, battles)[0];
  if (topUpgrade) {
    const { card, from, to, gain, gold, missing, inDeck } = topUpgrade;
    items.push({
      id: `upgrade:top:${card.id}:${card.level ?? 0}:${missing ? "collect" : "ready"}`,
      category: "upgrade",
      tone: "emerald",
      title: missing ? `Collect ${card.name} next` : `Upgrade ${card.name} next`,
      detail: `Level ${from} → ${to}${inDeck ? ", in your deck" : ""}. About ${Math.max(0, gain).toFixed(1)} more wins of 100 for ${gold.toLocaleString("en-US")} gold${missing ? `; ${missing.toLocaleString("en-US")} cards to go` : ""}.`,
      actionLabel: "Open Upgrades",
      targetTab: "Cards",
      cardsMode: "upgrades",
      art: card,
      priority: 78,
    });
  }

  // 3. Battle streak & latest trophy delta
  if (battles.length > 0) {
    let streakCount = 0;
    const firstOutcome = battles[0].outcome;
    if (firstOutcome === "win" || firstOutcome === "loss") {
      for (const b of battles) {
        if (b.outcome === firstOutcome) streakCount++;
        else break;
      }
      if (streakCount >= 3) {
        items.push({
          id: `battle:streak:${firstOutcome}:${streakCount}:${battles[0].id}`,
          category: "battle",
          tone: firstOutcome === "win" ? "emerald" : "crimson",
          title:
            firstOutcome === "win"
              ? `${streakCount}-win streak active!`
              : `${streakCount}-loss streak detected`,
          detail:
            firstOutcome === "win"
              ? "Review your winning matchups or save this lineup in Most Syncing Decks."
              : "Check Opponent Threats & weak matchup risks inside Battles.",
          actionLabel: "View Battles",
          targetTab: "Battles",
          art: deckFace(battles[0].team.find((person) => person.tag === player.tag)?.cards ?? []) ?? undefined,
          priority: 82,
        });
      }
    }
    const lastDelta = battles[0].trophyChange;
    if (typeof lastDelta === "number" && lastDelta !== 0) {
      items.push({
        id: `battle:latest:${battles[0].id}`,
        category: "battle",
        tone: lastDelta > 0 ? "emerald" : "amber",
        title: `Last match: ${lastDelta > 0 ? `+${lastDelta}` : lastDelta} trophies`,
        detail: `${battles[0].mode} vs ${battles[0].opponent[0]?.name ?? "Opponent"}.`,
        actionLabel: "Match Log",
        targetTab: "Battles",
        art: deckFace(battles[0].opponent[0]?.cards ?? []) ?? undefined,
        priority: 64,
      });
    }
  }

  // 4. Special Evolution / Hero slot opportunity check
  const missingSpecialCount = player.deck.filter((c) => !c.specialSlot && (c.evo || c.hero)).length;
  if (player.deck.length === 8 && missingSpecialCount > 0) {
    items.push({
      id: `deck:slots:${player.tag}:${missingSpecialCount}`,
      category: "upgrade",
      tone: "purple",
      title: "Unlocked Evo/Hero ready for deck",
      detail: "Optimize your 8-card lineup in Global Deck Finder or Most Syncing Decks.",
      actionLabel: "Open Decks",
      targetTab: "Decks",
      priority: 68,
    });
  }

  return items
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 12)
    .map((item) => ({ ...item, read: readIds.has(item.id) }));
}
