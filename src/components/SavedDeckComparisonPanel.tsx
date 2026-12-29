"use client";

import { useEffect, useMemo, useState } from "react";
import { BookmarkPlus, Check, Crown, Lightbulb, Plus, Scale, ShieldAlert, Trash2, Trophy } from "lucide-react";
import { GraphicalCheckbox } from "./GraphicalControls";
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

const canonicalSavedKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join(";");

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

  const savedKeys = useMemo(
    () => new Set(saved.map((d) => canonicalSavedKey(d.cardIds))),
    [saved],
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

  function winTone(rate: number | null): string {
    if (rate == null) return "";
    if (rate >= 55) return " is-good";
    if (rate < 45) return " is-low";
    return " is-mid";
  }

  return (
    <section className="ri-panel ri-stack ri-dc-panel" aria-label="Saved decks library">
      <div className="ri-section-title ri-dc-header">
        <div>
          <h2><Scale size={18} aria-hidden="true" /> Saved Decks · Personal Deck Comparison</h2>
          <p>Compare saved decks by win rate, crowns, modes, and gaps.</p>
        </div>
        <span className="ri-dc-count-pill">{rows.length} saved</span>
      </div>

      <form
        className="ri-dc-save-bar"
        onSubmit={(e) => {
          e.preventDefault();
          handleSaveCurrent();
        }}
      >
        <label className="ri-field ri-dc-save-field">
          <span>Deck label (optional)</span>
          <input
            aria-label="Saved deck name"
            placeholder="e.g. Ladder Hog 2.6"
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="ri-button ri-dc-save-btn"
          disabled={currentDeck.length !== 8}
        >
          <BookmarkPlus size={15} aria-hidden="true" />
          <span>Save current deck</span>
        </button>
      </form>

      {battleDecks.length > 0 && (
        <div className="ri-dc-quick-section">
          <div className="ri-dc-quick-head">
            <span className="ri-dc-quick-eyebrow">Recent battle decks</span>
            <span className="ri-dc-quick-hint">Tap to save</span>
          </div>
          <div className="ri-dc-quick-grid">
            {battleDecks.slice(0, 6).map((bd) => {
              const isSaved = savedKeys.has(bd.deckKey);
              const lead = bd.cards.find((c) => c.roles.includes("Win condition")) ?? bd.cards[0];
              return (
                <button
                  key={bd.deckKey}
                  type="button"
                  className={"ri-dc-quick-item" + (isSaved ? " is-saved" : "")}
                  onClick={() => persist(upsertSavedDeck(saved, bd.cards, bd.name, "battle"))}
                  title={isSaved ? `${bd.name} is saved (click to update)` : `Save ${bd.name}`}
                >
                  <span className="ri-dc-quick-thumb" aria-hidden="true">
                    {lead?.image ? (
                      <img src={lead.image} alt="" loading="lazy" />
                    ) : (
                      <span>{bd.name.slice(0, 2)}</span>
                    )}
                  </span>
                  <span className="ri-dc-quick-copy">
                    <strong>{bd.name}</strong>
                    <small>{bd.count} {bd.count === 1 ? "battle" : "battles"}</small>
                  </span>
                  <span className="ri-dc-quick-action" aria-hidden="true">
                    {isSaved ? <Check size={13} /> : <Plus size={13} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="ri-dc-empty">
          <BookmarkPlus size={16} aria-hidden="true" />
          <p>No saved decks yet. Save your active deck or tap a recent battle deck above.</p>
        </div>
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
                        <GraphicalCheckbox
                          compact
                          ariaLabel={`Compare ${row.record.name}`}
                          checked={isChecked}
                          onChange={() => toggleCompare(row.record.id)}
                        />
                      </td>
                      <td>
                        <strong className="ri-dc-deck-title">{row.record.name}</strong>
                        <div className="ri-tiny ri-muted">
                          {row.avgElixir != null ? `${row.avgElixir.toFixed(2)} elixir` : "—"} · Score {row.evaluationScore.toFixed(0)}
                        </div>
                      </td>
                      <td>
                        <span className={"ri-dc-win-pill" + winTone(row.winRate)}>
                          {row.winRate != null ? `${row.winRate.toFixed(1)}%` : "—"}
                        </span>
                      </td>
                      <td className="ri-dc-nowrap">
                        {row.wins}W–{row.losses}L <span className="ri-muted">(n={row.battles})</span>
                      </td>
                      <td className="ri-dc-nowrap">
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
                        <div className="ri-dc-row-actions">
                          <button type="button" className="ri-dc-load-btn" onClick={() => onUseDeck(row.cards)}>
                            Load
                          </button>
                          <button
                            type="button"
                            className="ri-dc-delete-btn"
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

          {comparedRows.length >= 1 && (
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
                    <span className={"ri-dc-win-pill" + winTone(row.winRate)}>
                      {row.winRate != null ? `${row.winRate.toFixed(1)}% · n=${row.decided}` : "n=0"}
                    </span>
                  </header>
                  <div className="ri-dc-mini-deck">
                    {row.cards.map((c) => (
                      <span className="ri-dc-mini-card" key={c.id} title={`${c.name}${c.level != null ? ` · Lv ${c.level}` : ""}`}>
                        {c.image ? <img src={c.image} alt={c.name} loading="lazy" /> : <b>{c.name.slice(0, 3)}</b>}
                        {c.level != null && <span className="ri-bi-card-lv">{c.level}</span>}
                      </span>
                    ))}
                  </div>
                  <div className="ri-dc-metrics">
                    <span>
                      <Crown size={11} aria-hidden="true" /> Crowns:{" "}
                      <b>{row.avgCrownsFor != null ? row.avgCrownsFor.toFixed(2) : "—"}</b>
                    </span>
                    <span>
                      Elixir: <b>{row.avgElixir != null ? row.avgElixir.toFixed(2) : "—"}</b>
                    </span>
                    <span>
                      Cycle: <b>{row.cycle ?? "—"}</b>
                    </span>
                    {row.netTrophies != null && (
                      <span>
                        <Trophy size={11} aria-hidden="true" /> Net:{" "}
                        <b>{row.netTrophies > 0 ? "+" : ""}{row.netTrophies}</b>
                      </span>
                    )}
                  </div>
                  <div className="ri-dc-guidance-grid">
                    <div className="ri-dc-weakness-list">
                      <span className="ri-dc-guidance-title is-risk">
                        <ShieldAlert size={13} aria-hidden="true" /> Weaknesses &amp; risks
                      </span>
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
                    <div className="ri-dc-win-plan">
                      <span className="ri-dc-guidance-title is-win">
                        <Lightbulb size={13} aria-hidden="true" /> How to win next time
                      </span>
                      {row.winTips.length ? (
                        <ul>
                          {row.winTips.map((tip) => (
                            <li key={tip}>{tip}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="ri-tiny ri-muted">Play a few matches with this deck to unlock opponent counter tips.</p>
                      )}
                    </div>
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
