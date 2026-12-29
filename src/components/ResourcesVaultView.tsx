"use client";

import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BookmarkCheck,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Layers,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
} from "lucide-react";
import type { Card } from "../lib/model";
import {
  CURRENCY_RESOURCES,
  hasEnteredResources,
  MAGIC_ITEM_RESOURCES,
  type ResourceCatalogItem,
  type ResourceKey,
  type ResourceUpgradePlan,
  type SavedResources,
} from "../lib/upgradeResources";
import { CardFormIcon } from "./CardFormIcon";
import { ElixirIcon } from "./ElixirIcon";
import { GraphicalNumberInput } from "./GraphicalControls";
import { ResourceIcon } from "./ResourceIcon";

export type ResourcePlanScope = "deck" | "collection" | "all";

type InventorySummaryProps = {
  starPoints: number | null;
  totalDonations: number | null;
  challengeCardsWon: number | null;
  totalCardCopies: number;
  copiesByRarity: { rarity: string; count: number }[];
  unlockedEvos: number;
  unlockedHeroes: number;
  apiBudget: Partial<SavedResources> & { shards?: number };
};

function fmtNum(n: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: n >= 100_000 ? "compact" : "standard",
  }).format(n);
}

function isApiSyncedKey(
  key: ResourceKey,
  inventory: InventorySummaryProps,
): boolean {
  if (key === "starPoints") return inventory.starPoints != null;
  if (key === "evoShards") return inventory.apiBudget.evoShards != null || inventory.apiBudget.shards != null;
  return inventory.apiBudget[key] != null;
}

export function ResourcesVaultView({
  resource,
  onChangeResource,
  onSaveResources,
  onResetResources,
  savedNotice,
  inventory,
  plan,
  planScope,
  onChangePlanScope,
  cap,
  onSelectCard,
}: {
  resource: SavedResources;
  onChangeResource: (key: ResourceKey, value: number) => void;
  onSaveResources: () => void;
  onResetResources: () => void;
  savedNotice: string;
  inventory: InventorySummaryProps;
  plan: ResourceUpgradePlan;
  planScope: ResourcePlanScope;
  onChangePlanScope: (next: ResourcePlanScope) => void;
  cap: number;
  onSelectCard: (card: Card) => void;
}) {
  const hasAny = hasEnteredResources(resource);
  const readyMoves =
    plan.summary.affordableLevelUps +
    plan.summary.affordableEvos +
    plan.summary.affordableHeroes;

  const renderTileInput = (item: ResourceCatalogItem) => {
    const val = resource[item.key];
    const ratio = item.cap ? Math.min(100, Math.round((val / item.cap) * 100)) : 0;
    const isFull = item.cap != null && val >= item.cap;
    const synced = isApiSyncedKey(item.key, inventory);
    const step =
      item.key === "gold"
        ? 1000
        : item.key === "starPoints" || item.key === "crystals"
          ? 100
          : item.key === "commonWildCards"
            ? 50
            : item.key === "rareWildCards"
              ? 10
              : item.key === "epicWildCards"
                ? 5
                : 1;

    return (
      <div
        key={item.key}
        className={`ri-res-tile is-${item.tone}${isFull ? " is-full" : ""}`}
      >
        <div className="ri-res-tile-head">
          <span className="ri-res-tile-title">{item.shortLabel}</span>
          {isFull && (
            <span className="ri-res-cap-alert" title="At or above inventory cap">
              !
            </span>
          )}
          {!isFull && synced && <span className="ri-res-api-tag">API</span>}
        </div>

        <div className="ri-res-icon-stage">
          <ResourceIcon resource={item.key} size={36} className="ri-res-svg" />
        </div>

        <GraphicalNumberInput
          compact
          min={0}
          step={step}
          ariaLabel={item.label}
          value={val}
          suffix={item.cap != null ? `/ ${item.cap}` : undefined}
          onChangeText={(next) =>
            onChangeResource(item.key, Math.max(0, Math.trunc(Number(next) || 0)))
          }
          className="ri-res-input-row"
        />

        {item.cap != null && (
          <div className="ri-res-fill-track" aria-hidden="true">
            <span style={{ width: `${ratio}%` }} />
          </div>
        )}
        <small className="ri-res-hint">{item.effectHint}</small>
      </div>
    );
  };

  return (
    <div className="ri-res-wrap">
      <section className="ri-panel ri-res-vault-panel" aria-label="Clash Royale resources vault">
        <div className="ri-res-vault-head">
          <div>
            <h3>
              <Sparkles size={15} aria-hidden="true" /> Resources &amp; Magic Items
            </h3>
            <p>
              Enter your in-game Gold, Gems, Star Points, Crystals, and Magic Items to calculate your strongest immediate upgrades.
            </p>
          </div>
          <div className="ri-res-actions">
            <button type="button" className="ri-button" onClick={onSaveResources}>
              <BookmarkCheck size={14} aria-hidden="true" /> Save resources
            </button>
            <button
              type="button"
              className="ri-button-secondary"
              onClick={onResetResources}
              disabled={!hasAny}
            >
              <RotateCcw size={13} aria-hidden="true" /> Reset
            </button>
            {savedNotice && <span className="ri-res-saved">{savedNotice}</span>}
          </div>
        </div>

        <div className="ri-res-group">
          <span className="ri-res-group-label">Currencies</span>
          <div className="ri-res-currency-grid">
            {CURRENCY_RESOURCES.map(renderTileInput)}
          </div>
        </div>

        <div className="ri-res-group">
          <span className="ri-res-group-label">Magic Items</span>
          <div className="ri-res-magic-grid">
            {MAGIC_ITEM_RESOURCES.map(renderTileInput)}
          </div>
        </div>

        <div className="ri-up-api-stats" aria-label="Fetched Clash Royale user details">
          {inventory.totalCardCopies > 0 && (
            <span className="ri-up-api-pill">
              <img src="/game-icons/stats/count.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
              <span>Card Copies: <strong>{fmtNum(inventory.totalCardCopies)}</strong></span>
            </span>
          )}
          <span className="ri-up-api-pill">
            <CardFormIcon form="evolution" className="ri-up-inline-icon" decorative />
            <span>Evos Unlocked: <strong>{inventory.unlockedEvos}</strong></span>
          </span>
          <span className="ri-up-api-pill">
            <img src="/game-icons/card-forms/hero-coin.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" />
            <span>Heroes Unlocked: <strong>{inventory.unlockedHeroes}</strong></span>
          </span>
          {inventory.totalDonations != null && (
            <span className="ri-up-api-pill">
              <Trophy size={12} aria-hidden="true" />
              <span>Donations: <strong>{fmtNum(inventory.totalDonations)}</strong></span>
            </span>
          )}
          {inventory.challengeCardsWon != null && (
            <span className="ri-up-api-pill">
              <Award size={12} aria-hidden="true" />
              <span>Challenge cards: <strong>{fmtNum(inventory.challengeCardsWon)}</strong></span>
            </span>
          )}
          {inventory.copiesByRarity.map((entry) => (
            <span key={entry.rarity} className="ri-up-api-pill">
              <span>{entry.rarity}: <strong>{fmtNum(entry.count)}</strong></span>
            </span>
          ))}
        </div>
      </section>

      <section className="ri-panel ri-res-plan-panel" aria-label="Resource-powered upgrade plan">
        <div className="ri-res-plan-head">
          <div>
            <h3>
              <Coins size={15} aria-hidden="true" /> Smart Upgrade Planner
            </h3>
            <p>
              Simulates spending your Gold, Wild Cards, Evo Shards, and Hero Coins down the #1 priority order.
            </p>
          </div>
          <div className="ri-ownership-toggle ri-up-scope-tabs" role="group" aria-label="Resource planner scope">
            {(
              [
                ["deck", "Deck", Swords],
                ["collection", "Collection", Layers],
                ["all", "All", Crown],
              ] as const
            ).map(([val, label, Icon]) => (
              <button
                key={val}
                type="button"
                className={planScope === val ? "is-active" : ""}
                aria-pressed={planScope === val}
                onClick={() => onChangePlanScope(val)}
              >
                <Icon size={13} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        </div>

        <div className="ri-res-plan-kpis">
          <div className="ri-res-kpi">
            <span>Level-ups ready</span>
            <strong>{plan.summary.affordableLevelUps}</strong>
            <small>{fmtNum(plan.summary.wildsSpentTotal)} wilds used</small>
          </div>
          <div className="ri-res-kpi">
            <span>Evos ready</span>
            <strong>{plan.summary.affordableEvos}</strong>
            <small>{resource.evoShards} / 6 shards</small>
          </div>
          <div className="ri-res-kpi">
            <span>Heroes ready</span>
            <strong>{plan.summary.affordableHeroes}</strong>
            <small>{resource.heroCoins} / 200 coins</small>
          </div>
          <div className="ri-res-kpi">
            <span>Gold after plan</span>
            <strong>{fmtNum(plan.summary.goldRemaining)}</strong>
            <small>{fmtNum(plan.summary.goldSpent)} Gold spent</small>
          </div>
        </div>

        {readyMoves > 0 ? (
          <div className="ri-res-steps">
            {plan.levelSteps.map((step, i) => (
              <div key={`lvl-${step.card.id}`} className="ri-res-step">
                <span className="ri-res-step-num">#{i + 1}</span>
                <div className="ri-up-thumb is-sm">
                  {step.card.image ? (
                    <img src={step.card.image} alt={step.card.name} className="ri-up-card-img" loading="lazy" />
                  ) : (
                    <span>{step.card.name.slice(0, 2)}</span>
                  )}
                  {!step.card.tower && (
                    <span className="ri-up-elixir">
                      <ElixirIcon cost={step.card.elixir} size={15} decorative />
                    </span>
                  )}
                </div>
                <div className="ri-res-step-body">
                  <div className="ri-res-step-title">
                    <strong>{step.card.name}</strong>
                    <span className="ri-up-status-pill is-ready">
                      Lv {step.fromLevel} <ArrowRight size={11} aria-hidden="true" /> Lv {step.toLevel}
                    </span>
                    {step.inDeck && (
                      <span className="ri-up-deck-badge">
                        <Swords size={10} aria-hidden="true" /> Deck
                      </span>
                    )}
                  </div>
                  <p className="ri-res-step-meta">
                    Priority #{step.rank} · Spend {fmtNum(step.goldCost)} Gold
                    {step.wildsUsed > 0
                      ? ` + ${fmtNum(step.wildsUsed)} ${step.wildLabel} (+${fmtNum(step.copiesUsed)} owned)`
                      : ` + ${fmtNum(step.copiesUsed)} owned copies`}
                  </p>
                </div>
                <button
                  type="button"
                  className="ri-text-button"
                  onClick={() => onSelectCard(step.card)}
                >
                  Inspect <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              </div>
            ))}

            {plan.evoSteps.map((step) => (
              <div key={`evo-${step.card.id}`} className="ri-res-step is-evo">
                <span className="ri-res-step-num">Evo</span>
                <div className="ri-up-thumb is-sm">
                  {(step.card.evolutionImage ?? step.card.image) ? (
                    <img
                      src={step.card.evolutionImage ?? step.card.image}
                      alt={step.card.name}
                      className="ri-up-card-img"
                      loading="lazy"
                    />
                  ) : (
                    <span>{step.card.name.slice(0, 2)}</span>
                  )}
                </div>
                <div className="ri-res-step-body">
                  <div className="ri-res-step-title">
                    <strong>Unlock {step.card.name} Evolution</strong>
                    <span className="ri-up-status-pill is-got">
                      <CheckCircle2 size={11} aria-hidden="true" /> Ready ({step.shardsUsed} Shards)
                    </span>
                  </div>
                  <p className="ri-res-step-meta">
                    Top priority Evo #{step.rank} · {step.shardsLeftAfter} shards remaining after unlock
                  </p>
                </div>
                <button
                  type="button"
                  className="ri-text-button"
                  onClick={() => onSelectCard(step.card)}
                >
                  Inspect <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              </div>
            ))}

            {plan.heroSteps.map((step) => (
              <div key={`hero-${step.card.id}`} className="ri-res-step is-hero">
                <span className="ri-res-step-num">Hero</span>
                <div className="ri-up-thumb is-sm">
                  {(step.card.heroImage ?? step.card.image) ? (
                    <img
                      src={step.card.heroImage ?? step.card.image}
                      alt={step.card.name}
                      className="ri-up-card-img"
                      loading="lazy"
                    />
                  ) : (
                    <span>{step.card.name.slice(0, 2)}</span>
                  )}
                </div>
                <div className="ri-res-step-body">
                  <div className="ri-res-step-title">
                    <strong>Unlock {step.card.name} Hero</strong>
                    <span className="ri-up-status-pill is-got">
                      <CheckCircle2 size={11} aria-hidden="true" /> Ready ({step.coinsUsed} Coins)
                    </span>
                  </div>
                  <p className="ri-res-step-meta">
                    Top priority Hero #{step.rank} · {step.coinsLeftAfter} hero coins left after unlock
                  </p>
                </div>
                <button
                  type="button"
                  className="ri-text-button"
                  onClick={() => onSelectCard(step.card)}
                >
                  Inspect <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="ri-res-empty">
            <Flame size={16} aria-hidden="true" />
            <span>
              {hasAny
                ? "Not enough Gold or matching Wild Cards yet for a full upgrade in this scope. Check the bottlenecks below or switch scope to Collection / All."
                : "Enter your Gold, Wild Cards, Evo Shards, and Hero Coins above to see exact affordable upgrades."}
            </span>
          </div>
        )}

        {plan.potionCandidate && (
          <div className="ri-res-potion-callout">
            <ResourceIcon resource="boostPotions" size={26} />
            <div>
              <strong>Boost Potion Suggestion ({resource.boostPotions} ready)</strong>
              <p>
                Test <strong>{plan.potionCandidate.name}</strong> (Lv {plan.potionCandidate.level ?? "?"} → Lv {cap} King cap for 3h) before committing permanent Gold or Wild Cards.
              </p>
            </div>
            <button
              type="button"
              className="ri-text-button"
              onClick={() => onSelectCard(plan.potionCandidate!)}
            >
              Inspect <ArrowUpRight size={13} aria-hidden="true" />
            </button>
          </div>
        )}

        {plan.almostReady.length > 0 && (
          <div className="ri-res-bottlenecks">
            <span className="ri-res-group-label">Closest next upgrades</span>
            <div className="ri-res-bottleneck-grid">
              {plan.almostReady.map((target) => (
                <button
                  key={target.card.id}
                  type="button"
                  className="ri-res-bottleneck-card"
                  onClick={() => onSelectCard(target.card)}
                >
                  {target.card.image && (
                    <img src={target.card.image} alt="" className="ri-up-kpi-mini-img" loading="lazy" />
                  )}
                  <div>
                    <strong>#{target.priorityRank} {target.card.name}</strong>
                    <small>
                      Lv {target.fromLevel} → {target.toLevel} · Cost {fmtNum(target.goldCost)} Gold
                      {target.missingGold > 0 ? ` · Need ${fmtNum(target.missingGold)} more Gold` : ""}
                      {target.missingCopies > 0
                        ? ` · Need ${fmtNum(target.missingCopies)} more copies/Wilds`
                        : ""}
                    </small>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
