"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Entry = { at: number; data: unknown };
const cache = new Map<string, Entry>();
const inFlight = new Map<string, Promise<unknown>>();
/** Game standings move slowly, so coming back to a section within this time does not reload it. */
const FRESH_MS = 90_000;
const KEEP = 24;

function request<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const started = load()
    .then((data) => {
      cache.delete(key);
      cache.set(key, { at: Date.now(), data });
      if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
      return data;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, started);
  return started;
}

/**
 * Loads game data once and remembers it. `loading` means there is nothing to show yet;
 * `refreshing` means newer data is on its way while the old stays on screen.
 */
export function useLiveData<T>(key: string | null, load: () => Promise<T>) {
  const [, redraw] = useState(0);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const latest = useRef(load);
  latest.current = load;
  const wanted = useRef(key);
  wanted.current = key;

  const reload = useCallback(async () => {
    const asked = wanted.current;
    if (!asked) return;
    setBusyKey(asked);
    setFailure(null);
    try {
      await request(asked, () => latest.current());
      if (wanted.current === asked) redraw((value) => value + 1);
    } catch (error) {
      if (wanted.current === asked) setFailure({ key: asked, message: error instanceof Error ? error.message : "Unable to load live data." });
    } finally {
      setBusyKey((now) => (now === asked ? null : now));
    }
  }, []);

  useEffect(() => {
    if (!key) return;
    const entry = cache.get(key);
    if (!entry || Date.now() - entry.at > FRESH_MS) void reload();
  }, [key, reload]);

  const data = (key ? (cache.get(key)?.data as T | undefined) : undefined) ?? null;
  const error = failure && failure.key === key ? failure.message : "";
  return {
    data,
    error,
    // True from the very first render, so a section never flashes "unavailable" before it starts loading.
    loading: !!key && !data && !error,
    refreshing: !!data && busyKey === key,
    reload,
  };
}
