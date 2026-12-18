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

type ResolvedSlotInfo = {
  kind: string;
  badgeLabel: string;
  badgeSlot?: Card["specialSlot"];
  state: "active" | "open" | "standard";
  subLabel: string;
  tooltip: string;
};

function resolveOverviewSlot(card: Card, index: number, hasEvolvedChamp: boolean): ResolvedSlotInfo {
  if (card.specialSlot === "Evolution") {
    return {
      kind: "evolution",
      badgeLabel: "1 · Evo",
      badgeSlot: "Evolution",
      state: "active",
      subLabel: "Evo active",
      tooltip: "Slot 1 — Evolution Slot (holds an Evolution card)",
    };
  }
  if (card.specialSlot === "Hero") {
    return {
      kind: "hero",
      badgeLabel: "2 · Hero",
      badgeSlot: "Hero",
      state: "active",
      subLabel: card.active === "hero" ? "Hero active" : "Champion",
      tooltip: "Slot 2 — Hero Slot (holds a Hero or Champion card)",
    };
  }
  if (card.specialSlot === "Wild") {
    const activeForm =
      card.active === "evolution"
        ? "Wild · Evo"
        : card.active === "hero"
          ? "Wild · Hero"
          : card.active === "champion"
            ? "Wild · Champ"
            : "Wild active";
    return {
      kind: "wild",
      badgeLabel: (index === 1 ? "2" : "3") + " · Wild",
      badgeSlot: "Wild",
      state: "active",
      subLabel: activeForm,
      tooltip: "Slot 3 — Wild Slot (flexible slot for any eligible Evolution or Hero card)",
    };
  }
  if (card.specialSlot === "Evolved Champion") {
    return {
      kind: "evolved-champion",
      badgeLabel: "3 · Evo Champ",
      badgeSlot: "Evolved Champion",
      state: "active",
      subLabel: "Evo Champion",
      tooltip: "Evolved Champion in special slot 3",
    };
  }

  if (!hasEvolvedChamp && index === 0) {
    return {
      kind: "evolution",
      badgeLabel: "1 · Evo",
      badgeSlot: "Evolution",
      state: "open",
      subLabel: card.evo === true ? "Evo unlocked" : "Open Evo slot",
      tooltip: "Slot 1 — Evolution Slot (holds an Evolution card)",
    };
  }
  if (!hasEvolvedChamp && index === 1) {
    return {
      kind: "hero",
      badgeLabel: "2 · Hero",
      badgeSlot: "Hero",
      state: "open",
      subLabel: card.hero === true ? "Hero unlocked" : "Open Hero slot",
      tooltip: "Slot 2 — Hero Slot (holds a Hero card)",
    };
  }
  if (index === 2) {
    return {
      kind: "wild",
      badgeLabel: "3 · Wild",
      badgeSlot: "Wild",
      state: "open",
      subLabel:
        card.evo === true
          ? "Evo · Open Wild"
          : card.hero === true
            ? "Hero · Open Wild"
            : "Evo / Hero slot",
      tooltip: "Slot 3 — Wild Slot (accepts any eligible Evolution or Hero card)",
    };
  }

  return {
    kind: "",
    badgeLabel: "",
    state: "standard",
    subLabel:
      card.evo === true && card.hero === true
        ? "Evo & Hero unlocked"
        : card.evo === true
          ? "Evo unlocked"
          : card.hero === true
            ? "Hero unlocked"
            : "Standard",
    tooltip: "",
  };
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
              className={"ri-overview-deck-chip ri-overview-slot-summary is-" + overviewSlotKind(c.specialSlot)}
              title={c.specialSlot + " slot"}
            >
              <SlotBadgeIcon slot={c.specialSlot} />
              <span>{overviewSlotLabel(c.specialSlot)}: {c.name}</span>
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
      short: "1 · Evo",
      openText: "1 · Evo: Open",
      tooltip: "Slot 1 — Evolution Slot (holds an Evolution card)",
    },
    {
      slot: "Hero",
      kind: "hero",
      short: "2 · Hero",
      openText: "2 · Hero: Open",
      tooltip: "Slot 2 — Hero Slot (holds a Hero card)",
    },
    {
      slot: "Wild",
      kind: "wild",
      short: "3 · Wild",
      openText: "3 · Wild: Evo / Hero",
      tooltip: "Slot 3 — Wild Slot (flexible slot accepting an eligible Evolution or Hero card)",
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
}: {
  cards: Card[];
  cap?: number;
  select: (card: Card) => void;
  renderArt: (card: Card, form: OverviewCardForm) => ReactNode;
}) {
  const hasEvolvedChamp = cards.some(c => c.specialSlot === "Evolved Champion");
  return (
    <div className="ri-deck-grid ri-overview-deck-grid">
      {cards.map((c, index) => {
        const slotInfo = resolveOverviewSlot(c, index, hasEvolvedChamp);
        const form: OverviewCardForm =
          c.active === "evolution" ? "evolution" : c.active === "hero" ? "hero" : "base";
        const isCapped = cap != null && c.level != null && c.level >= cap;

        return (
          <button
            type="button"
            key={c.id}
            title={slotInfo.tooltip || undefined}
            className={
              "ri-deck-tile ri-overview-deck-card" +
              (slotInfo.kind ? " is-slot-" + slotInfo.kind : "") +
              (slotInfo.state === "active"
                ? " is-slot-active"
                : slotInfo.state === "open"
                  ? " is-slot-open"
                  : "")
            }
            onClick={() => select(c)}
            aria-label={
              c.name +
              ", level " +
              (c.level ?? "unknown") +
              (c.elixir != null ? ", " + c.elixir + " elixir" : "") +
              (slotInfo.badgeLabel ? ", " + slotInfo.badgeLabel + " slot (" + slotInfo.state + ")" : "")
            }
          >
            <div className="ri-overview-deck-card-head">
              {slotInfo.badgeLabel ? (
                <span
                  className={
                    "ri-overview-slot-pill is-" +
                    slotInfo.kind +
                    (slotInfo.state === "open" ? " is-open" : "")
                  }
                >
                  <SlotBadgeIcon slot={slotInfo.badgeSlot} />
                  <span>{slotInfo.badgeLabel}</span>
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
              <small className="ri-overview-deck-card-sub">{slotInfo.subLabel}</small>
            </div>
          </button>
        );
      })}
    </div>
  );
}
