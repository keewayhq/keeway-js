import type { Coin, CheckoutResultCode, CheckoutStatus, Currency, Metadata, Network, PaymentMethod, Payout, TopUp } from "./types";
import type { Amount } from "./money";

/** What each checkout event carries. */
export interface CheckoutEventData {
  id: string;
  object: "checkout.session";
  status: CheckoutStatus;
  /** exact, less or more (sent), cancelled or expired (failed). Null while it is open. */
  result?: CheckoutResultCode | null;
  livemode: boolean;
  amount: Amount;
  currency: Currency;
  reference: string;
  metadata: Metadata;
  method?: PaymentMethod;
  coin?: Coin;
  network?: Network;
  customer?: { name: string | null; email: string | null };
  customer_email?: string;
  receipt_number?: string;
  paid_at?: string;
}

/** The customer sent less or more, or too late. The order is cancelled and all of it goes back by itself. Never ship on this. */
export interface PaymentFailedData extends CheckoutEventData {
  reason: "underpaid" | "overpaid" | "late" | "wrong_coin" | "already_paid";
  amount_received: Amount;
  currency_received: string;
  amount_expected?: Amount;
  refund_id: string;
  refund_status: string;
}

export interface RefundedData extends CheckoutEventData {
  refund_id: string;
  /** All of the order, in its currency. */
  refund_amount: Amount;
  refund_currency: Currency;
  /** All refunds of this order so far. */
  total_refunded: Amount;
  refund_reason: string;
  refund_receipt_number: string;
}

/** Money that came without a call has a `source` and no `pay_to`. */
export type TopUpEventData = Pick<
  TopUp,
  "id" | "object" | "livemode" | "status" | "amount" | "currency" | "receive_amount" | "receive_currency" | "reference" | "metadata" | "finished_at"
> &
  Partial<TopUp> & { source?: "bank" | "stablecoin" | "keeway_user" };

interface EventData {
  "checkout.session.paid": CheckoutEventData;
  "checkout.session.payment_failed": PaymentFailedData;
  "checkout.session.expired": CheckoutEventData;
  "checkout.session.cancelled": CheckoutEventData;
  "checkout.session.refunded": RefundedData;
  "payout.processing": Payout;
  "payout.paid": Payout;
  "payout.failed": Payout;
  "topup.completed": TopUpEventData;
}

export type WebhookEventType = keyof EventData;

export interface WebhookEvent<T = Record<string, unknown>, K extends string = WebhookEventType> {
  /** The same on every retry. Save it to skip repeats. */
  id: string;
  object: "event";
  type: K;
  livemode: boolean;
  /** True when you pressed "Send test event" in the dashboard. */
  test_event?: true;
  created_at: string;
  data: T;
}

/** Any event we send. Check `type` and TypeScript knows what `data` holds. */
export type KeewayEvent = { [K in WebhookEventType]: WebhookEvent<EventData[K], K> }[WebhookEventType];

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
export async function verifyWebhook<E = KeewayEvent>(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secrets: string | readonly string[],
  options: VerifyOptions = {},
): Promise<E> {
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
      return JSON.parse(rawBody) as E;
    }
  }
  throw new WebhookSignatureError("Keeway: webhook signature does not match");
}

/** Builds a signature header. Used in tests and by Keeway's own sender. */
export async function signWebhook(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${timestamp},v1=${await hmacHex(secret, `${timestamp}.${rawBody}`)}`;
}
