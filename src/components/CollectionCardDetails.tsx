"use client";

import { cardKind } from "../lib/gameHome";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Clock, Crown, Heart, Swords, X } from "./GameGlyphs";
import { ARCHER_QUEEN_EVOLUTION_IMAGE, type Card } from "../lib/model";
import type { CardReferenceSection, CurrentReference } from "../lib/liveCardReference";
import { getMechanicsRecord, MECHANICS_SOURCE, type MechanicsCatalog } from "../lib/mechanics";
import { statIconPath, statValueWithUnit } from "../lib/statAssets";
import { readApiJson } from "../lib/safeFetchJson";
import { ElixirIcon } from "./ElixirIcon";
import { CardFormIcon } from "./CardFormIcon";
import { ShapeLoader } from "./ArenaLoader";
import { CharacterArt, useSignature } from "./CharacterArt";
import { CardAbilityIcon } from "./CardAbilityIcon";
import { CardBoostIconOverlay, CardBoostInspectorBanner, useBoostClock } from "./CardBoostBadge";
import {
  parseBoostDays,
  remainingBoostDays,
  resolveActiveBoost,
  sanitizeBoostDaysInput,
} from "../lib/cardBoost";
import { buildUnifiedLevelTable, buildUnifiedStatEntries } from "../lib/cardFormStats";
import { Button, CardImage, CloseButton, Fill, Segment, Segmented } from "./ui";

type Form = "base" | "evolution" | "hero";
type Props = {
  card: Card;
  initialForm?: Form;
  initialLevel?: number;
  cap: number;
  /** Nobody is signed in, so the card is shown as a game card and not as one somebody lacks. */
  unowned?: boolean;
  mechanics: MechanicsCatalog | null;
  mechanicsLoading: boolean;
  deckAction?: { label: string; disabled: boolean; run: () => void };
  boostNowMs?: number;
  boostTargetLevel?: number;
  onApplyBoost?: (level: number, durationHours: number) => void;
  onRemoveBoost?: () => void;
  onClose: () => void;
};

function historicalSections(record: ReturnType<typeof getMechanicsRecord>): CardReferenceSection[] {
  if (!record) return [];
  function build(
    name: string,
    facts: Record<string, string | number | null | undefined>,
    columns: Record<string, number[] | null | undefined>,
  ): CardReferenceSection {
    const levels: CardReferenceSection["levels"] = {};
    for (const [label, series] of Object.entries(columns)) {
      series?.forEach((value, index) => {
        if (Number.isFinite(value) && value > 0) (levels[index + 1] ??= {})[label] = String(value);
      });
    }
    return {
      name,
      facts: Object.fromEntries(Object.entries(facts)
        .filter(([, value]) => value != null)
        .map(([label, value]) => [label, String(value)])),
      levels,
    };
  }
  const targets = (air: boolean | null | undefined, ground: boolean | null | undefined) =>
    air && ground ? "Air & Ground" : air ? "Air" : ground ? "Ground" : null;
  const seconds = (value: number | null) => value == null ? null : value + " s";
  const common = {
    Count: record.unitCount,
    Radius: record.areaRadiusTiles,
    "Deploy time": seconds(record.deploySeconds),
  };

  if (record.groupUnits?.length && (record.groupUnits.length > 1 || record.statSubject === "spawned-unit")) {
    return [
      build("Card stats", common, {}),
      ...record.groupUnits.map(unit => build(unit.name, {
        Count: unit.count,
        Targets: targets(unit.targetsAir, unit.targetsGround),
        Range: unit.rangeLabel ?? unit.rangeTiles,
        Speed: unit.moveSpeedLabel,
        "Hit speed": seconds(unit.hitSpeedSeconds),
      }, {
        Hitpoints: unit.hpByLevel,
        Damage: unit.damageByLevel,
        "Damage/sec": unit.dpsByLevel,
        "Shield hitpoints": unit.shieldHpByLevel,
      })),
    ];
  }

  return [build(record.statSubject === "spawned-unit" ? record.statSubjectLabel ?? "Spawned unit" : "Card stats", {
    ...common,
    Targets: record.buildingsOnly ? "Buildings" : targets(record.targetsAir, record.targetsGround),
    Range: record.rangeLabel ?? record.rangeTiles,
    Speed: record.moveSpeedLabel ?? (record.moveSpeedRaw == null ? null : record.moveSpeedRaw + " (source units)"),
    "Hit speed": seconds(record.hitSpeedSeconds),
    "First hit": seconds(record.firstHitSeconds),
  }, record.extraStatsByLevel && Object.keys(record.extraStatsByLevel).length ? record.extraStatsByLevel : {
    Hitpoints: record.hpByLevel,
    Damage: record.damageByLevel,
    "Damage/sec": record.dpsByLevel,
  })];
}

function FormMarker({ form }: { form: Exclude<Form, "base"> }) {
  return <CardFormIcon className={"ri-inspector-form-marker is-" + form} form={form}/>;
}

type RangeEquationEntry = ReturnType<typeof buildUnifiedStatEntries>[number];

function rangeFormEquation(entry: RangeEquationEntry, form: Form) {
  if ((form !== "evolution" && form !== "hero") || !/range/i.test(entry.sourceLabel) || entry.baseValue == null) return null;

  const parse = (value: string) => {
    const match = value.trim().replace(/,/g, "").match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(.*?)$/);
    if (!match) return null;
    const number = Number(match[1]);
    return Number.isFinite(number) ? { number, unit: match[2].trim() } : null;
  };

  const base = parse(entry.baseValue);
  const selectedForm = parse(entry.value);
  if (!base || !selectedForm || base.unit.toLowerCase() !== selectedForm.unit.toLowerCase()) return null;

  const difference = Math.round((selectedForm.number - base.number) * 100) / 100;
  if (Math.abs(difference) < 0.000001) return null;

  return {
    from: statValueWithUnit(entry.baseValue, entry.sourceLabel),
    operator: difference < 0 ? "−" : "+",
    change: new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Math.abs(difference)),
    to: statValueWithUnit(entry.value, entry.sourceLabel),
    form,
  };
}

function FactGrid({ facts, unavailableFacts = [] }: {
  facts: Record<string,string>;
  unavailableFacts?: readonly string[];
}) {
  const entries=Object.entries(facts);
  if (!entries.length) return null;
  return <dl className="ri-inspector-facts ri-inspector-information-facts">
    {entries.map(([label,value])=>{
      const key = label.trim().toLowerCase();
      const form = key === "evolution" ? "evolution" : key === "hero" ? "hero" : null;
      const icon = statIconPath(label);
      return <div key={label} className={"ri-inspector-fact" + (unavailableFacts.includes(label) ? " is-unavailable" : "")}>
        {form
          ? <CardFormIcon form={form} className="ri-inspector-stat-icon ri-inspector-form-info-icon" decorative/>
          : icon && <img className="ri-inspector-stat-icon" src={icon} alt="" loading="lazy" aria-hidden="true"/>}
        <div className="ri-inspector-fact-body">
          <dt>{label}</dt><dd>{statValueWithUnit(value,label)}</dd>
        </div>
      </div>;
    })}
  </dl>;
}

function UnifiedStatGrid({ entries, cardName, form, abilitySections }: {
  entries: ReturnType<typeof buildUnifiedStatEntries>;
  cardName: string;
  form: Form;
  abilitySections: readonly string[];
}) {
  if (!entries.length) return <p className="ri-inspector-note">No combat statistics are available for this form at the selected level.</p>;
  return <dl className="ri-inspector-facts ri-inspector-combat-facts ri-inspector-unified-facts">
    {entries.map(entry=>{
      const isAbilityField = abilitySections.includes(entry.section);
      const rangeEquation = rangeFormEquation(entry, form);
      return <div key={entry.id} className={"ri-inspector-fact" + (isAbilityField ? " is-ability-field" : "")}>
      {statIconPath(entry.sourceLabel)&&<img className="ri-inspector-stat-icon" src={statIconPath(entry.sourceLabel)!} alt="" loading="lazy" aria-hidden="true"/>}
      <div className="ri-inspector-fact-body">
        <dt className={isAbilityField ? "ri-inspector-ability-field-label" : undefined}>
          {isAbilityField && <CardAbilityIcon cardName={cardName} form={form} abilityName={entry.section} size="small"/>}
          <span>{entry.label}</span>{entry.marker && <FormMarker form={entry.marker}/>}
        </dt>
        <dd className={entry.ownedProgression && !rangeEquation ? "has-owned-progression" : undefined}>
          {rangeEquation ? (
            <div className={"ri-inspector-range-equation is-" + rangeEquation.form} role="group"
              aria-label={"Range: " + rangeEquation.from + " " + rangeEquation.operator + " " + rangeEquation.change + " = " + rangeEquation.to}>
              <span className="ri-inspector-range-from">{rangeEquation.from}</span>
              <span className="ri-inspector-range-operator" aria-hidden="true">{rangeEquation.operator}</span>
              <span className="ri-inspector-range-change">{rangeEquation.change}</span>
              <span className="ri-inspector-range-operator" aria-hidden="true">=</span>
              <strong className="ri-inspector-range-result">{rangeEquation.to}</strong>
            </div>
          ) : entry.ownedProgression ? (
            <div className="ri-inspector-owned-equation" role="group"
              aria-label={"Stat change: " + entry.ownedProgression.fromValue + " " +
                entry.ownedProgression.operator + " " + entry.ownedProgression.changeValue + " = " +
                entry.ownedProgression.toValue}>
              <span className="ri-inspector-equation-value">{entry.ownedProgression.fromValue}</span>
              <span className={"ri-inspector-equation-operator " + (entry.ownedProgression.operator === "+" ? "is-increase" : "is-decrease")}>
                {entry.ownedProgression.operator}
              </span>
              <span className="ri-inspector-equation-change">{entry.ownedProgression.changeValue}</span>
              <span className="ri-inspector-equation-equals">=</span>
              <strong className="ri-inspector-equation-result">{entry.ownedProgression.toValue}</strong>
            </div>
          ) : <span className="ri-inspector-stat-value">{statValueWithUnit(entry.value,entry.sourceLabel)}</span>}
          {!rangeEquation && entry.delta && <small className="ri-inspector-stat-delta">{entry.delta} vs Base</small>}
        </dd>
      </div>
    </div>;
    })}
  </dl>;
}

const LEVEL_METRIC_ART = {
  health: "/game-icons/stats/hitpoints.webp",
  dps: "/game-icons/stats/damage-per-second.webp",
  damage: "/game-icons/stats/damage.webp",
  level: "/game-icons/ui/upgrade.webp",
} as const;

function LevelMetricIcon({ label }: { label: string }) {
  const normalized = label.toLowerCase();
  const kind = /hit ?points|health/.test(normalized)
    ? "health"
    : /damage\s*\/\s*sec|dps/.test(normalized)
      ? "dps"
      : /damage/.test(normalized)
        ? "damage"
        : "level";
  return (
    <span className={"ri-level-metric-icon is-" + kind} aria-hidden="true">
      <img src={LEVEL_METRIC_ART[kind]} alt="" />
    </span>
  );
}

function LevelStats({ baseSections, formSections, form, minimum, cap, viewing }: {
  baseSections: CardReferenceSection[];
  formSections: CardReferenceSection[];
  form: Form;
  minimum: number;
  cap: number;
  viewing: number;
}) {
  const table = buildUnifiedLevelTable(baseSections, formSections, form, minimum, cap);
  if (!table.columns.length || !table.rows.length) return null;

  const numeric = (value: string | null) => {
    if (value == null) return null;
    const match = value.replace(/,/g, "").match(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)/);
    if (!match) return null;
    const result = Number(match[0]);
    return Number.isFinite(result) ? result : null;
  };
  const maxima = table.columns.map((_column, index) =>
    Math.max(0, ...table.rows.map(row => numeric(row.cells[index]?.value)).filter((value): value is number => value !== null))
  );

  return (
    <section className="ri-level-table-section ri-unified-level-table" aria-label="Combined card stats by level">
      <div className="ri-level-table-heading">
        <div className="ri-level-table-heading-copy">
          <span className="ri-level-table-eyebrow">LEVEL PROGRESSION</span>
          <strong>{form === "base" ? "Card stats by level" : formLabels[form] + " vs Base"}</strong>
        </div>
        <span className="ri-level-table-count">{table.rows.length} levels</span>
      </div>
      <p className="ri-level-table-caption">
        {form === "base" ? "All available stats in one table." : "Each level is compared with Base at the same level. Changes show the exact difference."}
      </p>
      <div className="ri-inspector-table" tabIndex={0} role="region" aria-label="Combined stats by level">
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="ri-level-table-column is-level">
                  <LevelMetricIcon label="level"/>
                  <span>Level</span>
                </span>
              </th>
              {table.columns.map(column => (
                <th key={column.id} scope="col">
                  <span className={"ri-level-table-column is-" + (/hit ?points|health/i.test(column.sourceLabel) ? "health" : /damage\s*\/\s*sec|dps/i.test(column.sourceLabel) ? "dps" : /damage/i.test(column.sourceLabel) ? "damage" : "other")}>
                    <LevelMetricIcon label={column.sourceLabel}/>
                    <span className="ri-level-table-column-label">{column.label}</span>
                    {column.marker && <FormMarker form={column.marker}/>}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map(row => (
              <tr key={row.level} className={row.level === viewing ? "is-viewing" : undefined}
                aria-current={row.level === viewing ? "true" : undefined}>
                <th scope="row">
                  <span className="ri-level-row-level">{row.level}</span>
                  {row.level === viewing && <span className="ri-level-row-current">Viewing</span>}
                </th>
                {row.cells.map((cell,index) => {
                  const value = cell.value;
                  const numericValue = numeric(value);
                  const maximum = maxima[index] ?? 0;
                  const ratio = numericValue !== null && maximum > 0
                    ? Math.max(0,Math.min(100,numericValue/maximum*100)) : null;
                  return (
                    <td key={table.columns[index].id} className={ratio === null ? undefined : "has-level-bar"}>
                      <span className="ri-level-table-cell">
                        <span className="ri-level-table-value">{value == null ? "—" : statValueWithUnit(value,table.columns[index].sourceLabel)}</span>
                        {cell.delta && <small className="ri-level-table-delta">{cell.delta}</small>}
                        {ratio !== null && (
                          <span className="ri-level-table-track" aria-hidden="true">
                            <Fill pct={ratio}/>
                          </span>
                        )}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const formLabels: Record<Form, string> = { base: "Base", evolution: "Evolution", hero: "Hero" };

export function CollectionCardDetails({ card, initialForm = "base", initialLevel, cap, unowned = false, mechanics, mechanicsLoading, deckAction, boostNowMs, boostTargetLevel, onApplyBoost, onRemoveBoost, onClose }: Props) {
  const { signature } = useSignature();
  const usage = signature?.mostUsed.find(entry => entry.card.id === card.id);
  const isFavourite = signature?.favourite?.card.id === card.id;
  const nowMs = useBoostClock([card], boostNowMs);
  const activeBoost = resolveActiveBoost(card, nowMs);
  const [boostDaysText, setBoostDaysText] = useState<string>(() =>
    String(activeBoost ? remainingBoostDays(activeBoost.expiresAt, nowMs, 30) : 30),
  );
  const parsedBoostDays = parseBoostDays(boostDaysText);
  const canMarkBoost =
    !activeBoost &&
    card.owned &&
    !card.tower &&
    Boolean(onApplyBoost) &&
    Boolean(boostTargetLevel) &&
    (card.level == null || card.level < boostTargetLevel!);
  const canEditBoostDays = Boolean(activeBoost && activeBoost.source === "manual" && onApplyBoost);
  const canRemoveBoost = Boolean(activeBoost && activeBoost.source === "manual" && onRemoveBoost);
  const dialog = useRef<HTMLDialogElement>(null);
  const levelPickerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const levelPickerId = useId();
  const [form, setForm] = useState<Form>(initialForm);
  const [level, setLevel] = useState(initialLevel ?? card.level ?? Math.min(11, cap));
  const [allLevels, setAllLevels] = useState(false);
  const [levelPickerOpen, setLevelPickerOpen] = useState(false);
  const [reference, setReference] = useState<CurrentReference | null>(null);
  const [referenceStatus, setReferenceStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!levelPickerOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !levelPickerRef.current?.contains(event.target)) {
        setLevelPickerOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setLevelPickerOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [levelPickerOpen]);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ id: String(card.id), name: card.name, view: "details" });
    fetch("/api/card-reference?" + query, { signal: controller.signal })
      .then(async response => {
        const data = await readApiJson<CurrentReference>(response, "Reference unavailable");
        if (!data.profile?.forms.base || data.card.id !== card.id) throw new Error("Incomplete reference");
        return data;
      })
      .then(data => {
        if (controller.signal.aborted) return;
        setReference(data);
        setReferenceStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setReferenceStatus("unavailable");
      });
    return () => controller.abort();
  }, [card.id, card.name, attempt]);

  const profile = reference?.profile;
  const prior = getMechanicsRecord(card, mechanics);
  const hasEvolution = Boolean(profile?.forms.evolution) || Boolean(card.evolutionImage) || (card.hasEvolution ?? card.evo ?? null);
  const hasHero = Boolean(profile?.forms.hero) || Boolean(card.heroImage) || (card.hasHero ?? card.hero ?? null);
  const selectable: Form[] = ["base", ...(hasEvolution ? ["evolution" as const] : []), ...(hasHero ? ["hero" as const] : [])];
  const baseSections = profile?.forms.base?.sections ?? (referenceStatus === "unavailable" ? historicalSections(prior) : []);
  const chosen = profile?.forms[form];
  const minimum = Math.min(cap, Math.max(1, card.minimumLevel ?? 1));
  const viewing = Math.min(cap, Math.max(minimum, level));
  const activeSections = form === "base" ? baseSections : [...(chosen?.sections ?? [])];
  if (form !== "base" && chosen?.cycles != null) {
    const cardStatsIndex = activeSections.findIndex(section => section.name === "Card stats");
    if (cardStatsIndex >= 0) {
      activeSections[cardStatsIndex] = {
        ...activeSections[cardStatsIndex],
        facts: { ...activeSections[cardStatsIndex].facts, "Evolution cycles": String(chosen.cycles) },
      };
    } else {
      activeSections.push({ name: "Card stats", facts: { "Evolution cycles": String(chosen.cycles) }, levels: {} });
    }
  }
  const comparisonBase = form !== "base" && !chosen ? [] : baseSections;
  const ownedLevel = card.owned && card.level != null ? card.level : null;
  const statEntries = buildUnifiedStatEntries(comparisonBase, activeSections, form, viewing, ownedLevel);
  const hasRows = buildUnifiedLevelTable(comparisonBase, activeSections, form, minimum, cap).rows.length > 0;
  const abilitySections = activeSections.filter(section =>
    section.name !== "Card stats" &&
    (Boolean(section.description) || Object.keys(section.facts).some(label => /^ability\b/i.test(label)))
  );
  const abilityDescriptions = abilitySections.filter(section => section.description);
  const abilitySectionNames = abilitySections.map(section => section.name);
  const description = chosen?.description ?? (form === "base" && !profile ? prior?.description : null);
  const image = (form === "evolution" ? card.evolutionImage : form === "hero" ? card.heroImage : card.image) ?? card.image;
  const fallbackImage = card.name === "Archer Queen" && form === "evolution"
    ? ARCHER_QUEEN_EVOLUTION_IMAGE
    : card.image;
  const fallbackUrl = referenceStatus === "unavailable" && prior ? prior.sourceUrl ?? MECHANICS_SOURCE : null;
  const sourceUrl = reference?.card.sourceUrl ?? fallbackUrl;
  const sourceDate = reference?.updatedAt ?? prior?.sourceUpdatedAt ?? mechanics?.sourceUpdatedAt;
  const starLevel = card.starLevel == null ? "Not reported" : card.starLevel === 0 ? "None" : String(card.starLevel);
  const formStatus = (available: boolean | null, unlocked: boolean | null, unavailableLabel = "No form listed") =>
    unlocked ? "Unlocked" : available ? card.owned && unlocked === false ? "Locked" : "Available" :
      available === false || profile ? unavailableLabel : "Unknown";
  const evolutionStatus = formStatus(hasEvolution, card.evo, "Not available");
  const heroStatus = formStatus(hasHero, card.hero, "Not available");

  return <dialog ref={dialog} className="ri-card-dialog ri-inspector" aria-labelledby={titleId}
    onClose={onClose} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <article className="ri-inspector-content">
      <header className="ri-inspector-header">
        <div className="ri-inspector-portrait">
          {image ? (
            <CardImage src={image} fallback={fallbackImage} loading="eager" />
          ) : <Crown size={28} aria-hidden="true"/>}
          <CardBoostIconOverlay card={card} nowMs={nowMs}/>
        </div>
        <div className="ri-inspector-identity">
          <h2 id={titleId}>{card.name}</h2>
          <div className="ri-inspector-meta">
            <span>{card.rarity !== "unknown" ? card.rarity : profile?.rarity ?? "Unknown rarity"}</span>
            <span className="ri-inspector-meta-dot" aria-hidden="true">·</span>
            <span>{card.tower ? "Tower Troop" : profile?.type ?? (prior?.kind !== "Other" ? prior?.kind : null) ?? cardKind(card).slice(0, -1)}</span>
            {card.elixir != null && <span className="ri-inspector-cost" aria-label={card.elixir+" elixir"}><ElixirIcon cost={card.elixir} size={24} decorative/>Elixir</span>}
          </div>
          {!unowned && <p className="ri-inspector-ownership">{card.owned ? card.level != null ? "Lv "+card.level+" · Current" : "Current" : "Not owned"}</p>}
          {(isFavourite || usage) && <p className="ri-inspector-usage">
            {isFavourite && <span><Heart size={15}/> Your favourite</span>}
            {usage && <span><Swords size={15}/> {usage.games} of {signature!.battles} battles{usage.wins + usage.losses > 0 && ` · ${Math.round(100 * usage.wins / (usage.wins + usage.losses))}% wins`}</span>}
          </p>}
          <CardBoostInspectorBanner card={card} nowMs={nowMs}/>
          {(canMarkBoost || canEditBoostDays || canRemoveBoost) && (
            <div className="ri-inspector-boost-actions">
              {(canMarkBoost || canEditBoostDays) && (
                <>
                  <label className="ri-inspector-boost-days">
                    <Clock size={11} aria-hidden="true"/>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label="Boost duration in days"
                      placeholder="30"
                      value={boostDaysText}
                      onChange={e => setBoostDaysText(sanitizeBoostDaysInput(e.target.value))}
                    />
                    <span>days</span>
                  </label>
                  <button
                    type="button"
                    className="ri-inspector-boost-mark"
                    disabled={parsedBoostDays < 1}
                    onClick={() =>
                      onApplyBoost?.(
                        canEditBoostDays ? activeBoost!.level : boostTargetLevel!,
                        parsedBoostDays * 24,
                      )
                    }
                  >
                    {canEditBoostDays ? "Set days" : `Mark boosted to Lv ${boostTargetLevel}`}
                  </button>
                </>
              )}
              {canRemoveBoost && (
                <button type="button" className="ri-inspector-boost-remove" onClick={onRemoveBoost}>
                  Remove boost
                </button>
              )}
            </div>
          )}
        </div>
        <CharacterArt className="ri-inspector-character" name={card.name} eager/>
        <CloseButton label="Close card details" onClick={() => dialog.current?.close()}/>
      </header>
      <div className="ri-inspector-body">
        {selectable.length > 1 && <div className="ri-inspector-controls">
          <Segmented label="Card form preview" className="ri-inspector-forms">
            {selectable.map(option => <Segment key={option} active={form === option} onClick={() => setForm(option)}>
              {option !== "base" && <CardFormIcon form={option} className="ri-inspector-form-tab-icon" decorative/>}
              <span>{formLabels[option]}</span>
            </Segment>)}
          </Segmented>
        </div>}
        <section className="ri-level-design" aria-label="Card level">
          <div className="ri-level-toolbar">
            <div className="ri-level-picker" ref={levelPickerRef}>
              {!levelPickerOpen && <button type="button" className="ri-level-trigger" aria-expanded={levelPickerOpen}
                aria-controls={levelPickerId} onClick={() => setLevelPickerOpen(open => !open)}>
                <span className="ri-level-trigger-copy">
                  <span>Card level</span>
                  <strong>Level {viewing}</strong>
                </span>
                {!unowned && <span className={"ri-level-owned-badge" + (card.owned && card.level != null ? "" : " is-unowned")}>
                  {card.owned && card.level != null ? "OWNED · LV " + card.level : card.owned ? "CURRENT" : "NOT OWNED"}
                </span>}
                <ChevronDown className="ri-level-trigger-chevron" size={18} aria-hidden="true"/>
              </button>}
              <div className="ri-level-popover" id={levelPickerId} hidden={!levelPickerOpen}>
                <div className="ri-level-panel">
                  <div className="ri-level-panel-header">
                    <div>
                      <h3>Card Level</h3>
                      <p>Choose a level to view card stats</p>
                    </div>
                    <div className="ri-level-panel-actions">
                      {!unowned && <span className={"ri-level-owned-badge" + (card.owned && card.level != null ? "" : " is-unowned")}>
                        {card.owned && card.level != null ? "OWNED · LV " + card.level : card.owned ? "CURRENT" : "NOT OWNED"}
                      </span>}
                      <button type="button" className="ri-level-panel-close" aria-label="Close card level selector"
                        onClick={() => setLevelPickerOpen(false)}><X size={16}/></button>
                    </div>
                  </div>
                  <div className="ri-level-grid" role="group" aria-label="Choose card level">
                    {Array.from({ length: cap - minimum + 1 }, (_, index) => minimum + index).map(value => {
                      const isOwned = card.owned && value === card.level;
                      return <button key={value} type="button"
                        className={"ri-level-option" + (viewing === value ? " is-selected" : "") + (isOwned ? " is-owned" : "")}
                        aria-pressed={viewing === value} aria-label={"Level " + value + (isOwned ? ", your owned level" : "")}
                        onClick={() => { setLevel(value); setAllLevels(false); setLevelPickerOpen(false); }}>
                        <strong>{value}</strong>
                        <span>{isOwned ? "✓ OWNED" : "LEVEL"}</span>
                      </button>;
                    })}
                  </div>
                  <div className="ri-level-panel-footer">
                    <span>Your actual card level</span>
                    <strong>{card.owned && card.level != null ? "Level " + card.level : card.owned ? "Current level unknown" : "Not owned"}</strong>
                  </div>
                </div>
              </div>
            </div>
            {hasRows && <Button
              variant="secondary"
              className="ri-inspector-all-levels"
              aria-pressed={allLevels}
              onClick={() => setAllLevels(!allLevels)}
            >{allLevels ? "Selected level" : "All levels"}</Button>}
          </div>
        </section>

        {referenceStatus === "unavailable" && <div className="ri-inspector-notice">
          <p>{prior ? "Current reference unavailable. Showing the dated community record." :
            mechanicsLoading ? "Current reference unavailable. Looking for a community record…" : "No combat reference is available for this card."}</p>
          <Button variant="text" onClick={() => { setReferenceStatus("loading"); setAttempt(value => value + 1); }}>Retry</Button>
        </div>}

        {form !== "base" && !chosen && referenceStatus !== "loading" &&
          <p className="ri-inspector-note">Stats for this form are unavailable.</p>}
        <section className="ri-inspector-section ri-inspector-unified-section">
          <h3>Combat stats <span className="ri-inspector-section-level"> · Lv {viewing}</span></h3>
          {referenceStatus === "loading" && !statEntries.length
            ? <ShapeLoader shape="stats" count={6} label="Loading combat stats" />
            : <UnifiedStatGrid entries={statEntries} cardName={card.name} form={form} abilitySections={abilitySectionNames}/>}
          {allLevels && <LevelStats baseSections={comparisonBase} formSections={activeSections}
            form={form} minimum={minimum} cap={cap} viewing={viewing}/>}
          {abilityDescriptions.length > 0 && <details className="ri-inspector-about">
            <summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true"/> Ability details</summary>
            {abilityDescriptions.map(section => <div key={section.name} className="ri-inspector-ability-description">
              <strong className="ri-inspector-ability-heading">
                <CardAbilityIcon cardName={card.name} form={form} abilityName={section.name}/>
                <span>{section.name}</span>
              </strong>
              <p>{section.description}</p>
            </div>)}
          </details>}
        </section>

        {description && <details className="ri-inspector-about"><summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true"/> About {card.name}</summary><p>{description}</p></details>}
        <section className="ri-inspector-section">
          <h3>Card information</h3>
          <FactGrid facts={{
            "Star level": starLevel,
            ...(card.maxStarLevel != null ? { "Maximum star level": String(card.maxStarLevel) } : {}),
            Evolution: evolutionStatus,
            Hero: heroStatus,
            ...(activeBoost ? { Boosted: "BOOSTED · Level " + activeBoost.level } : {}),
            ...(profile?.arena ? { "Unlock arena": profile.arena } : {}),
            ...(card.roles.length ? { Roles: card.roles.join(", ") } : {}),
          }} unavailableFacts={[
            ...(evolutionStatus === "Not available" ? ["Evolution"] : []),
            ...(heroStatus === "Not available" ? ["Hero"] : []),
          ]}/>

        </section>
        {sourceUrl && <p className="ri-inspector-note">
          <a href={sourceUrl} target="_blank" rel="noreferrer">Combat stat source</a>
          {reference?.version && " · Game data " + reference.version}
          {sourceDate && " · " + sourceDate.slice(0, 10)}
        </p>}
        {deckAction && <Button
          variant="secondary"
          disabled={deckAction.disabled}
          onClick={() => { dialog.current?.close(); deckAction.run(); }}
        >{deckAction.label}</Button>}
      </div>
    </article>
  </dialog>;
}
