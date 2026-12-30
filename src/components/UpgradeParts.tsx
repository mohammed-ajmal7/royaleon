"use client";

import { useState, type ReactNode } from "react";
import type { Card } from "../lib/model";
import { fetchSharedFormUsage, type FormUsageStats } from "../lib/formUsageClient";
import { RARITY_ORDER, rarityKey } from "../lib/upgrade/inventory";
import { InlineLoader } from "./ArenaLoader";
import { CharacterArt } from "./CharacterArt";
import { ArrowRight, ArrowUpRight } from "./GameGlyphs";
import { FilterSheet } from "./PhoneKit";
import { Button, CardImage, Fill, Notice, Pill, SearchField, Unfold } from "./ui";

/** Building blocks of the upgrade screen, shared by levels, Evolutions and Heroes. */

export const count = (value: number) => Math.round(value).toLocaleString("en-US");
export const wins = (value: number) => (value >= 0 ? "+" : "−") + Math.abs(value).toFixed(1);

export function UpgradeFace({ card, src, level, elixir = false }: { card: Card; src?: string; level?: ReactNode; elixir?: boolean }) {
  const art = src ?? card.image;
  return (
    <span className="ri-ug-face">
      {art ? <CardImage src={art} fallback={card.image} alt={card.name} /> : <em>{card.name.slice(0, 2)}</em>}
      {level != null && <b>{level}</b>}
      {elixir && card.elixir != null && <i aria-label={card.elixir + " elixir"}>{card.elixir}</i>}
    </span>
  );
}

/** What a level, an Evolution or a Hero needs, and how much of it is there. */
export function UpgradeMeter({ label, have, need, icon, tone }: { label: string; have: number; need: number; icon: ReactNode; tone: "cards" | "shards" | "coins" }) {
  const full = have >= need;
  return (
    <span className={"ri-ug-meter is-" + tone + (full ? " is-full" : "")}>
      {icon}
      <span role="img" aria-label={`${count(have)} of ${count(need)} ${label}`}><Fill pct={(100 * have) / Math.max(1, need)} /></span>
      <b>{count(Math.min(have, 99999))}<small>/{count(need)}</small></b>
    </span>
  );
}

/** The one upgrade to make first, large, with the reasons for it. */
export function UpgradeStage({ kicker, card, src, title, badge, reasons, side, next, onSelect }: {
  kicker: string; card: Card; src?: string; title: ReactNode; badge?: ReactNode;
  reasons: ReactNode[]; side: ReactNode;
  next?: { card: Card; src?: string; label: string }[];
  onSelect: (card: Card) => void;
}) {
  return (
    <article className="ri-ug-stage">
      <CharacterArt className="ri-ug-hero" name={card.name} image={src ?? card.image} />
      <div className="ri-ug-stage-main">
        <span className="ri-ug-kicker">{kicker}</span>
        <h3>{title}{badge}</h3>
        <ul className="ri-ug-reasons">{reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul>
      </div>
      <div className="ri-ug-stage-side">
        {side}
        <Button onClick={() => onSelect(card)}>See {card.name} <ArrowUpRight size={16} aria-hidden="true" /></Button>
      </div>
      {next && next.length > 0 && (
        <div className="ri-ug-next">
          <strong>Then</strong>
          <ol>
            {next.map((item, i) => (
              <li key={item.card.id}>
                {i > 0 && <ArrowRight size={14} aria-hidden="true" />}
                <Button variant="plain" className="ri-ug-next-card" onClick={() => onSelect(item.card)}>
                  <UpgradeFace card={item.card} src={item.src} /><span><b>{item.card.name}</b><small>{item.label}</small></span>
                </Button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}

/** One line of a ranking. It folds open to show why the card stands where it does. */
export function UpgradeRow({ rank, face, name, tags, note, gain, meter, children }: {
  rank: number; face: ReactNode; name: string; tags?: ReactNode; note: ReactNode; gain?: ReactNode; meter?: ReactNode; children: () => ReactNode;
}) {
  return (
    <li>
      <Unfold className={"ri-ug-row" + (rank <= 3 ? " is-top" : "")} summary={<>
        <span className="ri-ug-rank" aria-label={"Rank " + rank}>{rank}</span>
        {face}
        <span className="ri-ug-name"><strong>{name}</strong>{tags && <span className="ri-ug-tags">{tags}</span>}<small>{note}</small></span>
        {gain && <span className="ri-ug-gain">{gain}</span>}
        {meter && <span className="ri-ug-need">{meter}</span>}
      </>}>
        {() => <div className="ri-ug-more">{children()}</div>}
      </Unfold>
    </li>
  );
}

const FIRST = 8, MORE = 20;
/** A titled part of the ranking that shows its first rows and more on request. */
export function UpgradeGroup<T>({ title, note, items, first = FIRST, render }: { title: string; note: string; items: T[]; first?: number; render: (item: T) => ReactNode }) {
  const [shown, setShown] = useState(first);
  if (!items.length) return null;
  return (
    <section className="ri-ug-group">
      <header><h3>{title} <span>{items.length}</span></h3><p>{note}</p></header>
      <ol className="ri-ug-list">{items.slice(0, shown).map(render)}</ol>
      {items.length > shown && <Button variant="secondary" onClick={() => setShown(shown + MORE)}>Show {Math.min(MORE, items.length - shown)} more ({shown} of {items.length})</Button>}
    </section>
  );
}

/** Search, rarity and the choices of one ranking. The choices slide up from the bottom on a phone. */
export function UpgradeFilters({ query, onQuery, rarity, onRarity, rarities, title, summary, active, done, children }: {
  query: string; onQuery: (value: string) => void;
  rarity: string; onRarity: (value: string) => void; rarities: string[];
  title: string; summary: string; active: number; done: string; children: ReactNode;
}) {
  return (
    <div className="ri-ug-filters">
      <SearchField label="Search cards" placeholder="Search a card or a role" value={query} onChange={onQuery} />
      <FilterSheet title={title} summary={summary} count={active + (rarity === "All" ? 0 : 1)} done={done}>
        <div className="ri-ug-choices">
          {children}
          <div className="ri-ug-rarities" role="group" aria-label="Rarity">
            {["All", ...RARITY_ORDER.filter((entry) => rarities.includes(entry.toLowerCase()))].map((entry) => (
              <Pill key={entry} active={rarity === entry} onClick={() => onRarity(entry)}>
                {entry !== "All" && <i className={"ri-up-rarity-dot is-" + entry.toLowerCase()} aria-hidden="true" />}<span>{entry}</span>
              </Pill>
            ))}
          </div>
        </div>
      </FilterSheet>
    </div>
  );
}
/** Whether a card passes the search and the rarity. */
export const passes = (card: Card, query: string, rarity: string) => {
  const text = query.trim().toLowerCase();
  return (rarity === "All" || rarityKey(card.rarity) === rarity.toLowerCase()) && (!text || card.name.toLowerCase().includes(text) || card.roles.some((role) => role.toLowerCase().includes(text)));
};

export type TopUse = { players: number; of: number; matches: number; won: number };
/** How the 50 best Ranked players use a card, or one of its forms. */
export function topUse(usage: FormUsageStats | null, id: number, kind: "card" | "evolution" | "hero"): TopUse | null {
  if (!usage?.sampleSize) return null;
  const [players, matches, won] = kind === "card" ? [usage.cards, usage.cardMatches, usage.cardWins] : kind === "evolution" ? [usage.evolution, usage.evoMatches, usage.evoWins] : [usage.hero, usage.heroMatches, usage.heroWins];
  return { players: players?.[id] ?? 0, of: usage.sampleSize, matches: matches?.[id] ?? 0, won: won?.[id] ?? 0 };
}
export const topUseText = (use: TopUse) => `${use.players} of ${use.of} play it now` + (use.matches ? `. It won ${use.won} of ${use.matches} matches.` : ".");
/** Most matches won first, as the ranking of this screen used to be. */
export const byTopUse = (a: TopUse | null, b: TopUse | null) => (b?.won ?? 0) - (a?.won ?? 0) || (b?.players ?? 0) - (a?.players ?? 0);
/** In place of the top-player order while their matches are still being read, or when that failed. */
export function TopUseMissing({ loading }: { loading: boolean }) {
  const [again, setAgain] = useState(false);
  if (loading || again) return <p className="ri-ug-wait"><InlineLoader>Reading the latest matches of the 50 best Ranked players</InlineLoader></p>;
  return <Notice onRetry={() => { setAgain(true); void fetchSharedFormUsage({ fresh: true }).finally(() => setAgain(false)); }}>The matches of the top players could not be read.</Notice>;
}
