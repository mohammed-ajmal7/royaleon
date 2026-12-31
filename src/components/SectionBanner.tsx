"use client";

import type { ReactNode } from "react";
import type { Snapshot } from "../lib/model";
import { signatureCaption } from "../lib/playerSignature";
import { CharacterArt, useSignature } from "./CharacterArt";
import type { AnyTab } from "./CommandHeader";
import { Heart, Swords } from "./GameGlyphs";
import { NavGameBadge } from "./GameIcons";
import { CountUp } from "./ui";

type Fact = { label: string; value: string };

const PURPOSE: Record<AnyTab, string> = {
  Home: "The whole game on one page.",
  Profile: "Your account, deck and progress in one place.",
  Cards: "Every card, level and form in the collection.",
  Decks: "Test a deck, then forge the next one.",
  Battles: "How recent matches were won and lost.",
  Clan: "River race, leadership and the full roster.",
  Meta: "What the best players run, and how you compare.",
  Explore: "Query live Clash Royale endpoints directly.",
};

/** Fronts each section until a player loads; then their own cards take over. */
const DEFAULT_STAR: Record<AnyTab, string> = {
  Home: "Prince",
  Profile: "Prince",
  Cards: "Wizard",
  Decks: "Musketeer",
  Battles: "P.E.K.K.A",
  Clan: "Barbarians",
  Meta: "Mega Knight",
  Explore: "Miner",
};

function sectionFacts(
  tab: AnyTab,
  player: Snapshot | null,
  record: { wins: number; losses: number } | null,
  deck: { avg?: number | null; cycle?: number | null } | null,
): Fact[] {
  if (!player) return [];
  if (tab === "Cards") {
    const owned = player.cards.filter((card) => !card.tower);
    return [
      { label: "Owned", value: `${owned.length}/${player.catalog.filter((card) => !card.tower).length}` },
      { label: "Evolutions", value: String(owned.filter((card) => card.evo === true).length) },
      { label: "Heroes", value: String(owned.filter((card) => card.hero === true).length) },
    ];
  }
  if (tab === "Decks") {
    const facts: Fact[] = [];
    if (deck?.avg != null) facts.push({ label: "Avg elixir", value: deck.avg.toFixed(2) });
    if (deck?.cycle != null) facts.push({ label: "4-card cycle", value: String(deck.cycle) });
    return facts;
  }
  if (tab === "Battles" && record && record.wins + record.losses > 0) {
    return [
      { label: "Record", value: `${record.wins}W–${record.losses}L` },
      { label: "Win rate", value: `${Math.round((100 * record.wins) / (record.wins + record.losses))}%` },
    ];
  }
  if (tab === "Meta" && player.trophies != null) {
    return [{ label: "Your trophies", value: player.trophies.toLocaleString("en-IN") }];
  }
  return [];
}

/** Section title plate: emblem, name, one-line purpose and the numbers that matter for that section. */
export function SectionBanner({
  tab,
  player,
  record = null,
  deck = null,
  hidden = false,
  children,
}: {
  tab: AnyTab;
  player: Snapshot | null;
  record?: { wins: number; losses: number } | null;
  deck?: { avg?: number | null; cycle?: number | null } | null;
  /** Keeps the page heading for assistive tech when the section has its own hero. */
  hidden?: boolean;
  children: ReactNode;
}) {
  const { signature, stars } = useSignature();
  if (hidden) return <div className="ri-heading ri-sr-only">{children}</div>;
  const facts = sectionFacts(tab, player, record, deck);
  const star = stars[tab];
  return (
    <header className="ri-heading ri-banner">
      <span className="ri-banner-art" aria-hidden="true">
        <NavGameBadge tab={tab} size={64} />
      </span>
      <div className="ri-banner-copy">
        {children}
        <p>{PURPOSE[tab]}</p>
        {star && signature && (
          <span className="ri-banner-star">
            {star.favourite ? <Heart size={15} /> : <Swords size={15} />}
            <strong>{star.card.name}</strong> {signatureCaption(star, signature.battles)}
          </span>
        )}
      </div>
      <CharacterArt className="ri-banner-troop" name={star?.card.name ?? DEFAULT_STAR[tab]} image={star?.card.image} eager />
      {facts.length > 0 && (
        <dl className="ri-banner-facts">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd><CountUp>{fact.value}</CountUp></dd>
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}
