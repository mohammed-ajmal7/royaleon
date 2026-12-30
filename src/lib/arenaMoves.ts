import { flushSync } from "react-dom";

export const CELEBRATE_EVENT = "royaleon:celebrate";

/** True when the person wants the big motion: no reduced-motion setting and Battle effects left on. */
export function motionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  return document.documentElement.dataset.effects !== "off" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Throws confetti from the middle of `element`. Does nothing when it is off screen. */
export function celebrate(element: Element | null | undefined) {
  if (!element || !motionAllowed()) return;
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  if (!box.width || y < 0 || y > window.innerHeight) return;
  window.dispatchEvent(new CustomEvent(CELEBRATE_EVENT, { detail: { x, y } }));
}

/* --- Turning to another page behind the full-screen veil ----------------------- */

export type VeilState = { shown: boolean; section: string; label: string };

/** The blur is dense enough to swap the page behind it after this long. */
const COVER_MS = 130;
/** Shorter than this and the veil would read as a flicker. */
const LEAST_MS = 420;
/** A section still fetching keeps the veil a little longer, then shows its own loader. */
const FETCH_GRACE_MS = 700;

let veil: VeilState = { shown: false, section: "profile", label: "" };
const watchers = new Set<() => void>();
const queue: (() => void)[] = [];
let held: Animation[] = [];
let turning = false;

export const readVeil = () => veil;
export function watchVeil(notify: () => void) {
  watchers.add(notify);
  return () => void watchers.delete(notify);
}
function setVeil(next: Partial<VeilState>) {
  veil = { ...veil, ...next };
  watchers.forEach((notify) => notify());
}

const wait = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));
/** Resolves once the browser has drawn what is on the page now. Background tabs draw nothing, hence the timer. */
const drawn = () => Promise.race([new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))), wait(400)]);

/** Entrances made while the veil is up start when it lifts, so they are seen. */
export function holdForVeil(animation: Animation) {
  if (!turning) return;
  animation.pause();
  held.push(animation);
}

function runQueue() {
  flushSync(() => queue.splice(0).forEach((update) => update()));
}

/**
 * Changes page behind a blurred full-screen loader. The veil is on screen before the new page is
 * built, and its motion runs on the compositor, so a heavy page never looks like a frozen one.
 */
export function turnPage(to: { section: string; label: string; direction?: number }, update: () => void) {
  if (typeof requestAnimationFrame !== "function" || document.visibilityState !== "visible") {
    update();
    return;
  }
  queue.push(update);
  setVeil({ shown: true, section: to.section, label: to.label });
  document.documentElement.dataset.turn = (to.direction ?? 1) < 0 ? "previous" : "next";
  // A turn already under way picks this one up, so quick taps share one veil.
  if (!turning) void turn();
}

async function turn() {
  turning = true;
  const root = document.documentElement;
  const began = performance.now();
  try {
    await drawn();
    await wait(COVER_MS);
    while (queue.length) {
      runQueue();
      await drawn();
      const patience = performance.now() + FETCH_GRACE_MS;
      while (!queue.length && performance.now() < patience && document.querySelector('.ri-main [aria-busy="true"]')) await wait(50);
      if (!queue.length) await wait(LEAST_MS - (performance.now() - began));
    }
  } finally {
    // Whatever went wrong above, the page must come back.
    turning = false;
    const direction = root.dataset.turn === "previous" ? -1 : 1;
    delete root.dataset.turn;
    setVeil({ shown: false });
    held.splice(0).forEach((animation) => animation.play());
    if (motionAllowed()) {
      for (const child of document.querySelectorAll(".ri-main > *")) {
        child.animate([{ translate: `${direction * 56}px 0`, scale: ".97" }, {}], { duration: 460, easing: "cubic-bezier(.16, .95, .3, 1)" });
      }
    }
  }
}
