"use client";

import type { Card, Snapshot } from "../lib/model";
import { signatureSquad, type SignatureCard } from "../lib/playerSignature";
import { CharacterArt, useSignature } from "./CharacterArt";
import { Crown, Heart, Shield } from "./GameGlyphs";
import { GameBattleIcon, cardFrameClass } from "./GameIcons";
import { Fill } from "./ui";

const winRate = (entry: SignatureCard) => {
  const decided = entry.wins + entry.losses;
  return decided ? Math.round((100 * entry.wins) / decided) : null;
};

/** The player's favourite card on stage, with the regulars they field most standing beside it. */
export function SquadPanel({ player, onSelect }: { player: Snapshot; onSelect: (card: Card) => void }) {
  const { signature } = useSignature();
  if (!signature) return null;
  const squad = signatureSquad(signature, player.deck, 7);
  const lead = signature.favourite ?? squad[0];
  if (!lead) return null;
  const tower = signature.tower;
  const regulars = squad.filter((entry) => entry.card.id !== lead.card.id).slice(0, tower ? 5 : 6);
  const { battles } = signature;
  const leadRate = winRate(lead);

  return (
    <section className="ri-panel ri-squad" aria-labelledby="ri-squad-title">
      <button type="button" className={"ri-squad-lead " + cardFrameClass(lead.card)} onClick={() => onSelect(lead.card)}>
        <span className="ri-squad-burst" aria-hidden="true" />
        <CharacterArt name={lead.card.name} image={lead.card.image} eager />
        <span className="ri-squad-lead-copy">
          <small>{lead.favourite ? <Heart size={16} /> : <Crown size={16} />} {lead.favourite ? "Favourite card" : "Most used card"}</small>
          <strong>{lead.card.name}</strong>
          <span>
            <b>Lv {lead.card.level ?? "—"}</b>
            {lead.games > 0 && <b>{lead.games} of {battles} battles</b>}
            {leadRate != null && <b>{leadRate}% wins</b>}
          </span>
        </span>
      </button>

      <div className="ri-squad-side">
        <div className="ri-hq-head">
          <div>
            <h2 id="ri-squad-title"><GameBattleIcon size={24} /> {player.name}’s battle squad</h2>
            <p>{battles > 0 ? `Most used cards across the last ${battles} battles.` : "Cards in the current deck. Regulars take over after a few battles."}</p>
          </div>
        </div>
        <ul className="ri-squad-line">
          {regulars.map((entry) => {
            const rate = winRate(entry);
            return (
              <li key={entry.card.id}>
                <button
                  type="button"
                  className={"ri-squad-member " + cardFrameClass(entry.card)}
                  onClick={() => onSelect(entry.card)}
                  aria-label={`${entry.card.name}, level ${entry.card.level ?? "unknown"}${entry.games ? `, used in ${entry.games} of ${battles} battles` : ""}${rate != null ? `, ${rate}% wins` : ""}`}
                >
                  <span className="ri-squad-stage"><CharacterArt name={entry.card.name} image={entry.card.image} /></span>
                  <strong>{entry.card.name}</strong>
                  {entry.games > 0 ? (
                    <>
                      <span className="ri-squad-use" aria-hidden="true"><Fill pct={(100 * entry.games) / Math.max(1, battles)} /></span>
                      <small><span>{entry.games}×</span>{rate != null && <span className={rate >= 50 ? "is-win" : "is-loss"}>{rate}% wins</span>}</small>
                    </>
                  ) : <small>Lv {entry.card.level ?? "—"}</small>}
                </button>
              </li>
            );
          })}
          {tower && (
            <li>
              <button type="button" className={"ri-squad-member is-tower " + cardFrameClass(tower)} onClick={() => onSelect(tower)} aria-label={`Tower troop: ${tower.name}, level ${tower.level ?? "unknown"}`}>
                <span className="ri-squad-stage"><CharacterArt name={tower.name} image={tower.image} /></span>
                <strong>{tower.name}</strong>
                <small><span><Shield size={14} /> Tower troop</span></small>
              </button>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
