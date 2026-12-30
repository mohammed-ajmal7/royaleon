"use client";

import type { CSSProperties } from "react";
import type { Snapshot } from "../lib/model";
import { playerStanding } from "../lib/leaderboards";
import { usePlayerFavourites } from "../lib/playerFavourites";
import type { SavedVaultTag } from "../lib/playerTagVault";
import { DOCK_TABS, PROFILE_PAGES, isProfilePage, type NavTab, type Tab } from "../lib/sections";
import { FavouritePortrait, useSignature } from "./CharacterArt";
import { ChevronLeft, Scale } from "./GameGlyphs";
import { NavGameBadge } from "./GameIcons";
import { Button, Segment, Segmented } from "./ui";
import { KeepButton } from "./VaultKit";

/** Phone and tablet dock. My Arena wears the player's favourite character and holds Battles and Clan. */
export function ArenaDock({ tab, visiting = false, onOpen }: { tab: Tab; visiting?: boolean; onOpen: (tab: NavTab) => void }) {
  const { signature } = useSignature();
  const favourite = signature?.favourite?.card;
  return (
    <nav className="ri-mobile-nav" aria-label="Mobile navigation">
      {DOCK_TABS.map((name) => {
        const here = name === "Profile" ? isProfilePage(tab) : tab === name;
        return (
          <button key={name} type="button" aria-current={here ? "page" : undefined} className={here ? "is-active" : ""} onClick={() => onOpen(name)}>
            {name === "Profile" && favourite ? <FavouritePortrait favourite={favourite} size={30} className="ri-nav-game-icon" /> : <NavGameBadge tab={name} size={24} />}
            <span>{name === "Profile" ? (visiting ? "Visiting" : "My Arena") : name}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Switches between the pages inside My Arena. The desktop side rail lists them itself, so this hides there. */
export function MyArenaTabs({ tab, onOpen }: { tab: Tab; onOpen: (tab: NavTab) => void }) {
  if (!isProfilePage(tab)) return null;
  return (
    <Segmented label="My Arena pages" className="ri-arena-tabs">
      {PROFILE_PAGES.map((name) => (
        <Segment key={name} active={tab === name} onClick={() => onOpen(name)}>
          <NavGameBadge tab={name} size={22} /> {name}
        </Segment>
      ))}
    </Segmented>
  );
}

type Person = Pick<Snapshot, "tag" | "name" | "kingLevel" | "trophies" | "clan"> & Partial<Pick<Snapshot, "raw">>;

/** Stays in reach on every page while someone else's arena is open: who it is, a way to keep them, and the ways back. */
export function VisitBar({ player, own, back, busy, onBack, onHome, onClaim }: {
  player: Person;
  /** The visitor's own account, or null for a guest. */
  own: Pick<SavedVaultTag, "tag" | "name"> | null;
  /** The page the visit started from. */
  back: string | null;
  busy: boolean;
  onBack: () => void;
  onHome: () => void;
  onClaim: () => void;
}) {
  const portraits = usePlayerFavourites([player.tag, ...(own ? [own.tag] : [])]);
  const { rank } = playerStanding(player.raw);
  return (
    <section className="ri-visit" aria-label={`Visiting ${player.name}`}>
      {(back || !own) && (
        <button type="button" className="ri-visit-back" aria-label={`Back to ${back ?? "Home"}`} title={`Back to ${back ?? "Home"}`} onClick={onBack}>
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
      )}
      <FavouritePortrait favourite={portraits.get(player.tag)} size={44} />
      <p>
        <small>Visiting</small>
        <strong>{player.name}</strong>
        <span><bdi>{player.tag}</bdi>{player.clan && player.clan !== "No clan" && <> · <bdi>{player.clan}</bdi></>}{rank !== null && <> · World #{fmt(rank)}</>}</span>
      </p>
      <KeepButton player={player} />
      {own ? (
        <Button className="is-small ri-visit-home" busy={busy} onClick={onHome} aria-label={`Back to ${own.name ?? own.tag}`}>
          {!busy && <FavouritePortrait favourite={portraits.get(own.tag)} size={28} />}
          <span>Back to {own.name ?? own.tag}</span><span className="is-short">My arena</span>
        </Button>
      ) : <Button className="is-small ri-visit-home" busy={busy} onClick={onClaim}>This is me</Button>}
    </section>
  );
}

type Rival = Pick<Snapshot, "tag" | "name" | "kingLevel" | "trophies" | "bestTrophies" | "cards">;
const FACTS: [label: string, read: (player: Rival) => number | null][] = [
  ["Trophies", (player) => player.trophies],
  ["Personal best", (player) => player.bestTrophies],
  ["King level", (player) => player.kingLevel],
  ["Cards owned", (player) => player.cards.filter((card) => !card.tower && card.owned).length],
];
const fmt = (value: number | null) => (value == null ? "—" : value.toLocaleString("en-IN"));

/** The visitor's own numbers beside the player they are visiting. */
export function HeadToHead({ mine, theirs, onCompare }: { mine: Rival; theirs: Rival; onCompare: () => void }) {
  const portraits = usePlayerFavourites([mine.tag, theirs.tag]);
  return (
    <section className="ri-panel ri-duel" aria-label={`You against ${theirs.name}`}>
      <header>
        <span><FavouritePortrait favourite={portraits.get(mine.tag)} size={48} /><strong>{mine.name}</strong></span>
        <b aria-hidden="true">VS</b>
        <span><strong>{theirs.name}</strong><FavouritePortrait favourite={portraits.get(theirs.tag)} size={48} /></span>
      </header>
      <dl>
        {FACTS.map(([label, read]) => {
          const [a, b] = [read(mine), read(theirs)];
          const share = a != null && b != null && a + b > 0 ? (100 * a) / (a + b) : 50;
          return (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={a != null && b != null && a >= b ? "is-ahead" : undefined}><span className="ri-sr-only">You: </span>{fmt(a)}</dd>
              <dd className={a != null && b != null && b >= a ? "is-ahead" : undefined}><span className="ri-sr-only">{theirs.name}: </span>{fmt(b)}</dd>
              <i aria-hidden="true" style={{ "--share": share + "%" } as CSSProperties} />
            </div>
          );
        })}
      </dl>
      <footer>
        <Button variant="secondary" icon={<Scale size={20} aria-hidden="true" />} onClick={onCompare}>Compare decks and card levels</Button>
        <KeepButton player={theirs} />
      </footer>
    </section>
  );
}
