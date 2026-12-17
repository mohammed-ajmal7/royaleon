"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import type { Card } from "../lib/model";

export type UpgradeCandidate = {
  card: Card;
  score: number;
  inSelectedDeck: boolean;
  reason: string;
};

/** Ranks owned under-cap cards to prioritize active deck slots, win conditions, and spells. */
export function rankUpgradePriorities(cards: Card[], deck: Card[], cap: number): UpgradeCandidate[] {
  const deckIds = new Set(deck.map((d) => d.id));
  return cards
    .filter((c) => !c.tower && c.level != null && c.level < cap)
    .map((card) => {
      const inSelectedDeck = deckIds.has(card.id);
      const isWinCon = card.roles.includes("Win condition");
      const isSpell = card.roles.includes("Spell");
      const gap = cap - (card.level ?? cap);
      const score = (inSelectedDeck ? 50 : 0) + (isWinCon ? 15 : 0) + (isSpell ? 15 : 0) + gap * 2;
      const tags: string[] = [];
      if (inSelectedDeck) tags.push("Active deck");
      if (isWinCon) tags.push("Win condition");
      if (isSpell) tags.push("Spell");
      if (!tags.length) tags.push(`${gap} lvls below cap`);
      return {
        card,
        score,
        inSelectedDeck,
        reason: tags.join(" · "),
      };
    })
    .sort((a, b) => b.score - a.score || (a.card.level ?? 0) - (b.card.level ?? 0));
}

type SavedResources = {
  gold: number;
  wildCards: number;
  shards: number;
};

/** Upgrade planner prioritizing owned cards in your selected deck and optional resource notes. */
export function UpgradePriorityPanel({
  playerTag,
  cards,
  deck,
  cap,
  onSelectCard,
}: {
  playerTag: string;
  cards: Card[];
  deck: Card[];
  cap: number;
  onSelectCard: (card: Card) => void;
}) {
  const [resource, setResource] = useState<SavedResources>({ gold: 0, wildCards: 0, shards: 0 });
  const [savedNotice, setSavedNotice] = useState("");
  const [onlyDeck, setOnlyDeck] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("ri-preferences:" + playerTag);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { resource?: Partial<SavedResources> };
      if (parsed?.resource) {
        setResource({
          gold: Math.max(0, Number(parsed.resource.gold) || 0),
          wildCards: Math.max(0, Number(parsed.resource.wildCards) || 0),
          shards: Math.max(0, Number(parsed.resource.shards) || 0),
        });
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [playerTag]);

  function saveResources() {
    try {
      window.localStorage.setItem("ri-preferences:" + playerTag, JSON.stringify({ version: 1, resource }));
      setSavedNotice("Saved on this device.");
    } catch {
      setSavedNotice("Browser storage is unavailable.");
    }
  }

  const ranked = rankUpgradePriorities(cards, deck, cap).filter((item) =>
    onlyDeck ? item.inSelectedDeck : true,
  );

  return (
    <div className="ri-stack">
      <section className="ri-panel">
        <div className="ri-section-title">
          <div>
            <h2><Sparkles size={17} aria-hidden="true" /> Upgrade Priority</h2>
            <p>Prioritizes under-cap cards in your active deck, win conditions, and key spells.</p>
          </div>
          <label className="ri-row ri-tiny">
            <input
              type="checkbox"
              checked={onlyDeck}
              onChange={(e) => setOnlyDeck(e.target.checked)}
            />
            <span>Active deck only</span>
          </label>
        </div>

        <div className="ri-revamp-resource-bar">
          {(["gold", "wildCards", "shards"] as const).map((key) => (
            <label key={key} className="ri-field ri-field-small">
              <span>{key === "wildCards" ? "Wild cards" : key === "shards" ? "Evo shards" : "Gold"}</span>
              <input
                type="number"
                min={0}
                value={resource[key]}
                onChange={(e) =>
                  setResource((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value) || 0) }))
                }
              />
            </label>
          ))}
          <button type="button" className="ri-button-secondary" onClick={saveResources}>
            Save resources
          </button>
          {savedNotice && <span className="ri-tiny ri-muted">{savedNotice}</span>}
        </div>
      </section>

      <section className="ri-panel">
        {ranked.length ? (
          <div className="ri-revamp-table-wrap">
            <table className="ri-revamp-table">
              <thead>
                <tr>
                  <th>Priority</th>
                  <th>Card</th>
                  <th>Level</th>
                  <th>Reason</th>
                  <th aria-label="Details" />
                </tr>
              </thead>
              <tbody>
                {ranked.slice(0, 30).map((item, idx) => (
                  <tr key={item.card.id}>
                    <td>#{idx + 1}</td>
                    <td>
                      <div className="ri-revamp-card-cell">
                        {item.card.image && <img src={item.card.image} alt="" loading="lazy" />}
                        <strong>{item.card.name}</strong>
                      </div>
                    </td>
                    <td>Lv {item.card.level} → {(item.card.level ?? 0) + 1}</td>
                    <td>{item.reason}</td>
                    <td>
                      <button
                        type="button"
                        className="ri-text-button"
                        onClick={() => onSelectCard(item.card)}
                      >
                        Inspect <ArrowUpRight size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ri-muted">All matching cards are already at level cap ({cap}).</p>
        )}
      </section>
    </div>
  );
}
