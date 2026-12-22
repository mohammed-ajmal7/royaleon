"use client";

import { ArrowUpRight, Droplet, Layers } from "lucide-react";
import type { Battle, Card } from "../lib/model";
import { formatBattleDate, formatBattleMode } from "../lib/battlePresentation";

function avgElixir(cards: Card[]): string | null {
  const costs = cards
    .map((c) => c.elixir)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (!costs.length) return null;
  return (costs.reduce((sum, v) => sum + v, 0) / costs.length).toFixed(1);
}

/** Rich match metadata strip + deck copy action shown inside expanded 1v1 battle details. */
export function BattleMatchContext({
  battle,
  opponentName,
  onUseDeck,
}: {
  battle: Battle;
  opponentName: string;
  onUseDeck?: (cards: Card[]) => void;
}) {
  const ownCards = battle.team[0]?.cards ?? [];
  const oppCards = battle.opponent[0]?.cards ?? [];
  const ownAvg = avgElixir(ownCards);
  const oppAvg = avgElixir(oppCards);

  return (
    <div className="ri-battle-match-context" aria-label="Match details">
      <div>
        <small>Opponent</small>
        <strong>{opponentName}</strong>
      </div>
      <div>
        <small>Mode</small>
        <strong>{formatBattleMode(battle.mode, false)}</strong>
      </div>
      <div>
        <small>Date</small>
        <strong>{formatBattleDate(battle.time)}</strong>
      </div>
      {(ownAvg || oppAvg) && (
        <div>
          <small>Avg elixir</small>
          <strong className="ri-inline-metric">
            <Droplet size={12} aria-hidden="true" />
            {ownAvg ?? "—"} vs {oppAvg ?? "—"}
          </strong>
        </div>
      )}
      {onUseDeck && oppCards.length === 8 && (
        <button
          type="button"
          className="ri-battle-copy-opp"
          onClick={() => onUseDeck(oppCards)}
        >
          <Layers size={12} aria-hidden="true" />
          <span>Try opponent deck</span>
          <ArrowUpRight size={12} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
