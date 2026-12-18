"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, Sparkles } from "lucide-react";
import { deckLink } from "../lib/engine";
import type { Card } from "../lib/model";
import { CardFormIcon } from "./CardFormIcon";

export type OverviewCardForm = "base" | "evolution" | "hero";

export function overviewSlotKind(slot?: Card["specialSlot"]): string {
  if (slot === "Evolution") return "evolution";
  if (slot === "Hero") return "hero";
  if (slot === "Wild") return "wild";
  if (slot === "Evolved Champion") return "evolved-champion";
  return "";
}

export function overviewSlotLabel(slot?: Card["specialSlot"]): string {
  if (slot === "Evolved Champion") return "Evo Champ";
  return slot ?? "";
}

function SlotBadgeIcon({ slot }: { slot?: Card["specialSlot"] }) {
  if (slot === "Evolution" || slot === "Evolved Champion") {
    return <CardFormIcon form="evolution" className="ri-overview-slot-icon" decorative />;
  }
  if (slot === "Hero") {
    return <CardFormIcon form="hero" className="ri-overview-slot-icon" decorative />;
  }
  if (slot === "Wild") {
    return <Sparkles size={11} aria-hidden="true" />;
  }
  return null;
}

export function OverviewSlotSummaryChips({ cards }: { cards: Card[] }) {
  return (
    <>
      {cards
        .filter(c => c.specialSlot)
        .map(c => (
          <span
            key={c.id}
            className={"ri-overview-deck-chip ri-overview-slot-summary is-" + overviewSlotKind(c.specialSlot)}
          >
            <SlotBadgeIcon slot={c.specialSlot} />
            <span>{overviewSlotLabel(c.specialSlot)}: {c.name}</span>
          </span>
        ))}
    </>
  );
}

export function OverviewDeckShareActions({ cards }: { cards: Card[] }) {
  const [copied, setCopied] = useState(false);
  if (cards.length !== 8) return null;

  const url = deckLink(cards);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={"ri-overview-action" + (copied ? " is-copied" : "")}
        onClick={() => {
          void copyLink();
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        <span>{copied ? "Copied link" : "Copy deck"}</span>
      </button>
      <a href={url} className="ri-overview-action" target="_blank" rel="noreferrer">
        <span>Open</span>
        <ExternalLink size={14} />
      </a>
    </>
  );
}

export function OverviewCurrentDeck({
  cards,
  cap,
  select,
  renderArt,
}: {
  cards: Card[];
  cap?: number;
  select: (card: Card) => void;
  renderArt: (card: Card, form: OverviewCardForm) => ReactNode;
}) {
  return (
    <div className="ri-deck-grid ri-overview-deck-grid">
      {cards.map(c => {
        const slotKind = overviewSlotKind(c.specialSlot);
        const slotLabel = overviewSlotLabel(c.specialSlot);
        const form: OverviewCardForm =
          c.active === "evolution" ? "evolution" : c.active === "hero" ? "hero" : "base";
        const isCapped = cap != null && c.level != null && c.level >= cap;
        const statusText = c.specialSlot
          ? c.specialSlot + " slot"
          : c.evo === true && c.hero === true
            ? "Evo & Hero unlocked"
            : c.evo === true
              ? "Evo unlocked"
              : c.hero === true
                ? "Hero unlocked"
                : "Standard";

        return (
          <button
            type="button"
            key={c.id}
            className={"ri-deck-tile ri-overview-deck-card" + (slotKind ? " is-slot-" + slotKind : "")}
            onClick={() => select(c)}
            aria-label={
              c.name +
              ", level " +
              (c.level ?? "unknown") +
              (c.elixir != null ? ", " + c.elixir + " elixir" : "") +
              (c.specialSlot ? ", " + c.specialSlot + " slot" : "")
            }
          >
            <div className="ri-overview-deck-card-head">
              {slotLabel ? (
                <span className={"ri-overview-slot-pill is-" + slotKind}>
                  <SlotBadgeIcon slot={c.specialSlot} />
                  <span>{slotLabel}</span>
                </span>
              ) : (
                <span className="ri-overview-slot-spacer" aria-hidden="true" />
              )}
              <span className={"ri-overview-level-pill" + (isCapped ? " is-capped" : "")}>
                Lv {c.level ?? "?"}
              </span>
            </div>
            {renderArt(c, form)}
            <div className="ri-overview-deck-card-body">
              <strong>{c.name}</strong>
              <small className="ri-overview-deck-card-sub">{statusText}</small>
            </div>
          </button>
        );
      })}
    </div>
  );
}
