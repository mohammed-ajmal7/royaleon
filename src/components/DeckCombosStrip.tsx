import { Handshake, AlertTriangle } from "./GameGlyphs";
import type { DeckComboSummary } from "../lib/deckComboEngine";

type Props = {
  summary: DeckComboSummary | null | undefined;
  compact?: boolean;
};

/**
 * Shared Teamwork & Combo badge strip used across all 3 deck builders
 * (Global Deck Finder, Favourite Card Builder, Collection Builder).
 */
export function DeckCombosStrip({ summary, compact = false }: Props) {
  if (!summary) return null;
  if (summary.combos.length === 0 && summary.conflicts.length === 0) return null;

  return (
    <div
      className={"ri-combo-strip" + (compact ? " is-compact" : "")}
      aria-label="Deck teamwork and combos"
    >
      <div className="ri-combo-strip-head">
        <span className="ri-combo-strip-title">
          <Handshake size={14} aria-hidden="true" />
          <strong>Teamwork &amp; Combos</strong>
        </span>
        <span className="ri-combo-score-pill">
          {summary.comboScore.toFixed(0)}/100 · {summary.strongPairCount}{" "}
          {summary.strongPairCount === 1 ? "combo link" : "combo links"}
        </span>
      </div>

      {summary.combos.length > 0 && (
        <ul className="ri-combo-list">
          {summary.combos.slice(0, compact ? 4 : 6).map((combo) => (
            <li key={combo.id} className="ri-combo-item" title={combo.reason}>
              <span className="ri-combo-cat">{combo.category}</span>
              <strong>{combo.title}</strong>
              {!compact && <small>{combo.reason}</small>}
            </li>
          ))}
        </ul>
      )}

      {summary.conflicts.length > 0 && (
        <div className="ri-combo-conflicts">
          {summary.conflicts.map((conflict) => (
            <span key={conflict} className="ri-combo-conflict-pill">
              <AlertTriangle size={12} aria-hidden="true" /> {conflict}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
