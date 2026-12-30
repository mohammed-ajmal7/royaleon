"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { celebrate } from "../arenaMoves";
import type { ForgeAnswer, ForgeTask } from "./tasks";
import type { ForgeProgress } from "./search";

type Reply = { progress?: ForgeProgress; result?: unknown; error?: string };

/** One core stays free for the page itself. */
const helpers = () => Math.max(0, Math.min(7, (navigator.hardwareConcurrency || 4) - 2));

export function startForge<K extends ForgeTask["kind"]>(task: Extract<ForgeTask, { kind: K }>, report: (progress: ForgeProgress) => void = () => {}): { done: Promise<ForgeAnswer<K>>; stop: () => void } {
  const crew: Worker[] = [];
  let stopped = false;
  const stop = () => { stopped = true; crew.splice(0).forEach((worker) => worker.terminate()); };
  /** Old browsers and blocked workers still get their decks, one short helping at a time. */
  const onPage = async () => {
    const [{ runForge }, { playJob }] = await Promise.all([import("./tasks"), import("./forge")]);
    const answer = await runForge(task, async (job) => {
      const tallies = [];
      for (const deck of job.decks) {
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        if (stopped) return new Promise<never>(() => {});
        tallies.push(...playJob({ ...job, decks: [deck] }, task.request.rivals));
      }
      return tallies;
    }, report);
    return answer as ForgeAnswer<K>;
  };
  const done = new Promise<ForgeAnswer<K>>((resolve, reject) => {
    /** Without its workers the page plays the matches itself. */
    let alone = false;
    const goAlone = () => {
      if (stopped || alone) return;
      alone = true;
      crew.splice(0).forEach((worker) => worker.terminate());
      onPage().then(resolve, reject);
    };
    const hire = () => {
      const worker = new Worker(new URL("./forge.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = (event) => { event.preventDefault(); goAlone(); };
      crew.push(worker);
      return worker;
    };
    try {
      const captain = hire(), lines: MessagePort[] = [];
      captain.onmessage = (event: MessageEvent<Reply>) => {
        if (event.data.progress) { if (!stopped) report(event.data.progress); return; }
        stop();
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data.result as ForgeAnswer<K>);
      };
      for (let i = 0; i < helpers(); i++) {
        const { port1, port2 } = new MessageChannel();
        hire().postMessage({ role: "player", rivals: task.request.rivals, line: port1 }, [port1]);
        lines.push(port2);
      }
      captain.postMessage({ role: "captain", task, lines }, lines);
    } catch {
      goAlone();
    }
  });
  return { done, stop };
}

const FAILED = "The test matches stopped unexpectedly. Try again.";

/** Runs one task at a time. A new one replaces the one before, which then resolves to null. */
export function useForge<K extends ForgeTask["kind"]>(party = false) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<ForgeProgress | null>(null);
  const current = useRef<{ stop: () => void } | null>(null);
  const cancel = useCallback(() => {
    current.current?.stop();
    current.current = null;
    setBusy(false);
    setProgress(null);
  }, []);
  useEffect(() => () => current.current?.stop(), []);
  const start = useCallback(async (task: Extract<ForgeTask, { kind: K }>): Promise<ForgeAnswer<K> | null> => {
    current.current?.stop();
    setBusy(true);
    setError("");
    setProgress(null);
    const run = startForge<K>(task, (next) => { if (current.current === run) setProgress(next); });
    current.current = run;
    try {
      const result = await run.done;
      if (current.current !== run) return null;
      if (party) window.setTimeout(() => celebrate(document.querySelector(".ri-find-card")), 260);
      return result;
    } catch {
      if (current.current === run) setError(FAILED);
      return null;
    } finally {
      if (current.current === run) {
        current.current = null;
        setBusy(false);
        setProgress(null);
      }
    }
  }, [party]);
  return { busy, error, progress, start, cancel };
}
