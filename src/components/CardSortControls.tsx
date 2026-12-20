"use client";

import { ArrowUpDown, Flame, Heart, Swords } from "lucide-react";
import type { CardStatSortMetric, CardStatSortMode } from "../lib/cardCollectionSort";
import { GraphicalSelect, type GraphicalSelectOption } from "./GraphicalSelect";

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
        <div className="ri-card-sort-toggle" role="group" aria-label="Card stat level">
          {(["current", "max"] as const).map(value => (
            <button key={value} type="button" aria-pressed={mode === value}
              className={mode === value ? "is-active" : ""}
              onClick={() => onModeChange(value)}>{value === "current" ? "Current" : "Max"}</button>
          ))}
        </div>
      </div>
      {sort !== "none" && status === "loading" &&
        <span className="ri-card-sort-status" role="status">Loading card stats…</span>}
      {sort !== "none" && status === "unavailable" &&
        <span className="ri-card-sort-status" role="status">Stat data unavailable</span>}
      {(sort !== "none" && status === "ready" || mode === "max") &&
        <span className="ri-card-sort-status">
          {mode === "current"
            ? "Uses each card’s owned level; cards without a current level sort last."
            : "Uses the highest published level for each card."}
        </span>}
    </div>
  );
}
