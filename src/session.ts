import { getConfig } from "./config";
import { DEFAULT_METHODS } from "./constants";
import { KeewayError } from "./error";

export interface CheckoutStatusResult {
  id: string;
  status: "open" | "paid" | "expired" | "cancelled" | "refunded";
  methods: string[];
}

/**
 * Reads if a checkout is paid, from the browser. Good for a thank you page.
 * Your server must still wait for the webhook before you ship.
 */
export async function getCheckoutStatus(sessionId: string): Promise<CheckoutStatusResult> {
  const { apiUrl, publishableKey } = getConfig();
  // In the address, not a header: the browser then needs no extra request first.
  const key = publishableKey ? `?key=${encodeURIComponent(publishableKey)}` : "";
  const res = await fetch(`${apiUrl}/v1/checkout/sessions/${encodeURIComponent(sessionId)}/public${key}`, {
    headers: { Accept: "application/json" },
    credentials: "omit",
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as
    | (CheckoutStatusResult & { error?: { code?: string; message?: string } })
    | null;
  if (!res.ok || !body || !Array.isArray(body.methods)) {
    throw new KeewayError(body?.error?.code ?? "api_error", body?.error?.message ?? "Keeway: could not read this checkout");
  }
  return body;
}

const cache = new Map<string, Promise<CheckoutStatusResult | null>>();

/** The methods switched on for a session, for the line under the button. Null when it can't be read. */
export function fetchSessionSummary(sessionId: string): Promise<CheckoutStatusResult | null> {
  let p = cache.get(sessionId);
  if (!p) {
    p = getCheckoutStatus(sessionId).catch(() => null);
    cache.set(sessionId, p);
  }
  return p;
}

export function defaultMethods(): string[] {
  return [...DEFAULT_METHODS];
}
