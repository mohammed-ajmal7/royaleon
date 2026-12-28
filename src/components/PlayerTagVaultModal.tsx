"use client";

import { useState } from "react";
import { Check, KeyRound, Pin, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import {
  isValidClashTag,
  normalizeTagValue,
  type SavedVaultTag,
} from "../lib/playerTagVault";

type Props = {
  open: boolean;
  onClose: () => void;
  tags: SavedVaultTag[];
  activeTag: string | null;
  loading: boolean;
  onSaveTag: (payload: { tag: string; label?: string; activate?: boolean }) => Promise<void>;
  onActivateTag: (tag: string) => void;
  onTogglePin: (entry: SavedVaultTag) => Promise<void>;
  onRemoveTag: (tag: string) => Promise<void>;
  onClearAll: () => Promise<void>;
};

/**
 * Dedicated secure Player Tag Vault manager.
 * Stores, pins, labels, switches, and removes player tags inside the server-signed
 * HttpOnly session vault without ever exposing player tags in URL parameters.
 */
export function PlayerTagVaultModal({
  open,
  onClose,
  tags,
  activeTag,
  loading,
  onSaveTag,
  onActivateTag,
  onTogglePin,
  onRemoveTag,
  onClearAll,
}: Props) {
  const [newTag, setNewTag] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [formError, setFormError] = useState("");
  const [busyTag, setBusyTag] = useState<string | null>(null);

  if (!open) return null;

  async function handleAdd(e: React.FormEvent, activateNow: boolean) {
    e.preventDefault();
    setFormError("");
    if (!isValidClashTag(newTag)) {
      setFormError("Enter a valid Clash Royale tag (3–15 chars using 0,2,8,9,P,Y,L,Q,G,R,J,C,U,V).");
      return;
    }
    const clean = normalizeTagValue(newTag);
    setBusyTag(clean);
    try {
      await onSaveTag({
        tag: clean,
        label: newLabel.trim() || undefined,
        activate: activateNow,
      });
      setNewTag("");
      setNewLabel("");
      if (activateNow) onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unable to store player tag.");
    } finally {
      setBusyTag(null);
    }
  }

  return (
    <div
      className="ri-cmd-palette-backdrop ri-vault-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Player Tag Vault"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ri-vault-dialog">
        <header className="ri-vault-head">
          <div className="ri-vault-title">
            <span className="ri-vault-icon">
              <KeyRound size={18} aria-hidden="true" />
            </span>
            <div>
              <strong>Player Tag Vault</strong>
              <small>Store accounts privately — zero URL parameters used</small>
            </div>
          </div>
          <button
            type="button"
            className="ri-replace-close-btn"
            aria-label="Close Player Tag Vault"
            onClick={onClose}
          >
            <X size={14} aria-hidden="true" /> Close
          </button>
        </header>

        <div className="ri-vault-security-banner">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>
            Tags are saved in an HMAC-signed <strong>HttpOnly</strong> server session vault and
            transmitted strictly via encrypted POST requests — never in URL query strings.
          </span>
        </div>

        <form className="ri-vault-form" onSubmit={(e) => void handleAdd(e, true)}>
          <div className="ri-vault-inputs">
            <label className="ri-vault-field">
              <span>Player Tag</span>
              <div className="ri-vault-input-box">
                <span aria-hidden="true">#</span>
                <input
                  type="text"
                  aria-label="Player tag to store"
                  placeholder="VUYRP9GQL"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={20}
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                />
              </div>
            </label>

            <label className="ri-vault-field">
              <span>Nickname Label (optional)</span>
              <div className="ri-vault-input-box">
                <input
                  type="text"
                  aria-label="Account nickname label"
                  placeholder="Main / Mini / Clanmate"
                  maxLength={40}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                />
              </div>
            </label>
          </div>

          {formError && <p className="ri-alert">{formError}</p>}

          <div className="ri-vault-form-actions">
            <button
              type="button"
              className="ri-button-secondary"
              disabled={busyTag !== null || loading}
              onClick={(e) => void handleAdd(e, false)}
            >
              <Plus size={14} aria-hidden="true" /> Store without loading
            </button>
            <button
              type="submit"
              className="ri-button"
              disabled={busyTag !== null || loading}
            >
              <Check size={14} aria-hidden="true" /> Save &amp; Load Player
            </button>
          </div>
        </form>

        <div className="ri-vault-list-wrap">
          <div className="ri-vault-list-head">
            <strong>Stored Accounts ({tags.length}/12)</strong>
            {tags.length > 0 && (
              <button
                type="button"
                className="ri-text-button ri-tiny"
                onClick={() => void onClearAll()}
              >
                Clear all
              </button>
            )}
          </div>

          {tags.length === 0 ? (
            <p className="ri-empty">
              No player tags stored yet. Add your Clash Royale tag above to keep accounts ready for
              instant switching.
            </p>
          ) : (
            <ul className="ri-vault-list">
              {tags.map((entry) => {
                const isActive = activeTag === entry.tag;
                return (
                  <li
                    key={entry.tag}
                    className={"ri-vault-row" + (isActive ? " is-active" : "")}
                  >
                    <button
                      type="button"
                      className="ri-vault-select-btn"
                      disabled={loading}
                      onClick={() => {
                        onActivateTag(entry.tag);
                        onClose();
                      }}
                    >
                      <div className="ri-vault-row-title">
                        <strong>{entry.label || entry.name || entry.tag}</strong>
                        <span className="ri-vault-tag-chip">{entry.tag}</span>
                        {entry.pinned && <span className="ri-vault-pin-pill">Pinned</span>}
                        {isActive && <span className="ri-vault-active-pill">Active</span>}
                      </div>
                      <small>
                        {entry.name && entry.label ? `${entry.name} · ` : ""}
                        {entry.kingLevel ? `King Lv ${entry.kingLevel}` : "Level unknown"}
                        {entry.trophies != null ? ` · ${entry.trophies.toLocaleString("en-US")} 🏆` : ""}
                      </small>
                    </button>

                    <div className="ri-vault-row-actions">
                      <button
                        type="button"
                        className={"ri-vault-icon-btn" + (entry.pinned ? " is-pinned" : "")}
                        aria-label={entry.pinned ? `Unpin ${entry.tag}` : `Pin ${entry.tag}`}
                        title={entry.pinned ? "Unpin default" : "Pin default"}
                        onClick={() => void onTogglePin(entry)}
                      >
                        <Pin size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ri-vault-icon-btn is-danger"
                        aria-label={`Remove ${entry.tag} from vault`}
                        title="Delete from vault"
                        onClick={() => void onRemoveTag(entry.tag)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
