"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Link2, Search, ShieldAlert, Swords } from "./GameGlyphs";
import type { Battle, Card } from "../lib/model";
import { defaults, evaluate, importLink } from "../lib/engine";
import { assessStrategy } from "../lib/deckStrategy";
import type { MechanicsCatalog } from "../lib/mechanics";
import { applySpecialSlotAssignments } from "../lib/specialDeckSlots";
import { analyzeOpponentMatchups, classifyDeckArchetype } from "../lib/opponentIntelligence";
import { readApiJson } from "../lib/safeFetchJson";
import { ArenaLoader, BusyIcon } from "./ArenaLoader";
import { CharacterArt } from "./CharacterArt";
import { ElixirIcon } from "./ElixirIcon";
import { GameElixirIcon } from "./GameIcons";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import { Button, CardImage, Notice, PanelHead } from "./ui";

type ScoutedPlayer = {
  tag: string;
  name: string;
  trophies: number | null;
  deck: Card[];
};

/** Evaluates key matchup alerts between your 8-card deck and an opponent's 8-card deck. */
export function buildMatchupAlerts(yours: Card[], opponent: Card[], cap: number, mechanics: MechanicsCatalog | null) {
  const myEval = evaluate(yours, { ...defaults, cap }, mechanics);
  const myStrat = assessStrategy(yours, mechanics);
  const oppEval = evaluate(opponent, { ...defaults, cap }, mechanics);
  const oppStrat = assessStrategy(opponent, mechanics);

  const alerts: { tone: "warn" | "ok"; text: string }[] = [];
  const hasAirThreat = opponent.some((c) => ["Balloon", "Lava Hound"].includes(c.name));
  const airScore = myStrat.scenarios.find((s) => s.id === "air")?.score ?? 0;
  if (hasAirThreat && (myEval.air < 2 || airScore < 55)) {
    alerts.push({
      tone: "warn",
      text: "Opponent carries heavy air win conditions while your sustained air defense is tight — hold your anti-air cards for their push.",
    });
  } else {
    alerts.push({
      tone: "ok",
      text: "Air coverage looks sufficient to contest their primary air threats if you manage rotation cleanly.",
    });
  }

  const hasHeavyTank = opponent.some((c) => ["Golem", "Giant", "Mega Knight", "P.E.K.K.A", "Electro Giant", "Goblin Giant"].includes(c.name));
  if (hasHeavyTank && !myEval.roles["Tank killer"]) {
    alerts.push({
      tone: "warn",
      text: "Heavy ground tank detected without a dedicated high-DPS tank killer in your deck.",
    });
  }

  if (myEval.cycle != null && oppEval.cycle != null) {
    const diff = oppEval.cycle - myEval.cycle;
    if (diff >= 2) {
      alerts.push({
        tone: "ok",
        text: `Faster 4-card cycle (${myEval.cycle} vs ${oppEval.cycle} elixir) lets you out-cycle their key defensive answers.`,
      });
    } else if (diff <= -2) {
      alerts.push({
        tone: "warn",
        text: `Opponent cycles faster (${oppEval.cycle} vs ${myEval.cycle} elixir) — avoid over-committing single-lane pushes.`,
      });
    }
  }

  return { myEval, myStrat, oppEval, oppStrat, alerts };
}

/** Side-by-side comparison of your selected deck vs any opponent tag, deck link, or recent foe. */
export function MatchupPanel({
  deck,
  catalog,
  cap,
  mechanics,
  battles,
}: {
  deck: Card[];
  catalog: Card[];
  cap: number;
  mechanics: MechanicsCatalog | null;
  battles: Battle[];
}) {
  const [opponentTag, setOpponentTag] = useState("");
  const [deckLinkInput, setDeckLinkInput] = useState("");
  const [enemy, setEnemy] = useState<Card[]>([]);
  const [enemyLabel, setEnemyLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const cardImages = useMemo(() => new Map(catalog.map((card) => [card.name, card.image])), [catalog]);

  async function scoutOpponent(rawTag: string) {
    if (!rawTag.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/scout", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: rawTag.trim() }),
      });
      const scouted = await readApiJson<ScoutedPlayer>(res, "Unable to load opponent deck.");
      if (scouted.deck.length !== 8) throw new Error("Opponent's 8-card selected deck is unavailable.");
      setEnemy(applySpecialSlotAssignments(scouted.deck));
      setEnemyLabel(
        `${scouted.name} · ${scouted.tag}${scouted.trophies != null ? " · " + scouted.trophies.toLocaleString("en-IN") + " trophies" : ""}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load opponent.");
    } finally {
      setLoading(false);
    }
  }

  function handleImportLink() {
    setError("");
    try {
      const imported = applySpecialSlotAssignments(importLink(deckLinkInput, catalog));
      setEnemy(imported);
      setEnemyLabel("Imported from Clash Royale link");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid Clash Royale deck link.");
    }
  }

  const recentOpponents = battles
    .map((b) => b.opponent[0])
    .filter((opp): opp is Battle["opponent"][number] => Boolean(opp && opp.cards.length === 8))
    .slice(0, 4);

  const comparison =
    deck.length === 8 && enemy.length === 8
      ? buildMatchupAlerts(deck, enemy, cap, mechanics)
      : null;

  const enemyArchetype = enemy.length === 8 ? classifyDeckArchetype(enemy) : null;
  const matchupReport = useMemo(
    () => analyzeOpponentMatchups(battles, deck, cap, mechanics),
    [battles, deck, cap, mechanics],
  );

  return (
    <div className="ri-stack">
      <PanelHead
        level={3}
        title={<><Swords size={18} aria-hidden="true" /> Matchup Lab</>}
        sub="Compare your deck against a player tag, deck link, or recent foe."
      />

      <div className="ri-revamp-two-col">
        <div className="ri-om-input-card">
          <div className="ri-field">
            <span>Load opponent by player tag</span>
            <div className="ri-revamp-input-row">
              <input
                aria-label="Opponent player tag"
                placeholder="#PLAYER_TAG"
                value={opponentTag}
                onChange={(e) => setOpponentTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void scoutOpponent(opponentTag);
                  }
                }}
              />
              <Button disabled={loading || !opponentTag.trim()} onClick={() => void scoutOpponent(opponentTag)}>
                <BusyIcon busy={loading} size={18}><Search size={14} aria-hidden="true" /></BusyIcon>
                {loading ? "Loading…" : "Load"}
              </Button>
            </div>
          </div>
        </div>

        <div className="ri-om-input-card">
          <div className="ri-field">
            <span>Or import official deck link</span>
            <div className="ri-revamp-input-row">
              <input
                aria-label="Official Clash Royale deck link"
                placeholder="https://link.clashroyale.com/deck/en?deck=…"
                value={deckLinkInput}
                onChange={(e) => setDeckLinkInput(e.target.value)}
              />
              <Button
                variant="secondary"
                disabled={!deckLinkInput.trim() || !catalog.length}
                onClick={handleImportLink}
              >
                <Link2 size={14} aria-hidden="true" />
                Import
              </Button>
            </div>
          </div>
        </div>
      </div>

      {recentOpponents.length > 0 && (
        <div className="ri-revamp-quick-picks">
          <span className="ri-tiny ri-muted">Recent battle decks:</span>
          {recentOpponents.map((opp, idx) => {
            const costs = opp.cards.map((c) => c.elixir).filter((e): e is number => e != null);
            const avg = costs.length ? (costs.reduce((s, n) => s + n, 0) / costs.length).toFixed(1) : null;
            return (
              <button
                key={(opp.tag || opp.name) + "-" + idx}
                type="button"
                className="ri-chip ri-opp-chip"
                onClick={() => {
                  setError("");
                  setEnemy(applySpecialSlotAssignments(opp.cards));
                  setEnemyLabel(`Recent opponent · ${opp.name}`);
                }}
              >
                <span className="ri-opp-thumbs" aria-hidden="true">
                  {opp.cards.slice(0, 3).map((c, i) =>
                    c.image ? <CardImage key={c.id + "-" + i} src={c.image} alt="" /> : null,
                  )}
                </span>
                <span>{opp.name}</span>
                {avg && <small>{avg} <GameElixirIcon size={13} /></small>}
              </button>
            );
          })}
        </div>
      )}

      {loading && <ArenaLoader variant="deck" label="Scouting their deck" />}
      {error && !loading && <Notice onRetry={opponentTag.trim() ? () => void scoutOpponent(opponentTag) : undefined}>{error}</Notice>}

      {enemy.length === 8 && (
        <>
          {enemyLabel && (
            <p className="ri-tiny ri-muted">
              Comparing against: <strong>{enemyLabel}</strong>
              {enemyArchetype ? <> · Archetype: <strong>{enemyArchetype}</strong></> : null}
            </p>
          )}
          <div className="ri-deck-grid">
            {(() => {
              const hasEvoChamp = enemy.some((c) => c.specialSlot === "Evolved Champion");
              return enemy.map((c, index) => {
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
                      {art && <CardImage src={art} alt="" />}
                      {!c.tower && (
                        <span className="ri-cost">
                          <ElixirIcon cost={c.elixir} size={24} decorative />
                        </span>
                      )}
                    </div>
                    <strong>{c.name}</strong>
                    <small>{c.specialSlot ? slotInfo.subLabel : (c.roles[0] ?? slotInfo.subLabel)}</small>
                  </div>
                );
              });
            })()}
          </div>
        </>
      )}

      {comparison ? (
        <div className="ri-stack">
          <div className="ri-revamp-matchup-metrics">
            <div className="ri-revamp-fact">
              <span>Your avg elixir / cycle</span>
              <strong>{comparison.myEval.avg?.toFixed(2) ?? "—"} · {comparison.myEval.cycle ?? "—"}</strong>
            </div>
            <div className="ri-revamp-fact">
              <span>Opponent avg elixir / cycle</span>
              <strong>{comparison.oppEval.avg?.toFixed(2) ?? "—"} · {comparison.oppEval.cycle ?? "—"}</strong>
            </div>
            <div className="ri-revamp-fact">
              <span>Your tactical score</span>
              <strong>{comparison.myStrat.score}/100</strong>
            </div>
            <div className="ri-revamp-fact">
              <span>Opponent tactical score</span>
              <strong>{comparison.oppStrat.score}/100</strong>
            </div>
          </div>

          <div className="ri-revamp-alerts">
            {comparison.alerts.map((item, idx) => (
              <div
                key={idx}
                className={"ri-revamp-matchup-note " + (item.tone === "warn" ? "is-warn" : "is-ok")}
              >
                {item.tone === "warn" ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                <span>{item.text}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="ri-muted ri-tiny">
          Load an opponent deck above alongside your 8-card deck to compare cycle and threats.
        </p>
      )}

      <section className="ri-om-intel" aria-label="Historical Opponent Matchup Intelligence">
        <PanelHead
          level={4}
          title={<><ShieldAlert size={16} aria-hidden="true" /> Opponent Matchup Intelligence</>}
          sub={<>Archetypes, difficult matchups, problematic cards, and defense tips from {matchupReport.analyzedBattles} full opponent battle{" "}
              {matchupReport.analyzedBattles === 1 ? "log" : "logs"}
              {matchupReport.skippedBattles > 0 ? ` (${matchupReport.skippedBattles} incomplete skipped)` : ""}.</>}
        />

        {matchupReport.analyzedBattles === 0 ? (
          <p className="ri-muted ri-tiny">Load a player with completed 8-card opponent battles to analyze matchup history.</p>
        ) : (
          <div className="ri-stack">
            <div className="ri-revamp-two-col">
              <div className="ri-om-subpanel">
                <h5>Opponent archetypes &amp; difficult matchups</h5>
                <div className="ri-om-table-wrap">
                  <table className="ri-om-table">
                    <thead>
                      <tr>
                        <th>Archetype</th>
                        <th>Record</th>
                        <th>Win %</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchupReport.archetypes.slice(0, 7).map((row) => (
                        <tr key={row.archetype}>
                          <td>
                            <strong>{row.archetype}</strong>
                            {row.lowSample && <small className="ri-muted"> · small sample</small>}
                          </td>
                          <td>{row.wins}W–{row.losses}L <span className="ri-muted">(n={row.battles})</span></td>
                          <td>
                            <span
                              className={
                                "ri-om-rate-pill" +
                                (row.winRate == null ? "" : row.winRate >= 55 ? " is-good" : row.winRate < 45 ? " is-warn" : "")
                              }
                            >
                              {row.winRate != null ? `${row.winRate.toFixed(0)}%` : "—"}
                            </span>
                          </td>
                          <td>
                            {row.sampleOpponentCards && (
                              <Button
                                variant="text"
                                onClick={() => {
                                  setError("");
                                  setEnemy(applySpecialSlotAssignments(row.sampleOpponentCards!));
                                  setEnemyLabel(row.sampleOpponentLabel);
                                }}
                              >
                                Inspect
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="ri-om-subpanel">
                <h5>Problematic opponent cards</h5>
                {matchupReport.problematicCards.length > 0 ? (
                  <div className="ri-om-problem-list">
                    {matchupReport.problematicCards.map((c) => (
                      <div className="ri-om-problem-row" key={c.name}>
                        <CharacterArt name={c.name} image={cardImages.get(c.name)} />
                        <strong>{c.name}</strong>
                        <small className="ri-muted">
                          {c.lossesAgainst}L – {c.winsAgainst}W ({c.lossRate.toFixed(0)}% loss rate · n={c.totalSeen})
                        </small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="ri-muted ri-tiny">No recurring opponent cards in losses yet.</p>
                )}
              </div>
            </div>

            {matchupReport.difficultMatchups.length > 0 && (
              <div className="ri-om-difficult-bar">
                <span className="ri-tiny ri-muted">Hardest matchups:</span>
                <div className="ri-revamp-counter-chips">
                  {matchupReport.difficultMatchups.map((d) => (
                    <span className="ri-status" key={d.archetype}>
                      {d.archetype} · {d.winRate?.toFixed(0) ?? "—"}% ({d.wins}W-{d.losses}L)
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="ri-revamp-alerts">
              {matchupReport.recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className={"ri-revamp-matchup-note " + (rec.priority === "ok" ? "is-ok" : "is-warn")}
                >
                  {rec.priority === "ok" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                  <div>
                    <strong>{rec.title}</strong>{" "}
                    <small className="ri-muted">({rec.evidence})</small>
                    <p className="ri-om-rec-detail">{rec.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
