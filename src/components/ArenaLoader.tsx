"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { readVeil, watchVeil } from "../lib/arenaMoves";
import { castFrom, fullCast, recallCast } from "../lib/loaderCast";
import { signatureSquad } from "../lib/playerSignature";
import { CharacterArt, useSignature } from "./CharacterArt";
import { NavGameBadge } from "./GameIcons";

/*
 * Every wait in the app uses one of these. All motion is CSS transform and opacity, so it
 * keeps running on the compositor while a deck builder has the main thread busy.
 */

/** An elixir drop that fills up. Stands in for an icon inside buttons and short status lines. */
export function ElixirSpinner({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={"ri-elixir-spin " + className} style={{ width: size, height: size }} aria-hidden="true">
      <img src="/game-icons/app/elixir.webp" alt="" />
      <span><img src="/game-icons/app/elixir.webp" alt="" /></span>
    </span>
  );
}

/** Icon that becomes the elixir drop while its action runs. */
export function BusyIcon({ busy, size, children }: { busy: boolean; size?: number; children: ReactNode }) {
  return busy ? <ElixirSpinner size={size} /> : <>{children}</>;
}

/** The ten-pip elixir bar. Shows real progress when there is some, and simply charges when there is not. */
export function ElixirBar({ progress, label }: { progress?: { done: number; total: number } | null; label?: string }) {
  const known = progress && progress.total > 0 ? Math.max(0, Math.min(1, progress.done / progress.total)) : null;
  return (
    <span
      className={"ri-elixir-bar" + (known == null ? " is-charging" : "")}
      {...(known == null
        ? { "aria-hidden": true }
        : { role: "progressbar", "aria-label": label ?? "Progress", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(known * 100) })}
    >
      <img src="/game-icons/app/elixir.webp" alt="" />
      <span className="ri-elixir-track">
        <i style={known == null ? undefined : { transform: `translateX(${(known - 1) * 100}%)` }} />
      </span>
    </span>
  );
}

/** Three characters take turns dropping onto the arena. */
function DropStage({ cast }: { cast: string[] }) {
  return (
    <span className="ri-drop" aria-hidden="true">
      <span className="ri-drop-burst" />
      <span className="ri-drop-floor"><i /><i /></span>
      {fullCast(cast).map((name, index) => (
        <span key={index} className="ri-drop-troop" style={{ "--turn": index } as CSSProperties}>
          <CharacterArt name={name} eager />
        </span>
      ))}
    </span>
  );
}

/** Eight cards flip in a wave, showing the cards this player really fields. */
function FlipDeck() {
  const { signature } = useSignature();
  const cards = signature ? signatureSquad(signature, [], 8).map((entry) => entry.card) : [];
  const fallback = ["Knight", "Archers", "Mega Knight", "Valkyrie", "Hog Rider", "Musketeer", "Prince", "P.E.K.K.A"];
  return (
    <span className="ri-flipdeck" aria-hidden="true">
      {fallback.map((name, index) => (
        <span key={index} style={{ "--turn": index } as CSSProperties}>
          <span className="ri-flip-back"><img src="/brand/royaleon-mark.svg" alt="" /></span>
          <span className="ri-flip-front"><CharacterArt name={cards[index]?.name ?? name} image={cards[index]?.image} eager /></span>
        </span>
      ))}
    </span>
  );
}

export function ArenaLoader({
  variant = "stage",
  label,
  hint,
  progress,
  cast,
  reveal = false,
  className = "",
}: {
  /** `stage` drops characters in; `deck` flips eight cards, for anything that builds or reads a deck. */
  variant?: "stage" | "deck";
  label: string;
  hint?: ReactNode;
  progress?: { done: number; total: number } | null;
  cast?: string[];
  /** Bring the loader on screen when the button that started it sits above a long form. */
  reveal?: boolean;
  className?: string;
}) {
  const { signature } = useSignature();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reveal) root.current?.scrollIntoView({ block: "nearest" });
  }, [reveal]);
  return (
    <div ref={root} className={`ri-loader is-${variant} ${className}`} role="status" aria-busy="true">
      {variant === "deck" ? <FlipDeck /> : <DropStage cast={cast ?? castFrom(signature)} />}
      <strong>{label}</strong>
      {hint && <span className="ri-loader-hint">{hint}</span>}
      <ElixirBar progress={progress} label={label} />
    </div>
  );
}

/** Placeholder shaped like the content on its way, so the page does not jump when it lands. */
export function ShapeLoader({ shape = "rows", count = 6, label }: { shape?: "rows" | "tiles" | "stats"; count?: number; label: string }) {
  return (
    <div className={`ri-shapes is-${shape}`} role="status" aria-busy="true">
      <p><ElixirSpinner size={22} /> {label}</p>
      <div aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <span key={index} style={{ "--turn": index } as CSSProperties}><b /><span><i /><i /></span></span>
        ))}
      </div>
    </div>
  );
}

/** Thin elixir stream along a panel while newer data replaces what is already on screen. */
export function SyncStrip({ active }: { active: boolean }) {
  return active ? <span className="ri-panel-sync" role="status" aria-label="Refreshing"><i /></span> : null;
}

/** One line of status text with the elixir drop in front. */
export function InlineLoader({ children }: { children: ReactNode }) {
  return <span className="ri-inline-loader" role="status"><ElixirSpinner size={18} /> {children}</span>;
}

const VEIL_BADGES = ["Home", "Profile", "Cards", "Decks", "Battles", "Clan", "Meta", "Explore"] as const;

/**
 * Blurs the whole page while the next one is built. Always mounted, with every badge ready, so it
 * can appear in the same frame as the tap. It never takes a tap itself: the menu keeps working.
 */
export function ArenaVeil() {
  const { shown, section, label } = useSyncExternalStore(watchVeil, readVeil, readVeil);
  return (
    <div className={"ri-veil" + (shown ? " is-shown" : "")} data-section={section} role="status" aria-hidden={!shown}>
      <span className="ri-veil-badge" aria-hidden="true">
        <span className="ri-veil-ring" />
        {VEIL_BADGES.map((tab) => (
          <span key={tab} className={tab.toLowerCase() === section ? "is-next" : undefined}><NavGameBadge tab={tab} size={84} /></span>
        ))}
      </span>
      <strong>{label}</strong>
      <ElixirBar />
    </div>
  );
}

const SWIPE_TIP = "Swipe left or right to move between sections.";
const TIPS = [
  "Tap any battle to see both decks, card by card.",
  "Your favourite card leads your profile and your footer.",
  "Upgrade Priority ranks your cards by the battles you play.",
  "Save several accounts in the Player Tag Vault and switch any time.",
];
/** Never hold the app behind the gates longer than this, however slow the game API is. */
const MAX_WAIT_MS = 8000;
const GATES_MS = 620;

/**
 * Full-screen battle loading screen. It covers the first visit and every change of player,
 * then the gates slide open on finished content.
 */
export function ArenaGates({
  booted,
  loading,
  target,
  current,
  accounts,
}: {
  /** False until the saved session has been read. */
  booted: boolean;
  loading: boolean;
  /** Tag being loaded, or an empty string. */
  target: string;
  /** Tag on screen now. Refreshing it does not close the gates. */
  current?: string;
  accounts: readonly { tag: string; name?: string }[];
}) {
  const bare = (tag = "") => tag.trim().toUpperCase().replace(/^#/, "");
  const wanted = !booted || (loading && (!current || (bare(target) !== "" && bare(target) !== bare(current))));
  const [phase, setPhase] = useState<"closed" | "opening" | "gone">("closed");
  const [timedOut, setTimedOut] = useState(false);
  const [tips, setTips] = useState(TIPS);
  const [tip, setTip] = useState(0);
  const holding = wanted && !timedOut;

  useEffect(() => {
    if (!wanted) {
      setTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setTimedOut(true), MAX_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [wanted]);

  useEffect(() => {
    if (holding) {
      setPhase("closed");
      return;
    }
    setPhase((now) => (now === "closed" ? "opening" : now));
    const timer = window.setTimeout(() => setPhase("gone"), GATES_MS);
    return () => window.clearTimeout(timer);
  }, [holding]);

  useEffect(() => {
    if (!holding) return;
    // Swiping only works on touch screens, so only they get that tip.
    const useful = window.matchMedia("(pointer: coarse)").matches ? [SWIPE_TIP, ...TIPS] : TIPS;
    setTips(useful);
    const timer = window.setInterval(() => setTip((value) => (value + 1) % useful.length), 3600);
    return () => window.clearInterval(timer);
  }, [holding]);

  if (phase === "gone" && !holding) return null;
  const name = accounts.find((entry) => bare(entry.tag) === bare(target))?.name;
  return (
    <div className={"ri-gates " + (phase === "opening" ? "is-opening" : "is-closed")} role="status" aria-label={name ? `Loading ${name}` : "Loading Royaleon"}>
      <span className="ri-gate is-left" aria-hidden="true" />
      <span className="ri-gate is-right" aria-hidden="true" />
      <div className="ri-gates-stage">
        <p className="ri-gates-brand"><img src="/brand/royaleon-mark.svg" alt="" width={46} height={46} /> Royaleon</p>
        <DropStage cast={booted ? recallCast(target) : []} />
        <strong>{name ? `${name} enters the arena` : bare(target) ? "Scouting player" : "Entering the arena"}</strong>
        <ElixirBar />
        <p className="ri-gates-tip" key={tip}>{tips[tip % tips.length]}</p>
      </div>
    </div>
  );
}
