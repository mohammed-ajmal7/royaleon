"use client";

import { useEffect, useState } from "react";
import { History, X } from "lucide-react";

export const MAX_RECENT_PLAYER_TAGS = 7;
const STORAGE_KEY = "ri-recent-player-tags-v1";

export type RecentPlayerEntry = {
  tag: string;
  name?: string;
};

export function normalizePlayerTag(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/^%23/, "").replace(/^#/, "");
  return clean ? "#" + clean : "";
}

/** Records a searched player tag at the front of the list, deduplicated and capped at 7. */
export function recordRecentPlayerTag(
  list: RecentPlayerEntry[],
  entry: RecentPlayerEntry,
  limit = MAX_RECENT_PLAYER_TAGS,
): RecentPlayerEntry[] {
  const normalized = normalizePlayerTag(entry.tag);
  if (!normalized) return list.slice(0, limit);
  const existing = list.find((item) => normalizePlayerTag(item.tag) === normalized);
  const nextEntry: RecentPlayerEntry = {
    tag: normalized,
    name: entry.name?.trim() || existing?.name,
  };
  return [
    nextEntry,
    ...list.filter((item) => normalizePlayerTag(item.tag) !== normalized),
  ].slice(0, limit);
}

export function readRecentPlayerTags(): RecentPlayerEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: RecentPlayerEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as { tag?: unknown; name?: unknown };
      if (typeof rec.tag !== "string") continue;
      const tag = normalizePlayerTag(rec.tag);
      if (!tag) continue;
      out.push({
        tag,
        name: typeof rec.name === "string" && rec.name.trim() ? rec.name.trim() : undefined,
      });
    }
    return out.slice(0, MAX_RECENT_PLAYER_TAGS);
  } catch {
    return [];
  }
}

export function writeRecentPlayerTags(entries: RecentPlayerEntry[]): boolean {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENT_PLAYER_TAGS)),
    );
    return true;
  } catch {
    return false;
  }
}

/** Displays up to 7 recently loaded player tags as clickable quick-switch pills. */
export function RecentPlayerTags({
  activeTag,
  activeName,
  onSelect,
  initialEntries,
}: {
  activeTag?: string | null;
  activeName?: string | null;
  onSelect: (tag: string) => void;
  initialEntries?: RecentPlayerEntry[];
}) {
  const [entries, setEntries] = useState<RecentPlayerEntry[]>(() => initialEntries ?? []);

  useEffect(() => {
    if (initialEntries) return;
    setEntries(readRecentPlayerTags());
  }, [initialEntries]);

  useEffect(() => {
    if (initialEntries || !activeTag) return;
    const normalized = normalizePlayerTag(activeTag);
    if (!normalized) return;
    setEntries((prev) => {
      const base = prev.length ? prev : readRecentPlayerTags();
      const next = recordRecentPlayerTag(base, {
        tag: normalized,
        name: activeName?.trim() || undefined,
      });
      writeRecentPlayerTags(next);
      return next;
    });
  }, [activeTag, activeName, initialEntries]);

  if (!entries.length) return null;
  const normalizedActive = activeTag ? normalizePlayerTag(activeTag) : "";

  function removeTag(target: string) {
    const clean = normalizePlayerTag(target);
    setEntries((prev) => {
      const next = prev.filter((item) => normalizePlayerTag(item.tag) !== clean);
      writeRecentPlayerTags(next);
      return next;
    });
  }

  return (
    <div className="ri-recent-tags" aria-label="Recent searched player tags">
      <span className="ri-recent-label">
        <History size={12} aria-hidden="true" />
        <span>Recent</span>
      </span>
      <div className="ri-recent-pills">
        {entries.map((item) => {
          const isActive = item.tag === normalizedActive;
          return (
            <div className={"ri-recent-pill " + (isActive ? "is-active" : "")} key={item.tag}>
              <button
                type="button"
                className="ri-recent-pick"
                aria-pressed={isActive}
                onClick={() => onSelect(item.tag)}
              >
                <strong>{item.name ? `${item.name}` : item.tag}</strong>
                {item.name && <small>{item.tag}</small>}
              </button>
              <button
                type="button"
                className="ri-recent-remove"
                aria-label={`Remove ${item.tag} from recent tags`}
                onClick={() => removeTag(item.tag)}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
