"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Link2, Search, Swords } from "lucide-react";
import type { Battle, Card } from "../lib/model";
import { defaults, evaluate, importLink } from "../lib/engine";
import { assessStrategy } from "../lib/deckStrategy";
import type { MechanicsCatalog } from "../lib/mechanics";
import { applySpecialSlotAssignments } from "../lib/specialDeckSlots";
import { ElixirIcon } from "./ElixirIcon";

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

  async function scoutOpponent(rawTag: string) {
    if (!rawTag.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/scout?tag=" + encodeURIComponent(rawTag.trim()));
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? "Unable to load opponent deck.");
      const scouted = payload as ScoutedPlayer;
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

  return (
    <div className="ri-stack">
      <div className="ri-section-title">
        <div>
          <h3><Swords size={18} aria-hidden="true" /> Matchup Lab</h3>
          <p>Compare your selected 8-card deck against any player tag, deck link, or recent opponent.</p>
        </div>
      </div>

      <div className="ri-revamp-two-col">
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
            <button
              type="button"
              className="ri-button"
              disabled={loading || !opponentTag.trim()}
              onClick={() => void scoutOpponent(opponentTag)}
            >
              <Search size={14} aria-hidden="true" />
              {loading ? "Loading…" : "Load"}
            </button>
          </div>
        </div>

        <div className="ri-field">
          <span>Or import official deck link</span>
          <div className="ri-revamp-input-row">
            <input
              aria-label="Official Clash Royale deck link"
              placeholder="https://link.clashroyale.com/deck/en?deck=…"
              value={deckLinkInput}
              onChange={(e) => setDeckLinkInput(e.target.value)}
            />
            <button
              type="button"
              className="ri-button-secondary"
              disabled={!deckLinkInput.trim() || !catalog.length}
              onClick={handleImportLink}
            >
              <Link2 size={14} aria-hidden="true" />
              Import
            </button>
          </div>
        </div>
      </div>

      {recentOpponents.length > 0 && (
        <div className="ri-revamp-quick-picks">
          <span className="ri-tiny ri-muted">Recent battle decks:</span>
          {recentOpponents.map((opp, idx) => (
            <button
              key={(opp.tag || opp.name) + "-" + idx}
              type="button"
              className="ri-chip"
              onClick={() => {
                setError("");
                setEnemy(applySpecialSlotAssignments(opp.cards));
                setEnemyLabel(`Recent opponent · ${opp.name}`);
              }}
            >
              {opp.name}
            </button>
          ))}
        </div>
      )}

      {error && <div className="ri-alert" role="alert">{error}</div>}

      {enemy.length === 8 && (
        <>
          {enemyLabel && <p className="ri-tiny ri-muted">Comparing against: <strong>{enemyLabel}</strong></p>}
          <div className="ri-deck-grid">
            {enemy.map((c) => (
              <div className="ri-deck-tile" key={c.id}>
                <div className="ri-art">
                  {c.image && <img src={c.image} alt="" loading="lazy" />}
                  {!c.tower && (
                    <span className="ri-cost">
                      <ElixirIcon cost={c.elixir} size={24} decorative />
                    </span>
                  )}
                </div>
                <strong>{c.name}</strong>
                <small>{c.roles[0] ?? "Card"}</small>
              </div>
            ))}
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
          Load an opponent deck above alongside your complete 8-card deck to inspect elixir cycle and threat notes.
        </p>
      )}
    </div>
  );
}
