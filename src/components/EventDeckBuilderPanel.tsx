"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Check, RefreshCw, Sparkles, Trophy } from "lucide-react";
import type { Card } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { key } from "../lib/engine";
import {
  PRACTICE_EVENT_PRESETS,
  parseLiveEventRuleset,
  recommendEventDecks,
  type EventRuleset,
  type RawEventItem,
} from "../lib/eventDeckBuilder";
import { readApiJson } from "../lib/safeFetchJson";
import {
  fetchSharedFormUsage,
  getCachedFormUsage,
  subscribeFormUsage,
  type FormUsageStats,
} from "../lib/formUsageClient";
import { ElixirIcon } from "./ElixirIcon";
import { activeCardArt, DeckTileHead, deckSlotStateClasses, resolveDeckSlot } from "./DeckSlotUI";
import { GraphicalSelect, type GraphicalSelectOption } from "./GraphicalSelect";

/**
 * Recommends decks tailored to active in-game events or standard challenge rules
 * using the player's owned cards and normalized event level caps.
 */
export function EventDeckBuilderPanel({
  ownedCards,
  currentDeck,
  playerCap,
  mechanics,
  onUseDeck,
  initialEvents,
}: {
  ownedCards: Card[];
  currentDeck: Card[];
  playerCap: number;
  mechanics: MechanicsCatalog | null;
  onUseDeck: (cards: Card[]) => void;
  initialEvents?: RawEventItem[];
}) {
  const [liveEvents, setLiveEvents] = useState<RawEventItem[]>(() => initialEvents ?? []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [formUsage, setFormUsage] = useState<FormUsageStats | null>(() => getCachedFormUsage());

  useEffect(() => {
    const unsubscribe = subscribeFormUsage(setFormUsage);
    if (!getCachedFormUsage()) {
      void fetchSharedFormUsage({ fresh: false }).then((u) => {
        if (u) setFormUsage(u);
      });
    }
    return unsubscribe;
  }, []);

  async function loadEvents() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/rankings");
      const data = await readApiJson<{ events?: unknown }>(res, "Unable to fetch live events.");
      const list = Array.isArray(data.events) ? (data.events as RawEventItem[]) : [];
      setLiveEvents(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load live events.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialEvents !== undefined) return;
    void loadEvents();
  }, [initialEvents]);

  const liveRulesets = useMemo(
    () => liveEvents.map((ev, idx) => parseLiveEventRuleset(ev, idx, playerCap)),
    [liveEvents, playerCap],
  );

  const allRulesets = useMemo(
    () => [...liveRulesets, ...PRACTICE_EVENT_PRESETS],
    [liveRulesets],
  );

  const activeRule: EventRuleset =
    allRulesets.find((r) => r.id === selectedId) ?? allRulesets[0];

  const recommendations = useMemo(
    () =>
      recommendEventDecks(ownedCards, currentDeck, activeRule, playerCap, mechanics, {
        formUsage,
      }),
    [ownedCards, currentDeck, activeRule, playerCap, mechanics, formUsage],
  );

  const eventOptions = useMemo<GraphicalSelectOption<string>[]>(
    () => [
      ...liveRulesets.map((r) => ({
        value: r.id,
        label: r.title,
        subtitle: `Live event · Max ${r.maxElixir} elixir${r.constructible ? "" : " · Custom format"}`,
        badge: `Lv ${r.levelCap}`,
        group: `Live Events (${liveRulesets.length})`,
        icon: <Trophy size={14} />,
      })),
      ...PRACTICE_EVENT_PRESETS.map((r) => ({
        value: r.id,
        label: r.title,
        subtitle: r.rules[0] ?? `Max ${r.maxElixir} avg elixir`,
        badge: `Lv ${r.levelCap}`,
        group: "Challenge Rule Presets",
        icon: <Calendar size={14} />,
      })),
    ],
    [liveRulesets],
  );

  const ownedCount = ownedCards.filter((c) => c.owned && !c.tower).length;

  return (
    <div className="ri-stack ri-ev-panel">
      <div className="ri-section-title">
        <div>
          <h3><Calendar size={18} aria-hidden="true" /> Event-Specific Deck Builder</h3>
          <p>
            Build tournament-capped or speed-tuned decks strictly from your {ownedCount} owned cards.
          </p>
        </div>
        <button
          type="button"
          className="ri-refresh"
          aria-label="Refresh live events"
          disabled={loading}
          onClick={() => void loadEvents()}
        >
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      </div>

      {error && <div className="ri-alert" role="alert">{error}</div>}

      <div className="ri-ev-top-grid">
        <div className="ri-ev-controls">
          <div className="ri-field">
            <span>Target event / challenge rule</span>
            <GraphicalSelect
              ariaLabel="Target event or challenge rule"
              value={activeRule.id}
              options={eventOptions}
              searchable={eventOptions.length > 6}
              onChange={(val) => setSelectedId(val)}
            />
          </div>
          <div className="ri-ev-meta-badges">
            <span className="ri-status">
              {activeRule.source === "live" ? "Live API Event" : "Practice Rule Preset"}
            </span>
            <span className="ri-status">Level Cap: Lv {activeRule.levelCap}</span>
            <span className="ri-status">Max Avg Elixir: {activeRule.maxElixir}</span>
          </div>
          {liveRulesets.length === 0 && !loading && (
            <p className="ri-tiny ri-muted" style={{ margin: 0 }}>
              No live events returned right now; using standard challenge presets.
            </p>
          )}
        </div>

        <div className="ri-ev-rules-box">
          <strong><Sparkles size={14} aria-hidden="true" /> Applied event rules</strong>
          <ul>
            {activeRule.rules.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </div>

      {!activeRule.constructible ? (
        <div className="ri-alert" role="status">
          {activeRule.nonConstructibleReason} Choose another constructed event or preset above to generate an 8-card deck.
        </div>
      ) : recommendations.length === 0 ? (
        <p className="ri-muted ri-tiny">
          Could not build an 8-card legal deck from your current owned collection under these event constraints.
        </p>
      ) : (
        <div className="ri-stack">
          {recommendations.map((rec, idx) => {
            const isSelected = key(rec.cards) === key(currentDeck);
            return (
              <article className="ri-candidate" key={key(rec.cards)}>
                <div className="ri-row ri-space">
                  <div>
                    <strong>Event option {idx + 1} · {rec.eventScore}/100</strong>
                    <div className="ri-tiny ri-muted">
                      Avg elixir {rec.avgElixir?.toFixed(2) ?? "—"} · Audit {rec.auditPassed}/{rec.auditTotal}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ri-team-select"
                    disabled={isSelected}
                    onClick={() => onUseDeck(rec.cards)}
                  >
                    {isSelected ? <><Check size={14} aria-hidden="true" /> Selected deck</> : "Use this deck"}
                  </button>
                </div>

                <div className="ri-deck-grid">
                  {(() => {
                    const hasEvoChamp = rec.cards.some((c) => c.specialSlot === "Evolved Champion");
                    return rec.cards.map((card, index) => {
                      const effLv =
                        card.level != null ? Math.min(card.level, activeRule.levelCap) : null;
                      const slotInfo = resolveDeckSlot(card, index, hasEvoChamp);
                      const art = activeCardArt(card);
                      return (
                        <div
                          className={"ri-deck-tile" + deckSlotStateClasses(slotInfo)}
                          title={slotInfo.tooltip || undefined}
                          key={card.id}
                        >
                          <DeckTileHead
                            slotInfo={slotInfo}
                            levelLabel={effLv != null ? `Lv ${effLv}` : "Lv ?"}
                            capped={effLv != null && effLv >= activeRule.levelCap}
                          />
                          <div className="ri-art">
                            {art && <img src={art} alt="" loading="lazy" />}
                            {!card.tower && (
                              <span className="ri-cost">
                                <ElixirIcon cost={card.elixir} size={24} decorative />
                              </span>
                            )}
                          </div>
                          <strong>{card.name}</strong>
                          <small>
                            {card.level != null && effLv != null && effLv < card.level
                              ? `Capped from Lv ${card.level}`
                              : slotInfo.subLabel}
                          </small>
                        </div>
                      );
                    });
                  })()}
                </div>

                <ul className="ri-ev-fit-notes">
                  {rec.fitNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
