import { z } from "zod";
import { tag as normalizeTag } from "../src/lib/model";

export const VAULT_COOKIE_NAME = "royaleon_tag_vault";
export const MAX_VAULT_TAGS = 12;

export type VaultTagEntry = {
  tag: string;
  label?: string;
  name?: string;
  kingLevel?: number | null;
  trophies?: number | null;
  pinned?: boolean;
  savedAt: string;
};

export type VaultState = {
  activeTag: string | null;
  tags: VaultTagEntry[];
};

const vaultEntrySchema = z.object({
  tag: z.string(),
  label: z.string().max(40).optional(),
  name: z.string().max(60).optional(),
  kingLevel: z.number().int().min(1).max(99).nullable().optional(),
  trophies: z.number().int().min(0).max(100000).nullable().optional(),
  pinned: z.boolean().optional(),
  savedAt: z.string(),
});

const vaultStateSchema = z.object({
  activeTag: z.string().nullable(),
  tags: z.array(vaultEntrySchema).max(MAX_VAULT_TAGS),
});

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const DEFAULT_FALLBACK_SECRET = "royaleon-vault-ephemeral-local-secret";

function resolveSecret(env: { VAULT_SECRET?: string; APP_ACCESS_KEY?: string; CLASH_API_TOKEN?: string }): string {
  const candidate = env.VAULT_SECRET || env.APP_ACCESS_KEY || env.CLASH_API_TOKEN;
  return candidate && candidate.length >= 4 ? candidate : DEFAULT_FALLBACK_SECRET;
}

async function signBytes(payloadBytes: Uint8Array, secret: string): Promise<Uint8Array> {
  const keyBytes = utf8(secret);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    "raw",
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await globalThis.crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    payloadBytes.buffer.slice(payloadBytes.byteOffset, payloadBytes.byteOffset + payloadBytes.byteLength) as ArrayBuffer,
  );
  return new Uint8Array(sig);
}

function parseCookies(header: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map.set(k, v);
  }
  return map;
}

export function sanitizeVaultState(raw: VaultState): VaultState {
  const deduped: VaultTagEntry[] = [];
  const seen = new Set<string>();
  for (const entry of raw.tags) {
    try {
      const valid = normalizeTag(entry.tag);
      if (seen.has(valid)) continue;
      seen.add(valid);
      deduped.push({
        tag: valid,
        ...(entry.label?.trim() ? { label: entry.label.trim().slice(0, 40) } : {}),
        ...(entry.name?.trim() ? { name: entry.name.trim().slice(0, 60) } : {}),
        ...(entry.kingLevel !== undefined ? { kingLevel: entry.kingLevel } : {}),
        ...(entry.trophies !== undefined ? { trophies: entry.trophies } : {}),
        ...(entry.pinned ? { pinned: true } : {}),
        savedAt: entry.savedAt || new Date().toISOString(),
      });
    } catch {
      // Skip invalid tags
    }
  }
  let activeTag: string | null = null;
  if (raw.activeTag) {
    try {
      activeTag = normalizeTag(raw.activeTag);
    } catch {
      activeTag = null;
    }
  }
  return {
    activeTag,
    tags: deduped
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.savedAt.localeCompare(a.savedAt))
      .slice(0, MAX_VAULT_TAGS),
  };
}

export async function readSignedVaultCookie(
  req: Request,
  env: { VAULT_SECRET?: string; APP_ACCESS_KEY?: string; CLASH_API_TOKEN?: string },
): Promise<VaultState> {
  const rawToken = parseCookies(req.headers.get("cookie")).get(VAULT_COOKIE_NAME);
  if (!rawToken) return { activeTag: null, tags: [] };
  const dot = rawToken.indexOf(".");
  if (dot <= 0) return { activeTag: null, tags: [] };
  const payloadB64 = rawToken.slice(0, dot);
  const sigB64 = rawToken.slice(dot + 1);
  const payloadBytes = fromBase64Url(payloadB64);
  const sigBytes = fromBase64Url(sigB64);
  if (!payloadBytes || !sigBytes) return { activeTag: null, tags: [] };

  const expectedSig = await signBytes(payloadBytes, resolveSecret(env));
  if (!timingSafeEqual(sigBytes, expectedSig)) {
    return { activeTag: null, tags: [] };
  }

  try {
    const parsed = vaultStateSchema.safeParse(JSON.parse(new TextDecoder().decode(payloadBytes)));
    if (!parsed.success) return { activeTag: null, tags: [] };
    return sanitizeVaultState(parsed.data);
  } catch {
    return { activeTag: null, tags: [] };
  }
}

export async function createSignedVaultSetCookie(
  state: VaultState,
  req: Request,
  env: { VAULT_SECRET?: string; APP_ACCESS_KEY?: string; CLASH_API_TOKEN?: string },
): Promise<string> {
  const clean = sanitizeVaultState(state);
  const payloadBytes = utf8(JSON.stringify(clean));
  const sigBytes = await signBytes(payloadBytes, resolveSecret(env));
  const token = `${toBase64Url(payloadBytes)}.${toBase64Url(sigBytes)}`;
  const isHttps = new URL(req.url).protocol === "https:";
  const secureAttr = isHttps ? "; Secure" : "";
  return `${VAULT_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${secureAttr}`;
}

export function upsertVaultTag(
  state: VaultState,
  entry: Omit<VaultTagEntry, "savedAt"> & { savedAt?: string },
  options: { activate?: boolean } = {},
): VaultState {
  const validTag = normalizeTag(entry.tag);
  const existing = state.tags.find((item) => item.tag === validTag);
  const nextEntry: VaultTagEntry = {
    tag: validTag,
    label: entry.label !== undefined ? entry.label.trim().slice(0, 40) || undefined : existing?.label,
    name: entry.name?.trim() ? entry.name.trim().slice(0, 60) : existing?.name,
    kingLevel: entry.kingLevel !== undefined ? entry.kingLevel : existing?.kingLevel ?? null,
    trophies: entry.trophies !== undefined ? entry.trophies : existing?.trophies ?? null,
    pinned: entry.pinned !== undefined ? entry.pinned : existing?.pinned,
    savedAt: entry.savedAt ?? new Date().toISOString(),
  };
  return sanitizeVaultState({
    activeTag: options.activate === false ? state.activeTag : validTag,
    tags: [nextEntry, ...state.tags.filter((item) => item.tag !== validTag)],
  });
}

export function removeVaultTag(state: VaultState, rawTag: string): VaultState {
  const target = normalizeTag(rawTag);
  return sanitizeVaultState({
    activeTag: state.activeTag === target ? null : state.activeTag,
    tags: state.tags.filter((item) => item.tag !== target),
  });
}
