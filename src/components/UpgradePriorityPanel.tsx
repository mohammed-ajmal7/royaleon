"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import type { Card } from "../lib/model";

export type UpgradePriorityScope = "collection" | "deck";

export type UpgradeCandidate = {
  card: Card;
  score: number;
  inSelectedDeck: boolean;
  reason: string;
};

export type RankUpgradeOptions = {
  scope?: UpgradePriorityScope;
};

const ROLE_PRIORITY_WEIGHTS: Record<string, number> = {
  "Win condition": 20,
  Spell: 16,
  "Heavy spell": 14,
  "Small spell": 14,
  "Tank killer": 11,
  "Air defense": 11,
  Building: 8,
  "Ground defense": 8,
  "Swarm control": 8,
  "Mini tank": 4,
  Support: 4,
  Pressure: 4,
  Cycle: 4,
};

function scoreGameplayValue(roles: string[]): { score: number; topRoles: string[] } {
  const valuedRoles = Array.from(new Set(roles))
    .filter((role) => (ROLE_PRIORITY_WEIGHTS[role] ?? 0) > 0)
    .sort((a, b) => (ROLE_PRIORITY_WEIGHTS[b] ?? 0) - (ROLE_PRIORITY_WEIGHTS[a] ?? 0));

  if (!valuedRoles.length) return { score: 0, topRoles: [] };
  const primary = ROLE_PRIORITY_WEIGHTS[valuedRoles[0]] ?? 0;
  const versatility = Math.min(4, (valuedRoles.length - 1) * 2);
  return { score: primary + versatility, topRoles: valuedRoles.slice(0, 2) };
}

/**
 * Ranks owned under-cap cards by potential level improvement, current level readiness,
 * and gameplay role value without giving automatic score priority for deck membership.
 */
export function rankUpgradePriorities(
  cards: Card[],
  deck: Card[],
  cap: number,
  options: RankUpgradeOptions = {},
): UpgradeCandidate[] {
  const scope = options.scope ?? "collection";
  const safeCap = Math.max(1, cap);
  const deckIds = new Set(deck.map((d) => d.id));
  const seenIds = new Set<number>();

  return cards
    .filter((c) => {
      if (!c.owned || c.tower || c.level == null || !Number.isFinite(c.level) || c.level >= cap) {
        return false;
      }
      if (scope === "deck" && !deckIds.has(c.id)) return false;
      if (seenIds.has(c.id)) return false;
      seenIds.add(c.id);
      return true;
    })
    .map((card) => {
      const level = card.level as number;
      const gap = cap - level;
      const inSelectedDeck = deckIds.has(card.id);
      const improvementScore = Math.min(gap, 6) * 3;
      const levelReadiness = Math.round((Math.max(0, level) / safeCap) * 8);
      const { score: gameplayScore, topRoles } = scoreGameplayValue(card.roles ?? []);
      const score = improvementScore + levelReadiness + gameplayScore;

      const tags = [...topRoles, `${gap} ${gap === 1 ? "lvl" : "lvls"} below cap`];
      if (inSelectedDeck) tags.push("Active deck");

      return {
        card,
        score,
        inSelectedDeck,
        reason: tags.join(" · "),
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.card.level ?? 0) - (b.card.level ?? 0) ||
        a.card.name.localeCompare(b.card.name),
    );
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
  const [scope, setScope] = useState<UpgradePriorityScope>("collection");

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

  const ranked = rankUpgradePriorities(cards, deck, cap, { scope });

  return (
    <div className="ri-stack">
      <section className="ri-panel">
        <div className="ri-section-title">
          <div>
            <h2><Sparkles size={17} aria-hidden="true" /> Upgrade Priority</h2>
            <p>
              {scope === "deck"
                ? "Ranks under-cap cards in your active deck by level, potential improvement, and gameplay role."
                : "Ranks your owned under-cap collection by level, potential improvement, and gameplay role."}
            </p>
          </div>
          <label className="ri-field" style={{ flex: "0 1 auto" }}>
            <span>Priority based on</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as UpgradePriorityScope)}
            >
              <option value="collection">Entire Collection</option>
              <option value="deck">Current Deck Only</option>
            </select>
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
