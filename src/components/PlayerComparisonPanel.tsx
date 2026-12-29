"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, GitCompareArrows, Search } from "lucide-react";
import type { MechanicsCatalog } from "../lib/mechanics";
import type { Snapshot } from "../lib/model";
import {
  comparePublicPlayers,
  snapshotToPublicProfile,
  type PublicPlayerProfile,
} from "../lib/playerComparison";
import { ElixirIcon } from "./ElixirIcon";
import { readApiJson } from "../lib/safeFetchJson";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";

type CardFilterMode = "all" | "deck" | "a-ahead" | "b-ahead";

const fmtNum = (val: number | null | undefined) =>
  val == null ? "—" : val.toLocaleString("en-IN");

function formatRanked(ranked: PublicPlayerProfile["ranked"]): string {
  if (!ranked) return "Unranked";
  const parts: string[] = [];
  if (ranked.trophies != null) parts.push(`${ranked.trophies.toLocaleString("en-IN")} medals`);
  else if (ranked.leagueNumber != null) parts.push(`League ${ranked.leagueNumber}`);
  if (ranked.rank != null) parts.push(`#${ranked.rank.toLocaleString("en-IN")}`);
  return parts.length ? parts.join(" · ") : "Unranked";
}

function deltaToneClass(delta: number | null | undefined): string {
  if (delta == null) return "";
  if (delta > 0) return "is-ahead";
  if (delta < 0) return "is-behind";
  return "is-even";
}

/**
 * Compares two public Clash Royale profiles across trophies, ranked position,
 * active decks, collection progress, and per-card level differentials.
 */
export function PlayerComparisonPanel({
  player,
  mechanics,
  onInspectPlayer,
  initialPlayerB,
}: {
  player: Snapshot | null;
  mechanics?: MechanicsCatalog | null;
  onInspectPlayer?: (tag: string) => void;
  initialPlayerB?: PublicPlayerProfile | null;
}) {
  const [tagA, setTagA] = useState(player?.tag.replace(/^#/, "") ?? "");
  const [tagB, setTagB] = useState("");
  const [profileA, setProfileA] = useState<PublicPlayerProfile | null>(() =>
    player ? snapshotToPublicProfile(player) : null,
  );
  const [profileB, setProfileB] = useState<PublicPlayerProfile | null>(
    () => initialPlayerB ?? null,
  );
  const [cardFilter, setCardFilter] = useState<CardFilterMode>("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (player && player.mode === "live") {
      setProfileA(snapshotToPublicProfile(player));
      setTagA(player.tag.replace(/^#/, ""));
    }
  }, [player]);

  async function fetchScout(rawTag: string): Promise<PublicPlayerProfile> {
    const res = await fetch("/api/scout", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag: rawTag.trim() }),
    });
    return readApiJson<PublicPlayerProfile>(res, "Unable to load player profile.");
  }

  async function handleCompare() {
    if (!tagB.trim()) return;
    setLoading(true);
    setError("");
    try {
      const nextA =
        profileA && profileA.tag.replace(/^#/, "").toUpperCase() === tagA.replace(/^#/, "").trim().toUpperCase()
          ? profileA
          : tagA.trim()
            ? await fetchScout(tagA)
            : null;
      if (!nextA) throw new Error("Enter Player A tag or load a player above first.");
      const nextB = await fetchScout(tagB);
      setProfileA(nextA);
      setProfileB(nextB);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compare players.");
    } finally {
      setLoading(false);
    }
  }

  const report = useMemo(() => {
    if (!profileA || !profileB) return null;
    return comparePublicPlayers(profileA, profileB, mechanics ?? null);
  }, [profileA, profileB, mechanics]);

  const visibleCards = useMemo(() => {
    if (!report) return [];
    return report.cardDiffs.filter((row) => {
      if (cardFilter === "deck") return row.inSharedDeck;
      if (cardFilter === "a-ahead") return (row.delta ?? 0) > 0;
      if (cardFilter === "b-ahead") return (row.delta ?? 0) < 0;
      return true;
    }).slice(0, 24);
  }, [report, cardFilter]);

  return (
    <section className="ri-panel ri-pc-panel" aria-label="Player Comparison">
      <div className="ri-section-title">
        <div>
          <h2><GitCompareArrows size={18} aria-hidden="true" /> Player Comparison</h2>
          <p>Compare trophies, ranked medals, decks &amp; card levels.</p>
        </div>
      </div>

      <div className="ri-pc-form">
        <label className="ri-field">
          <span>Player A</span>
          <input
            aria-label="Player A tag"
            placeholder="#PLAYER_A"
            value={tagA}
            onChange={(e) => setTagA(e.target.value)}
          />
        </label>
        <label className="ri-field">
          <span>Player B</span>
          <input
            aria-label="Player B tag"
            placeholder="#PLAYER_B"
            value={tagB}
            onChange={(e) => setTagB(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleCompare();
              }
            }}
          />
        </label>
        <button
          type="button"
          className="ri-button ri-pc-submit"
          disabled={loading || !tagB.trim() || (!tagA.trim() && !profileA)}
          onClick={() => void handleCompare()}
        >
          <Search size={14} aria-hidden="true" />
          {loading ? "Comparing…" : "Compare"}
        </button>
      </div>

      {error && <div className="ri-alert" role="alert">{error}</div>}

      {!report ? (
        <div className="ri-empty-inline">
          <GitCompareArrows size={16} aria-hidden="true" />
          <span>Enter a second player tag above to compare stats, active decks, and card levels.</span>
        </div>
      ) : (
        <div className="ri-stack">
          <div className="ri-pc-table-wrap">
            <table className="ri-pc-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>
                    {report.playerA.name} <span className="ri-muted">{report.playerA.tag}</span>
                  </th>
                  <th>
                    {report.playerB.name} <span className="ri-muted">{report.playerB.tag}</span>
                    {onInspectPlayer && (
                      <button
                        type="button"
                        className="ri-text-button"
                        onClick={() => onInspectPlayer(report.playerB.tag)}
                      >
                        Load <ArrowUpRight size={13} aria-hidden="true" />
                      </button>
                    )}
                  </th>
                  <th>Difference (A − B)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Trophies</td>
                  <td>{fmtNum(report.playerA.trophies)}</td>
                  <td>{fmtNum(report.playerB.trophies)}</td>
                  <td>
                    {report.trophiesDelta != null ? (
                      <span className={"ri-delta-pill " + deltaToneClass(report.trophiesDelta)}>
                        {report.trophiesDelta > 0 ? `+${report.trophiesDelta}` : report.trophiesDelta}
                      </span>
                    ) : "—"}
                  </td>
                </tr>
                <tr>
                  <td>Personal Best</td>
                  <td>{fmtNum(report.playerA.bestTrophies)}</td>
                  <td>{fmtNum(report.playerB.bestTrophies)}</td>
                  <td>
                    {report.bestTrophiesDelta != null ? (
                      <span className={"ri-delta-pill " + deltaToneClass(report.bestTrophiesDelta)}>
                        {report.bestTrophiesDelta > 0 ? `+${report.bestTrophiesDelta}` : report.bestTrophiesDelta}
                      </span>
                    ) : "—"}
                  </td>
                </tr>
                <tr>
                  <td>Ranked Position</td>
                  <td>{formatRanked(report.playerA.ranked)}</td>
                  <td>{formatRanked(report.playerB.ranked)}</td>
                  <td>
                    {report.rankedRatingDelta != null ? (
                      <span className={"ri-delta-pill " + deltaToneClass(report.rankedRatingDelta)}>
                        {report.rankedRatingDelta > 0 ? `+${report.rankedRatingDelta}` : report.rankedRatingDelta} medals
                      </span>
                    ) : "—"}
                  </td>
                </tr>
                <tr>
                  <td>King Level &amp; Clan</td>
                  <td>Lv {report.playerA.kingLevel ?? "—"} · {report.playerA.clan}</td>
                  <td>Lv {report.playerB.kingLevel ?? "—"} · {report.playerB.clan}</td>
                  <td>—</td>
                </tr>
                <tr>
                  <td>Owned Collection</td>
                  <td>{report.collectionA.ownedCount}/{report.collectionA.catalogCount}</td>
                  <td>{report.collectionB.ownedCount}/{report.collectionB.catalogCount}</td>
                  <td>
                    <span className={"ri-delta-pill " + deltaToneClass(report.ownedCardsDelta)}>
                      {report.ownedCardsDelta > 0 ? `+${report.ownedCardsDelta}` : report.ownedCardsDelta} cards
                    </span>
                  </td>
                </tr>
                <tr>
                  <td>Avg Card Level</td>
                  <td>Lv {report.collectionA.avgLevel?.toFixed(2) ?? "—"} ({report.collectionA.atCapCount} maxed)</td>
                  <td>Lv {report.collectionB.avgLevel?.toFixed(2) ?? "—"} ({report.collectionB.atCapCount} maxed)</td>
                  <td>
                    {report.avgLevelDelta != null ? (
                      <span className={"ri-delta-pill " + deltaToneClass(report.avgLevelDelta)}>
                        {report.avgLevelDelta > 0 ? `+${report.avgLevelDelta}` : report.avgLevelDelta}
                      </span>
                    ) : "—"}
                  </td>
                </tr>
                <tr>
                  <td>Evo / Hero Unlocked</td>
                  <td>{report.collectionA.evoCount} Evo · {report.collectionA.heroCount} Hero</td>
                  <td>{report.collectionB.evoCount} Evo · {report.collectionB.heroCount} Hero</td>
                  <td>—</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="ri-revamp-two-col">
            {[
              { title: `${report.playerA.name}’s Deck`, summary: report.deckA },
              { title: `${report.playerB.name}’s Deck`, summary: report.deckB },
            ].map((side) => (
              <div className="ri-pc-deck-box" key={side.title}>
                <div className="ri-row ri-space">
                  <strong>{side.title}</strong>
                  <small className="ri-muted">
                    {side.summary.avgElixir != null ? `${side.summary.avgElixir.toFixed(2)} elixir` : "—"} · Avg Lv {side.summary.avgLevel?.toFixed(1) ?? "—"}
                    {side.summary.strategyScore != null ? ` · ${side.summary.strategyScore.toFixed(0)}/100` : ""}
                  </small>
                </div>
                {side.summary.cards.length ? (
                  <div className="ri-deck-grid">
                    {(() => {
                      const hasEvoChamp = side.summary.cards.some(
                        (c) => c.specialSlot === "Evolved Champion",
                      );
                      return side.summary.cards.map((c, index) => {
                        const slotInfo = resolveDeckSlot(c, index, hasEvoChamp);
                        const art = activeCardArt(c);
                        return (
                          <div
                            className={"ri-deck-tile" + deckSlotStateClasses(slotInfo)}
                            title={slotInfo.tooltip || undefined}
                            key={c.id}
                          >
                            <DeckTileHead slotInfo={slotInfo} levelLabel={"Lv " + (c.level ?? "?")} />
                            <div className="ri-art">
                              {art && <img src={art} alt="" loading="lazy" />}
                              {!c.tower && (
                                <span className="ri-cost">
                                  <ElixirIcon cost={c.elixir} size={24} decorative />
                                </span>
                              )}
                            </div>
                            <strong>{c.name}</strong>
                            <small>{slotInfo.subLabel}</small>
                          </div>
                        );
                      });
                    })()}
                  </div>
                ) : (
                  <p className="ri-muted ri-tiny">Active deck cards are unavailable.</p>
                )}
              </div>
            ))}
          </div>

          <p className="ri-tiny ri-muted">
            Shared active-deck cards ({report.sharedDeckCardNames.length}/8):{" "}
            {report.sharedDeckCardNames.length ? report.sharedDeckCardNames.join(", ") : "None"}
          </p>

          <div className="ri-pc-cards-section">
            <div className="ri-section-title">
              <h3>Card-level comparison ({report.cardDiffs.length} compared)</h3>
              <div className="ri-ownership-toggle" role="group" aria-label="Card comparison filter">
                {(
                  [
                    { id: "all", label: "Largest gaps" },
                    { id: "deck", label: "Active decks" },
                    { id: "a-ahead", label: `${report.playerA.name} higher` },
                    { id: "b-ahead", label: `${report.playerB.name} higher` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={cardFilter === f.id}
                    className={cardFilter === f.id ? "is-active" : ""}
                    onClick={() => setCardFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ri-pc-table-wrap">
              <table className="ri-pc-table">
                <thead>
                  <tr>
                    <th>Card</th>
                    <th>Rarity</th>
                    <th>{report.playerA.name}</th>
                    <th>{report.playerB.name}</th>
                    <th>Gap</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCards.map((row) => (
                    <tr key={row.id}>
                      <td><strong>{row.name}</strong></td>
                      <td>{row.rarity}</td>
                      <td>{row.levelA != null ? `Lv ${row.levelA}` : "Unowned"}</td>
                      <td>{row.levelB != null ? `Lv ${row.levelB}` : "Unowned"}</td>
                      <td>
                        {row.delta != null ? (
                          <span className={"ri-delta-pill " + deltaToneClass(row.delta)}>
                            {row.delta === 0 ? "Even" : `${row.delta > 0 ? "+" : ""}${row.delta}`}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
