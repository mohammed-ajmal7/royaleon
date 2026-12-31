"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cardCutout, signatureSquad } from "../lib/playerSignature";
import { CharacterArt, useSignature } from "./CharacterArt";
import { ChevronDown, SlidersHorizontal } from "./GameGlyphs";
import { GraphicalRange } from "./GraphicalControls";
import type { GraphicalSelectOption } from "./GraphicalSelect";

/** One of the player's regulars, so each finder is fronted by a different card they really use. The favourite fronts its own builder. */
export function useRegular(index: number, fallback: string): string {
  const { signature } = useSignature();
  if (!signature) return fallback;
  const names = signatureSquad(signature, [], 12).map((entry) => entry.card.name).filter((name) => cardCutout(name) && name !== signature.favourite?.card.name);
  return names[index] ?? fallback;
}

/**
 * The frame every deck builder sits in: its settings on one side, its decks on the other.
 * On small screens the two stack, and the settings fold away once the decks arrive.
 */
export function BuilderLayout({
  name,
  className = "",
  intro,
  summary,
  children,
  action,
  stage,
  batch,
  decksFirst = false,
}: {
  name: string;
  className?: string;
  intro: ReactNode;
  /** The settings in a few words, shown while they are folded away. */
  summary: string;
  /** The settings. */
  children: ReactNode;
  /** The button that starts the search. Leave out for builders that update by themselves. */
  action?: ReactNode;
  stage: ReactNode;
  /** Changes with every finished search started by the button, and is empty before the first. */
  batch?: unknown;
  /** For builders that always have decks to show: small screens start with the settings folded. */
  decksFirst?: boolean;
}) {
  const [open, setOpen] = useState(!decksFirst);
  const decks = useRef<HTMLElement>(null);
  const seen = useRef(batch);
  useEffect(() => {
    if (!batch || batch === seen.current) return;
    seen.current = batch;
    if (!window.matchMedia("(max-width: 1023px)").matches) return;
    setOpen(false);
    const frame = requestAnimationFrame(() => decks.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [batch]);
  return (
    <section className={"ri-forge " + (open ? "" : "is-folded ") + (decksFirst ? "is-decks-first " : batch ? "has-decks " : "") + className} aria-label={name}>
      <div className="ri-forge-setup">
        {intro}
        <button type="button" className="ri-forge-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <SlidersHorizontal size={18} aria-hidden="true" />
          <span><strong>Settings</strong><small>{summary}</small></span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        <div className="ri-forge-fields">{children}</div>
        {action && <div className="ri-forge-go">{action}</div>}
      </div>
      <section className="ri-forge-stage" aria-label={name + " results"} ref={decks}>{stage}</section>
    </section>
  );
}

/** Banner that says, in one line, what this finder does. */
export function FinderIntro({
  title,
  blurb,
  star,
  fallback,
  character,
  children,
}: {
  title: ReactNode;
  blurb: ReactNode;
  /** Which of the player's regulars fronts this finder. */
  star: number;
  fallback: string;
  /** Overrides the regular, for a finder built around one chosen card. */
  character?: { name: string; image?: string } | null;
  children?: ReactNode;
}) {
  const regular = useRegular(star, fallback);
  return (
    <header className="ri-find-intro">
      <div>
        <h3>{title}</h3>
        <p>{blurb}</p>
        {children}
      </div>
      <CharacterArt className="ri-find-intro-art" name={character?.name ?? regular} image={character?.image} eager />
    </header>
  );
}

/** Every option on show, with a line explaining the one that is picked. */
export function ChoicePills<T extends string | number>({
  label,
  ariaLabel,
  options,
  value,
  onChange,
  disabled = false,
  note,
}: {
  label: ReactNode;
  ariaLabel: string;
  options: readonly GraphicalSelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Replaces the picked option's own explanation. */
  note?: ReactNode;
}) {
  const picked = options.find((option) => option.value === value);
  return (
    <div className="ri-choice" role="group" aria-label={ariaLabel}>
      <span className="ri-choice-label">{label}</span>
      <div className={"ri-choice-row" + (options.length === 3 ? " is-3" : options.length === 2 || options.length === 4 ? " is-2" : "")}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === value ? "is-active" : ""}
            aria-pressed={option.value === value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        ))}
      </div>
      <small>{note ?? picked?.subtitle}</small>
    </div>
  );
}

/** Slider over a fixed list of steps, for limits such as elixir and card level. */
export function StepSlider({
  label,
  ariaLabel,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: ReactNode;
  ariaLabel: string;
  options: readonly GraphicalSelectOption<number>[];
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const last = Math.max(1, options.length - 1);
  const picked = options[index];
  return (
    <div className="ri-step">
      <span className="ri-step-head"><span>{label}</span><strong>{picked?.label}</strong></span>
      <GraphicalRange
        min={0}
        max={last}
        value={index}
        disabled={disabled}
        ariaLabel={ariaLabel}
        valueText={picked ? `${picked.label}. ${picked.subtitle ?? ""}` : undefined}
        onChange={(step) => {
          // Dragging reports every pixel; only a real change may clear the current results.
          const next = options[step];
          if (next && next.value !== value) onChange(next.value);
        }}
      />
      <small>{picked?.subtitle}</small>
    </div>
  );
}

/** Eight face-down cards marking where the decks will land. */
export function FinderIdle({ label, hint, character = "Mega Knight" }: { label: string; hint: string; character?: string }) {
  return (
    <div className="ri-find-idle">
      <CharacterArt className="ri-find-idle-art" name={character} eager />
      <span className="ri-find-idle-deck" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => <i key={index}><img src="/brand/royaleon-mark.svg" alt="" /></i>)}
      </span>
      <strong>{label}</strong>
      <p>{hint}</p>
    </div>
  );
}
