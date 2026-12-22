"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { deckLink } from "../lib/engine";
import { resolveActiveBoost } from "../lib/cardBoost";
import type { Card } from "../lib/model";
import { useBoostClock } from "./CardBoostBadge";
import {
  cardSlotKind,
  cardSlotLabel,
  DeckTileHead,
  deckSlotStateClasses,
  resolveDeckSlot,
  SlotBadgeIcon,
} from "./DeckSlotUI";

export type OverviewCardForm = "base" | "evolution" | "hero";

export function overviewSlotKind(slot?: Card["specialSlot"]): string {
  return cardSlotKind(slot);
}

export function overviewSlotLabel(slot?: Card["specialSlot"]): string {
  return cardSlotLabel(slot);
}

export function OverviewSlotSummaryChips({ cards }: { cards: Card[] }) {
  const hasEvolvedChamp = cards.some(c => c.specialSlot === "Evolved Champion");
  if (hasEvolvedChamp) {
    return (
      <>
        {cards
          .filter(c => c.specialSlot)
          .map(c => (
            <span
              key={c.id}
              className={"ri-overview-deck-chip ri-overview-slot-summary is-" + cardSlotKind(c.specialSlot)}
              title={c.specialSlot + " slot"}
            >
              <SlotBadgeIcon slot={c.specialSlot} />
              <span>{cardSlotLabel(c.specialSlot)}: {c.name}</span>
            </span>
          ))}
      </>
    );
  }

  const slotDefs: Array<{
    slot: "Evolution" | "Hero" | "Wild";
    kind: string;
    short: string;
    openText: string;
    tooltip: string;
  }> = [
    {
      slot: "Evolution",
      kind: "evolution",
      short: "1 · Evolution",
      openText: "1 · Evolution: Open",
      tooltip: "Slot 1 — Evolution",
    },
    {
      slot: "Hero",
      kind: "hero",
      short: "2 · Hero",
      openText: "2 · Hero: Open",
      tooltip: "Slot 2 — Hero",
    },
    {
      slot: "Wild",
      kind: "wild",
      short: "3 · Evo / Hero",
      openText: "3 · Evo / Hero: Open",
      tooltip: "Slot 3 — Evo / Hero",
    },
  ];

  return (
    <>
      {slotDefs.map(def => {
        const assigned = cards.find(c => c.specialSlot === def.slot);
        return (
          <span
            key={def.slot}
            title={def.tooltip}
            className={
              "ri-overview-deck-chip ri-overview-slot-summary is-" +
              def.kind +
              (assigned ? " is-active" : " is-open")
            }
          >
            <SlotBadgeIcon slot={def.slot} />
            <span>{assigned ? `${def.short}: ${assigned.name}` : def.openText}</span>
          </span>
        );
      })}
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
  boostNowMs,
}: {
  cards: Card[];
  cap?: number;
  select: (card: Card) => void;
  renderArt: (card: Card, form: OverviewCardForm) => ReactNode;
  boostNowMs?: number;
}) {
  const nowMs = useBoostClock(cards, boostNowMs);
  const hasEvolvedChamp = cards.some(c => c.specialSlot === "Evolved Champion");
  return (
    <div className="ri-deck-grid ri-overview-deck-grid">
      {cards.map((c, index) => {
        const slotInfo = resolveDeckSlot(c, index, hasEvolvedChamp);
        const form: OverviewCardForm =
          c.active === "evolution" ? "evolution" : c.active === "hero" ? "hero" : "base";
        const isCapped = cap != null && c.level != null && c.level >= cap;
        const activeBoost = resolveActiveBoost(c, nowMs);

        return (
          <button
            type="button"
            key={c.id}
            title={slotInfo.tooltip || undefined}
            className={
              "ri-deck-tile ri-overview-deck-card" +
              deckSlotStateClasses(slotInfo) +
              (activeBoost ? " is-boosted" : "")
            }
            onClick={() => select(c)}
            aria-label={
              c.name +
              ", level " +
              (c.level ?? "unknown") +
              (activeBoost ? ", boosted to level " + activeBoost.level : "") +
              (c.elixir != null ? ", " + c.elixir + " elixir" : "") +
              (slotInfo.badgeLabel ? ", " + slotInfo.badgeLabel + " slot (" + slotInfo.state + ")" : "")
            }
          >
            <DeckTileHead slotInfo={slotInfo} levelLabel={"Lv " + (c.level ?? "?")} capped={isCapped} boost={activeBoost} />
            {renderArt(c, form)}
            <div className="ri-overview-deck-card-body">
              <strong>{c.name}</strong>
              <small className="ri-overview-deck-card-sub">{slotInfo.subLabel}</small>
            </div>
          </button>
        );
      })}
    </div>
  );
}
