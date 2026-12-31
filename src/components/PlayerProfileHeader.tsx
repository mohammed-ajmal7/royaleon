"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Heart, History, MapPin, Shield, type Trophy } from "./GameGlyphs";
import type { Snapshot } from "../lib/model";
import { readApiJson } from "../lib/safeFetchJson";
import {
  GameBattleIcon,
  GameCardsIcon,
  GameCrownIcon,
  GameExpStarIcon,
  GameRankedIcon,
  GameTrophyIcon,
} from "./GameIcons";
import { useClanBadges } from "../lib/clanBadges";
import { playerStanding } from "../lib/leaderboards";
import { useSignature } from "./CharacterArt";
import { ProfileAvatar } from "./ProfileAvatar";
import { CountUp, Fill } from "./ui";

type RawProfile = {
  arena?: { id?: unknown; arenaId?: unknown; arenaID?: unknown; arena_id?: unknown };
  clan?: {
    tag?: unknown;
    badgeId?: unknown;
    badge?: { id?: unknown };
  };
};
type ArenaConstant = { id: number; arena_id: number };

const ARENA_DATA_URL = "https://royaleapi.github.io/cr-api-data/json/arenas.json";
const ASSET_BASE = "https://royaleapi.github.io/cr-api-assets";

let arenaDataPromise: Promise<ArenaConstant[]> | undefined;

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
  cheer,
}: {
  label: string;
  value: string | number;
  Icon?: typeof Trophy;
  gameIcon?: ReactNode;
  cheer?: boolean;
}) {
  return (
    <div className="ri-profile-stat">
      {(gameIcon || Icon) && (
        <span className="ri-profile-stat-icon" aria-hidden="true">
          {gameIcon ?? (Icon ? <Icon size={12} strokeWidth={2.3} /> : null)}
        </span>
      )}
      <span className="ri-profile-stat-label">{label}</span>
      <strong><CountUp cheer={cheer}>{value}</CountUp></strong>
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
  const favourite = useSignature().signature?.favourite?.card ?? null;
  const arenaId = numeric(raw.arena?.id);
  const directArenaNumber = numeric(raw.arena?.arenaId ?? raw.arena?.arenaID ?? raw.arena?.arena_id);
  const clanBadgeId = numeric(raw.clan?.badgeId ?? raw.clan?.badge?.id);
  const clanTag = typeof raw.clan?.tag === "string" ? raw.clan.tag : "";
  const hasClan = player.clan.trim() !== "" && player.clan !== "No clan";
  const { trophies, bestTrophies } = player;
  const hasRoad = trophies != null && bestTrophies != null && bestTrophies > 0;
  const roadPercent = hasRoad ? Math.min(100, Math.round((100 * trophies) / bestTrophies)) : 0;
  const toBest = hasRoad ? Math.max(0, bestTrophies - trophies) : 0;
  const [arenaImage, setArenaImage] = useState<string | null>(null);
  const clanImage = useClanBadges(hasClan && clanBadgeId !== null)(clanBadgeId);
  const standing = playerStanding(player.raw);

  useEffect(() => {
    let active = true;
    setArenaImage(null);
    const resolveImage = async () => {
      const arenas = arenaId !== null ? await getArenaConstants().catch(() => []) : [];
      const arenaNumber = arenas.find(item => item.id === arenaId)?.arena_id ?? directArenaNumber;
      if (active) setArenaImage(arenaNumber !== null ? ASSET_BASE + "/arenas/arena" + arenaNumber + ".png" : null);
    };
    void resolveImage();
    return () => { active = false; };
  }, [arenaId, directArenaNumber]);

  return (
    <section className="ri-profile" aria-label={player.name + " player profile"}>
      <ProfileAvatar playerTag={player.tag} playerName={player.name} favourite={favourite}/>
      {player.kingLevel != null && (
        <span className="ri-profile-level" aria-hidden="true">
          <GameExpStarIcon size={46}/><b>{player.kingLevel}</b>
        </span>
      )}

      <div className="ri-profile-heading">
        <div className="ri-profile-title-row">
          <h2>{player.name}</h2>
          {player.stale && (
            <span className="ri-profile-saved">
              <History size={11} aria-hidden="true" /> Saved profile
            </span>
          )}
          <span className="ri-profile-tag">{player.tag}</span>
          {favourite && <span className="ri-profile-favourite"><Heart size={15} aria-hidden="true" /> {favourite.name}</span>}
          {(standing.rank ?? standing.best) !== null && (
            <span className="ri-profile-favourite ri-profile-rank" title={standing.rank !== null ? "Place in the world this Ranked season" : "Best place in the world in a Ranked season"}>
              <GameRankedIcon size={17} /> {standing.rank !== null ? "World" : "Best"} #{(standing.rank ?? standing.best)!.toLocaleString("en-IN")}
            </span>
          )}
        </div>

        <div className="ri-profile-stats" aria-label="Player statistics">
          <ProfileStat cheer label="Trophies" value={metrics.trophies} gameIcon={<GameTrophyIcon size={34}/>}/>
          <ProfileStat label="Personal best" value={metrics.personalBest} gameIcon={<GameCrownIcon size={34}/>}/>
          <ProfileStat label="Cards" value={metrics.cardsOwned + " / " + metrics.cardsTotal} gameIcon={<GameCardsIcon size={34}/>}/>
          <ProfileStat label="Win rate" value={metrics.winRate} gameIcon={<GameBattleIcon size={34}/>}/>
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

      {hasRoad && (
        <div className="ri-profile-road">
          <div className="ri-profile-road-copy">
            <span>Trophy push</span>
            <strong>{toBest > 0 ? toBest.toLocaleString("en-IN") + " to personal best" : "At personal best"}</strong>
          </div>
          <div
            className="ri-profile-road-track"
            role="progressbar"
            aria-label="Current trophies as a share of personal best"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={roadPercent}
          >
            <Fill pct={roadPercent}/>
          </div>
        </div>
      )}
    </section>
  );
}
