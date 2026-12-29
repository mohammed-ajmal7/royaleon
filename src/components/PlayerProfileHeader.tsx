"use client";

import { useEffect, useState, type ReactNode } from "react";
import { History, MapPin, Shield, type Trophy } from "lucide-react";
import type { Snapshot } from "../lib/model";
import { readApiJson } from "../lib/safeFetchJson";
import {
  GameBattleIcon,
  GameCardsIcon,
  GameCrownIcon,
  GameExpStarIcon,
  GameTrophyIcon,
} from "./GameIcons";
import { ProfileAvatar } from "./ProfileAvatar";

type RawProfile = {
  arena?: { id?: unknown; arenaId?: unknown; arenaID?: unknown; arena_id?: unknown };
  clan?: {
    tag?: unknown;
    badgeId?: unknown;
    badge?: { id?: unknown };
  };
};
type ArenaConstant = { id: number; arena_id: number };
type BadgeConstant = { id: number; name: string };

const ARENA_DATA_URL = "https://royaleapi.github.io/cr-api-data/json/arenas.json";
const BADGE_DATA_URL = "https://royaleapi.github.io/cr-api-data/json/alliance_badges.json";
const ASSET_BASE = "https://royaleapi.github.io/cr-api-assets";

let arenaDataPromise: Promise<ArenaConstant[]> | undefined;
let badgeDataPromise: Promise<BadgeConstant[]> | undefined;

function readConstantList<T>(url: string): Promise<T[]> {
  return fetch(url, { cache: "force-cache" }).then(async response => {
    const value = await readApiJson<unknown>(response, "Unable to load Clash Royale visual constants");
    if (!Array.isArray(value)) throw new Error("Invalid Clash Royale visual constants");
    return value as T[];
  });
}

function getArenaConstants() {
  if (!arenaDataPromise) {
    arenaDataPromise = readConstantList<ArenaConstant>(ARENA_DATA_URL).catch(error => {
      arenaDataPromise = undefined;
      throw error;
    });
  }
  return arenaDataPromise;
}

function getBadgeConstants() {
  if (!badgeDataPromise) {
    badgeDataPromise = readConstantList<BadgeConstant>(BADGE_DATA_URL).catch(error => {
      badgeDataPromise = undefined;
      throw error;
    });
  }
  return badgeDataPromise;
}

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function KingTowerIcon() {
  return <GameExpStarIcon size={28} className="ri-profile-king-icon" />;
}

function MetaItem({
  className,
  label,
  title,
  icon,
  children,
}: {
  className: string;
  label: string;
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={"ri-profile-meta-item " + className} title={title}>
      <span className="ri-profile-meta-icon" aria-hidden="true">{icon}</span>
      <span className="ri-profile-meta-copy">
        <small>{label}</small>
        <strong>{children}</strong>
      </span>
    </div>
  );
}

type ProfileMetrics = {
  trophies: string;
  personalBest: string;
  cardsOwned: number;
  cardsTotal: number;
  winRate: string;
};

function ProfileStat({
  label,
  value,
  Icon,
  gameIcon,
}: {
  label: string;
  value: string | number;
  Icon?: typeof Trophy;
  gameIcon?: ReactNode;
}) {
  return (
    <div className="ri-profile-stat">
      {(gameIcon || Icon) && (
        <span className="ri-profile-stat-icon" aria-hidden="true">
          {gameIcon ?? (Icon ? <Icon size={12} strokeWidth={2.3} /> : null)}
        </span>
      )}
      <span className="ri-profile-stat-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function PlayerProfileHeader({
  player,
  metrics,
}: {
  player: Snapshot;
  metrics: ProfileMetrics;
}) {
  const raw = (player.raw && typeof player.raw === "object" ? player.raw : {}) as RawProfile;
  const arenaId = numeric(raw.arena?.id);
  const directArenaNumber = numeric(raw.arena?.arenaId ?? raw.arena?.arenaID ?? raw.arena?.arena_id);
  const clanBadgeId = numeric(raw.clan?.badgeId ?? raw.clan?.badge?.id);
  const clanTag = typeof raw.clan?.tag === "string" ? raw.clan.tag : "";
  const hasClan = player.clan.trim() !== "" && player.clan !== "No clan";
  const [arenaImage, setArenaImage] = useState<string | null>(null);
  const [clanImage, setClanImage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setArenaImage(null);
    setClanImage(null);

    const resolveImages = async () => {
      const [arenas, badges] = await Promise.all([
        arenaId !== null
          ? getArenaConstants().catch(() => [])
          : Promise.resolve([] as ArenaConstant[]),
        hasClan && clanBadgeId !== null
          ? getBadgeConstants().catch(() => [])
          : Promise.resolve([] as BadgeConstant[]),
      ]);

      const arena = arenaId !== null
        ? arenas.find(item => item.id === arenaId)
        : undefined;
      const arenaNumber = arena?.arena_id ?? directArenaNumber;
      const badge = clanBadgeId !== null
        ? badges.find(item => item.id === clanBadgeId)
        : undefined;

      if (!active) return;
      setArenaImage(arenaNumber !== null && arenaNumber !== undefined
        ? ASSET_BASE + "/arenas/arena" + arenaNumber + ".png"
        : null);
      setClanImage(badge
        ? ASSET_BASE + "/badges/" + badge.name + ".png"
        : null);
    };

    void resolveImages();
    return () => { active = false; };
  }, [arenaId, directArenaNumber, clanBadgeId, hasClan]);

  return (
    <section className="ri-profile" aria-label={player.name + " player profile"}>
      <ProfileAvatar playerTag={player.tag} playerName={player.name}/>

      <div className="ri-profile-heading">
        <div className="ri-profile-title-row">
          <h2>{player.name}</h2>
          {player.stale && (
            <span className="ri-profile-saved">
              <History size={11} aria-hidden="true" /> Saved profile
            </span>
          )}
        </div>

        <div className="ri-profile-stats" aria-label="Player statistics">
          <ProfileStat label="Trophies" value={metrics.trophies} gameIcon={<GameTrophyIcon size={16}/>}/>
          <ProfileStat label="Personal best" value={metrics.personalBest} gameIcon={<GameCrownIcon size={16}/>}/>
          <ProfileStat label="Cards" value={metrics.cardsOwned + " / " + metrics.cardsTotal} gameIcon={<GameCardsIcon size={16}/>}/>
          <ProfileStat label="Win rate" value={metrics.winRate} gameIcon={<GameBattleIcon size={16}/>}/>
        </div>
      </div>

      <div className="ri-profile-meta" aria-label="Player details">
        <MetaItem
          className="ri-profile-king"
          label="King Tower"
          title={"King Tower level " + (player.kingLevel ?? "unavailable")}
          icon={<KingTowerIcon/>}
        >
          {player.kingLevel ?? "—"}
        </MetaItem>

        <MetaItem
          className="ri-profile-arena"
          label="Arena"
          title={player.arena || "Arena unavailable"}
          icon={arenaImage
            ? <img src={arenaImage} alt="" width={34} height={34} loading="lazy"/>
            : <MapPin size={25}/>}
        >
          {player.arena || "Arena unavailable"}
        </MetaItem>

        <MetaItem
          className={"ri-profile-clan" + (hasClan ? "" : " is-no-clan")}
          label="Clan"
          title={clanTag ? "Clan " + clanTag : "Clan"}
          icon={hasClan && clanImage
            ? <img src={clanImage} alt="" width={34} height={34} loading="lazy"/>
            : <Shield size={24}/>}
        >
          {hasClan ? player.clan : "No clan"}
        </MetaItem>
      </div>

    </section>
  );
}
