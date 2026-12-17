export interface WebhookEvent<T = Record<string, unknown>> {
  id: string;
  type:
    | "checkout.session.paid"
    | "checkout.session.expired"
    | "checkout.session.cancelled"
    | "checkout.session.refunded"
    | (string & {});
  created_at: string;
  data: T;
}

export class WebhookSignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookSignatureError";
  }
}

export interface VerifyOptions {
  /** Seconds a signature stays valid. Default 300. */
  tolerance?: number;
  /** For tests. Unix seconds. */
  now?: number;
}

const encoder = new TextEncoder();

async function hmacHex(secret: string, payload: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Keeway: Web Crypto is not available (Node 20+ or a modern runtime is needed)");
  const key = await subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await subtle.sign("HMAC", key, encoder.encode(payload));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Parses `Keeway-Signature: t=1734420000,v1=<hex>,v1=<hex>`. */
export function parseSignatureHeader(header: string): { timestamp: number; signatures: string[] } {
  let timestamp = NaN;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.trim().split("=", 2);
    if (!k || !v) continue;
    if (k === "t") timestamp = Number(v);
    else if (k === "v1") signatures.push(v.toLowerCase());
  }
  if (!Number.isInteger(timestamp) || signatures.length === 0) {
    throw new WebhookSignatureError("Keeway: malformed Keeway-Signature header");
  }
  return { timestamp, signatures };
}

/**
 * Checks a webhook came from Keeway and returns the parsed event.
 * Pass the raw request body, exactly as received. Pass every active secret
 * (an array) while you roll a secret, so there is no downtime.
 */
export async function verifyWebhook<T = Record<string, unknown>>(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secrets: string | readonly string[],
  options: VerifyOptions = {},
): Promise<WebhookEvent<T>> {
  if (!signatureHeader) throw new WebhookSignatureError("Keeway: missing Keeway-Signature header");
  const list = (typeof secrets === "string" ? [secrets] : [...secrets]).filter(Boolean);
  if (list.length === 0) throw new WebhookSignatureError("Keeway: no webhook secret configured");

  const { timestamp, signatures } = parseSignatureHeader(signatureHeader);
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const tolerance = options.tolerance ?? 300;
  if (Math.abs(now - timestamp) > tolerance) {
    throw new WebhookSignatureError("Keeway: webhook timestamp is outside the tolerance");
  }

  const payload = `${timestamp}.${rawBody}`;
  for (const secret of list) {
    const expected = await hmacHex(secret, payload);
    if (signatures.some((s) => safeEqual(s, expected))) {
      return JSON.parse(rawBody) as WebhookEvent<T>;
    }
  }
  throw new WebhookSignatureError("Keeway: webhook signature does not match");
}

/** Builds a signature header. Used in tests and by Keeway's own sender. */
export async function signWebhook(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${timestamp},v1=${await hmacHex(secret, `${timestamp}.${rawBody}`)}`;
}
