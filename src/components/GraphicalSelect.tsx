"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Ban,
  Castle,
  Check,
  ChevronDown,
  Crosshair,
  Layers3,
  Plus,
  Repeat2,
  Scale,
  Search,
  Shield,
  Sparkles,
  Trophy,
  X,
  Zap,
} from "./GameGlyphs";
import type { Card } from "../lib/model";
import { focusChoices, type StrategyFocus } from "../lib/deckStrategy";
import type { GlobalRankedLimit } from "../lib/liveMeta";
import { ElixirIcon } from "./ElixirIcon";
import { activeCardArt } from "./DeckSlotUI";
import { CardImage } from "./ui";

export type GraphicalSelectOption<T extends string | number> = {
  value: T;
  label: string;
  subtitle?: string;
  badge?: string;
  group?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

/**
 * Rich graphical selector popover replacing plain native `<select>` menus.
 * Displays icon/artwork, primary name, descriptive subtitle, and badge pill on both
 * the trigger button and every selectable row, while remaining keyboard and screen-reader friendly.
 */
export function GraphicalSelect<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "Choose option…",
  placeholderSubtitle,
  placeholderIcon,
  searchable = false,
  searchPlaceholder = "Filter options…",
  disabled = false,
  compact = false,
  className = "",
}: {
  value: T | "" | null | undefined;
  options: GraphicalSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  placeholder?: string;
  placeholderSubtitle?: string;
  placeholderIcon?: ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const visibleOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(q)) ||
        (opt.badge && opt.badge.toLowerCase().includes(q)) ||
        (opt.group && opt.group.toLowerCase().includes(q)),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
        setQuery("");
      }
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [open]);

  useEffect(() => {
    if (open && searchable) {
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open, searchable]);

  const renderedIcon = selected?.icon ?? placeholderIcon;

  return (
    <div
      ref={rootRef}
      className={
        "ri-gs" +
        (compact ? " is-compact" : "") +
        (open ? " is-open" : "") +
        (className ? " " + className : "")
      }
    >
      <button
        type="button"
        className="ri-gs-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        {renderedIcon && (
          <span className="ri-gs-icon" aria-hidden="true">
            {renderedIcon}
          </span>
        )}
        <span className="ri-gs-copy">
          <strong>{selected ? selected.label : placeholder}</strong>
          {(selected?.subtitle || (!selected && placeholderSubtitle)) && (
            <small>{selected ? selected.subtitle : placeholderSubtitle}</small>
          )}
        </span>
        {selected?.badge && <span className="ri-gs-badge">{selected.badge}</span>}
        <ChevronDown className="ri-gs-caret" size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="ri-gs-dropdown"
        >
          {searchable && (
            <div className="ri-gs-search">
              <Search size={13} aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                aria-label={`Search ${ariaLabel}`}
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="ri-gs-clear"
                  aria-label="Clear filter"
                  onClick={() => setQuery("")}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          <div className="ri-gs-list">
            {visibleOptions.length === 0 ? (
              <p className="ri-muted ri-tiny ri-gs-empty">No matches for “{query}”.</p>
            ) : (
              visibleOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const prevGroup = idx > 0 ? visibleOptions[idx - 1]?.group : undefined;
                const showGroup = Boolean(opt.group && opt.group !== prevGroup);
                return (
                  <div key={String(opt.value)}>
                    {showGroup && <div className="ri-gs-group">{opt.group}</div>}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      className={"ri-gs-option" + (isSelected ? " is-selected" : "")}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                        setQuery("");
                      }}
                    >
                      {opt.icon && (
                        <span className="ri-gs-icon" aria-hidden="true">
                          {opt.icon}
                        </span>
                      )}
                      <span className="ri-gs-copy">
                        <strong>{opt.label}</strong>
                        {opt.subtitle && <small>{opt.subtitle}</small>}
                      </span>
                      {opt.badge && <span className="ri-gs-badge">{opt.badge}</span>}
                      {isSelected && <Check className="ri-gs-check" size={13} aria-hidden="true" />}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Searchable graphical card picker displaying card artwork, level, elixir cost,
 * and role/rarity metadata for every candidate card.
 */
export function GraphicalCardSelect({
  cards,
  onSelect,
  ariaLabel,
  placeholder = "Choose owned card…",
  placeholderSubtitle = "Search by name, role, or rarity",
  tone = "default",
  disabled = false,
  compact = false,
}: {
  cards: Card[];
  onSelect: (card: Card) => void;
  ariaLabel: string;
  placeholder?: string;
  placeholderSubtitle?: string;
  tone?: "default" | "include" | "avoid";
  disabled?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  const sortedCards = useMemo(
    () => [...cards].sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name)),
    [cards],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedCards;
    return sortedCards.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.rarity.toLowerCase().includes(q) ||
        c.roles.some((r) => r.toLowerCase().includes(q)),
    );
  }, [sortedCards, query]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
        setQuery("");
      }
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const toneIcon =
    tone === "include" ? (
      <Plus size={14} />
    ) : tone === "avoid" ? (
      <Ban size={14} />
    ) : (
      <Layers3 size={14} />
    );

  return (
    <div
      ref={rootRef}
      className={
        "ri-gs ri-gs-card-picker" +
        (compact ? " is-compact" : "") +
        (open ? " is-open" : "") +
        (tone !== "default" ? " is-" + tone : "")
      }
    >
      <button
        type="button"
        className="ri-gs-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled || sortedCards.length === 0}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="ri-gs-icon" aria-hidden="true">
          {toneIcon}
        </span>
        <span className="ri-gs-copy">
          <strong>{sortedCards.length === 0 ? "No cards left" : placeholder}</strong>
          <small>{sortedCards.length > 0 ? `${sortedCards.length} available · ${placeholderSubtitle}` : "All cards assigned"}</small>
        </span>
        <ChevronDown className="ri-gs-caret" size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="ri-gs-dropdown"
        >
          <div className="ri-gs-search">
            <Search size={13} aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              aria-label={`Search ${ariaLabel}`}
              placeholder="Search card name, role, rarity…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="ri-gs-clear"
                aria-label="Clear card search"
                onClick={() => setQuery("")}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="ri-gs-list">
            {filtered.length === 0 ? (
              <p className="ri-muted ri-tiny ri-gs-empty">No matching cards for “{query}”.</p>
            ) : (
              filtered.slice(0, 48).map((card) => {
                const art = activeCardArt(card);
                return (
                  <button
                    key={card.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="ri-gs-option is-card-option"
                    onClick={() => {
                      onSelect(card);
                      setOpen(false);
                      setQuery("");
                    }}
                  >
                    {art ? (
                      <CardImage className="ri-gs-card-thumb" src={art} alt="" />
                    ) : (
                      <span className="ri-gs-icon" aria-hidden="true">
                        {card.name.slice(0, 2)}
                      </span>
                    )}
                    <span className="ri-gs-copy">
                      <strong>{card.name}</strong>
                      <small>
                        Lv {card.level ?? "?"} · {card.roles[0] ?? card.rarity}
                        {card.evo ? " · Evo" : card.hero ? " · Hero" : ""}
                      </small>
                    </span>
                    <span className="ri-gs-card-cost" aria-label={`${card.elixir ?? "?"} elixir`}>
                      <ElixirIcon cost={card.elixir} size={18} decorative />
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Graphical include/exclude card chips displaying mini art thumbnail, card name, and level. */
export function CardPreferenceChips({
  cards,
  includeIds,
  excludeIds,
  onRemoveInclude,
  onRemoveExclude,
  ariaLabel = "Selected card preferences",
}: {
  cards: Card[];
  includeIds: number[];
  excludeIds: number[];
  onRemoveInclude: (id: number) => void;
  onRemoveExclude: (id: number) => void;
  ariaLabel?: string;
}) {
  if (includeIds.length === 0 && excludeIds.length === 0) return null;

  function renderChip(id: number, kind: "include" | "exclude") {
    const card = cards.find((c) => c.id === id);
    if (!card) return null;
    const art = activeCardArt(card);
    return (
      <button
        type="button"
        key={`${kind}-${id}`}
        className={`ri-pref-chip ${kind === "include" ? "is-include" : "is-exclude"}`}
        onClick={() => (kind === "include" ? onRemoveInclude(id) : onRemoveExclude(id))}
        title={`Remove ${card.name}`}
      >
        {art && <CardImage src={art} alt="" />}
        <span className="ri-pref-chip-prefix">{kind === "include" ? "+" : "−"}</span>
        <strong>{card.name}</strong>
        <small>Lv {card.level ?? "?"}</small>
        <X size={11} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div className="ri-preference-chips" aria-label={ariaLabel}>
      {includeIds.map((id) => renderChip(id, "include"))}
      {excludeIds.map((id) => renderChip(id, "exclude"))}
    </div>
  );
}

const FOCUS_ICONS: Record<StrategyFocus, ReactNode> = {
  balanced: <Scale size={14} />,
  "fast-attack": <Zap size={14} />,
  "heavy-push": <Shield size={14} />,
  "spell-bait": <Sparkles size={14} />,
  "bridge-pressure": <Crosshair size={14} />,
  "defend-counterattack": <Castle size={14} />,
  "royal-giant": <Trophy size={14} />,
};

const FOCUS_BADGES: Record<StrategyFocus, string> = {
  balanced: "All-round",
  "fast-attack": "Fast",
  "heavy-push": "Beatdown",
  "spell-bait": "Bait",
  "bridge-pressure": "Aggro",
  "defend-counterattack": "Control",
  "royal-giant": "RG",
};

/** Builds graphical options for StrategyFocus playstyle selectors. */
export function playstyleSelectOptions(): GraphicalSelectOption<StrategyFocus>[] {
  return focusChoices.map((choice) => ({
    value: choice.value,
    label: choice.label,
    subtitle: choice.explanation,
    badge: FOCUS_BADGES[choice.value],
    icon: FOCUS_ICONS[choice.value],
  }));
}

/** Builds graphical options for Global Leaderboard sample size selectors. */
export function topSampleSelectOptions(): GraphicalSelectOption<GlobalRankedLimit>[] {
  return [
    { value: 100, label: "Top 100", subtitle: "Fastest, least evidence", badge: "Fast", icon: <Trophy size={14} /> },
    { value: 200, label: "Top 200", subtitle: "Enough games to learn from", badge: "Wide", icon: <Trophy size={14} /> },
    { value: 300, label: "Top 300", subtitle: "Most evidence", badge: "Deep", icon: <Trophy size={14} /> },
  ];
}

/** Builds graphical options for maximum average elixir selectors. */
export function maxElixirSelectOptions(): GraphicalSelectOption<number>[] {
  const tiers: Record<number, { subtitle: string; badge: string }> = {
    3: { subtitle: "Ultra-fast 4-card cycle", badge: "Hyper" },
    3.2: { subtitle: "Aggressive bait & chip", badge: "Fast" },
    3.4: { subtitle: "Fast pressure rotation", badge: "Fast" },
    3.5: { subtitle: "Fast tempo standard", badge: "Fast" },
    3.6: { subtitle: "Balanced cycle control", badge: "Tempo" },
    3.8: { subtitle: "Versatile hybrid range", badge: "Mid" },
    4: { subtitle: "Balanced tempo range", badge: "Mid" },
    4.2: { subtitle: "Solid dual-spell bridge", badge: "Mid+" },
    4.4: { subtitle: "All-6 fortress standard", badge: "Fortress" },
    4.5: { subtitle: "Standard beatdown cap", badge: "Control" },
    5: { subtitle: "Heavy tank allowance", badge: "Heavy" },
    5.5: { subtitle: "Double-tank ceiling", badge: "XL" },
    6: { subtitle: "Very heavy builds", badge: "Mega" },
    7: { subtitle: "No elixir limit", badge: "Open" },
  };
  return [3, 3.2, 3.4, 3.5, 3.6, 3.8, 4, 4.2, 4.4, 4.5, 5, 5.5, 6, 7].map((cost) => ({
    value: cost,
    label: `${cost} max`,
    subtitle: tiers[cost]?.subtitle ?? "Average deck cost cap",
    badge: tiers[cost]?.badge,
    icon: <ElixirIcon cost={cost} size={18} decorative />,
  }));
}

/** Builds graphical options for maximum 4-card cycle cost selectors. */
export function maxCycleSelectOptions(): GraphicalSelectOption<number>[] {
  const tiers: Record<number, { label: string; subtitle: string; badge: string }> = {
    7: { label: "7 cycle max", subtitle: "Hyper 1–2 elixir rotation", badge: "Hyper" },
    8: { label: "8 cycle max", subtitle: "Rapid bait / hog out-cycle", badge: "Blitz" },
    9: { label: "9 cycle max", subtitle: "Fast 4-card cycle (optimal)", badge: "Fast" },
    10: { label: "10 cycle max", subtitle: "Strong rotation score ceiling", badge: "Sharp" },
    11: { label: "11 cycle max", subtitle: "Balanced hybrid cycle", badge: "Mid" },
    12: { label: "12 cycle max", subtitle: "Control / heavier defenders", badge: "Control" },
    14: { label: "14 cycle max", subtitle: "Heavy beatdown allowance", badge: "Heavy" },
    99: { label: "Any cycle", subtitle: "No 4-card cycle cap", badge: "Open" },
  };
  return [7, 8, 9, 10, 11, 12, 14, 99].map((cycle) => ({
    value: cycle,
    label: tiers[cycle]?.label ?? `${cycle} cycle max`,
    subtitle: tiers[cycle]?.subtitle ?? "Maximum sum of 4 cheapest cards",
    badge: tiers[cycle]?.badge,
    icon: <Repeat2 size={14} />,
  }));
}

/** Builds graphical options for minimum owned card level selectors with qualifying card counts. */
export function minLevelSelectOptions(cards: Card[]): GraphicalSelectOption<number>[] {
  const eligiblePool = cards.filter((c) => c.owned && !c.tower && c.level != null);
  return Array.from({ length: 16 }, (_, idx) => {
    const level = idx + 1;
    const count = eligiblePool.filter((c) => (c.level ?? 0) >= level).length;
    const tier =
      level >= 15
        ? "Elite ladder"
        : level >= 14
          ? "High ladder"
          : level === 11
            ? "Tournament Std"
            : level === 1
              ? "All owned levels"
              : "Minimum floor";
    return {
      value: level,
      label: `Lv ${level}+`,
      subtitle: `${tier} · ${count} cards qualify`,
      badge: `${count}`,
      icon: <span className="ri-gs-lvl-pill">{level}</span>,
    };
  });
}
