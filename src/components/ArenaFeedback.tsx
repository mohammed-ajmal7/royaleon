"use client";

import { useEffect, useRef } from "react";
import { CELEBRATE_EVENT } from "../lib/arenaMoves";
import { arenaCueFor, playArenaSound, primeArenaSounds, setArenaSoundEnabled, unlockArenaAudio } from "../lib/arenaSound";

type Spark = { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number; color: string; drop: boolean; spin: number };
type Ring = { x: number; y: number; born: number; life: number; reach: number; color: string };
type TrailPoint = { x: number; y: number; at: number };

const TRAIL_MS = 260;
const MAX_SPARKS = 180;
const EMBERS = ["#fff3b8", "#ffc933", "#ff8a1f", "#ff4a1c"];

/**
 * Battle feedback for the whole app: a cue for every click, haptics on touch, and
 * one canvas for sword slashes, hit sparks and swipe trails. The canvas ignores
 * pointers and only animates while something is on screen.
 */
export function ArenaFeedback({ sound, effects }: { sound: boolean; effects: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setArenaSoundEnabled(sound);
    if (!sound) return;
    const timer = window.setTimeout(primeArenaSounds, 400);

    function onClick(event: MouseEvent) {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      unlockArenaAudio();
      const cue = arenaCueFor(event.target);
      // Finishing a text selection is not a tap.
      if (!cue.interactive && window.getSelection()?.isCollapsed === false) return;
      playArenaSound(cue.sound, cue.volume);
      if (cue.interactive && (event as PointerEvent).pointerType === "touch") navigator.vibrate?.(9);
    }
    window.addEventListener("pointerdown", unlockArenaAudio, { capture: true, passive: true });
    window.addEventListener("keydown", unlockArenaAudio, { capture: true });
    window.addEventListener("click", onClick, { capture: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", unlockArenaAudio, { capture: true });
      window.removeEventListener("keydown", unlockArenaAudio, { capture: true });
      window.removeEventListener("click", onClick, { capture: true });
    };
  }, [sound]);

  // A flick answers with the menu swipe sound, whether it scrolls or changes section.
  useEffect(() => {
    if (!sound) return;
    let start: TrailPoint | null = null;
    const down = (event: TouchEvent) => {
      const touch = event.touches[0];
      start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, at: performance.now() } : null;
    };
    const up = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      if (!start || !touch) return;
      const travel = Math.hypot(touch.clientX - start.x, touch.clientY - start.y);
      const speed = travel / Math.max(1, performance.now() - start.at);
      start = null;
      if (travel < 60 || speed < 0.45) return;
      unlockArenaAudio();
      playArenaSound("swipe", Math.min(1, 0.45 + speed * 0.3));
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchend", up, { passive: true });
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchend", up);
    };
  }, [sound]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    if (!canvas || !context || !effects || calm.matches) return;

    const sparks: Spark[] = [];
    const rings: Ring[] = [];
    let trail: TrailPoint[] = [];
    let trailColor = "#ffc933";
    let trailWidth = 16;
    let frame = 0;
    let scale = 1;
    let previousFrame = 0;
    const drop = new Image();
    drop.src = "/game-icons/app/elixir.webp";

    function resize() {
      scale = Math.min(window.devicePixelRatio || 1, window.innerWidth > 1100 ? 1.5 : 2);
      canvas!.width = Math.round(window.innerWidth * scale);
      canvas!.height = Math.round(window.innerHeight * scale);
    }

    /** Dialogs open in the browser's top layer; re-entering it puts the sparks above them. */
    function raise() {
      if (typeof canvas!.showPopover !== "function") return;
      try {
        if (canvas!.matches(":popover-open")) canvas!.hidePopover();
        canvas!.showPopover();
      } catch {
        // Without the popover layer the canvas still draws over the page.
      }
    }

    function sectionColor() {
      const shell = document.querySelector(".ri-shell");
      return (shell && getComputedStyle(shell).getPropertyValue("--sec").trim()) || "#ffc933";
    }

    function emit(x: number, y: number, count: number, power: number, colors: string[], withDrops = 0) {
      const now = performance.now();
      for (let index = 0; index < count && sparks.length < MAX_SPARKS; index++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = power * (0.35 + Math.random() * 0.65);
        const isDrop = index < withDrops;
        sparks.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - power * 0.35,
          born: now,
          life: isDrop ? 620 : 300 + Math.random() * 260,
          size: isDrop ? 15 + Math.random() * 8 : 1.8 + Math.random() * 2.4,
          color: colors[index % colors.length],
          drop: isDrop,
          spin: (Math.random() - 0.5) * 0.012,
        });
      }
      wake();
    }

    function strike(x: number, y: number, touch: boolean) {
      const accent = touch ? sectionColor() : "#ffb52e";
      const now = performance.now();
      rings.push({ x, y, born: now, life: 380, reach: touch ? 58 : 44, color: accent });
      rings.push({ x, y, born: now + 50, life: 320, reach: touch ? 34 : 26, color: "#ffffff" });
      emit(x, y, touch ? 22 : 20, touch ? 0.42 : 0.4, touch ? [accent, "#ffffff", "#ff4fd8"] : EMBERS, touch ? 5 : 0);
    }

    function onCelebrate(event: Event) {
      const { x, y } = (event as CustomEvent<{ x: number; y: number }>).detail;
      const now = performance.now();
      for (const [wait, reach, color] of [[0, 150, "#ffc933"], [90, 110, "#ffffff"], [180, 200, "#f06bf4"]] as const) {
        rings.push({ x, y, born: now + wait, life: 620, reach, color });
      }
      emit(x, y, 90, 0.86, ["#ffc933", "#fff3b8", "#f06bf4", "#5fd0ff", "#5df0a0"], 14);
    }

    function wake() {
      if (!frame) {
        previousFrame = performance.now();
        frame = requestAnimationFrame(draw);
      }
    }

    function draw(now: number) {
      const step = Math.min(40, Math.max(0, now - previousFrame));
      previousFrame = now;
      const g = context!;
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, window.innerWidth, window.innerHeight);
      g.globalCompositeOperation = "lighter";
      g.lineCap = "round";

      trail = trail.filter((point) => now - point.at < TRAIL_MS);
      for (let index = 1; index < trail.length; index++) {
        const from = trail[index - 1];
        const to = trail[index];
        const strength = (1 - (now - to.at) / TRAIL_MS) * Math.sqrt(index / trail.length);
        g.globalAlpha = Math.max(0, strength * 0.7);
        g.strokeStyle = trailColor;
        g.lineWidth = trailWidth * strength + 0.5;
        g.beginPath();
        g.moveTo(from.x, from.y);
        g.lineTo(to.x, to.y);
        g.stroke();
        g.globalAlpha = Math.max(0, strength * 0.9);
        g.strokeStyle = "#ffffff";
        g.lineWidth = trailWidth * strength * 0.34 + 0.4;
        g.stroke();
      }

      for (let index = rings.length - 1; index >= 0; index--) {
        const ring = rings[index];
        const age = (now - ring.born) / ring.life;
        if (age >= 1) { rings.splice(index, 1); continue; }
        if (age < 0) continue;
        const spread = 1 - (1 - age) ** 3;
        g.globalAlpha = 1 - age;
        g.strokeStyle = ring.color;
        g.lineWidth = 5 * (1 - age) + 0.5;
        g.beginPath();
        g.arc(ring.x, ring.y, ring.reach * spread + 2, 0, Math.PI * 2);
        g.stroke();
      }

      for (let index = sparks.length - 1; index >= 0; index--) {
        const spark = sparks[index];
        const age = (now - spark.born) / spark.life;
        if (age >= 1) { sparks.splice(index, 1); continue; }
        spark.vy += 0.0007 * step;
        spark.x += spark.vx * step;
        spark.y += spark.vy * step;
        g.globalAlpha = Math.min(1, (1 - age) * 1.6);
        if (spark.drop) {
          if (!drop.complete || !drop.naturalWidth) continue;
          g.globalCompositeOperation = "source-over";
          g.save();
          g.translate(spark.x, spark.y);
          g.rotate(spark.spin * (now - spark.born));
          g.drawImage(drop, -spark.size / 2, -spark.size / 2, spark.size, spark.size);
          g.restore();
          g.globalCompositeOperation = "lighter";
        } else {
          // Each spark streaks along its own direction of travel.
          g.strokeStyle = spark.color;
          g.lineWidth = spark.size * (1 - age * 0.6);
          g.beginPath();
          g.moveTo(spark.x, spark.y);
          g.lineTo(spark.x - spark.vx * 26, spark.y - spark.vy * 26);
          g.stroke();
        }
      }

      g.globalAlpha = 1;
      frame = trail.length > 1 || rings.length || sparks.length ? requestAnimationFrame(draw) : 0;
      if (!frame) g.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }

    let last: TrailPoint | null = null;
    function follow(x: number, y: number, minSpeed: number, emberChance: number, colors: string[]) {
      const now = performance.now();
      const speed = last ? Math.hypot(x - last.x, y - last.y) / Math.max(1, now - last.at) : 0;
      last = { x, y, at: now };
      if (speed < minSpeed) return;
      trail.push({ x, y, at: now });
      if (Math.random() < emberChance) emit(x, y, 1, 0.09, colors);
      wake();
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      trailColor = "#ff8a1f";
      trailWidth = 16;
      // Slow, careful movement stays clean; a fast swing leaves a slash.
      follow(event.clientX, event.clientY, 0.8, 0.55, EMBERS);
    }
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Element && event.target.closest("dialog, [popover]")) raise();
      if (event.pointerType === "mouse" && event.button === 0) strike(event.clientX, event.clientY, false);
    }
    function onClick(event: MouseEvent) {
      // Touch strikes on a completed tap, so starting a scroll never sets one off.
      if (event.isTrusted && (event as PointerEvent).pointerType === "touch") strike(event.clientX, event.clientY, true);
    }
    function onTouchStart(event: TouchEvent) {
      trail = [];
      last = null;
      trailColor = sectionColor();
      trailWidth = 26;
      if (event.touches[0]) follow(event.touches[0].clientX, event.touches[0].clientY, 0, 0, EMBERS);
    }
    function onTouchMove(event: TouchEvent) {
      const touch = event.touches[0];
      if (touch) follow(touch.clientX, touch.clientY, 0.12, 0.75, [trailColor, "#ffffff", "#ff4fd8"]);
    }

    resize();
    raise();
    const passive = { passive: true } as const;
    window.addEventListener("resize", resize, passive);
    window.addEventListener("pointermove", onPointerMove, passive);
    window.addEventListener("pointerdown", onPointerDown, passive);
    window.addEventListener("click", onClick, { capture: true });
    window.addEventListener(CELEBRATE_EVENT, onCelebrate);
    window.addEventListener("touchstart", onTouchStart, passive);
    window.addEventListener("touchmove", onTouchMove, passive);
    return () => {
      cancelAnimationFrame(frame);
      frame = 0;
      context.clearRect(0, 0, canvas.width, canvas.height);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener(CELEBRATE_EVENT, onCelebrate);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [effects]);

  return <canvas ref={canvasRef} className="ri-battle-fx" popover="manual" aria-hidden="true" />;
}
