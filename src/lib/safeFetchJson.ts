/**
 * Safely reads a Fetch Response as JSON without throwing raw SyntaxError on empty
 * or non-JSON error pages (e.g. HTML 502/504 gateway responses).
 */
export async function safeParseJson<T = unknown>(response: Response): Promise<T | null> {
  try {
    const raw = await response.text();
    if (!raw.trim()) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function readApiJson<T>(
  response: Response,
  fallbackError: string,
): Promise<T> {
  const payload = await safeParseJson<T & { error?: unknown }>(response);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && typeof payload.error === "string" && payload.error.trim()
        ? payload.error
        : `${fallbackError} (HTTP ${response.status})`;
    throw new Error(message);
  }
  if (payload == null) {
    throw new Error(`${fallbackError} (invalid server response)`);
  }
  return payload;
}
