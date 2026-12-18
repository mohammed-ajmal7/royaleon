"use client";

import { useEffect, useMemo, useState } from "react";
import { BookmarkPlus, Scale, Trash2 } from "lucide-react";
import type { Battle, Card } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import {
  compareSavedDecks,
  detectBattleDecks,
  readSavedDecks,
  upsertSavedDeck,
  writeSavedDecks,
  type SavedDeckRecord,
} from "../lib/deckComparison";

/**
 * Compares user-saved decks side-by-side by observed win rate, battle count,
 * crowns, game-mode splits, and structural or battle-observed weaknesses.
 */
export function SavedDeckComparisonPanel({
  playerTag,
  currentDeck,
  catalog,
  cap,
  mechanics,
  battles,
  onUseDeck,
  initialSaved,
}: {
  playerTag: string;
  currentDeck: Card[];
  catalog: Card[];
  cap: number;
  mechanics: MechanicsCatalog | null;
  battles: Battle[];
  onUseDeck: (cards: Card[]) => void;
  initialSaved?: SavedDeckRecord[];
}) {
  const [saved, setSaved] = useState<SavedDeckRecord[]>(() => initialSaved ?? []);
  const [deckName, setDeckName] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (initialSaved) {
      setSaved(initialSaved);
      return;
    }
    setSaved(readSavedDecks(playerTag));
  }, [playerTag, initialSaved]);

  function persist(next: SavedDeckRecord[]) {
    setSaved(next);
    writeSavedDecks(playerTag, next);
  }

  function handleSaveCurrent() {
    if (currentDeck.length !== 8) return;
    const next = upsertSavedDeck(saved, currentDeck, deckName, "manual");
    persist(next);
    setDeckName("");
  }

  const battleDecks = useMemo(
    () => detectBattleDecks(battles, playerTag),
    [battles, playerTag],
  );

  const rows = useMemo(
    () => compareSavedDecks(saved, battles, catalog, cap, mechanics, playerTag),
    [saved, battles, catalog, cap, mechanics, playerTag],
  );

  const comparedRows = useMemo(() => {
    const selected = rows.filter((r) => selectedIds.includes(r.record.id));
    if (selected.length >= 2) return selected;
    return rows.slice(0, 2);
  }, [rows, selectedIds]);

  function toggleCompare(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-2), id],
    );
  }

  return (
    <section className="ri-panel ri-stack ri-dc-panel" aria-label="Saved decks library">
      <div className="ri-section-title">
        <div>
          <h2><Scale size={18} aria-hidden="true" /> Saved Decks · Personal Deck Comparison</h2>
          <p>Save decks and compare win rate, battle sample size, crowns, modes, and weaknesses.</p>
        </div>
      </div>

      <div className="ri-dc-save-bar">
        <label className="ri-field">
          <span>Deck label (optional)</span>
          <input
            aria-label="Saved deck name"
            placeholder="e.g. Ladder Hog 2.6"
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="ri-button"
          disabled={currentDeck.length !== 8}
          onClick={handleSaveCurrent}
        >
          <BookmarkPlus size={15} aria-hidden="true" />
          Save current 8-card deck
        </button>
      </div>

      {battleDecks.length > 0 && (
        <div className="ri-revamp-quick-picks">
          <span className="ri-tiny ri-muted">Quick-save from recent battles:</span>
          {battleDecks.slice(0, 5).map((bd) => (
            <button
              key={bd.deckKey}
              type="button"
              className="ri-chip"
              onClick={() => persist(upsertSavedDeck(saved, bd.cards, bd.name, "battle"))}
            >
              + {bd.name} ({bd.count}×)
            </button>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="ri-muted ri-tiny">
          No saved decks yet. Save your active deck or a deck from recent battles above to compare performance.
        </p>
      ) : (
        <>
          <div className="ri-dc-table-wrap">
            <table className="ri-dc-table">
              <thead>
                <tr>
                  <th>Compare</th>
                  <th>Saved deck</th>
                  <th>Win %</th>
                  <th>Record</th>
                  <th>Avg crowns</th>
                  <th>Modes</th>
                  <th>Weaknesses</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isChecked = selectedIds.includes(row.record.id);
                  return (
                    <tr key={row.record.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Compare ${row.record.name}`}
                          checked={isChecked}
                          onChange={() => toggleCompare(row.record.id)}
                        />
                      </td>
                      <td>
                        <strong>{row.record.name}</strong>
                        <div className="ri-tiny ri-muted">
                          {row.avgElixir != null ? `${row.avgElixir.toFixed(2)} elixir` : "—"} · Score {row.evaluationScore.toFixed(0)}
                        </div>
                      </td>
                      <td>{row.winRate != null ? `${row.winRate.toFixed(1)}%` : "—"}</td>
                      <td>{row.wins}W–{row.losses}L <span className="ri-muted">(n={row.battles})</span></td>
                      <td>
                        {row.avgCrownsFor != null && row.avgCrownsAgainst != null
                          ? `${row.avgCrownsFor.toFixed(1)}–${row.avgCrownsAgainst.toFixed(1)} (n=${row.crownSampleSize})`
                          : "—"}
                      </td>
                      <td>
                        {row.modes.length
                          ? row.modes.slice(0, 2).map((m) => `${m.mode} (${m.wins}-${m.losses})`).join(", ")
                          : "No battles matched"}
                      </td>
                      <td className="ri-dc-weakness-cell">
                        {row.weaknesses.length ? row.weaknesses.slice(0, 2).join(" · ") : "No major gaps"}
                      </td>
                      <td>
                        <div className="ri-row">
                          <button type="button" className="ri-text-button" onClick={() => onUseDeck(row.cards)}>
                            Load
                          </button>
                          <button
                            type="button"
                            className="ri-text-button"
                            aria-label={`Remove ${row.record.name}`}
                            onClick={() => {
                              setSelectedIds((prev) => prev.filter((id) => id !== row.record.id));
                              persist(saved.filter((d) => d.id !== row.record.id));
                            }}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {comparedRows.length >= 2 && (
            <div className="ri-revamp-two-col">
              {comparedRows.map((row) => (
                <article className="ri-dc-card" key={row.record.id}>
                  <header className="ri-dc-card-head">
                    <div>
                      <strong>{row.record.name}</strong>
                      <small className="ri-muted">
                        {row.cards.map((c) => c.name).join(" · ")}
                      </small>
                    </div>
                    <span className="ri-status">
                      {row.winRate != null ? `${row.winRate.toFixed(1)}% (n=${row.decided})` : "n=0"}
                    </span>
                  </header>
                  <div className="ri-dc-mini-deck">
                    {row.cards.map((c) => (
                      <span className="ri-dc-mini-card" key={c.id} title={c.name}>
                        {c.image ? <img src={c.image} alt={c.name} loading="lazy" /> : <b>{c.name.slice(0, 3)}</b>}
                      </span>
                    ))}
                  </div>
                  <div className="ri-dc-metrics">
                    <span>Crowns: {row.avgCrownsFor != null ? `${row.avgCrownsFor.toFixed(2)}` : "—"}</span>
                    <span>Elixir: {row.avgElixir != null ? row.avgElixir.toFixed(2) : "—"}</span>
                    <span>Cycle: {row.cycle ?? "—"}</span>
                    {row.netTrophies != null && (
                      <span>Net 🏆: {row.netTrophies > 0 ? "+" : ""}{row.netTrophies}</span>
                    )}
                  </div>
                  <div className="ri-dc-weakness-list">
                    <small className="ri-muted">Weaknesses &amp; risks:</small>
                    {row.weaknesses.length ? (
                      <ul>
                        {row.weaknesses.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ri-tiny ri-muted">No recurring weakness observed in current sample.</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
