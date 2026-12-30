"use client";

import { ArrowUpDown, Flame, Heart, Swords } from "./GameGlyphs";
import type { CardStatSortMetric, CardStatSortMode } from "../lib/cardCollectionSort";
import { InlineLoader } from "./ArenaLoader";
import { GraphicalSelect, type GraphicalSelectOption } from "./GraphicalSelect";
import { FilterSheet } from "./PhoneKit";
import { Segment, Segmented } from "./ui";

type Props = {
  sort: CardStatSortMetric;
  mode: CardStatSortMode;
  status: "idle" | "loading" | "ready" | "unavailable";
  onSortChange: (sort: CardStatSortMetric) => void;
  onModeChange: (mode: CardStatSortMode) => void;
};

const SORT_OPTIONS: GraphicalSelectOption<CardStatSortMetric>[] = [
  { value: "none", label: "Default order", subtitle: "Original collection order", badge: "Default", icon: <ArrowUpDown size={14} /> },
  { value: "hitpoints", label: "Highest Hitpoints", subtitle: "Rank tankiest cards first", badge: "HP", icon: <Heart size={14} /> },
  { value: "damage", label: "Highest Damage", subtitle: "Rank hardest single-hit strike", badge: "DMG", icon: <Swords size={14} /> },
  { value: "dps", label: "Highest Damage/Sec", subtitle: "Rank sustained damage output", badge: "DPS", icon: <Flame size={14} /> },
];

export function CardSortControls({ sort, mode, status, onSortChange, onModeChange }: Props) {
  return (
    <div className="ri-card-sort-controls">
      <FilterSheet title="Sort" icon={<ArrowUpDown size={20} />} count={(sort !== "none" ? 1 : 0) + (mode === "max" ? 1 : 0)} summary={SORT_OPTIONS.find((option) => option.value === sort)?.label}>
      <div className="ri-card-sort-select">
        <span>Sort by</span>
        <GraphicalSelect
          compact
          ariaLabel="Sort cards by"
          value={sort}
          options={SORT_OPTIONS}
          onChange={onSortChange}
        />
      </div>
      <div className="ri-card-sort-level">
        <span className="ri-card-sort-level-label">Compare at</span>
        <Segmented label="Card stat level" className="ri-card-sort-toggle">
          {(["current", "max"] as const).map(value => (
            <Segment active={mode === value} key={value} onClick={() => onModeChange(value)}>{value === "current" ? "Current" : "Max"}</Segment>
          ))}
        </Segmented>
      </div>
      {sort !== "none" && status === "loading" &&
        <span className="ri-card-sort-status"><InlineLoader>Loading card stats…</InlineLoader></span>}
      {sort !== "none" && status === "unavailable" &&
        <span className="ri-card-sort-status" role="status">Stat data unavailable</span>}
      {(sort !== "none" && status === "ready" || mode === "max") &&
        <span className="ri-card-sort-status">
          {mode === "current"
            ? "Uses each card’s owned level; cards without a current level sort last."
            : "Uses the highest published level for each card."}
        </span>}
      </FilterSheet>
    </div>
  );
}
