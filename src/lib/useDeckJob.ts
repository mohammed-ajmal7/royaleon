"use client";

import { useEffect, useRef, useState } from "react";
import type { Card } from "./model";
import type { DeckJobArgs, DeckJobName, DeckJobResult } from "./deckJobs";

/** A loader that appears for a few milliseconds reads as a flicker, so short builds hold it this long. */
const MIN_LOADER_MS = 480;

/** Starts one build. `stop` ends the worker, so a build nobody is waiting for costs nothing. */
export function startDeckJob<K extends DeckJobName>(job: K, args: DeckJobArgs<K>): { done: Promise<DeckJobResult<K>>; stop: () => void } {
  let worker: Worker | null = null;
  let stopped = false;
  const stop = () => {
    stopped = true;
    worker?.terminate();
    worker = null;
  };
  /** Old browsers and blocked workers still get their decks, once the loader has painted. */
  const onPage = async () => {
    const { runDeckJob } = await import("./deckJobs");
    await new Promise((resolve) => window.setTimeout(resolve, 60));
    if (stopped) return new Promise<never>(() => {});
    return runDeckJob(job, args);
  };
  const done = new Promise<DeckJobResult<K>>((resolve, reject) => {
    try {
      worker = new Worker(new URL("./deckJobs.worker.ts", import.meta.url), { type: "module" });
    } catch {
      onPage().then(resolve, reject);
      return;
    }
    worker.onmessage = (event: MessageEvent<{ result?: DeckJobResult<K>; error?: string }>) => {
      worker?.terminate();
      worker = null;
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data.result as DeckJobResult<K>);
    };
    // The worker file itself could not load or run.
    worker.onerror = (event) => {
      event.preventDefault();
      worker?.terminate();
      worker = null;
      if (!stopped) onPage().then(resolve, reject);
    };
    worker.postMessage({ job, args });
  });
  return { done, stop };
}

const FAILED = "The deck build stopped unexpectedly. Try again.";

const finished = new Map<string, unknown>();
const KEEP = 16;

/**
 * For finders that build on their own. `key` must describe everything the result depends on:
 * a new key starts a new build, and one already seen is shown at once.
 */
export function useDeckResult<K extends DeckJobName>(job: K, key: string, args: () => DeckJobArgs<K>, initial?: DeckJobResult<K>) {
  const id = job + "|" + key;
  const [shown, setShown] = useState(() => {
    if (initial) finished.set(id, initial);
    return finished.has(id) ? { id, result: finished.get(id) as DeckJobResult<K> } : null;
  });
  const [failedId, setFailedId] = useState("");
  const [attempt, setAttempt] = useState(0);
  const latestArgs = useRef(args);
  latestArgs.current = args;
  useEffect(() => {
    setFailedId("");
    if (finished.has(id)) {
      setShown({ id, result: finished.get(id) as DeckJobResult<K> });
      return;
    }
    let live = true;
    const run = startDeckJob(job, latestArgs.current());
    const started = performance.now();
    run.done.then((result) => {
      finished.set(id, result);
      if (finished.size > KEEP) finished.delete(finished.keys().next().value!);
      const rest = Math.max(0, MIN_LOADER_MS - (performance.now() - started));
      window.setTimeout(() => live && setShown({ id, result }), rest);
    }, () => live && setFailedId(id));
    return () => {
      live = false;
      run.stop();
    };
  }, [job, id, attempt]);
  return {
    /** The last finished result. Belongs to an older key while `updating` is true. */
    result: shown?.result ?? null,
    updating: shown?.id !== id && failedId !== id,
    error: failedId === id ? FAILED : "",
    retry: () => setAttempt((value) => value + 1),
  };
}

/** Identifies a set of cards by what the builders read from it, so a re-render never restarts a build. */
export const deckPoolKey = (cards: readonly Card[]) =>
  cards.map((card) => `${card.id}:${card.owned ? card.level ?? "?" : "-"}${card.evo ? "e" : ""}${card.hero ? "h" : ""}`).join(",");
