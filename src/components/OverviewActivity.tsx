"use client";

import { useMemo } from "react";
import { ChevronRight } from "./GameGlyphs";
import { buildAppNotifications, type AppNotificationItem } from "../lib/appNotifications";
import { formatBattleDate, formatBattleMode } from "../lib/battlePresentation";
import type { SavedCardBoostMap } from "../lib/cardBoost";
import type { Battle, Card, Snapshot } from "../lib/model";
import { CharacterArt } from "./CharacterArt";
import { DeckFace } from "./FoeLineup";
import { GameBattleIcon, GameChestIcon, GameCrownIcon, GameRedCrownIcon, GameTrophyIcon } from "./GameIcons";
import { Button } from "./ui";

const RESULT = {
  win: { short: "W", label: "Victory", tone: "is-win" },
  loss: { short: "L", label: "Defeat", tone: "is-loss" },
} as const;

function resultOf(battle: Battle) {
  return battle.outcome === "win" || battle.outcome === "loss"
    ? RESULT[battle.outcome]
    : { short: "–", label: "Draw", tone: "is-unknown" };
}

/** Headquarters feed: the latest matches beside the alerts that need a decision. */
export function OverviewActivity({
  player,
  collection,
  savedBoosts,
  battles,
  nowMs,
  onOpenBattles,
  onOpenAlert,
}: {
  player: Snapshot;
  collection: Card[];
  savedBoosts: SavedCardBoostMap;
  battles: Battle[];
  nowMs?: number;
  onOpenBattles: () => void;
  onOpenAlert: (item: AppNotificationItem) => void;
}) {
  const alerts = useMemo(
    () => buildAppNotifications({ player, collection, savedBoosts, battles, apiReady: true, nowMs }).slice(0, 3),
    [player, collection, savedBoosts, battles, nowMs],
  );
  const recent = battles.slice(0, 5);
  const form = battles.slice(0, 10);

  return (
    <div className="ri-hq-side">
      <section className="ri-panel ri-hq-feed" aria-labelledby="ri-hq-feed-title">
        <div className="ri-hq-head">
          <h2 id="ri-hq-feed-title"><GameBattleIcon size={22} /> Recent battles</h2>
          <Button variant="text" onClick={onOpenBattles}>
            Battle log <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
        {form.length > 0 ? (
          <>
            <div className="ri-hq-form" role="img" aria-label={"Last " + form.length + " results, newest first: " + form.map((b) => resultOf(b).label).join(", ")}>
              {form.map((battle) => (
                <span key={battle.id} className={resultOf(battle).tone}>{resultOf(battle).short}</span>
              ))}
            </div>
            <ul className="ri-hq-battles">
              {recent.map((battle) => {
                const result = resultOf(battle);
                const own = battle.team.find((person) => person.tag === player.tag) ?? battle.team[0];
                const rival = battle.opponent.map((person) => person.name).join(" + ") || "Unknown opponent";
                const theirs = battle.opponent[0]?.crowns;
                return (
                  <li key={battle.id}>
                    <button type="button" className={"ri-hq-battle " + result.tone} onClick={onOpenBattles}>
                      <DeckFace cards={battle.opponent[0]?.cards ?? []} size={42} />
                      <span className="ri-hq-battle-copy">
                        <strong>{rival}</strong>
                        <small>{formatBattleMode(battle.mode, battle.team.length === 2)} · {formatBattleDate(battle.time)}</small>
                      </span>
                      {own?.crowns != null && theirs != null && (
                        <span className="ri-hq-crowns" aria-label={result.label + ", " + own.crowns + " crowns to " + theirs}>
                          <GameCrownIcon size={18} />{own.crowns}<i aria-hidden="true">–</i>{theirs}<GameRedCrownIcon size={18} />
                        </span>
                      )}
                      {battle.trophyChange != null && (
                        <span className="ri-hq-delta">
                          {battle.trophyChange > 0 ? "+" : ""}{battle.trophyChange} <GameTrophyIcon size={14} />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="ri-hq-empty">No battles in this profile yet. Play a match and sync again.</p>
        )}
      </section>

      {alerts.length > 0 && (
        <section className="ri-panel ri-hq-alerts" aria-labelledby="ri-hq-alerts-title">
          <div className="ri-hq-head">
            <h2 id="ri-hq-alerts-title"><GameChestIcon size={24} /> Needs attention</h2>
          </div>
          <ul>
            {alerts.map((item) => (
              <li key={item.id}>
                <button type="button" className={"ri-hq-alert tone-" + item.tone} onClick={() => onOpenAlert(item)}>
                  {item.art && <CharacterArt className="ri-alert-art" name={item.art.name} image={item.art.image} />}
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.detail}</small>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
