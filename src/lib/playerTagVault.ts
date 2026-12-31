import { readApiJson } from "./safeFetchJson";

export type SavedVaultTag = {
  tag: string;
  label?: string;
  name?: string;
  kingLevel?: number | null;
  trophies?: number | null;
  pinned?: boolean;
  savedAt: string;
};

export type ClientVaultState = {
  activeTag: string | null;
  tags: SavedVaultTag[];
};

/** Most players one vault keeps. */
export const VAULT_LIMIT = 50;

const LOCAL_VAULT_KEY = "royaleon:tag-vault";

export function normalizeTagValue(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/^%23/, "").replace(/^#/, "");
  return clean ? "#" + clean : "";
}

export function isValidClashTag(raw: string): boolean {
  const clean = raw.trim().toUpperCase().replace(/^%23/, "").replace(/^#/, "");
  return /^[0289PYLQGRJCUV]{3,15}$/.test(clean);
}

/**
 * Strips any legacy `?tag=...` parameter from the browser address bar
 * so player tags never sit in URL history or HTTP Referer headers.
 */
export function stripTagFromBrowserUrl(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    const legacyTag = url.searchParams.get("tag");
    if (url.searchParams.has("tag")) {
      url.searchParams.delete("tag");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    return legacyTag && isValidClashTag(legacyTag) ? normalizeTagValue(legacyTag) : null;
  } catch {
    return null;
  }
}

export function readLocalVaultCache(): ClientVaultState {
  if (typeof window === "undefined") return { activeTag: null, tags: [] };
  try {
    const raw = window.localStorage.getItem(LOCAL_VAULT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ClientVaultState;
      if (parsed && Array.isArray(parsed.tags)) return parsed;
    }
    const legacy = window.localStorage.getItem("ri-last-player-tag");
    if (legacy && isValidClashTag(legacy)) {
      const tag = normalizeTagValue(legacy);
      return {
        activeTag: tag,
        tags: [{ tag, savedAt: new Date().toISOString() }],
      };
    }
  } catch {
    // Ignore storage unavailability
  }
  return { activeTag: null, tags: [] };
}

export function writeLocalVaultCache(state: ClientVaultState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_VAULT_KEY, JSON.stringify(state));
    if (state.activeTag) {
      window.localStorage.setItem("ri-last-player-tag", state.activeTag.replace(/^#/, ""));
    } else {
      window.localStorage.removeItem("ri-last-player-tag");
    }
  } catch {
    // Ignore storage errors
  }
}

export async function fetchServerVault(): Promise<ClientVaultState> {
  const res = await fetch("/api/player-tags", {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
  });
  const state = await readApiJson<ClientVaultState>(res, "Unable to read Player Tag Vault.");
  writeLocalVaultCache(state);
  return state;
}

export async function mutateServerVault(payload: {
  action: "save" | "activate" | "update" | "remove" | "disconnect" | "clear";
  tag?: string;
  label?: string;
  name?: string;
  kingLevel?: number | null;
  trophies?: number | null;
  pinned?: boolean;
  /** Saving keeps the current account unless this says otherwise. */
  activate?: boolean;
}): Promise<ClientVaultState> {
  const res = await fetch("/api/player-tags", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const state = await readApiJson<ClientVaultState>(res, "Unable to update Player Tag Vault.");
  writeLocalVaultCache(state);
  return state;
}
