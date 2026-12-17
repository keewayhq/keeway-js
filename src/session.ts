import { getConfig } from "./config";
import { DEFAULT_METHODS } from "./constants";

export interface PublicSessionSummary {
  id: string;
  status: "open" | "paid" | "expired" | "cancelled";
  methods: string[];
}

const cache = new Map<string, Promise<PublicSessionSummary | null>>();

/**
 * Reads the public summary of a session (status and the methods switched on for it).
 * Needs no key. Returns null when it can't be read, so callers fall back to defaults.
 */
export function fetchSessionSummary(sessionId: string): Promise<PublicSessionSummary | null> {
  let p = cache.get(sessionId);
  if (!p) {
    const { apiUrl } = getConfig();
    p = fetch(`${apiUrl}/v1/checkout/sessions/${encodeURIComponent(sessionId)}/public`, {
      headers: { Accept: "application/json" },
      credentials: "omit",
    })
      .then((r) => (r.ok ? (r.json() as Promise<PublicSessionSummary>) : null))
      .then((s) => (s && Array.isArray(s.methods) ? s : null))
      .catch(() => null);
    cache.set(sessionId, p);
  }
  return p;
}

export function defaultMethods(): string[] {
  return [...DEFAULT_METHODS];
}
