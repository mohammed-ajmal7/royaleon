"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mergeCardBoosts, withEffectiveBoostLevels } from "./cardBoost";
import { scanIsFresh } from "./liveDeckLab";
import type { GlobalRankedLimit, LabEvent, LabProgress, LiveMeta, UnavailableRankedAccount } from "./liveMeta";
import type { Card, Snapshot } from "./model";
import { safeParseJson } from "./safeFetchJson";

/** Real games, read once and shared by every builder, with the collection they were read for. */
export type RankedScan = { meta: LiveMeta; cards: Card[]; deck: Card[]; catalog: Card[]; cap: number };

const TIMEOUT_MS = 250000;
/** The last scans by player tag. They outlive the Decks page, so coming back costs no new scan. */
const kept = new Map<string, { meta: LiveMeta; player: Snapshot }>();
const KEEP = 3;
const recall = (tag: string) => {
  const found = kept.get(tag);
  return found && scanIsFresh(found.meta) ? found : null;
};

/** Reads the scan stream. `onProgress` runs for every step the server reports. */
async function readScan(tag: string, top: GlobalRankedLimit, signal: AbortSignal, onProgress: (progress: LabProgress) => void) {
  const response = await fetch("/api/deck-lab", {
    method: "POST", cache: "no-store", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tag, top }),
  });
  if (!response.ok) {
    const data = await safeParseJson<{ error?: string }>(response);
    throw new Error(data?.error ?? `Global Ranked scan failed (HTTP ${response.status}).`);
  }
  if (!response.body) throw new Error("Streaming response unavailable; no offline result was substituted.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: { meta: LiveMeta; player: Snapshot } | null = null;
  const consume = (line: string) => {
    if (!line.trim()) return;
    let event: LabEvent;
    try {
      event = JSON.parse(line) as LabEvent;
    } catch {
      throw new Error("Received an incomplete scan update.");
    }
    if (event.type === "progress") onProgress(event.progress);
    if (event.type === "error") throw Object.assign(new Error(event.error), { failed: event.failed ?? [] });
    if (event.type === "complete") {
      if (result) throw new Error("Duplicate scan result rejected.");
      if (event.player.tag !== tag || event.player.mode !== "live" || event.player.stale)
        throw new Error("Fresh player data did not match the loaded live account.");
      result = { meta: event.meta, player: event.player };
    }
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(consume);
      if (done) {
        consume(buffer);
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!result) throw new Error("The scan ended without verified Ranked decks.");
  return result as { meta: LiveMeta; player: Snapshot };
}

export function useRankedScan(player: Snapshot, top: GlobalRankedLimit) {
  const [found, setFound] = useState(() => recall(player.tag));
  const [progress, setProgress] = useState<LabProgress | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState<UnavailableRankedAccount[]>([]);
  const running = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    running.current?.abort();
    running.current = null;
    setScanning(false);
    setProgress(null);
  }, []);
  useEffect(() => {
    setFound(recall(player.tag));
    setError("");
    setFailed([]);
    return cancel;
  }, [player.tag, cancel]);

  /** The cards this scan is searched with. A profile refreshed after the scan knows the newer levels. */
  const prepare = useCallback((from: { meta: LiveMeta; player: Snapshot }): RankedScan => {
    const newest = player.mode === "live" && Date.parse(player.fetchedAt) > Date.parse(from.meta.completedAt) ? player : from.player;
    const cards = withEffectiveBoostLevels(mergeCardBoosts(newest.cards, player.cards));
    return {
      meta: from.meta, cards, catalog: from.player.catalog, cap: from.player.cap,
      deck: newest.deck.map((card) => cards.find((own) => own.id === card.id) ?? card),
    };
  }, [player]);
  const scan = useMemo(() => (found ? prepare(found) : null), [found, prepare]);

  /** Resolves to null when the scan failed, was cancelled or was replaced by a newer one. */
  async function read(): Promise<RankedScan | null> {
    cancel();
    const controller = new AbortController();
    running.current = controller;
    setScanning(true);
    setError("");
    setFailed([]);
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const result = await readScan(player.tag, top, controller.signal, (step) => {
        if (running.current === controller) setProgress(step);
      });
      if (running.current !== controller) return null;
      kept.delete(player.tag);
      kept.set(player.tag, result);
      if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
      setFound(result);
      return prepare(result);
    } catch (reason) {
      if (running.current === controller) {
        setError(reason instanceof Error && reason.name !== "AbortError" ? reason.message : "Scan cancelled or timed out. Start a fresh scan.");
        setFailed((reason as { failed?: UnavailableRankedAccount[] })?.failed ?? []);
      }
      return null;
    } finally {
      window.clearTimeout(timer);
      if (running.current === controller) {
        running.current = null;
        setScanning(false);
        setProgress(null);
      }
    }
  }
  return { scan, scanning, progress, error, failed, read, cancel };
}
