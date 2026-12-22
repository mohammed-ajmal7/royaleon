"use client";

import { useMemo } from "react";
import { ChevronRight, Swords } from "lucide-react";
import type { Battle, Card } from "../lib/model";

interface ThreatSummary {
  name: string;
  count: number;
  wins: number;
  losses: number;
  image?: string;
  elixir: number | null;
}

function summarizeThreats(battles: Battle[], limit = 8): ThreatSummary[] {
  const byName = new Map<string, ThreatSummary>();
  for (const battle of battles) {
    const seen = new Map<string, Card>();
    for (const opp of battle.opponent) {
      for (const card of opp.cards) {
        if (!seen.has(card.name)) seen.set(card.name, card);
      }
    }
    for (const [name, card] of seen.entries()) {
      const existing = byName.get(name) ?? {
        name,
        count: 0,
        wins: 0,
        losses: 0,
        image: card.image,
        elixir: card.elixir,
      };
      existing.count += 1;
      if (battle.outcome === "win") existing.wins += 1;
      else if (battle.outcome === "loss") existing.losses += 1;
      if (!existing.image && card.image) existing.image = card.image;
      if (existing.elixir == null && card.elixir != null) existing.elixir = card.elixir;
      byName.set(name, existing);
    }
  }
  return Array.from(byName.values())
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** Visual breakdown of opponent cards encountered most frequently across recent battles. */
export function OpponentThreatsPanel({
  battles,
  onOpenMeta,
}: {
  battles: Battle[];
  onOpenMeta?: () => void;
}) {
  const threats = useMemo(() => summarizeThreats(battles, 8), [battles]);
  if (!threats.length) return null;

  const totalMatches = battles.length;

  return (
    <section className="ri-panel ri-revamp-encounters" aria-label="Opponent threats">
      <div className="ri-revamp-encounters-head">
        <div className="ri-bi-title-wrap">
          <span className="ri-bi-title-icon is-threat" aria-hidden="true">
            <Swords size={16} />
          </span>
          <div>
            <h2>Opponent threats <span className="ri-count-pill">{threats.length}</span></h2>
            <p>Most frequent enemy cards across {totalMatches} {totalMatches === 1 ? "battle" : "battles"}</p>
          </div>
        </div>
        {onOpenMeta && (
          <button type="button" className="ri-text-button" onClick={onOpenMeta}>
            Meta leaderboards <ChevronRight size={14} />
          </button>
        )}
      </div>

      <div className="ri-threat-grid">
        {threats.map((item) => {
          const sharePct = totalMatches > 0 ? Math.round((item.count / totalMatches) * 100) : 0;
          const decided = item.wins + item.losses;
          const wr = decided > 0 ? Math.round((item.wins / decided) * 100) : null;
          return (
            <div className="ri-threat-card" key={item.name}>
              <div className="ri-threat-art">
                {item.image ? (
                  <img src={item.image} alt={item.name} loading="lazy" />
                ) : (
                  <Swords size={16} aria-hidden="true" />
                )}
                {item.elixir != null && (
                  <span className="ri-threat-elixir">{item.elixir}</span>
                )}
              </div>
              <div className="ri-threat-body">
                <div className="ri-threat-top">
                  <strong>{item.name}</strong>
                  <span className="ri-threat-count">{item.count}×</span>
                </div>
                <div className="ri-threat-bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, Math.max(8, sharePct))}%` }} />
                </div>
                <div className="ri-threat-meta">
                  <span>{sharePct}% rate</span>
                  {wr != null && (
                    <span className={"ri-threat-wr " + (wr >= 50 ? "is-win" : "is-loss")}>
                      {wr}% vs
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
