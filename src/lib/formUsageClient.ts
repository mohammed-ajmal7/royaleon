import { safeParseJson } from "./safeFetchJson";

export type FormUsageStats = {
  sampleSize: number;
  fetchedAt?: string;
  evolution: Record<number, number>;
  hero: Record<number, number>;
  cards?: Record<number, number>;
  matchSampleSize?: number;
  cardMatches?: Record<number, number>;
  cardWins?: Record<number, number>;
  evoMatches?: Record<number, number>;
  evoWins?: Record<number, number>;
  heroMatches?: Record<number, number>;
  heroWins?: Record<number, number>;
  synergies?: Record<number, Record<number, number>>;
  warnings?: string[];
};

let sharedUsage: FormUsageStats | null = null;
let inflight: Promise<FormUsageStats | null> | null = null;
const listeners = new Set<(usage: FormUsageStats) => void>();

export function getCachedFormUsage(): FormUsageStats | null {
  return sharedUsage;
}

export function subscribeFormUsage(listener: (usage: FormUsageStats) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isUsableUsage(data: FormUsageStats | null): data is FormUsageStats {
  return Boolean(
    data &&
      typeof data.sampleSize === "number" &&
      (data.sampleSize > 0 || (data.matchSampleSize ?? 0) > 0),
  );
}

/**
 * Fetches `/api/form-usage` through a shared module cache so Meta and Upgrade Priority
 * read consistent telemetry instead of racing with independent `fresh=1` scrapes.
 */
export async function fetchSharedFormUsage(
  options: { fresh?: boolean } = {},
): Promise<FormUsageStats | null> {
  const fresh = options.fresh === true;
  if (!fresh && sharedUsage) return sharedUsage;
  if (!fresh && inflight) return inflight;

  const url = fresh ? "/api/form-usage?fresh=1" : "/api/form-usage";
  const req = fetch(url, { cache: "no-store" })
    .then((res) => (res.ok ? safeParseJson<FormUsageStats>(res) : null))
    .then((data) => {
      if (isUsableUsage(data)) {
        sharedUsage = data;
        for (const listener of listeners) listener(data);
        return data;
      }
      return sharedUsage;
    })
    .catch(() => sharedUsage)
    .finally(() => {
      if (inflight === req) inflight = null;
    });

  inflight = req;
  return req;
}
