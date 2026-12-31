"use client";

import { useMemo, type ReactNode } from "react";
import { ArrowRight, Globe2, Sparkles, Swords, TrendingUp, Users } from "./GameGlyphs";
import type { Battle, Card, Snapshot } from "../lib/model";
import { CharacterArt, useSignature } from "./CharacterArt";
import { nextUpgrades } from "../lib/upgrade/next";
import { GameClanShieldIcon, GameMasteryIcon, GameRankedIcon } from "./GameIcons";
import { CardImage, Fill } from "./ui";

export type ProfileQuickActionsProps = {
  player: Snapshot;
  deck: Card[];
  battles?: Battle[];
  battleCounters: [string, number][];
  battleSummary: { wins: number; losses: number } | null;
  totalBattles: number;
  onOpenClan: () => void;
  onOpenUpgrades: () => void;
  onOpenMeta: () => void;
};

type QuickActionVariant = "clan" | "upgrades" | "meta";

type QuickActionChip = {
  label: string;
  image?: string;
};

type QuickActionItem = {
  id: QuickActionVariant;
  eyebrow: string;
  status: string;
  title: string;
  description: string;
  art?: { name: string; image?: string };
  chips: QuickActionChip[];
  progress?: { label: string; percent: number };
  footerMeta: string;
  FooterIcon: typeof Users;
  cta: string;
  Icon: () => ReactNode;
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

function titleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : "";
}

/** Modular quick-action summary cards on the Profile tab backed by live player, upgrade, and battle data. */
export function ProfileQuickActions({
  player,
  deck,
  battles,
  battleCounters,
  battleSummary,
  totalBattles,
  onOpenClan,
  onOpenUpgrades,
  onOpenMeta,
}: ProfileQuickActionsProps) {
  const { stars } = useSignature();
  const clanStar = stars.Clan?.card;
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

    const clanChips: QuickActionChip[] = [];
    if (clanTag) clanChips.push({ label: clanTag });
    if (hasClan && donations !== null) {
      clanChips.push({ label: `${donations.toLocaleString("en-IN")} donations` });
    }
    if (!hasClan) clanChips.push({ label: "War & roster lookup" });

    // The same ranking as the upgrade screen and the alerts, so all three name the same card.
    const upgrades = nextUpgrades(player, deck, battles);
    const topUpgrade = upgrades[0] ?? null;
    const deckUpgradesCount = upgrades.filter((pick) => pick.inDeck).length;
    const ownedCards = player.cards.filter((card) => !card.tower && card.level != null);
    const maxedCount = ownedCards.filter((card) => (card.level ?? 0) >= player.cap).length;
    const allMaxed = maxedCount === ownedCards.length;

    const upgradeChips: QuickActionChip[] = [];
    if (topUpgrade) {
      upgradeChips.push({ label: `Level ${topUpgrade.from} → ${topUpgrade.to}` });
      upgradeChips.push({ label: topUpgrade.missing ? `${topUpgrade.missing.toLocaleString("en-US")} cards to go` : "Ready now" });
      upgradeChips.push({ label: topUpgrade.inDeck ? "In deck" : "Collection" });
    } else if (ownedCards.length > 0) {
      upgradeChips.push({ label: `${maxedCount}/${ownedCards.length} at cap` });
    }

    const upgradeProgress =
      topUpgrade && topUpgrade.card.level != null && player.cap > 0
        ? {
            label: `Lv ${topUpgrade.card.level} / ${player.cap}`,
            percent: Math.max(8, Math.min(100, Math.round((topUpgrade.card.level / player.cap) * 100))),
          }
        : undefined;

    const cardImageByName = new Map(
      player.catalog.map((c) => [c.name.toLowerCase(), c.image]),
    );
    const artFor = (name: string) => ({ name, image: cardImageByName.get(name.toLowerCase()) });
    const topFoes = battleCounters.slice(0, 3);
    const decidedMatches = battleSummary ? battleSummary.wins + battleSummary.losses : 0;
    const recentWinPct =
      battleSummary && decidedMatches > 0
        ? Math.round((battleSummary.wins / decidedMatches) * 100)
        : null;
    const metaChips: QuickActionChip[] =
      topFoes.length > 0
        ? topFoes.map(([name, count]) => ({
            label: `${name} · ${count}×`,
            image: cardImageByName.get(name.toLowerCase()),
          }))
        : [{ label: "Ranked top" }, { label: "Active events" }];

    const upgradeFocus = topUpgrade
      ? topUpgrade.card.roles[0] ?? (topUpgrade.inDeck ? "Active deck card" : "Top upgrade")
      : "";

    return [
      {
        id: "clan",
        eyebrow: "Clan & River Race",
        status: hasClan ? roleLabel || "Active" : "No clan",
        title: hasClan ? clanName : "No clan joined",
        description: hasClan
          ? "War fame, weekly donations, and member standings."
          : "Search any clan tag to inspect war standings and roster.",
        chips: clanChips,
        art: clanStar ?? artFor("Barbarian King"),
        footerMeta: hasClan ? "Clan roster & war status" : "Clan directory",
        FooterIcon: Users,
        cta: hasClan ? "Open Clan" : "Scout Clans",
        Icon: () => <GameClanShieldIcon size={20} />,
        onClick: onOpenClan,
      },
      {
        id: "upgrades",
        eyebrow: "Upgrade Priority",
        status:
          upgrades.length > 0
            ? deckUpgradesCount > 0
              ? `${deckUpgradesCount} in deck`
              : `${upgrades.length} queued`
            : allMaxed ? "Maxed" : "All set",
        title: topUpgrade ? `Next: ${topUpgrade.card.name}` : allMaxed ? "Collection at level cap" : "Save your gold for now",
        description: topUpgrade
          ? `${upgradeFocus} · about ${Math.max(0, topUpgrade.gain).toFixed(1)} more wins of 100`
          : allMaxed ? `All ${ownedCards.length} owned cards have reached Lv ${player.cap}.` : "No level wins the decks you play enough to be worth it today.",
        art: topUpgrade?.card,
        chips: upgradeChips,
        progress: upgradeProgress,
        footerMeta:
          upgrades.length > 0
            ? `${upgrades.length} upgradeable card${upgrades.length === 1 ? "" : "s"}`
            : "Upgrade planner ready",
        FooterIcon: TrendingUp,
        cta: "Plan Upgrades",
        Icon: () => <GameMasteryIcon size={20} />,
        onClick: onOpenUpgrades,
      },
      {
        id: "meta",
        eyebrow: "Live Meta",
        status: totalBattles > 0 ? `${totalBattles} battles` : "Live API",
        title: "Top Ranked & Events",
        description:
          topFoes.length > 0
            ? "Most encountered enemy cards across recent matches."
            : "Global Ranked usage, Trophy Road, and active events.",
        chips: metaChips,
        art: artFor(topFoes[0]?.[0] ?? "Mega Knight"),
        footerMeta:
          battleSummary && decidedMatches > 0
            ? `${battleSummary.wins}W–${battleSummary.losses}L · ${recentWinPct}% WR`
            : "Global leaderboards",
        FooterIcon: Globe2,
        cta: "Explore Meta",
        Icon: () => <GameRankedIcon size={20} />,
        onClick: onOpenMeta,
      },
    ];
  }, [
    player,
    deck,
    battles,
    clanStar,
    battleCounters,
    battleSummary,
    totalBattles,
    onOpenClan,
    onOpenUpgrades,
    onOpenMeta,
  ]);

  return (
    <section className="ri-pqa-grid" aria-label="Quick navigation actions">
      {items.map(({ id, eyebrow, status, title, description, art, chips, progress, footerMeta, FooterIcon, cta, Icon, onClick }) => (
        <button key={id} type="button" className={`ri-panel ri-pqa-card is-${id}`} onClick={onClick}>
          <div className="ri-pqa-top">
            <div className="ri-pqa-head">
              <span className="ri-pqa-icon" aria-hidden="true">
                <Icon />
              </span>
              <span className="ri-pqa-eyebrow">{eyebrow}</span>
              <span className="ri-pqa-pill">{status}</span>
            </div>

            {art && <CharacterArt className="ri-pqa-character" name={art.name} image={art.image} />}
            <div className="ri-pqa-body">
              <div className="ri-pqa-body-copy">
                <strong className="ri-pqa-title">{title}</strong>
                <p className="ri-pqa-desc">{description}</p>
              </div>
            </div>

            {(chips.length > 0 || progress) && (
              <div className="ri-pqa-signals">
                {chips.length > 0 && (
                  <div className="ri-pqa-chips">
                    {chips.map((chip) => (
                      <span key={chip.label} className={"ri-pqa-chip" + (chip.image ? " has-thumb" : "")}>
                        {chip.image ? (
                          <CardImage src={chip.image} alt="" className="ri-pqa-chip-thumb" aria-hidden="true" />
                        ) : id === "meta" ? (
                          <Swords size={11} aria-hidden="true" />
                        ) : id === "upgrades" ? (
                          <Sparkles size={11} aria-hidden="true" />
                        ) : null}
                        <span>{chip.label}</span>
                      </span>
                    ))}
                  </div>
                )}
                {progress && (
                  <div className="ri-pqa-progress-row" aria-label={`Top priority level ${progress.label}`}>
                    <div className="ri-pqa-progress-track">
                      <Fill className="ri-pqa-progress-fill" pct={progress.percent} />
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
              <ArrowRight size={14} className="ri-pqa-arrow" aria-hidden="true" />
            </span>
          </div>
        </button>
      ))}
    </section>
  );
}
