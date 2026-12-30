"use client";

import type { ReactNode } from "react";
import { Sparkles } from "./GameGlyphs";
import { resolveActiveBoost, type CardBoost, CARD_BOOST_LEVEL_ICON } from "../lib/cardBoost";
import type { Card } from "../lib/model";
import { useBoostClock } from "./CardBoostBadge";
import { CardFormIcon } from "./CardFormIcon";
import { ElixirIcon } from "./ElixirIcon";
import { CardImage } from "./ui";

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
  if (slot === "Wild") return "Evo / Hero";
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
 * 1 = Evolution, 2 = Hero, 3 = Evo / Hero, 4–8 = Standard.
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
      subLabel: "Evolution",
      tooltip: "Slot 1 — Evolution",
    };
  }
  if (card.specialSlot === "Hero") {
    return {
      kind: "hero",
      badgeLabel: "2 · Hero",
      badgeSlot: "Hero",
      state: "active",
      subLabel: "Hero",
      tooltip: "Slot 2 — Hero",
    };
  }
  if (card.specialSlot === "Wild") {
    return {
      kind: "wild",
      badgeLabel: (index === 1 ? "2" : "3") + " · Evo/Hero",
      badgeSlot: "Wild",
      state: "active",
      subLabel: "Evo / Hero",
      tooltip: "Slot 3 — Evo / Hero",
    };
  }
  if (card.specialSlot === "Evolved Champion") {
    return {
      kind: "evolved-champion",
      badgeLabel: "3 · Evo/Hero",
      badgeSlot: "Evolved Champion",
      state: "active",
      subLabel: "Evo / Hero",
      tooltip: "Slot 3 — Evo / Hero",
    };
  }

  if (!hasEvolvedChamp && index === 0) {
    return {
      kind: "evolution",
      badgeLabel: "1 · Evo",
      badgeSlot: "Evolution",
      state: "open",
      subLabel: "Evolution",
      tooltip: "Slot 1 — Evolution",
    };
  }
  if (!hasEvolvedChamp && index === 1) {
    return {
      kind: "hero",
      badgeLabel: "2 · Hero",
      badgeSlot: "Hero",
      state: "open",
      subLabel: "Hero",
      tooltip: "Slot 2 — Hero",
    };
  }
  if (index === 2) {
    return {
      kind: "wild",
      badgeLabel: "3 · Evo/Hero",
      badgeSlot: "Wild",
      state: "open",
      subLabel: "Evo / Hero",
      tooltip: "Slot 3 — Evo / Hero",
    };
  }

  return {
    kind: "",
    badgeLabel: "",
    state: "standard",
    subLabel: "Standard",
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
  boost = null,
}: {
  slotInfo: ResolvedSlotInfo;
  levelLabel?: string | null;
  capped?: boolean;
  boost?: CardBoost | null;
}) {
  const boostTitle = boost ? `BOOSTED · Level ${boost.level}` : undefined;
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
          <span>
            {slotInfo.badgeLabel.startsWith("3 · ") ? (
              <>
                <span className="ri-overview-slot-prefix">3 · </span>
                {slotInfo.badgeLabel.slice(4)}
              </>
            ) : (
              slotInfo.badgeLabel
            )}
          </span>
        </span>
      ) : (
        <span className="ri-overview-slot-spacer" aria-hidden="true" />
      )}
      {boost ? (
        <span
          className="ri-overview-level-pill is-boosted"
          title={boostTitle}
          aria-label={boostTitle}
        >
          <img
            src={CARD_BOOST_LEVEL_ICON}
            alt=""
            className="ri-overview-boost-icon"
            aria-hidden="true"
          />
          <span>{levelLabel ? `${levelLabel} → Lv ${boost.level}` : `Lv ${boost.level}`}</span>
        </span>
      ) : levelLabel != null && (
        <span className={"ri-overview-level-pill" + (capped ? " is-capped" : "")}>
          {levelLabel}
        </span>
      )}
    </div>
  );
}

/** One card of a deck: big art with its cost, slot and level on it, then the name. */
export function DeckTile({
  card,
  index,
  evoChamp,
  className = "",
  title,
  note,
  overlay,
  action,
}: {
  card: Card;
  index: number;
  /** The deck also fields an evolved Champion, which moves the special slots. */
  evoChamp: boolean;
  className?: string;
  title?: string;
  note?: ReactNode;
  overlay?: ReactNode;
  action?: ReactNode;
}) {
  const slot = resolveDeckSlot(card, index, evoChamp);
  const art = activeCardArt(card);
  const boost = card.boost;
  return (
    <div className={"ri-tile" + deckSlotStateClasses(slot) + (card.owned ? "" : " is-locked") + (className ? " " + className : "")} title={title ?? (slot.tooltip || undefined)}>
      <div className="ri-tile-art">
        {art && <CardImage src={art} fallback={card.image} alt="" />}
        {!card.tower && <span className="ri-cost"><ElixirIcon cost={card.elixir} size={28} decorative /></span>}
        {slot.badgeSlot && <span className={"ri-tile-slot is-" + slot.kind}><SlotBadgeIcon slot={slot.badgeSlot} /></span>}
        <span className={"ri-tile-level" + (boost ? " is-boosted" : "")}>
          {card.owned ? (boost ? `Lv ${card.level ?? "?"} → ${boost.level}` : `Level ${card.level ?? "?"}`) : "Locked"}
        </span>
        {overlay}
      </div>
      <strong>{card.name}</strong>
      {note && <small>{note}</small>}
      {action}
    </div>
  );
}

export function DeckSlotGrid({
  cards,
  select,
  active,
  renderArt,
  subLabel,
  boostNowMs,
}: {
  cards: Card[];
  select?: (card: Card) => void;
  active?: number;
  renderArt: (card: Card, form: "base" | "evolution" | "hero") => ReactNode;
  subLabel?: (card: Card, info: ResolvedSlotInfo) => string;
  boostNowMs?: number;
}) {
  const nowMs = useBoostClock(cards, boostNowMs);
  const hasEvoChamp = cards.some((c) => c.specialSlot === "Evolved Champion");
  return (
    <div className="ri-deck-grid">
      {cards.map((c, index) => {
        const slot = resolveDeckSlot(c, index, hasEvoChamp);
        const form = c.active === "evolution" ? "evolution" : c.active === "hero" ? "hero" : "base";
        const extraSub = subLabel ? subLabel(c, slot) : "";
        const activeBoost = resolveActiveBoost(c, nowMs);
        return (
          <button
            type="button"
            key={c.id}
            title={slot.tooltip || undefined}
            className={
              "ri-deck-tile" +
              (active === c.id ? " is-selected" : "") +
              deckSlotStateClasses(slot) +
              (activeBoost ? " is-boosted" : "")
            }
            onClick={() => select?.(c)}
            disabled={!select}
            aria-pressed={select && active !== undefined ? active === c.id : undefined}
            aria-label={c.name + ", level " + (c.level ?? "unknown") + (activeBoost ? ", boosted to level " + activeBoost.level : "")}
          >
            <DeckTileHead slotInfo={slot} levelLabel={"Lv " + (c.level ?? "?")} boost={activeBoost} />
            {renderArt(c, form)}
            <strong>{c.name}</strong>
            <small>{c.specialSlot ? slot.subLabel : extraSub || slot.subLabel}</small>
          </button>
        );
      })}
    </div>
  );
}
