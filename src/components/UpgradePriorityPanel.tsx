"use client";

import { useEffect, useMemo, useState } from "react";
import { cardWorth } from "../lib/battle/forge";
import { fetchSharedFormUsage, getCachedFormUsage, subscribeFormUsage, type FormUsageStats } from "../lib/formUsageClient";
import type { Battle, Card } from "../lib/model";
import { rankForms } from "../lib/upgrade/forms";
import { extractPlayerInventory } from "../lib/upgrade/inventory";
import { rankLevels } from "../lib/upgrade/levels";
import { useUpgradeTrials } from "../lib/upgrade/useUpgradeTrials";
import { emptyResources, hasEnteredResources, mergeSavedAndApiResources, requiredCardsForNextLevel, simulateResourceUpgradePlan, type ResourceKey, type SavedResources } from "../lib/upgradeResources";
import { CardFormIcon } from "./CardFormIcon";
import { ArrowUpCircle, Coins } from "./GameGlyphs";
import { ResourcesVaultView, type ResourcePlanScope } from "./ResourcesVaultView";
import { UpgradeForms } from "./UpgradeForms";
import { UpgradeLevels, type LevelScope } from "./UpgradeLevels";
import { PanelHead, Segment, Segmented } from "./ui";

export type UpgradePrioritySection = "level" | "evolution" | "hero" | "resources";
const INTRO: Record<UpgradePrioritySection, string> = {
  level: "Which card to level up next: the one that wins you the most matches for your gold, in the decks you really play.",
  evolution: "Where your Evolution Shards do the most: the strongest Evolutions of December 2026, and those that fit your deck.",
  hero: "Where your Hero Coins do the most: the strongest Heroes of December 2026, and those that fit your deck.",
  resources: "Enter what you own, and see which of these upgrades you can pay for today.",
};

export function UpgradePriorityPanel({ playerTag, cards, catalog = [], deck, cap, battles = [], towers = [], rawProfile, initialSection = "level", onSelectCard }: {
  playerTag: string;
  cards: Card[]; catalog?: Card[]; deck: Card[]; cap: number;
  battles?: Battle[]; towers?: Card[]; rawProfile?: unknown;
  initialSection?: UpgradePrioritySection;
  onSelectCard: (card: Card) => void;
}) {
  const safeCap = Math.max(1, cap);
  const owned = useMemo(() => cards.filter((card) => card.owned && !card.tower && card.level != null), [cards]);
  const inventory = useMemo(() => extractPlayerInventory(rawProfile, owned), [rawProfile, owned]);
  const [section, setSection] = useState<UpgradePrioritySection>(initialSection), [scope, setScope] = useState<LevelScope>("all"), [planScope, setPlanScope] = useState<ResourcePlanScope>("deck");

  /* What the player owns: from the profile, or typed in and kept on this device. */
  const apiDefaults = useMemo(() => ({ ...inventory.apiBudget, ...(inventory.starPoints != null ? { starPoints: inventory.starPoints } : {}) }), [inventory]);
  const [resource, setResource] = useState<SavedResources>(() => mergeSavedAndApiResources(null, apiDefaults)), [savedNotice, setSavedNotice] = useState("");
  const syncKey = JSON.stringify([playerTag, apiDefaults]);
  useEffect(() => {
    setSavedNotice("");
    let saved: Record<string, unknown> | undefined;
    try { saved = (JSON.parse(window.localStorage.getItem("ri-preferences:" + playerTag) ?? "null") as { resource?: Record<string, unknown> } | null)?.resource; } catch { /* A broken note starts over. */ }
    setResource(mergeSavedAndApiResources(saved, apiDefaults));
    // Only when the player or the numbers of the profile change, not with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncKey]);
  function keepResources(next: SavedResources, notice: string) {
    try {
      window.localStorage.setItem("ri-preferences:" + playerTag, JSON.stringify({ version: 2, resource: next }));
      setSavedNotice(notice);
    } catch { setSavedNotice("Storage unavailable"); }
  }

  const [usage, setUsage] = useState<FormUsageStats | null>(() => getCachedFormUsage()), [loading, setLoading] = useState(false);
  useEffect(() => {
    let here = true;
    const leave = subscribeFormUsage(setUsage);
    if (!getCachedFormUsage()) {
      setLoading(true);
      void fetchSharedFormUsage().finally(() => { if (here) setLoading(false); });
    }
    return () => { here = false; leave(); };
  }, []);

  const trial = useUpgradeTrials({ deck, battles, trophies: inventory.trophies, towers, cap: safeCap, playerTag }), { trials } = trial;
  const levels = useMemo(() => rankLevels({
    cards, catalog, deck, cap: safeCap, battles, playerTag, kingLevel: inventory.kingLevel, copies: inventory.copiesByCardId, resource, tested: trials?.levels, strength: (id) => cardWorth({ id, form: "base" }),
  }), [cards, catalog, deck, safeCap, battles, playerTag, inventory, resource, trials]);
  const evolutions = useMemo(() => ({ kind: "evolution" as const, cards, catalog, deck, battles, playerTag, tested: trials?.forms, progress: inventory.evoShardsByCardId, wild: resource.evoShards }), [cards, catalog, deck, battles, playerTag, trials, inventory, resource.evoShards]);
  const heroes = useMemo(() => ({ ...evolutions, kind: "hero" as const, progress: inventory.heroCoinsByCardId, wild: resource.heroCoins }), [evolutions, inventory, resource.heroCoins]);
  const bestEvolutions = useMemo(() => rankForms(evolutions), [evolutions]), bestHeroes = useMemo(() => rankForms(heroes), [heroes]);

  const plan = useMemo(() => {
    const step = <T extends { card: Card; inDeck: boolean }>(pick: T, status: string) => ({ card: pick.card, inSelectedDeck: pick.inDeck, status });
    return simulateResourceUpgradePlan({
      levelCandidates: levels.picks.filter((pick) => pick.when !== "locked" && pick.when !== "max" && (planScope !== "deck" || pick.inDeck)).map((pick) => step(pick, "upgrade")),
      evoCandidates: bestEvolutions.filter((pick) => pick.status === "open").map((pick) => step(pick, "form-locked")),
      heroCandidates: bestHeroes.filter((pick) => pick.status === "open").map((pick) => step(pick, "form-locked")),
      copiesByCardId: inventory.copiesByCardId, evoShardsByCardId: inventory.evoShardsByCardId, heroCoinsByCardId: inventory.heroCoinsByCardId,
      resource, cap: safeCap, requiredCardsForLevel: requiredCardsForNextLevel,
    });
  }, [levels, bestEvolutions, bestHeroes, inventory, resource, safeCap, planScope]);
  const ready = plan.summary.affordableLevelUps + plan.summary.affordableEvos + plan.summary.affordableHeroes;
  const strongest = useMemo(() => (section === "evolution" || section === "hero" ? rankForms({ ...(section === "hero" ? heroes : evolutions), order: "all" }) : []), [section, evolutions, heroes]);

  return (
    <div className="ri-stack ri-ug">
      <section className="ri-panel ri-ug-head">
        <PanelHead title={<><ArrowUpCircle size={19} aria-hidden="true" /> Upgrade Priority</>} sub={INTRO[section]} />
        <Segmented label="What to upgrade" role="tablist" className="ri-ug-tabs">
          <Segment tab active={section === "level"} onClick={() => setSection("level")}><ArrowUpCircle size={16} aria-hidden="true" /> Level</Segment>
          <Segment tab active={section === "evolution"} onClick={() => setSection("evolution")}><CardFormIcon form="evolution" className="ri-up-inline-icon" decorative /> Evolution</Segment>
          <Segment tab active={section === "hero"} onClick={() => setSection("hero")}><img src="/game-icons/card-forms/hero-coin.svg" alt="" className="ri-up-inline-icon" aria-hidden="true" /> Hero</Segment>
          <Segment tab active={section === "resources"} onClick={() => setSection("resources")}><Coins size={16} aria-hidden="true" /> Resources{ready > 0 && <span className="ri-up-tab-count">{ready}</span>}</Segment>
        </Segmented>
      </section>
      {section === "level" && (
        <UpgradeLevels
          picks={levels.picks} king={levels.king} usage={usage} loading={loading} trial={trial} deck={deck} cap={safeCap} goldKnown={hasEnteredResources(resource) && resource.gold > 0 ? resource.gold : null}
          scope={scope} onScope={setScope} onSelectCard={onSelectCard} onOpenResources={() => setSection("resources")}
        />
      )}
      {(section === "evolution" || section === "hero") && <UpgradeForms key={section} kind={section} picks={section === "hero" ? bestHeroes : bestEvolutions} strongest={strongest} usage={usage} loading={loading} onSelectCard={onSelectCard} />}
      {section === "resources" && (
        <ResourcesVaultView
          resource={resource} savedNotice={savedNotice} inventory={inventory} plan={plan} planScope={planScope} cap={safeCap}
          onChangeResource={(key: ResourceKey, value) => { setSavedNotice(""); setResource((before) => ({ ...before, [key]: value })); }}
          onSaveResources={() => keepResources(resource, "Saved on device")}
          onResetResources={() => { const empty = emptyResources(inventory.starPoints != null ? { starPoints: inventory.starPoints } : {}); setResource(empty); keepResources(empty, "Reset"); }}
          onChangePlanScope={setPlanScope} onSelectCard={onSelectCard}
        />
      )}
    </div>
  );
}
