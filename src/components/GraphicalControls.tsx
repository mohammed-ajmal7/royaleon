"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { Check, Minus, Plus, X } from "./GameGlyphs";
import type { Card } from "../lib/model";
import { GraphicalCardSelect } from "./GraphicalSelect";
import { activeCardArt } from "./DeckSlotUI";
import { CardImage } from "./ui";

/**
 * Custom accessible checkbox button replacing native OS `<input type="checkbox">`.
 */
export function GraphicalCheckbox({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  compact = false,
  className = "",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={
        "ri-gcheck" +
        (checked ? " is-checked" : "") +
        (compact ? " is-compact" : "") +
        (className ? " " + className : "")
      }
      onClick={() => onChange(!checked)}
    >
      <span className="ri-gcheck-box" aria-hidden="true">
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
      {label != null && <span className="ri-gcheck-label">{label}</span>}
    </button>
  );
}

/**
 * Custom numeric input with Royaleon `-`/`+` steppers and zero native OS spin buttons.
 */
export function GraphicalNumberInput({
  value,
  onChangeText,
  ariaLabel,
  min,
  max,
  step = 1,
  allowDecimal = false,
  placeholder,
  suffix,
  compact = false,
  disabled = false,
  className = "",
}: {
  value: string | number;
  onChangeText: (next: string) => void;
  ariaLabel: string;
  min?: number;
  max?: number;
  step?: number;
  allowDecimal?: boolean;
  placeholder?: string;
  suffix?: ReactNode;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const strValue = String(value);
  const numeric = Number(strValue);
  const hasNumeric = strValue.trim() !== "" && Number.isFinite(numeric);

  const clampAndFormat = (raw: number) => {
    let next = raw;
    if (min != null) next = Math.max(min, next);
    if (max != null) next = Math.min(max, next);
    if (allowDecimal) {
      return String(Math.round(next * 100) / 100);
    }
    return String(Math.trunc(next));
  };

  const adjust = (delta: number) => {
    const base = hasNumeric ? numeric : min ?? 0;
    onChangeText(clampAndFormat(base + delta));
  };

  const sanitize = (raw: string) => {
    if (allowDecimal) {
      const cleaned = raw.replace(/[^0-9.]/g, "");
      const dotIndex = cleaned.indexOf(".");
      return dotIndex === -1
        ? cleaned
        : cleaned.slice(0, dotIndex + 1) + cleaned.slice(dotIndex + 1).replace(/\./g, "");
    }
    return raw.replace(/[^0-9]/g, "");
  };

  const atMin = min != null && hasNumeric && numeric <= min;
  const atMax = max != null && hasNumeric && numeric >= max;

  return (
    <div
      className={
        "ri-gnum" +
        (compact ? " is-compact" : "") +
        (disabled ? " is-disabled" : "") +
        (className ? " " + className : "")
      }
    >
      <button
        type="button"
        className="ri-gnum-step"
        aria-label={`Decrease ${ariaLabel}`}
        disabled={disabled || atMin}
        onClick={(e) => {
          e.preventDefault();
          adjust(-step);
        }}
      >
        <Minus size={11} strokeWidth={2.5} aria-hidden="true" />
      </button>
      <input
        type="text"
        inputMode={allowDecimal ? "decimal" : "numeric"}
        aria-label={ariaLabel}
        placeholder={placeholder}
        disabled={disabled}
        value={strValue}
        onChange={(e) => onChangeText(sanitize(e.target.value))}
      />
      {suffix && <span className="ri-gnum-suffix">{suffix}</span>}
      <button
        type="button"
        className="ri-gnum-step"
        aria-label={`Increase ${ariaLabel}`}
        disabled={disabled || atMax}
        onClick={(e) => {
          e.preventDefault();
          adjust(step);
        }}
      >
        <Plus size={11} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Custom interactive range slider replacing native `<input type="range">`.
 */
export function GraphicalRange({
  value,
  min,
  max,
  step = 1,
  ariaLabel,
  valueText,
  onChange,
  disabled = false,
  className = "",
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  ariaLabel: string;
  /** Spoken instead of the raw number, for sliders over named steps. */
  valueText?: string;
  onChange: (next: number) => void;
  disabled?: boolean;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const clamped = Math.max(min, Math.min(max, value));
  const span = Math.max(1, max - min);
  const pct = Math.max(0, Math.min(100, ((clamped - min) / span) * 100));

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = min + ratio * span;
    const stepped = Math.round(raw / step) * step;
    onChange(Math.max(min, Math.min(max, stepped)));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || (e.buttons & 1) === 0) return;
    updateFromClientX(e.clientX);
  };

  return (
    <div className={"ri-grange" + (className ? " " + className : "")}>
      <button
        type="button"
        className="ri-gnum-step"
        aria-label={`Decrease ${ariaLabel}`}
        disabled={disabled || clamped <= min}
        onClick={() => onChange(Math.max(min, clamped - step))}
      >
        <Minus size={11} strokeWidth={2.5} aria-hidden="true" />
      </button>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        aria-valuetext={valueText}
        className="ri-grange-track"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(min, clamped - step));
          } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(max, clamped + step));
          }
        }}
      >
        <span className="ri-grange-fill" style={{ width: `${pct}%` }} />
        <span className="ri-grange-thumb" style={{ left: `${pct}%` }} />
      </div>
      <button
        type="button"
        className="ri-gnum-step"
        aria-label={`Increase ${ariaLabel}`}
        disabled={disabled || clamped >= max}
        onClick={() => onChange(Math.min(max, clamped + step))}
      >
        <Plus size={11} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Custom progress bar replacing native `<progress>`.
 */
export function GraphicalProgress({
  value,
  max,
  ariaLabel,
  className = "",
}: {
  value: number;
  max: number;
  ariaLabel: string;
  className?: string;
}) {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(safeMax, value));
  const pct = Math.round((clamped / safeMax) * 100);
  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={clamped}
      className={"ri-gprogress" + (className ? " " + className : "")}
    >
      <span className="ri-gprogress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * Multi-card graphical selector with chips, replacing native `<select multiple>`.
 */
export function GraphicalCardMultiPicker({
  cards,
  selectedIds,
  onChangeIds,
  ariaLabel,
  placeholder = "Add card…",
  tone = "include",
  maxCount,
}: {
  cards: Card[];
  selectedIds: number[];
  onChangeIds: (next: number[]) => void;
  ariaLabel: string;
  placeholder?: string;
  tone?: "include" | "exclude";
  maxCount?: number;
}) {
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const selectedCards = selectedIds
    .map((id) => cardById.get(id))
    .filter((c): c is Card => Boolean(c));
  const available = cards.filter((c) => !selectedIds.includes(c.id));
  const atMax = maxCount != null && selectedIds.length >= maxCount;

  return (
    <div className="ri-gmulti">
      <GraphicalCardSelect
        ariaLabel={ariaLabel}
        cards={available}
        tone={tone === "exclude" ? "avoid" : "include"}
        placeholder={atMax ? `${selectedIds.length}/${maxCount} selected` : placeholder}
        disabled={atMax}
        onSelect={(card) => {
          if (atMax || selectedIds.includes(card.id)) return;
          onChangeIds([...selectedIds, card.id]);
        }}
      />
      {selectedCards.length > 0 && (
        <div className="ri-gmulti-chips">
          {selectedCards.map((card) => {
            const art = activeCardArt(card);
            return (
              <span
                key={card.id}
                className={"ri-pref-chip " + (tone === "exclude" ? "is-avoid" : "is-include")}
              >
                {art && <CardImage src={art} alt="" width={18} height={22} />}
                <span>{card.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${card.name}`}
                  onClick={() => onChangeIds(selectedIds.filter((x) => x !== card.id))}
                >
                  <X size={11} aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
