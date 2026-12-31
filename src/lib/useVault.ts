"use client";

import { useCallback, useRef, useState } from "react";
import { playArenaSound } from "./arenaSound";
import { mutateServerVault, VAULT_LIMIT, writeLocalVaultCache, type ClientVaultState, type SavedVaultTag } from "./playerTagVault";

export type VaultPlayer = { tag: string; name?: string; kingLevel?: number | null; trophies?: number | null };
/** One short message about the vault or a visit, with the one step that answers it. */
export type VaultNote = { id: number; bad?: boolean; text: string; tag?: string; action?: { label: string; run: () => void } };

/** Saved players, and every change that can be made to them. */
export function useVault() {
  const [vault, setVaultState] = useState<ClientVaultState>({ activeTag: null, tags: [] });
  const [note, setNote] = useState<VaultNote | null>(null);
  const [busyTags, setBusyTags] = useState<readonly string[]>([]);
  const [open, show] = useState(false);
  const live = useRef(vault);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const lastNote = useRef(0);

  const setVault = useCallback((next: ClientVaultState) => {
    live.current = next;
    setVaultState(next);
    writeLocalVaultCache(next);
  }, []);
  const say = useCallback((next: Omit<VaultNote, "id">) => setNote({ ...next, id: ++lastNote.current }), []);
  /** Opening the vault answers whatever the last message said, so it starts clean. */
  const setOpen = useCallback((next: boolean) => {
    setNote(null);
    show(next);
  }, []);
  const hush = useCallback((id: number) => setNote((now) => (now?.id === id ? null : now)), []);

  /** Two requests that both write the vault cookie would undo each other, so they wait their turn here. */
  const inLine = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = line.current.then(task, task);
    line.current = next;
    return next;
  }, []);
  const change = useCallback((payload: Parameters<typeof mutateServerVault>[0]) =>
    inLine(async () => setVault(await mutateServerVault(payload))), [inLine, setVault]);

  /** Runs one change with its player marked busy, and says so when it fails. */
  const attempt = useCallback(async (tag: string, task: () => Promise<void>) => {
    setBusyTags((now) => [...now, tag]);
    try {
      await task();
      return true;
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : "The vault could not be changed.";
      say({ bad: true, text, action: /vault is full/i.test(text) ? { label: "Open vault", run: () => setOpen(true) } : undefined });
      return false;
    } finally {
      setBusyTags((now) => now.filter((value, index) => index !== now.indexOf(tag)));
    }
  }, [say, setOpen]);

  const drop = useCallback((tag: string) => attempt(tag, async () => {
    const entry = live.current.tags.find((item) => item.tag === tag);
    await change({ action: "remove", tag });
    playArenaSound("close");
    if (!entry) return;
    say({
      text: `${entry.label || entry.name || tag} removed from your vault`,
      tag,
      action: { label: "Undo", run: () => void attempt(tag, async () => {
        await change({ action: "save", activate: false, ...packed(entry) });
        say({ text: `${entry.label || entry.name || tag} is back in your vault`, tag });
      }) },
    });
  }), [attempt, change, say]);

  /** Saves a player without changing whose account this is. */
  const keep = useCallback((player: VaultPlayer) => attempt(player.tag, async () => {
    await change({ action: "save", activate: false, ...packed(player) });
    playArenaSound("coins");
    say({ text: `${player.name || player.tag} saved. ${live.current.tags.length} of ${VAULT_LIMIT} in your vault`, tag: player.tag, action: { label: "Open vault", run: () => setOpen(true) } });
  }), [attempt, change, say, setOpen]);

  const edit = useCallback((tag: string, next: { pinned?: boolean; label?: string }) =>
    attempt(tag, () => change({ action: "update", tag, ...next })), [attempt, change]);

  return { vault, live, setVault, inLine, change, open, setOpen, note, say, hush, busyTags, keep, drop, edit };
}

function packed(entry: VaultPlayer & Partial<SavedVaultTag>) {
  return {
    tag: entry.tag,
    name: entry.name?.slice(0, 60),
    label: entry.label,
    pinned: entry.pinned,
    kingLevel: entry.kingLevel ?? null,
    trophies: entry.trophies ?? null,
  };
}
