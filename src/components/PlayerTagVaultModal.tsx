"use client";

import { useState, type FormEvent } from "react";
import { isValidClashTag, normalizeTagValue, VAULT_LIMIT, type SavedVaultTag } from "../lib/playerTagVault";
import { usePlayerFavourites } from "../lib/playerFavourites";
import { FavouritePortrait } from "./CharacterArt";
import { ArrowUpRight, ChevronDown, Crown, Edit3, KeyRound, Pin, Plus, ShieldCheck, Trash2 } from "./GameGlyphs";
import { GameTrophyIcon } from "./GameIcons";
import { Button, CloseButton, EmptyState, Fill, Modal, Notice, SearchField } from "./ui";
import { VaultNote } from "./VaultKit";

type Props = {
  open: boolean;
  onClose: () => void;
  tags: SavedVaultTag[];
  activeTag: string | null;
  /** The player whose arena is open now. */
  visitingTag?: string | null;
  loading: boolean;
  busyTags?: readonly string[];
  /** Looks a tag up in the game and saves the player. Throws with the reason when it cannot. */
  onAdd: (tag: string) => Promise<void>;
  /** Opens a saved player without changing whose account this is. */
  onVisit: (tag: string) => void;
  /** Makes a saved player this visitor's own account. */
  onOwn: (tag: string) => void;
  onEdit: (tag: string, next: { pinned?: boolean; label?: string }) => void;
  onRemove: (tag: string) => void;
  onClearAll: () => void;
};

const nameOf = (entry: SavedVaultTag) => entry.label || entry.name || entry.tag;

function Row({ entry, mine, here, open, busy, loading, portrait, onToggle, onDone, ...act }: {
  entry: SavedVaultTag;
  mine: boolean;
  here: boolean;
  open: boolean;
  busy: boolean;
  loading: boolean;
  portrait: Parameters<typeof FavouritePortrait>[0]["favourite"];
  onToggle: () => void;
  onDone: () => void;
} & Pick<Props, "onVisit" | "onOwn" | "onEdit" | "onRemove">) {
  const [label, setLabel] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const name = nameOf(entry);
  return (
    <li className={"ri-vault-row" + (mine ? " is-active" : "") + (open ? " is-open" : "")} aria-busy={busy || undefined}>
      <button type="button" className="ri-vault-select-btn" disabled={loading} aria-label={(mine ? "Open my account, " : "Visit ") + name} onClick={() => { act.onVisit(entry.tag); onDone(); }}>
        <FavouritePortrait favourite={portrait} size={50} />
        <span className="ri-vault-row-copy">
          <span className="ri-vault-name">
            <strong>{name}</strong>
            {mine && <b>My account</b>}
            {here && <b className="is-here">Visiting now</b>}
          </span>
          <small>{entry.name && entry.label && <><bdi>{entry.name}</bdi> · </>}<bdi>{entry.tag}</bdi></small>
          <span className="ri-vault-facts">
            {entry.trophies != null && <span><GameTrophyIcon size={15} /> {entry.trophies.toLocaleString("en-US")}</span>}
            {entry.kingLevel != null && <span>King {entry.kingLevel}</span>}
          </span>
        </span>
      </button>
      <button type="button" className={"ri-vault-icon-btn" + (entry.pinned ? " is-pinned" : "")} disabled={busy} aria-pressed={!!entry.pinned} aria-label={`Keep ${name} at the top`} title={entry.pinned ? "Unpin" : "Pin to the top"} onClick={() => act.onEdit(entry.tag, { pinned: !entry.pinned })}>
        <Pin size={20} aria-hidden="true" />
      </button>
      <button type="button" className="ri-vault-icon-btn is-more" aria-expanded={open} aria-label={`More for ${name}`} title="More" onClick={() => { setLabel(null); setSure(false); onToggle(); }}>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="ri-vault-tray">
          {label === null ? <>
            {!mine && <Button className="is-small" disabled={loading} icon={<ArrowUpRight size={18} aria-hidden="true" />} onClick={() => { act.onVisit(entry.tag); onDone(); }}>Visit</Button>}
            {!mine && <Button variant="secondary" className="is-small" disabled={loading} icon={<Crown size={18} aria-hidden="true" />} onClick={() => { act.onOwn(entry.tag); onDone(); }}>Make this my account</Button>}
            <Button variant="secondary" className="is-small" icon={<Edit3 size={18} aria-hidden="true" />} onClick={() => setLabel(entry.label ?? "")}>Nickname</Button>
            <Button variant="secondary" className="is-small is-danger" busy={busy} icon={<Trash2 size={18} aria-hidden="true" />} onBlur={() => setSure(false)} onClick={() => { if (mine && !sure) setSure(true); else act.onRemove(entry.tag); }}>
              {sure ? "Sign out and remove?" : "Remove"}
            </Button>
          </> : (
            <form onSubmit={(event) => { event.preventDefault(); act.onEdit(entry.tag, { label: label.trim() }); setLabel(null); }}>
              <input type="text" autoFocus aria-label={`Nickname for ${entry.name || entry.tag}`} placeholder="Clan leader, mini, rival…" maxLength={40} value={label} onChange={(event) => setLabel(event.target.value)} />
              <Button type="submit" className="is-small">Save</Button>
              <Button variant="text" onClick={() => setLabel(null)}>Cancel</Button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Every player worth coming back to. One box finds a saved player or takes a new tag; each row opens
 * that player, and everything else about them is one tap further in.
 */
export function PlayerTagVaultModal({ open, onClose, tags, activeTag, visitingTag = null, loading, busyTags = [], onAdd, onVisit, onOwn, onEdit, onRemove, onClearAll }: Props) {
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState(false);
  const [openTag, setOpenTag] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const favourites = usePlayerFavourites(open ? tags.map((entry) => entry.tag) : []);
  if (!open) return null;

  const wanted = query.trim().toLowerCase();
  const typed = wanted && isValidClashTag(wanted) ? normalizeTagValue(wanted) : "";
  const fresh = typed && !tags.some((entry) => entry.tag === typed) ? typed : "";
  const full = tags.length >= VAULT_LIMIT;
  // The player's own account leads, then the order the vault keeps: pinned, then latest.
  const shown = [...tags]
    .sort((a, b) => Number(b.tag === activeTag) - Number(a.tag === activeTag))
    .filter((entry) => !wanted || [entry.tag, entry.name, entry.label].some((value) => value?.toLowerCase().includes(wanted)));

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!fresh || adding) return;
    setProblem("");
    setAdding(true);
    try {
      await onAdd(fresh);
      setQuery("");
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : "That player could not be saved.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <Modal label="Player Tag Vault" className="ri-vault-dialog" onClose={onClose}>
      <header className="ri-vault-head">
        <KeyRound size={52} aria-hidden="true" />
        <div>
          <h2>Player Tag Vault</h2>
          <p>{tags.length} of {VAULT_LIMIT} players saved</p>
          <span className="ri-vault-meter"><Fill pct={(100 * tags.length) / VAULT_LIMIT} /></span>
        </div>
        <CloseButton label="Close Player Tag Vault" onClick={onClose} />
      </header>

      <form className="ri-vault-find" onSubmit={(event) => void add(event)}>
        <SearchField label="Find a saved player, or type a new tag to add" placeholder="Find a player or add a #TAG" value={query} onChange={(next) => { setQuery(next); setProblem(""); }} />
        {fresh && !problem && (full
          ? <Notice tone="warn">Your vault is full. Remove a player to save another.</Notice>
          : <div className="ri-vault-new">
              <span>New tag <strong>{fresh}</strong></span>
              <Button type="submit" className="is-small" busy={adding} icon={<Plus size={18} aria-hidden="true" />}>{adding ? "Finding player" : "Add to vault"}</Button>
              <Button variant="secondary" className="is-small" disabled={adding || loading} onClick={() => { onVisit(fresh); onClose(); }}>Visit first</Button>
            </div>)}
        {problem && <Notice>{problem}</Notice>}
      </form>

      <VaultNote inside />

      {!tags.length ? (
        <EmptyState character="Prince" title="No players saved yet">Type a tag above, or open any player and choose “Save to vault”.</EmptyState>
      ) : shown.length ? (
        <ul className="ri-vault-list">
          {shown.map((entry) => (
            <Row
              key={entry.tag}
              entry={entry}
              mine={entry.tag === activeTag}
              here={entry.tag === visitingTag}
              open={openTag === entry.tag}
              busy={busyTags.includes(entry.tag)}
              loading={loading}
              portrait={favourites.get(entry.tag)}
              onToggle={() => setOpenTag((now) => (now === entry.tag ? null : entry.tag))}
              onDone={onClose}
              onVisit={onVisit}
              onOwn={onOwn}
              onEdit={onEdit}
              onRemove={onRemove}
            />
          ))}
        </ul>
      ) : !fresh && <EmptyState character="Miner" title="No saved player matches">Try part of a name, or type a full tag to add someone new.</EmptyState>}

      <footer className="ri-vault-foot">
        <p><ShieldCheck size={18} aria-hidden="true" /> Kept in this browser, in a signed session that scripts cannot read.</p>
        {tags.length > 0 && (
          <Button variant="text" onBlur={() => setClearing(false)} onClick={() => { if (clearing) onClearAll(); setClearing(!clearing); }}>
            {clearing ? `Remove all ${tags.length} and sign out?` : "Clear vault"}
          </Button>
        )}
      </footer>
    </Modal>
  );
}
