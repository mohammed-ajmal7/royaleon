"use client";

import { useMemo } from "react";
import { ArrowRight, ArrowUpCircle, Flame, Globe2, Shield, Sparkles, Swords, TrendingUp, Users } from "lucide-react";
import type { Card, Snapshot } from "../lib/model";
import { rankUpgradePriorities } from "./UpgradePriorityPanel";

export type ProfileQuickActionsProps = {
  player: Snapshot;
  deck: Card[];
  battleCounters: [string, number][];
  battleSummary: { wins: number; losses: number } | null;
  totalBattles: number;
  onOpenClan: () => void;
  onOpenUpgrades: () => void;
  onOpenMeta: () => void;
};

type QuickActionVariant = "clan" | "upgrades" | "meta";

type QuickActionItem = {
  id: QuickActionVariant;
  eyebrow: string;
  status: string;
  title: string;
  description: string;
  chips: string[];
  progress?: { label: string; percent: number };
  footerMeta: string;
  FooterIcon: typeof Users;
  cta: string;
  Icon: typeof Shield;
  onClick: () => void;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function formatClanRole(role: string): string {
  switch (role) {
    case "leader":
      return "Leader";
    case "coLeader":
      return "Co-Leader";
    case "elder":
      return "Elder";
    case "member":
      return "Member";
    default:
      return role ? role.charAt(0).toUpperCase() + role.slice(1) : "";
  }
}

/** Modular quick-action summary cards on the Profile tab backed by live player, upgrade, and battle data. */
export function ProfileQuickActions({
  player,
  deck,
  battleCounters,
  battleSummary,
  totalBattles,
  onOpenClan,
  onOpenUpgrades,
  onOpenMeta,
}: ProfileQuickActionsProps) {
  const items = useMemo<QuickActionItem[]>(() => {
    const raw = asRecord(player.raw);
    const clanObj = asRecord(raw.clan);
    const clanName =
      typeof clanObj.name === "string" && clanObj.name.trim()
        ? clanObj.name.trim()
        : player.clan.trim();
    const clanTag = typeof clanObj.tag === "string" ? clanObj.tag.trim() : "";
    const roleLabel = typeof raw.role === "string" ? formatClanRole(raw.role.trim()) : "";
    const donations =
      typeof raw.donations === "number" && Number.isFinite(raw.donations) ? raw.donations : null;
    const hasClan = Boolean(clanName || clanTag);

    const clanChips: string[] = [];
    if (clanTag) clanChips.push(clanTag);
    if (hasClan && donations !== null) {
      clanChips.push(`${donations.toLocaleString("en-IN")} donations`);
    }
    if (!hasClan) clanChips.push("War & roster lookup");

    const rankedUpgrades = rankUpgradePriorities(player.cards, deck, player.cap);
    const topUpgrade = rankedUpgrades[0] ?? null;
    const deckUpgradesCount = rankedUpgrades.filter((entry) => entry.inSelectedDeck).length;
    const ownedCards = player.cards.filter((card) => !card.tower && card.level != null);
    const maxedCount = ownedCards.filter((card) => (card.level ?? 0) >= player.cap).length;

    const upgradeChips: string[] = [];
    if (topUpgrade) {
      if (topUpgrade.card.rarity) upgradeChips.push(topUpgrade.card.rarity);
      upgradeChips.push(`${rankedUpgrades.length} below Lv ${player.cap}`);
    } else if (ownedCards.length > 0) {
      upgradeChips.push(`${maxedCount}/${ownedCards.length} at cap`);
    }

    const upgradeProgress =
      topUpgrade && topUpgrade.card.level != null && player.cap > 0
        ? {
            label: `Lv ${topUpgrade.card.level} / ${player.cap}`,
            percent: Math.max(8, Math.min(100, Math.round((topUpgrade.card.level / player.cap) * 100))),
          }
        : undefined;

    const topFoes = battleCounters.slice(0, 2);
    const decidedMatches = battleSummary ? battleSummary.wins + battleSummary.losses : 0;
    const metaChips =
      topFoes.length > 0
        ? topFoes.map(([name, count]) => `${name} · ${count}×`)
        : ["Ranked top", "Active events"];

    return [
      {
        id: "clan",
        eyebrow: "Clan & River Race",
        status: hasClan ? roleLabel || "Active clan" : "No clan",
        title: hasClan ? clanName : "No clan joined",
        description: hasClan
          ? "River Race, war fame & clan roster."
          : "Search any clan tag for war standings & roster.",
        chips: clanChips,
        footerMeta: hasClan ? "River Race & members" : "Clan directory",
        FooterIcon: Users,
        cta: hasClan ? "Open Clan" : "Scout Clans",
        Icon: Shield,
        onClick: onOpenClan,
      },
      {
        id: "upgrades",
        eyebrow: "Upgrade Priority",
        status:
          rankedUpgrades.length > 0
            ? deckUpgradesCount > 0
              ? `${deckUpgradesCount} in deck`
              : `${rankedUpgrades.length} queued`
            : "Maxed",
        title: topUpgrade ? `Next: ${topUpgrade.card.name}` : "Collection at level cap",
        description: topUpgrade
          ? `Lv ${topUpgrade.card.level ?? "?"}/${player.cap} · ${topUpgrade.reason}`
          : `All ${ownedCards.length} owned cards have reached Lv ${player.cap}.`,
        chips: upgradeChips,
        progress: upgradeProgress,
        footerMeta:
          rankedUpgrades.length > 0
            ? `${rankedUpgrades.length} card${rankedUpgrades.length === 1 ? "" : "s"} ranked`
            : "Upgrade planner ready",
        FooterIcon: TrendingUp,
        cta: "Plan Upgrades",
        Icon: ArrowUpCircle,
        onClick: onOpenUpgrades,
      },
      {
        id: "meta",
        eyebrow: "Live Meta",
        status: totalBattles > 0 ? `${totalBattles} battles` : "Live API",
        title: "Top Ranked & Events",
        description:
          topFoes.length > 0
            ? `Top foes: ${topFoes.map(([name, count]) => `${name} (${count}×)`).join(" · ")}`
            : "Global Ranked, Trophy Road & active events.",
        chips: metaChips,
        footerMeta:
          battleSummary && decidedMatches > 0
            ? `${battleSummary.wins}W–${battleSummary.losses}L recent`
            : "Global leaderboards",
        FooterIcon: Globe2,
        cta: "Explore Meta",
        Icon: Flame,
        onClick: onOpenMeta,
      },
    ];
  }, [
    player,
    deck,
    battleCounters,
    battleSummary,
    totalBattles,
    onOpenClan,
    onOpenUpgrades,
    onOpenMeta,
  ]);

  return (
    <section className="ri-pqa-grid" aria-label="Quick navigation actions">
      {items.map(({ id, eyebrow, status, title, description, chips, progress, footerMeta, FooterIcon, cta, Icon, onClick }) => (
        <button key={id} type="button" className={`ri-panel ri-pqa-card is-${id}`} onClick={onClick}>
          <div className="ri-pqa-top">
            <div className="ri-pqa-head">
              <span className="ri-pqa-icon" aria-hidden="true">
                <Icon size={18} strokeWidth={2.1} />
              </span>
              <span className="ri-pqa-eyebrow">{eyebrow}</span>
              <span className="ri-pqa-pill">{status}</span>
            </div>

            <div className="ri-pqa-body">
              <strong className="ri-pqa-title">{title}</strong>
              <p className="ri-pqa-desc">{description}</p>
            </div>

            {(chips.length > 0 || progress) && (
              <div className="ri-pqa-signals">
                {chips.length > 0 && (
                  <div className="ri-pqa-chips">
                    {chips.map((chip) => (
                      <span key={chip} className="ri-pqa-chip">
                        {id === "meta" ? (
                          <Swords size={11} aria-hidden="true" />
                        ) : id === "upgrades" ? (
                          <Sparkles size={11} aria-hidden="true" />
                        ) : null}
                        <span>{chip}</span>
                      </span>
                    ))}
                  </div>
                )}
                {progress && (
                  <div className="ri-pqa-progress-row" aria-label={`Top priority level ${progress.label}`}>
                    <div className="ri-pqa-progress-track">
                      <span className="ri-pqa-progress-fill" style={{ width: `${progress.percent}%` }} />
                    </div>
                    <span className="ri-pqa-progress-label">{progress.label}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="ri-pqa-footer">
            <span className="ri-pqa-meta">
              <FooterIcon size={13} aria-hidden="true" />
              <span>{footerMeta}</span>
            </span>
            <span className="ri-pqa-cta">
              <span>{cta}</span>
              <ArrowRight size={15} className="ri-pqa-arrow" aria-hidden="true" />
            </span>
          </div>
        </button>
      ))}
    </section>
  );
}
