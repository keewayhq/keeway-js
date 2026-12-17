import { DEFAULT_API_URL, VERSION, type PaymentMethod } from "../constants";
import { toAmount, type Amount } from "./money";

export { toAmount, type Amount } from "./money";
export {
  verifyWebhook,
  signWebhook,
  parseSignatureHeader,
  WebhookSignatureError,
  type WebhookEvent,
  type VerifyOptions,
} from "./webhooks";

export type Currency = "NGN" | "USD";

export interface CreateSessionParams {
  /** Decimal string in major units, like "285000.00". Never a float. */
  amount: string | bigint;
  currency: Currency;
  /** Your order id. Shown to the customer and sent back in webhooks. */
  reference: string;
  description?: string;
  /** Where Keeway sends the customer after paying, when the checkout runs as a redirect. */
  success_url?: string;
  cancel_url?: string;
  /** Up to 20 keys. Do not put personal data here. */
  metadata?: Record<string, string>;
  /** Minutes until the session expires. The server applies its own limits. */
  expires_in_minutes?: number;
}

export interface CheckoutSession {
  id: string;
  object: "checkout.session";
  status: "open" | "paid" | "expired" | "cancelled";
  livemode: boolean;
  amount: Amount;
  currency: Currency;
  reference: string;
  description?: string | null;
  methods: PaymentMethod[];
  /** Hosted checkout page, for redirects and payment links. */
  url: string;
  metadata: Record<string, string>;
  created_at: string;
  expires_at: string;
  paid_at?: string | null;
}

export interface KeewayServerOptions {
  /** Your secret key, sk_live_... or sk_test_.... Keep it on your server. */
  secretKey: string;
  apiUrl?: string;
  /** For tests or custom runtimes. */
  fetch?: typeof fetch;
}

export class KeewayApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = "KeewayApiError";
  }
}

export interface RequestOptions {
  /** Same key, same result: safe to retry. Defaults to a random key per call. */
  idempotencyKey?: string;
}

export function createKeeway(options: KeewayServerOptions) {
  const { secretKey } = options;
  if (!secretKey || !/^sk_(live|test)_/.test(secretKey)) {
    throw new Error("Keeway: secretKey must start with sk_live_ or sk_test_");
  }
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    throw new Error("Keeway: @keeway/js/server must not run in the browser. It needs your secret key.");
  }
  const base = (options.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, "");
  const doFetch = options.fetch ?? globalThis.fetch;

  async function request<T>(method: "GET" | "POST", path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${secretKey}`,
      Accept: "application/json",
      "Keeway-Sdk": `js/${VERSION}`,
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["Idempotency-Key"] = opts.idempotencyKey ?? globalThis.crypto.randomUUID();
    }
    const res = await doFetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      const err = (json.error ?? {}) as { code?: string; message?: string };
      throw new KeewayApiError(
        res.status,
        err.code ?? "api_error",
        err.message ?? `Keeway API returned ${res.status}`,
        res.headers.get("x-request-id") ?? undefined,
      );
    }
    return json as T;
  }

  return {
    checkout: {
      sessions: {
        create(params: CreateSessionParams, opts?: RequestOptions): Promise<CheckoutSession> {
          if (!params.reference) throw new TypeError("Keeway: reference is required");
          if (params.currency !== "NGN" && params.currency !== "USD") {
            throw new TypeError('Keeway: currency must be "NGN" or "USD"');
          }
          return request("POST", "/v1/checkout/sessions", { ...params, amount: toAmount(params.amount) }, opts);
        },
        retrieve(id: string): Promise<CheckoutSession> {
          return request("GET", `/v1/checkout/sessions/${encodeURIComponent(id)}`);
        },
        expire(id: string, opts?: RequestOptions): Promise<CheckoutSession> {
          return request("POST", `/v1/checkout/sessions/${encodeURIComponent(id)}/expire`, {}, opts);
        },
      },
    },
  };
}

export type KeewayServer = ReturnType<typeof createKeeway>;
