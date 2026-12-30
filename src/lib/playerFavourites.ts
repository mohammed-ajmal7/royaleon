"use client";

import { useEffect, useMemo, useState } from "react";
import { readApiJson } from "./safeFetchJson";

export type PlayerFavourite = { id: number; name: string; image?: string };
type CacheEntry = { at: number; favourite: PlayerFavourite | null };

const STORAGE_KEY = "royaleon:favourites";
const FRESH_MS = 12 * 60 * 60 * 1000;
const MAX_STORED = 400;
export const FAVOURITE_BATCH = 25;

const memory = new Map<string, CacheEntry>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let restored = false;

const tidy = (tag: string) => "#" + tag.trim().toUpperCase().replace(/^#/, "");
const announce = () => listeners.forEach((notify) => notify());

function restore() {
  if (restored || typeof window === "undefined") return;
  restored = true;
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, CacheEntry>;
    for (const [tag, entry] of Object.entries(saved)) {
      if (entry && typeof entry.at === "number" && Date.now() - entry.at < FRESH_MS) memory.set(tag, entry);
    }
  } catch {
    // A damaged cache only costs one refetch.
  }
}

function persist() {
  try {
    const newest = [...memory].sort((a, b) => b[1].at - a[1].at).slice(0, MAX_STORED);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch {
    // Storage is optional; the in-memory copy still works.
  }
}

/** Remembers a favourite already present in a loaded profile, so it is never fetched again. */
export function rememberFavourite(tag: string, favourite: PlayerFavourite | null) {
  restore();
  memory.set(tidy(tag), { at: Date.now(), favourite });
  persist();
  announce();
}

async function fetchBatch(tags: string[]) {
  try {
    const response = await fetch("/api/favourites", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    });
    const data = await readApiJson<{ favourites: Record<string, PlayerFavourite | null> }>(
      response,
      "Favourites unavailable.",
    );
    // Tags the game API could not answer are left out of the reply and stay unknown.
    for (const [tag, favourite] of Object.entries(data.favourites)) {
      memory.set(tidy(tag), { at: Date.now(), favourite });
    }
    persist();
  } catch {
    // Portraits fall back to the King; a list never depends on this call.
  } finally {
    tags.forEach((tag) => pending.delete(tag));
    announce();
  }
}

/** One queue for every list on screen. A tag nobody shows any more is dropped, and can be asked for again. */
const queue: string[] = [], asked = new Map<string, number>();
let working = false;
async function work() {
  if (working) return;
  working = true;
  while (queue.length) {
    const batch: string[] = [];
    while (queue.length && batch.length < FAVOURITE_BATCH) {
      const tag = queue.shift()!;
      if (asked.has(tag)) batch.push(tag);
      else pending.delete(tag);
    }
    if (batch.length) await fetchBatch(batch);
  }
  working = false;
}

/** Official favourite card for each player tag. Loads in small batches and fills in as they land. */
export function usePlayerFavourites(tags: readonly string[]): ReadonlyMap<string, PlayerFavourite> {
  const [version, setVersion] = useState(0);
  const key = tags.map(tidy).join(",");

  useEffect(() => {
    const notify = () => setVersion((value) => value + 1);
    listeners.add(notify);
    restore();
    const mine = [...new Set(key ? key.split(",") : [])];
    mine.forEach((tag) => asked.set(tag, (asked.get(tag) ?? 0) + 1));
    for (const tag of mine) if (!memory.has(tag) && !pending.has(tag)) { pending.add(tag); queue.push(tag); }
    notify();
    void work();
    return () => {
      listeners.delete(notify);
      mine.forEach((tag) => { const left = (asked.get(tag) ?? 1) - 1; if (left) asked.set(tag, left); else asked.delete(tag); });
    };
  }, [key]);

  return useMemo(() => {
    const found = new Map<string, PlayerFavourite>();
    if (!version) return found;
    for (const tag of key ? key.split(",") : []) {
      const favourite = memory.get(tag)?.favourite;
      if (favourite) found.set(tag, favourite);
    }
    return found;
  }, [key, version]);
}
