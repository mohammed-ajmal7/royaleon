"use client";

import type { Snapshot } from "../lib/model";
import { openDeckBuilder, type DeckBuilderId } from "../lib/deckBuilderNav";
import { cardCutout, signatureSquad } from "../lib/playerSignature";
import { BusyIcon } from "./ArenaLoader";
import { CharacterArt, useSignature } from "./CharacterArt";
import type { AnyTab } from "./CommandHeader";
import { BUILDER_ICONS } from "./builderIcons";
import { ArrowUpCircle, BookOpen, ChevronUp, Coins, ExternalLink, Globe2, KeyRound, Moon, RefreshCw, SoundOff, SoundOn, Sun } from "./GameGlyphs";
import { GameBattleIcon, GameDeckIcon, GameTrophyIcon, NavGameBadge } from "./GameIcons";
import { useThemeControl } from "./ThemeProvider";
import { PhoneFold } from "./PhoneKit";
import { Button } from "./ui";

const SECTIONS: { tab: AnyTab; hint: string }[] = [
  { tab: "Home", hint: "Every card, events and top players" },
  { tab: "Meta", hint: "Top cards and leaderboards" },
  { tab: "Profile", hint: "Trophies, squad and progress" },
  { tab: "Cards", hint: "Collection, levels and forms" },
  { tab: "Decks", hint: "Analysis and five builders" },
  { tab: "Battles", hint: "Form, threats and match log" },
  { tab: "Clan", hint: "Roster and river race" },
];

const BUILDERS: { id: DeckBuilderId; label: string; Icon: typeof Globe2 }[] = [
  { id: "global", label: "Global Deck Finder", Icon: BUILDER_ICONS.global },
  { id: "favourite", label: "Favourite Card", Icon: BUILDER_ICONS.favourite },
  { id: "collection", label: "Collection Builder", Icon: BUILDER_ICONS.collection },
  { id: "syncing", label: "Most Syncing Decks", Icon: BUILDER_ICONS.syncing },
  { id: "excellent", label: "Excellent Deck", Icon: BUILDER_ICONS.excellent },
];

const OFFICIAL = [
  { label: "Clash Royale", href: "https://supercell.com/en/games/clashroyale/" },
  { label: "Player support", href: "https://support.supercell.com/clash-royale/en/index.html" },
  { label: "Supercell API", href: "https://developer.clashroyale.com/#/documentation" },
  { label: "Fan Content Policy", href: "https://supercell.com/en/fan-content-policy/" },
];

/** Characters that hold the line until a player is loaded. */
const GUARD = ["Prince", "Valkyrie", "Mega Knight", "Musketeer", "Hog Rider"];

/** Arena footer: the player's own squad on the wall, then every tool, live status and credits. */
export function SiteFooter({
  player,
  apiReady,
  loading,
  onOpenTab,
  onOpenVault,
  onRefresh,
  onScrollTop,
}: {
  player: Snapshot | null;
  apiReady: boolean | null;
  loading: boolean;
  onOpenTab: (tab: AnyTab, opts?: { cardsMode?: "catalog" | "upgrades" }) => void;
  onOpenVault: () => void;
  onRefresh: () => void;
  onScrollTop: () => void;
}) {
  const { signature } = useSignature();
  const { theme, toggleTheme, sound, toggleSound } = useThemeControl();
  const squad = signature && player ? signatureSquad(signature, player.deck, 12) : [];
  const favourite = signature?.favourite;
  // Favourite in the middle, regulars either side. Cards without a cut-out character would stand there as flat frames.
  const regulars = squad.map((entry) => entry.card).filter((card) => card.id !== favourite?.card.id && cardCutout(card.name));
  const cast = squad.length
    ? [...regulars.slice(0, 2), ...(favourite ? [favourite.card] : []), ...regulars.slice(2)].slice(0, 5)
    : GUARD.map((name) => ({ id: 0, name, image: undefined }));
  const synced = player ? new Date(player.fetchedAt) : null;
  const best = signature?.mostUsed
    .filter((entry) => entry.wins + entry.losses >= 5)
    .sort((a, b) => b.wins / (b.wins + b.losses) - a.wins / (a.wins + a.losses))[0];

  function openBuilder(id: DeckBuilderId) {
    onOpenTab("Decks");
    openDeckBuilder(id);
  }

  return (
    <footer className="ri-footer ri-site-footer">
      <div className="ri-foot-wall">
        <div className="ri-foot-cast" aria-hidden="true">
          {cast.map((card, index) => <CharacterArt key={card.name + index} name={card.name} image={card.image} />)}
        </div>
        <div className="ri-foot-call">
          <div>
            <h2>{player ? `Your next battle awaits, ${player.name}` : loading ? "Your arena is getting ready" : "Load your tag and join the arena"}</h2>
            <p>
              {best && signature
                ? `Your best performer: ${best.card.name}, ${Math.round((100 * best.wins) / (best.wins + best.losses))}% wins (${best.wins}W–${best.losses}L).`
                : "Your favourite card, regular squad and best decks appear here once your profile loads."}
            </p>
          </div>
          <div className="ri-foot-actions">
            {player ? (
              <>
                <Button onClick={() => onOpenTab("Decks")}><GameDeckIcon size={24} /> Tune my deck</Button>
                <Button variant="secondary" disabled={loading} data-sfx="coins" onClick={onRefresh}>
                  <BusyIcon busy={loading} size={20}><RefreshCw size={18} /></BusyIcon> {loading ? "Syncing…" : "Sync battles"}
                </Button>
              </>
            ) : (
              <Button disabled={loading} onClick={onOpenVault}><BusyIcon busy={loading} size={20}><KeyRound size={20} /></BusyIcon> {loading ? "Loading player…" : "Add player tag"}</Button>
            )}
          </div>
        </div>
      </div>

      <div className="ri-foot-grid">
        <nav aria-label="Sections">
          <h3><GameTrophyIcon size={22} /> Arena map</h3>
          <ul className="ri-foot-sections">
            {SECTIONS.map(({ tab, hint }) => (
              <li key={tab}>
                <button type="button" onClick={() => onOpenTab(tab, tab === "Cards" ? { cardsMode: "catalog" } : undefined)}>
                  <NavGameBadge tab={tab} size={30} /><span><strong>{tab}</strong><small>{hint}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <PhoneFold as="nav" label="Deck forge" icon={<GameDeckIcon size={22} />}>
          <ul>
            {BUILDERS.map(({ id, label, Icon }) => (
              <li key={id}><button type="button" onClick={() => openBuilder(id)}><Icon size={22} /><span>{label}</span></button></li>
            ))}
          </ul>
        </PhoneFold>

        <PhoneFold as="nav" label="War chest" icon={<GameBattleIcon size={22} />}>
          <ul>
            <li><button type="button" onClick={() => onOpenTab("Cards", { cardsMode: "upgrades" })}><ArrowUpCircle size={22} /><span>Upgrade Priority</span></button></li>
            <li><button type="button" onClick={() => onOpenTab("Cards", { cardsMode: "upgrades" })}><Coins size={22} /><span>Resources Vault</span></button></li>
            <li><button type="button" onClick={onOpenVault}><KeyRound size={22} /><span>Player Tag Vault</span></button></li>
            <li><button type="button" onClick={() => onOpenTab("Explore")}><BookOpen size={22} /><span>API Explorer</span></button></li>
          </ul>
        </PhoneFold>

        <PhoneFold label="Official links" icon={<Globe2 size={22} />}>
          <ul>
            {OFFICIAL.map((link) => (
              <li key={link.href}><a href={link.href} target="_blank" rel="noreferrer"><ExternalLink size={20} /><span>{link.label}</span></a></li>
            ))}
          </ul>
        </PhoneFold>
      </div>

      <div className="ri-foot-status">
        <span className={"ri-foot-live " + (apiReady ? "is-on" : apiReady === false ? "is-off" : "")}>
          <i aria-hidden="true" /> {apiReady ? "Live game data connected" : apiReady === false ? "Live game data unavailable" : "Checking live game data"}
        </span>
        {synced && !Number.isNaN(synced.getTime()) && (
          <span>Last sync {synced.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
        )}
        <span className="ri-foot-tools">
          <button type="button" aria-label={sound ? "Mute game sounds" : "Turn on game sounds"} aria-pressed={sound} onClick={toggleSound}>{sound ? <SoundOn size={24} /> : <SoundOff size={24} />}</button>
          <button type="button" aria-label={theme === "dark" ? "Switch to Day arena" : "Switch to Night arena"} onClick={toggleTheme}>{theme === "dark" ? <Sun size={24} /> : <Moon size={24} />}</button>
          <button type="button" className="ri-foot-top" onClick={onScrollTop}><ChevronUp size={16} /> Back to top</button>
        </span>
      </div>

      <div className="ri-foot-legal">
        <img src="/brand/royaleon-mark.svg" width={34} height={34} alt="" />
        <p>
          <strong>Royaleon</strong> is an unofficial fan project. This material is unofficial and is not endorsed by Supercell.
          Card art, characters and sounds belong to Supercell. For more information see Supercell’s Fan Content Policy.
        </p>
      </div>
    </footer>
  );
}
