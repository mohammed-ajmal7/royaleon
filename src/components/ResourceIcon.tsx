"use client";

import type { ResourceKey } from "../lib/upgradeResources";
import { CardFormIcon } from "./CardFormIcon";

const RESOURCE_ART: Partial<Record<ResourceKey, string>> = {
  gold: "/game-icons/ui/gold.webp",
  gems: "/game-icons/app/gems.webp",
  starPoints: "/game-icons/app/star-points.webp",
  crystals: "/game-icons/ui/crystal.webp",
  heroCoins: "/game-icons/card-forms/hero-coin.svg",
  boostPotions: "/game-icons/ui/boost-potion.webp",
  commonWildCards: "/game-icons/ui/wild-common.webp",
  rareWildCards: "/game-icons/ui/wild-rare.webp",
  epicWildCards: "/game-icons/ui/wild-epic.webp",
  legendaryWildCards: "/game-icons/ui/wild-legendary.webp",
  championWildCards: "/game-icons/ui/wild-champion.webp",
};

/** Clash Royale art for each currency and Magic Item in the Resources vault. */
export function ResourceIcon({
  resource,
  size = 28,
  className = "",
}: {
  resource: ResourceKey;
  size?: number;
  className?: string;
}) {
  const src = RESOURCE_ART[resource];
  if (!src) return <CardFormIcon form="evolution" className={className} decorative />;
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className={("ri-cr-icon " + className).trim()}
      aria-hidden="true"
    />
  );
}
