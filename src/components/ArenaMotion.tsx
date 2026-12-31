"use client";

import { useEffect } from "react";
import { holdForVeil } from "../lib/arenaMoves";
import { useThemeControl } from "./ThemeProvider";

type Entrance = { frames: Keyframe[]; ms: number; easing: string; gap: number };

const SPRING = "cubic-bezier(.2, 1.35, .4, 1)";
const GLIDE = "cubic-bezier(.16, .9, .3, 1)";

/*
 * How each kind of element arrives. These use the separate translate/scale/rotate properties, so
 * they add to whatever transform the element already has.
 */
const ENTRANCES: Record<string, Entrance> = {
  rise: { frames: [{ opacity: 0, translate: "0 34px", scale: ".97" }, {}], ms: 420, easing: GLIDE, gap: 50 },
  deal: { frames: [{ opacity: 0, translate: "0 46px", rotate: "-9deg", scale: ".72" }, { opacity: 1, offset: 0.55 }, {}], ms: 460, easing: SPRING, gap: 26 },
  charge: { frames: [{ opacity: 0, translate: "-44px 0" }, { opacity: 1, offset: 0.6 }, {}], ms: 380, easing: GLIDE, gap: 34 },
  pop: { frames: [{ opacity: 0, scale: ".7", translate: "0 14px" }, { opacity: 1, offset: 0.5 }, {}], ms: 420, easing: SPRING, gap: 42 },
  grow: { frames: [{ scale: "0 1" }, {}], ms: 760, easing: "cubic-bezier(.2, .8, .2, 1)", gap: 40 },
};

const WHAT_MOVES: [keyof typeof ENTRANCES, string][] = [
  ["deal", ".ri-cards > .ri-card, .ri-deck-grid > .ri-deck-tile, .ri-squad-line > li, .ri-meta-podium-card, .ri-level-grid > button, .ri-home-cards > li, .ri-clan-favourites li"],
  ["charge", ".ri-battle, .ri-home-board li, .ri-revamp-leader-row, .ri-up-row, .ri-bi-deck-row, .ri-clan-table tbody > tr, .ri-hq-battles > li, .ri-meta-freq-row, .ri-pt-bar-row, .reasoned-threat, .ri-threat-card"],
  ["pop", ".ri-banner-facts > div, .ri-profile-stat, .ri-hub-door, .ri-bi-kpi, .ri-meta-kpi, .ri-up-kpi, .ri-meta-card-tile, .ri-pqa-card, .ri-pt-card, .ri-revamp-fact, .ri-res-tile, .ri-res-kpi, .ri-res-bottleneck-card, .ri-inspector-fact, .ri-overview-deck-chip, .ri-lab-tabs > button, .ri-foot-sections li, .ri-home-events li, .ri-door-portrait"],
  ["rise", ".ri-stack > .ri-panel, .ri-foot-cast > *, .ri-foot-grid > *, .ri-empty-scene"],
  ["grow", ".ri-fill"],
];
const EVERYTHING = WHAT_MOVES.map(([, selector]) => selector).join(",");
const PREMIUM = ".is-frame-legendary, .is-frame-champion, .is-frame-evo, .is-frame-hero";
const TILTS = ".ri-cards > .ri-card, .ri-deck-grid > .ri-deck-tile, .ri-hub-door, .ri-squad-member, .ri-squad-lead, .ri-meta-podium-card, .ri-pqa-card, .ri-lab-tabs > button";
const LONGEST_WAIT = 12;

const kindOf = (element: Element) => WHAT_MOVES.find(([, selector]) => element.matches(selector))?.[0];

/**
 * Entrances, card tilt and drifting embers for every screen. Elements are found by their shared class
 * names, so new screens get the motion for free. Nothing is ever hidden in the stylesheet: an element
 * this never reaches is simply already there.
 */
export function ArenaMotion() {
  const { effects } = useThemeControl();

  useEffect(() => {
    const main = document.querySelector(".ri-main");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!main || !effects || calm.matches) return;

    const met = new WeakSet<Element>();

    /** Plays a group together, each a beat after the one before. */
    function play(elements: Element[]) {
      const turns: Record<string, number> = {};
      for (const element of elements) {
        const kind = kindOf(element);
        if (!kind) continue;
        const { frames, ms, easing, gap } = ENTRANCES[kind];
        const turn = (turns[kind] = (turns[kind] ?? -1) + 1);
        const delay = Math.min(turn, LONGEST_WAIT) * gap;
        holdForVeil(element.animate(frames, { duration: ms, easing, delay, fill: "backwards" }));
        if (kind === "deal" && element.matches(PREMIUM)) {
          const sheen = element.animate(
            [{ opacity: 0, backgroundPosition: "140% 0" }, { opacity: 0.9, offset: 0.2 }, { opacity: 0.9, offset: 0.8 }, { opacity: 0, backgroundPosition: "-40% 0" }],
            { duration: 900, delay: delay + 260, easing: "ease-in-out", pseudoElement: "::after" },
          );
          holdForVeil(sheen);
        }
      }
    }

    const sight = new IntersectionObserver((entries) => {
      const arrived = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target);
      arrived.forEach((element) => sight.unobserve(element));
      play(arrived);
    });

    /** What is already in view starts now, before it can be painted at rest; the rest waits to be scrolled to. */
    function meet(scope: Element) {
      const fresh = [...(scope.matches(EVERYTHING) ? [scope] : []), ...scope.querySelectorAll(EVERYTHING)].filter((element) => !met.has(element));
      if (!fresh.length) return;
      const height = window.innerHeight;
      const now = fresh.filter((element) => {
        met.add(element);
        const box = element.getBoundingClientRect();
        if (box.height && box.top < height && box.bottom > 0) return true;
        sight.observe(element);
        return false;
      });
      play(now);
    }

    const changes = new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof Element && node.isConnected) meet(node);
    });
    changes.observe(main, { childList: true, subtree: true });
    meet(main);
    return () => {
      changes.disconnect();
      sight.disconnect();
    };
  }, [effects]);

  // Cards lean towards the pointer and catch the light. Mouse only: touch has its own press effect.
  useEffect(() => {
    const able = window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)");
    if (!effects || !able.matches) return;
    let held: HTMLElement | null = null;
    let box: DOMRect | null = null;
    let frame = 0;
    let x = 0;
    let y = 0;

    function release() {
      cancelAnimationFrame(frame);
      frame = 0;
      if (held) {
        delete held.dataset.tilt;
        for (const name of ["--tilt-x", "--tilt-y", "--glare-x", "--glare-y"]) held.style.removeProperty(name);
      }
      held = null;
      box = null;
    }
    function lean() {
      frame = 0;
      if (!held || !box) return;
      const across = Math.max(0, Math.min(1, (x - box.left) / box.width));
      const down = Math.max(0, Math.min(1, (y - box.top) / box.height));
      // Wide plates turn less than cards, or their far edge would swing across the screen.
      const reach = Math.max(3, Math.min(13, 1900 / box.width));
      held.style.setProperty("--tilt-x", ((0.5 - down) * reach).toFixed(2) + "deg");
      held.style.setProperty("--tilt-y", ((across - 0.5) * reach).toFixed(2) + "deg");
      held.style.setProperty("--glare-x", (across * 100).toFixed(1) + "%");
      held.style.setProperty("--glare-y", (down * 100).toFixed(1) + "%");
      held.dataset.tilt = "";
    }
    function move(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      const over = event.target.closest<HTMLElement>(TILTS);
      if (over !== held) {
        release();
        held = over;
        box = over?.getBoundingClientRect() ?? null;
      }
      x = event.clientX;
      y = event.clientY;
      if (held && !frame) frame = requestAnimationFrame(lean);
    }
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", release, { passive: true, capture: true });
    document.addEventListener("pointerleave", release);
    return () => {
      release();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", release, { capture: true });
      document.removeEventListener("pointerleave", release);
    };
  }, [effects]);

  return (
    <div className="ri-embers" aria-hidden="true">
      {Array.from({ length: 14 }, (_, index) => <i key={index} />)}
    </div>
  );
}
