import { getConfig, requirePublishableKey } from "./config";
import { DEFAULT_METHODS } from "./constants";
import { KeewayError } from "./error";

export interface CheckoutStatusResult {
  id: string;
  status: "open" | "paid" | "expired" | "cancelled" | "refunded";
  methods: string[];
}

const CLIENT_SECRET = /^(cs_(?:live|test)_[A-Za-z0-9]+)_secret_([A-Za-z0-9]+)$/;

export function isClientSecret(value: unknown): value is string {
  return typeof value === "string" && CLIENT_SECRET.test(value);
}

export function readClientSecret(clientSecret: string): { sessionId: string; secret: string } {
  const m = typeof clientSecret === "string" ? CLIENT_SECRET.exec(clientSecret) : null;
  if (!m) {
    throw new KeewayError("invalid_client_secret", "Keeway: pass the client_secret of the session your server created, not its id");
  }
  return { sessionId: m[1]!, secret: m[2]! };
}

/**
 * Reads if a checkout is paid, from the browser. Good for a thank you page.
 * Your server must still wait for the webhook before you ship.
 */
export async function getCheckoutStatus(clientSecret: string): Promise<CheckoutStatusResult> {
  const key = requirePublishableKey();
  const { sessionId } = readClientSecret(clientSecret);
  const res = await fetch(`${getConfig().apiUrl}/v1/checkout/sessions/${sessionId}/public`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${key}`, "Keeway-Client-Secret": clientSecret },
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
export function fetchSessionSummary(clientSecret: string): Promise<CheckoutStatusResult | null> {
  let p = cache.get(clientSecret);
  if (!p) {
    p = getCheckoutStatus(clientSecret).catch(() => null);
    cache.set(clientSecret, p);
  }
  return p;
}

export function defaultMethods(): string[] {
  return [...DEFAULT_METHODS];
}
