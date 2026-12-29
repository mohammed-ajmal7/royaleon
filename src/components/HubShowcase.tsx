"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Calendar, KeyRound, Search, Sparkles } from "lucide-react";
import type { Card, Snapshot } from "../lib/model";
import { CardBoostIconOverlay } from "./CardBoostBadge";
import { CardFormIcon } from "./CardFormIcon";
import { GameBattleIcon, GameCardsIcon, GameClanShieldIcon, GameDeckIcon, cardFrameClass } from "./GameIcons";
import type { NavTab } from "./CommandHeader";

type Props = {
  player: Snapshot | null;
  collection: Card[];
  loading: boolean;
  onSearchSubmit: (input: string) => void;
  onOpenTab: (tab: NavTab, opts?: { cardsMode?: "catalog" | "upgrades" }) => void;
  onSelectCard: (card: Card, form?: "base" | "evolution" | "hero") => void;
  vaultCount?: number;
  onOpenVault?: () => void;
};

type CountdownParts = {
  days: string;
  hours: string;
  mins: string;
  secs: string;
  nextLabel: string;
};

function computeNextSeasonCountdown(nowMs: number): CountdownParts {
  const now = new Date(nowMs);
  function firstMonday0900Utc(year: number, month: number): number {
    const first = new Date(Date.UTC(year, month, 1, 9, 0, 0));
    const day = first.getUTCDay();
    const add = (1 - day + 7) % 7;
    first.setUTCDate(1 + add);
    return first.getTime();
  }
  let target = firstMonday0900Utc(now.getUTCFullYear(), now.getUTCMonth());
  if (target <= nowMs) {
    target = firstMonday0900Utc(now.getUTCFullYear(), now.getUTCMonth() + 1);
  }
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const nextDate = new Date(target);
  const nextLabel =
    nextDate.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }) + " · 09:00 UTC";
  return {
    days: pad(days),
    hours: pad(hours),
    mins: pad(mins),
    secs: pad(secs),
    nextLabel,
  };
}

/**
 * Clean, uncluttered Clash Royale Command Hub:
 * - Guest view: Borderless cosmic hero + overlapping 7-card Evo/Hero arc + Search bar + 4 Checker Doors + Season Clock
 * - Loaded Player view: Sleek single-row 4 Category Doors + Season Countdown bar (zero clutter/duplication above PlayerProfileHeader)
 */
export function HubShowcase({
  player,
  collection,
  loading,
  onSearchSubmit,
  onOpenTab,
  onSelectCard,
  vaultCount = 0,
  onOpenVault,
}: Props) {
  const [heroInput, setHeroInput] = useState("");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const showcaseCards = useMemo(() => {
    const source = (collection.length ? collection : player?.catalog ?? []).filter(
      (c) => !c.tower && (c.image || c.evolutionImage || c.heroImage),
    );
    const evos = source.filter((c) => c.evo === true || Boolean(c.evolutionImage));
    const heroes = source.filter((c) => c.hero === true || Boolean(c.heroImage));
    const rest = source.filter((c) => !evos.includes(c) && !heroes.includes(c));
    return [...new Map([...evos.slice(0, 3), ...heroes.slice(0, 2), ...rest].map((c) => [c.id, c])).values()].slice(0, 7);
  }, [collection, player?.catalog]);

  const countdown = useMemo(() => computeNextSeasonCountdown(nowMs), [nowMs]);

  function handleHeroSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = heroInput.trim();
    if (!raw) return;
    const cleanTag = raw.toUpperCase().replace(/^#/, "");
    if (/^[0289PYLQGRJCUV]{3,15}$/.test(cleanTag)) {
      onSearchSubmit("#" + cleanTag);
      return;
    }
    const q = raw.toLowerCase();
    const matchedCard = collection.find((c) => !c.tower && c.name.toLowerCase().includes(q));
    if (matchedCard) {
      onSelectCard(matchedCard, "base");
      onOpenTab("Cards", { cardsMode: "catalog" });
      return;
    }
    if (q.includes("upgrade") || q.includes("resource")) onOpenTab("Cards", { cardsMode: "upgrades" });
    else if (q.includes("battle") || q.includes("match")) onOpenTab("Battles");
    else if (q.includes("clan")) onOpenTab("Clan");
    else if (q.includes("meta")) onOpenTab("Meta");
    else onOpenTab("Decks");
  }

  const doorsStrip = (
    <div className="ri-hub-doors" role="navigation" aria-label="Workspace categories">
      <button type="button" className="ri-hub-door is-decks" onClick={() => onOpenTab("Decks")}>
        <div className="ri-hub-door-art" aria-hidden="true">
          <GameDeckIcon size={44} />
        </div>
        <div className="ri-hub-door-copy">
          <strong>Decks</strong>
          <small>Finder · Most Syncing · Cycle</small>
        </div>
      </button>

      <button type="button" className="ri-hub-door is-cards" onClick={() => onOpenTab("Cards", { cardsMode: "catalog" })}>
        <div className="ri-hub-door-art" aria-hidden="true">
          <GameCardsIcon size={44} />
        </div>
        <div className="ri-hub-door-copy">
          <strong>Cards</strong>
          <small>Catalog · Upgrades · Resources</small>
        </div>
      </button>

      <button type="button" className="ri-hub-door is-battles" onClick={() => onOpenTab("Battles")}>
        <div className="ri-hub-door-art" aria-hidden="true">
          <GameBattleIcon size={44} />
        </div>
        <div className="ri-hub-door-copy">
          <strong>Battles</strong>
          <small>Lineups · Threats · Log</small>
        </div>
      </button>

      <button type="button" className="ri-hub-door is-clan" onClick={() => onOpenTab("Meta")}>
        <div className="ri-hub-door-art" aria-hidden="true">
          <GameClanShieldIcon size={44} />
        </div>
        <div className="ri-hub-door-copy">
          <strong>Clan &amp; Meta</strong>
          <small>Rankings · Matchups · Roster</small>
        </div>
      </button>
    </div>
  );

  // When player is already loaded, stay sleek & calm: Doors + compact Season Timer pill (no giant hero duplication)
  if (player) {
    return (
      <section className="ri-hub-compact" aria-label="Royaleon quick navigation">
        {doorsStrip}
        <div className="ri-hub-season-pill" aria-label="Next Clash Royale season countdown">
          <div className="ri-hub-season-meta">
            <Calendar size={14} aria-hidden="true" />
            <span>Next season begins in</span>
            <small>{countdown.nextLabel}</small>
          </div>
          <div className="ri-hub-season-digits">
            <span><strong>{countdown.days}</strong>d</span>
            <b>:</b>
            <span><strong>{countdown.hours}</strong>h</span>
            <b>:</b>
            <span><strong>{countdown.mins}</strong>m</span>
            <b>:</b>
            <span><strong>{countdown.secs}</strong>s</span>
          </div>
        </div>
      </section>
    );
  }

  // Guest / Empty State: Clean borderless cosmic landing hero
  return (
    <section className="ri-hub-hero-clean" aria-label="Royaleon Clash Royale Command Hub">
      <div className="ri-hub-hero-head">
        <span className="ri-hub-kicker">
          <Sparkles size={13} aria-hidden="true" /> Live Official Supercell API Suite
        </span>
        <h2 className="ri-hub-display-title">
          Clash Royale tools, <span>all in one place.</span>
        </h2>
      </div>

      {showcaseCards.length > 0 && (
        <div className="ri-hub-fan-arc" aria-label="Featured Evolution and Hero cards">
          {showcaseCards.map((card, idx) => {
            const center = Math.floor(showcaseCards.length / 2);
            const offset = idx - center;
            const showEvo = card.evo === true || (Boolean(card.evolutionImage) && idx % 2 === 1);
            const showHero = !showEvo && (card.hero === true || Boolean(card.heroImage));
            const form: "base" | "evolution" | "hero" = showEvo ? "evolution" : showHero ? "hero" : "base";
            const img = showEvo
              ? card.evolutionImage ?? card.image
              : showHero
                ? card.heroImage ?? card.image
                : card.image;
            return (
              <button
                key={card.id}
                type="button"
                className={
                  "ri-fan-arc-card " +
                  cardFrameClass({ ...card, active: form }) +
                  (idx === center ? " is-center" : "")
                }
                style={{ ["--fan-offset" as string]: offset }}
                title={card.name}
                onClick={() => {
                  onSelectCard(card, form);
                  onOpenTab("Cards", { cardsMode: "catalog" });
                }}
              >
                {(showEvo || showHero) && (
                  <span className={"ri-fan-crest " + (showEvo ? "is-evo" : "is-hero")}>
                    <CardFormIcon form={showEvo ? "evolution" : "hero"} className="ri-fan-crest-icon" decorative />
                  </span>
                )}
                {img && <img src={img} alt={card.name} loading="lazy" />}
                <CardBoostIconOverlay card={card} nowMs={nowMs} />
              </button>
            );
          })}
        </div>
      )}

      <form className="ri-hub-search-bar" onSubmit={handleHeroSubmit}>
        <Search size={17} aria-hidden="true" className="ri-hub-search-icon" />
        <input
          type="text"
          aria-label="Enter Player Tag, card name, or tool"
          placeholder="#YOURTAG, a tool or a card"
          value={heroInput}
          onChange={(e) => setHeroInput(e.target.value)}
        />
        <kbd className="ri-hub-slash-kbd" aria-hidden="true">/</kbd>
        <button type="submit" className="ri-hub-search-submit" disabled={loading} aria-label="Search or load">
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </form>
      {onOpenVault && (
        <button type="button" className="ri-hub-vault-pill" onClick={onOpenVault}>
          <KeyRound size={14} aria-hidden="true" />
          <span>Open Player Tag Vault ({vaultCount} stored · zero URL params)</span>
        </button>
      )}

      {doorsStrip}

      <div className="ri-hub-countdown-card" aria-label="Next Clash Royale season countdown">
        <div className="ri-hub-countdown-head">
          <Calendar size={14} aria-hidden="true" />
          <span>Next season begins in</span>
          <small>{countdown.nextLabel}</small>
        </div>
        <div className="ri-hub-clock-boxes">
          {[
            [countdown.days, "DAYS"],
            [countdown.hours, "HOURS"],
            [countdown.mins, "MIN"],
            [countdown.secs, "SEC"],
          ].map(([val, lbl]) => (
            <div className="ri-hub-clock-tile" key={lbl}>
              <strong>{val}</strong>
              <span>{lbl}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
