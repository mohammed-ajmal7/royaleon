import { ArrowUpCircle, Heart, Layers3, ListOrdered, Scale, AlertTriangle, Trophy, Users } from "./GameGlyphs";
import { GameBattleIcon, GameClanShieldIcon, GameClanWarTrophyIcon, GameDeckIcon, GameRankedIcon, GameTrophyIcon } from "./GameIcons";
import type { PhonePageTab } from "./PhoneKit";

/** How each long section splits into pages on a phone. The first page is the one that opens. */
export const PROFILE_VIEWS: PhonePageTab[] = [
  { id: "overview", label: "Squad", icon: <Heart size={22} /> },
  { id: "deck", label: "Deck", icon: <GameDeckIcon size={24} /> },
  { id: "recent", label: "Recent", icon: <GameBattleIcon size={24} /> },
  { id: "next", label: "Next up", icon: <ArrowUpCircle size={22} /> },
  { id: "progress", label: "Progress", icon: <GameTrophyIcon size={24} /> },
];
export const BATTLE_PAGES: PhonePageTab[] = [
  { id: "summary", label: "Summary", icon: <Trophy size={22} /> },
  { id: "matches", label: "Matches", icon: <GameBattleIcon size={24} /> },
  { id: "decks", label: "Decks", icon: <GameDeckIcon size={24} /> },
  { id: "threats", label: "Threats", icon: <AlertTriangle size={22} /> },
];
export const META_PAGES: PhonePageTab[] = [
  { id: "now", label: "Now", icon: <GameRankedIcon size={24} /> },
  { id: "cards", label: "Cards", icon: <Layers3 size={22} /> },
  { id: "players", label: "Players", icon: <ListOrdered size={22} /> },
  { id: "compare", label: "Compare", icon: <Scale size={22} /> },
];
export const CLAN_PAGES: PhonePageTab[] = [
  { id: "members", label: "Members", icon: <Users size={22} /> },
  { id: "race", label: "River race", icon: <GameClanWarTrophyIcon size={24} /> },
  { id: "about", label: "About", icon: <GameClanShieldIcon size={24} /> },
];
