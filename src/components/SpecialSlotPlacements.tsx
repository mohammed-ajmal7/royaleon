"use client";

import type { Card } from "../lib/model";
import { assignSpecialSlots } from "../lib/specialDeckSlots";

const SLOT_ORDER = ["Evolution", "Hero", "Wild"] as const;

export function SpecialSlotPlacements({ cards }: { cards: Card[] }) {
  const assignments = assignSpecialSlots(cards);
  return <section className="ri-special-placements" aria-label="Automatic special slot assignments">
    <div className="ri-special-placements-heading">
      <strong>Special slots · automatically assigned</strong>
      <span>Only cards in this 8-card deck are considered</span>
    </div>
    <div className="ri-special-placements-grid">
      {SLOT_ORDER.map(slot => {
        const assignment = assignments.find(item => item.slot === slot);
        const card = assignment ? cards.find(item => item.id === assignment.cardId) : undefined;
        const image = card && assignment?.form === "evolution" ? card.evolutionImage ?? card.image :
          card && assignment?.form === "hero" ? card.heroImage ?? card.image : card?.image;
        return <div className={"ri-special-placement"+(card?" is-filled":" is-empty")} key={slot}>
          <span className="ri-special-placement-slot">{slot} slot</span>
          {card ? <>
            <div className="ri-special-placement-card">
              {image ? <img src={image} alt="" loading="lazy"/> : <span className="ri-special-placement-fallback">{card.name.slice(0,1)}</span>}
            </div>
            <strong>{card.name}</strong>
            <small>{assignment?.form === "evolution" ? "Evolution" : assignment?.form === "hero" ? "Hero" : "Champion"}</small>
          </> : <>
            <div className="ri-special-placement-card is-placeholder">—</div>
            <strong>Not available</strong>
            <small>No eligible card in this deck</small>
          </>}
        </div>;
      })}
    </div>
    <p className="ri-special-placements-note">Royaleon applies these assignments whenever this deck is selected. This updates the app’s deck setup, not your Clash Royale account.</p>
  </section>;
}
