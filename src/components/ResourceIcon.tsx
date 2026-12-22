"use client";

import type { ResourceKey } from "../lib/upgradeResources";
import { CardFormIcon } from "./CardFormIcon";

const CARD_WILD_FILL: Record<string, { bg: string; edge: string; accent: string }> = {
  commonWildCards: { bg: "#38bdf8", edge: "#1d4ed8", accent: "#e0f2fe" },
  rareWildCards: { bg: "#fb923c", edge: "#c2410c", accent: "#ffedd5" },
  epicWildCards: { bg: "#c084fc", edge: "#7e22ce", accent: "#f3e8ff" },
};

/** Clash Royale styled icon for each currency and Magic Item in the Resources vault. */
export function ResourceIcon({
  resource,
  size = 28,
  className = "",
}: {
  resource: ResourceKey;
  size?: number;
  className?: string;
}) {
  if (resource === "starPoints") {
    return (
      <img
        src="/game-icons/stats/star-level.svg"
        alt=""
        width={size}
        height={size}
        className={className}
        aria-hidden="true"
      />
    );
  }

  if (resource === "heroCoins") {
    return (
      <img
        src="/game-icons/card-forms/hero-coin.svg"
        alt=""
        width={size}
        height={size}
        className={className}
        aria-hidden="true"
      />
    );
  }

  if (resource === "evoShards") {
    return <CardFormIcon form="evolution" className={className} decorative />;
  }

  if (resource in CARD_WILD_FILL) {
    const palette = CARD_WILD_FILL[resource];
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        className={className}
        aria-hidden="true"
      >
        <g transform="rotate(-8 18 18)">
          <rect
            x="8"
            y="4"
            width="20"
            height="28"
            rx="3.5"
            fill={palette.bg}
            stroke={palette.edge}
            strokeWidth="2"
          />
          <rect
            x="10.5"
            y="6.5"
            width="15"
            height="23"
            rx="2"
            fill="none"
            stroke={palette.accent}
            strokeOpacity="0.65"
            strokeWidth="1"
          />
          <path
            d="M12.5 21.5L13.6 15.2L16.3 17.6L18 13.5L19.7 17.6L22.4 15.2L23.5 21.5Z"
            fill={palette.accent}
          />
        </g>
      </svg>
    );
  }

  if (resource === "legendaryWildCards" || resource === "championWildCards") {
    const isChamp = resource === "championWildCards";
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`ri-wild-${resource}`} x1="0" y1="0" x2="1" y2="1">
            {isChamp ? (
              <>
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="55%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#34d399" />
                <stop offset="48%" stopColor="#f472b6" />
                <stop offset="100%" stopColor="#a855f7" />
              </>
            )}
          </linearGradient>
        </defs>
        <g transform="rotate(-7 18 18)">
          <path
            d="M18 4L28.5 9.5V22.5L18 32L7.5 22.5V9.5Z"
            fill={`url(#ri-wild-${resource})`}
            stroke={isChamp ? "#fef08a" : "#f5f3ff"}
            strokeWidth="1.8"
          />
          <path
            d="M13 21.2L14 15.4L16.5 17.6L18 13.8L19.5 17.6L22 15.4L23 21.2Z"
            fill="#ffffff"
            fillOpacity="0.92"
          />
        </g>
      </svg>
    );
  }

  if (resource === "boostPotions") {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" className={className} aria-hidden="true">
        <rect x="14" y="4" width="8" height="4" rx="1.5" fill="#fb923c" />
        <rect x="12.5" y="7.5" width="11" height="3" rx="1" fill="#fde047" />
        <path
          d="M12.5 11H23.5L28 19.5C29 24.8 25.5 31 18 31C10.5 31 7 24.8 8 19.5Z"
          fill="#9333ea"
          stroke="#e9d5ff"
          strokeWidth="1.5"
        />
        <rect x="9.5" y="20" width="17" height="4" rx="1.5" fill="#f59e0b" />
        <path d="M18 12.5L22.5 18H19.8V24.5H16.2V18H13.5Z" fill="#fde047" />
      </svg>
    );
  }

  if (resource === "crystals") {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" className={className} aria-hidden="true">
        <path
          d="M18 3L22.2 13.8L33 18L22.2 22.2L18 33L13.8 22.2L3 18L13.8 13.8Z"
          fill="#4338ca"
          stroke="#818cf8"
          strokeWidth="1.5"
        />
        <path d="M18 3L22.2 13.8L18 18L13.8 13.8Z" fill="#6366f1" />
        <path d="M18 18L33 18L22.2 22.2Z" fill="#312e81" />
      </svg>
    );
  }

  if (resource === "gems") {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" className={className} aria-hidden="true">
        <path
          d="M12 5H24L31 13V23L24 31H12L5 23V13Z"
          fill="#10b981"
          stroke="#a7f3d0"
          strokeWidth="1.6"
        />
        <path d="M13.5 9.5H22.5L26.5 14.5V21.5L22.5 26.5H13.5L9.5 21.5V14.5Z" fill="#34d399" />
        <path d="M13.5 9.5L22.5 9.5L18 18Z" fill="#d1fae5" fillOpacity="0.65" />
      </svg>
    );
  }

  // Gold coin
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" className={className} aria-hidden="true">
      <circle cx="18" cy="18" r="13.5" fill="#f59e0b" stroke="#fde047" strokeWidth="2" />
      <circle cx="18" cy="18" r="9.5" fill="#fbbf24" stroke="#b45309" strokeWidth="1.2" />
      <path
        d="M13.2 21.5L14.2 15.8L16.5 17.8L18 14L19.5 17.8L21.8 15.8L22.8 21.5Z"
        fill="#fef3c7"
      />
    </svg>
  );
}
