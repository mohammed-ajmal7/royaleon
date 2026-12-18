"use client";

import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import type { Card } from "../lib/model";
import { CardFormIcon } from "./CardFormIcon";

export type ResolvedSlotInfo = {
  kind: "" | "evolution" | "hero" | "wild" | "evolved-champion";
  badgeLabel: string;
  badgeSlot?: Card["specialSlot"];
  state: "active" | "open" | "standard";
  subLabel: string;
  tooltip: string;
};

export function cardSlotKind(slot?: Card["specialSlot"]): ResolvedSlotInfo["kind"] {
  if (slot === "Evolution") return "evolution";
  if (slot === "Hero") return "hero";
  if (slot === "Wild") return "wild";
  if (slot === "Evolved Champion") return "evolved-champion";
  return "";
}

export function cardSlotLabel(slot?: Card["specialSlot"]): string {
  if (slot === "Evolved Champion") return "Evo Champ";
  return slot ?? "";
}

/** Returns artwork matching the card's active Evolution/Hero form when available. */
export function activeCardArt(card: Card): string | undefined {
  if (card.active === "evolution" && card.evolutionImage) return card.evolutionImage;
  if (card.active === "hero" && card.heroImage) return card.heroImage;
  return card.image;
}

/**
 * Resolves Clash Royale's canonical first-3 special slot identity for any 8-card deck:
 * 1 = Evolution Slot, 2 = Hero Slot, 3 = Wild Slot (Evo or Hero), 4–8 = Standard.
 */
export function resolveDeckSlot(
  card: Card,
  index: number,
  hasEvolvedChamp: boolean,
): ResolvedSlotInfo {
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
      tooltip: "Slot 3 — Wild Slot (flexible slot accepting any eligible Evolution or Hero card)",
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

export function deckSlotStateClasses(info: ResolvedSlotInfo): string {
  return (
    (info.kind ? " is-slot-" + info.kind : "") +
    (info.state === "active"
      ? " is-slot-active"
      : info.state === "open"
        ? " is-slot-open"
        : "")
  );
}

export function SlotBadgeIcon({ slot }: { slot?: Card["specialSlot"] }) {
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

export function DeckTileHead({
  slotInfo,
  levelLabel,
  capped = false,
}: {
  slotInfo: ResolvedSlotInfo;
  levelLabel?: string | null;
  capped?: boolean;
}) {
  return (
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
      {levelLabel != null && (
        <span className={"ri-overview-level-pill" + (capped ? " is-capped" : "")}>
          {levelLabel}
        </span>
      )}
    </div>
  );
}

export function DeckSlotGrid({
  cards,
  select,
  active,
  renderArt,
  subLabel,
}: {
  cards: Card[];
  select?: (card: Card) => void;
  active?: number;
  renderArt: (card: Card, form: "base" | "evolution" | "hero") => ReactNode;
  subLabel?: (card: Card, info: ResolvedSlotInfo) => string;
}) {
  const hasEvoChamp = cards.some((c) => c.specialSlot === "Evolved Champion");
  return (
    <div className="ri-deck-grid">
      {cards.map((c, index) => {
        const slot = resolveDeckSlot(c, index, hasEvoChamp);
        const form = c.active === "evolution" ? "evolution" : c.active === "hero" ? "hero" : "base";
        const extraSub = subLabel ? subLabel(c, slot) : "";
        return (
          <button
            type="button"
            key={c.id}
            title={slot.tooltip || undefined}
            className={"ri-deck-tile" + (active === c.id ? " is-selected" : "") + deckSlotStateClasses(slot)}
            onClick={() => select?.(c)}
            disabled={!select}
            aria-pressed={select && active !== undefined ? active === c.id : undefined}
            aria-label={c.name + ", level " + (c.level ?? "unknown")}
          >
            <DeckTileHead slotInfo={slot} levelLabel={"Lv " + (c.level ?? "?")} />
            {renderArt(c, form)}
            <strong>{c.name}</strong>
            <small>{c.specialSlot ? slot.subLabel : extraSub || slot.subLabel}</small>
          </button>
        );
      })}
    </div>
  );
}
