import type { Card } from "../lib/model";

type IconProps = {
  size?: number;
  className?: string;
};

type AppSpriteProps = IconProps & {
  src: string;
};

function GameAppSprite({ src, size = 20, className = "" }: AppSpriteProps) {
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className={"ri-cr-icon " + className}
      aria-hidden="true"
      loading="eager"
      draggable={false}
    />
  );
}

/** Official Clash Royale Deck / Stacked Cards icon. */
export function GameDeckIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/decks.webp" size={size} className={className} />;
}

/** Official Clash Royale Cards 3-card fan icon. */
export function GameCardsIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/cards.webp" size={size} className={className} />;
}

/** Official Clash Royale Battle crossed swords icon. */
export function GameBattleIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/battle.webp" size={size} className={className} />;
}

/** Official Clash Royale Blue Crown icon. */
export function GameCrownIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/crown-blue.png" size={size} className={className} />;
}

/** Official Clash Royale Red Crown icon. */
export function GameRedCrownIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/crown-red.png" size={size} className={className} />;
}

/** Official Clash Royale Clan Shield emblem. */
export function GameClanShieldIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/clan.webp" size={size} className={className} />;
}

/** Official Clash Royale golden Trophy icon. */
export function GameTrophyIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/trophy.webp" size={size} className={className} />;
}

/** Official Clash Royale Ranked / Path of Legends shield. */
export function GameRankedIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/ranked.webp" size={size} className={className} />;
}

/** Official Clash Royale Tournament sword-and-laurel icon. */
export function GameTournamentIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/tournament.webp" size={size} className={className} />;
}

/** Official Clash Royale King Level XP cyan star. */
export function GameExpStarIcon({ size = 26, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/experience.png" size={size} className={className} />;
}

/** Official Clash Royale King's Chest sprite. */
export function GameChestIcon({ size = 26, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/chest-king.png" size={size} className={className} />;
}

/** Official Clash Royale Card Mastery emblem. */
export function GameMasteryIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/mastery.webp" size={size} className={className} />;
}

/** Official Clash Royale Star Points gold star. */
export function GameStarPointsIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/star-points.webp" size={size} className={className} />;
}

/** Official Clash Royale Gems icon. */
export function GameGemsIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/gems.webp" size={size} className={className} />;
}

/** Official Clash Royale Elixir droplet icon. */
export function GameElixirIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/elixir.webp" size={size} className={className} />;
}

/** Official Clash Royale Clan War Trophy icon. */
export function GameClanWarTrophyIcon({ size = 20, className = "" }: IconProps) {
  return <GameAppSprite src="/game-icons/app/cw-trophy.png" size={size} className={className} />;
}

/** Navigation game emblem for any Royaleon tab using official Clash Royale app icons. */
export function NavGameBadge({
  tab,
  size = 19,
}: {
  tab: "Home" | "Profile" | "Cards" | "Decks" | "Battles" | "Clan" | "Meta" | "Explore";
  size?: number;
}) {
  switch (tab) {
    case "Home":
      return <GameCrownIcon size={size} className="ri-nav-game-icon" />;
    case "Profile":
      return <GameTrophyIcon size={size} className="ri-nav-game-icon" />;
    case "Cards":
      return <GameCardsIcon size={size} className="ri-nav-game-icon" />;
    case "Decks":
      return <GameDeckIcon size={size} className="ri-nav-game-icon" />;
    case "Battles":
      return <GameBattleIcon size={size} className="ri-nav-game-icon" />;
    case "Clan":
      return <GameClanShieldIcon size={size} className="ri-nav-game-icon" />;
    case "Meta":
      return <GameRankedIcon size={size} className="ri-nav-game-icon" />;
    case "Explore":
      return <GameTournamentIcon size={size} className="ri-nav-game-icon" />;
  }
}

/** Rarity / Hero / Evo frame modifier class for glossy Clash Royale card tiles. */
export function cardFrameClass(card: Pick<Card, "rarity" | "evo" | "hero" | "active">): string {
  if (card.active === "hero" || (card.hero && card.active !== "evolution")) return "is-frame-hero";
  if (card.active === "evolution" || card.evo) return "is-frame-evo";
  const r = (card.rarity ?? "Common").toLowerCase();
  if (r === "champion") return "is-frame-champion";
  if (r === "legendary") return "is-frame-legendary";
  if (r === "epic") return "is-frame-epic";
  if (r === "rare") return "is-frame-rare";
  return "is-frame-common";
}

export function GameGauntletIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="crGauntletGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="60%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#78350f" />
        </linearGradient>
      </defs>
      <path
        d="M8.5 3.5L13 8.8l3.6-3.1 2.1 2.4-2.8 4.2 3.1 3.6c.8 1 .7 2.4-.2 3.3l-2.1 2c-1 .9-2.5.9-3.5 0L5.8 13.7l-1.5-4 4.2-6.2Z"
        fill="url(#crGauntletGrad)"
        stroke="#0f172a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="11.5" cy="12" r="1.7" fill="#38bdf8" stroke="#0f172a" strokeWidth="1" />
    </svg>
  );
}
