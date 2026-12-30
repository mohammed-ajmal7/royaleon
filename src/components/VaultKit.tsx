"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { usePlayerFavourites } from "../lib/playerFavourites";
import type { useVault, VaultPlayer } from "../lib/useVault";
import { FavouritePortrait } from "./CharacterArt";
import { Check, KeyRound, Plus, X } from "./GameGlyphs";
import { Button } from "./ui";

type Store = ReturnType<typeof useVault>;
const VaultContext = createContext<Store | null>(null);
export const VaultProvider = ({ store, children }: { store: Store; children: ReactNode }) => <VaultContext.Provider value={store}>{children}</VaultContext.Provider>;
export const useVaultStore = () => useContext(VaultContext);

/**
 * Saves a player to the vault, or takes them out again. The same control sits wherever another
 * player appears; `compact` is the picture alone, for rows. Your own account never shows it.
 */
export function KeepButton({ player, compact = false }: { player: VaultPlayer; compact?: boolean }) {
  const store = useVaultStore();
  if (!store || player.tag === store.vault.activeTag) return null;
  const saved = store.vault.tags.some((entry) => entry.tag === player.tag);
  const busy = store.busyTags.includes(player.tag);
  const label = saved ? "In your vault" : "Save to vault";
  return (
    <Button
      variant="secondary"
      className={"ri-keep is-small" + (compact ? " is-compact" : "") + (saved ? " is-saved" : "")}
      busy={busy}
      aria-pressed={saved}
      aria-label={compact ? `${label}: ${player.name || player.tag}` : undefined}
      title={saved ? "Tap to remove from your vault" : "Save to your vault"}
      onClick={() => void (saved ? store.drop(player.tag) : store.keep(player))}
    >
      {!busy && <span className="ri-keep-art" aria-hidden="true"><KeyRound size={22} />{saved ? <Check size={16} /> : <Plus size={14} />}</span>}
      {!compact && <span>{label}</span>}
    </Button>
  );
}

/** What just happened to the vault, with one step to answer it. `inside` is the copy shown within the vault window. */
export function VaultNote({ inside = false }: { inside?: boolean }) {
  const store = useVaultStore();
  const note = store && store.open === inside ? store.note : null;
  const portraits = usePlayerFavourites(note?.tag ? [note.tag] : []);
  const hush = store?.hush;
  useEffect(() => {
    if (!note || !hush) return;
    const timer = window.setTimeout(() => hush(note.id), note.action ? 8000 : 4500);
    return () => window.clearTimeout(timer);
  }, [note, hush]);
  return (
    <div className={"ri-note-slot" + (inside ? " is-inside" : "")} role="status">
      {note && (
        <div key={note.id} className={"ri-note" + (note.bad ? " is-bad" : "")}>
          {note.tag ? <FavouritePortrait favourite={portraits.get(note.tag)} size={38} /> : <KeyRound size={30} aria-hidden="true" />}
          <span>{note.text}</span>
          {note.action && <Button className="is-small" onClick={() => { hush?.(note.id); note.action?.run(); }}>{note.action.label}</Button>}
          <button type="button" className="ri-note-close" aria-label="Dismiss" onClick={() => hush?.(note.id)}><X size={16} aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}
