import { DEFAULT_API_URL, VERSION } from "../constants";
import { toAmount } from "./money";
import type {
  Balance,
  Bank,
  CheckoutSession,
  CreatePayoutParams,
  CreateRefundParams,
  CreateSessionParams,
  CreateTopUpParams,
  CreateWebhookParams,
  CursorList,
  FinishCheckoutParams,
  FinishPayoutParams,
  FinishTopUpParams,
  List,
  ListParams,
  ListTransactionsParams,
  Payout,
  PayoutStatus,
  Refund,
  TopUp,
  Transaction,
  UpdateWebhookParams,
  WebhookEndpoint,
} from "./types";

export { toAmount, type Amount } from "./money";
export * from "./types";
export {
  verifyWebhook,
  signWebhook,
  parseSignatureHeader,
  WebhookSignatureError,
  type KeewayEvent,
  type WebhookEvent,
  type WebhookEventType,
  type CheckoutEventData,
  type PaymentFailedData,
  type RefundedData,
  type TopUpEventData,
  type VerifyOptions,
} from "./webhooks";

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
    /** A fixed code to act on, like "key_limit" or "test_only". */
    public readonly code: string,
    message: string,
    /** Give this to support. It is also in Developers, Logs. */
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

/** Pay outs and top ups always need your own key, so a retry never moves money twice. */
export interface MoneyRequestOptions {
  idempotencyKey: string;
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";
type Query = Record<string, string | number | readonly string[] | undefined>;

const id = encodeURIComponent;

function withQuery(path: string, query: Query): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== "") q.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

function needKey(what: string, opts: MoneyRequestOptions | undefined): MoneyRequestOptions {
  if (!opts?.idempotencyKey) {
    throw new TypeError(`Keeway: ${what} needs an idempotencyKey, so a retry never moves the money twice`);
  }
  return opts;
}

export function createKeeway(options: KeewayServerOptions) {
  const { secretKey } = options;
  if (/^pk_/.test(secretKey ?? "")) {
    throw new Error("Keeway: this is a publishable key. The server needs a secret key, sk_live_ or sk_test_");
  }
  if (!secretKey || !/^sk_(live|test)_/.test(secretKey)) {
    throw new Error("Keeway: secretKey must start with sk_live_ or sk_test_");
  }
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    throw new Error("Keeway: @keeway/js/server must not run in the browser. It needs your secret key.");
  }
  const base = (options.apiUrl ?? DEFAULT_API_URL).replace(/\/+$/, "");
  const doFetch = options.fetch ?? globalThis.fetch;

  async function request<T>(method: Method, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${secretKey}`,
      Accept: "application/json",
      "Keeway-Sdk": `js/${VERSION}`,
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (method === "POST") headers["Idempotency-Key"] = opts.idempotencyKey ?? globalThis.crypto.randomUUID();
    const res = await doFetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: Record<string, unknown> | undefined;
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      // Not from our API: a proxy or a gateway answered.
    }
    if (!res.ok || !json) {
      const err = (json?.error ?? {}) as { code?: string; message?: string; request_id?: string };
      throw new KeewayApiError(
        res.status,
        err.code ?? "api_error",
        err.message ?? `Keeway API returned ${res.status}`,
        err.request_id ?? res.headers.get("x-request-id") ?? undefined,
      );
    }
    return json as T;
  }

  const sessionPath = (session: string) => `/v1/checkout/sessions/${id(session)}`;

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
        retrieve(session: string): Promise<CheckoutSession> {
          return request("GET", sessionPath(session));
        },
        expire(session: string, opts?: RequestOptions): Promise<CheckoutSession> {
          return request("POST", `${sessionPath(session)}/expire`, {}, opts);
        },
      },
      refunds: {
        /** Sends back all of a paid order, once, to the account or wallet it came from. Refunds are free. */
        create(session: string, params: CreateRefundParams = {}, opts?: RequestOptions): Promise<Refund> {
          const amount = params.amount === undefined ? {} : { amount: toAmount(params.amount) };
          return request("POST", `${sessionPath(session)}/refunds`, { ...params, ...amount }, opts);
        },
        list(session: string): Promise<{ object: "list"; data: Refund[] }> {
          return request("GET", `${sessionPath(session)}/refunds`);
        },
      },
    },
    payouts: {
      /** Sends money to a bank, mobile money, a wallet or a Keeway user. Turn pay outs on for the key first. */
      create(params: CreatePayoutParams, opts: MoneyRequestOptions): Promise<Payout> {
        const body = { ...params, amount: toAmount(params.amount) };
        return request("POST", "/v1/payouts", body, needKey("a pay out", opts));
      },
      retrieve(payout: string): Promise<Payout> {
        return request("GET", `/v1/payouts/${id(payout)}`);
      },
      list(params: ListParams & { status?: PayoutStatus } = {}): Promise<List<Payout>> {
        return request("GET", withQuery("/v1/payouts", { ...params }));
      },
    },
    topups: {
      /** Asks for an account to pay into. The answer has the rate and `pay_to`. */
      create(params: CreateTopUpParams, opts: MoneyRequestOptions): Promise<TopUp> {
        const body = { ...params, amount: toAmount(params.amount) };
        return request("POST", "/v1/topups", body, needKey("a top up", opts));
      },
      retrieve(topUp: string): Promise<TopUp> {
        return request("GET", `/v1/topups/${id(topUp)}`);
      },
      list(params: ListParams = {}): Promise<List<TopUp>> {
        return request("GET", withQuery("/v1/topups", { ...params }));
      },
    },
    banks: {
      /** The banks and mobile money networks we can pay in a country, like "NG" or "GH". */
      list(params: { country: string }): Promise<{ object: "list"; country: string; currency: string; data: Bank[] }> {
        return request("GET", withQuery("/v1/banks", { ...params }));
      },
    },
    balance: {
      retrieve(): Promise<Balance> {
        return request("GET", "/v1/balance");
      },
    },
    transactions: {
      list(params: ListTransactionsParams = {}): Promise<CursorList<Transaction>> {
        return request("GET", withQuery("/v1/transactions", { ...params }));
      },
    },
    webhooks: {
      /** The answer holds the signing `secret`. It is shown only this once. */
      create(params: CreateWebhookParams, opts?: RequestOptions): Promise<WebhookEndpoint & { secret: string }> {
        return request("POST", "/v1/webhooks", params, opts);
      },
      retrieve(endpoint: string): Promise<WebhookEndpoint> {
        return request("GET", `/v1/webhooks/${id(endpoint)}`);
      },
      list(): Promise<List<WebhookEndpoint>> {
        return request("GET", "/v1/webhooks");
      },
      update(endpoint: string, params: UpdateWebhookParams): Promise<WebhookEndpoint> {
        return request("PATCH", `/v1/webhooks/${id(endpoint)}`, params);
      },
      delete(endpoint: string): Promise<{ id: string; object: "webhook_endpoint"; deleted: true }> {
        return request("DELETE", `/v1/webhooks/${id(endpoint)}`);
      },
    },
    /** Ends things by hand with a test key. A live key gets the error "test_only". */
    test: {
      checkout: {
        finish(session: string, params: FinishCheckoutParams): Promise<CheckoutSession> {
          const amount = params.amount === undefined ? {} : { amount: toAmount(params.amount) };
          return request("POST", `/v1/test/checkout/sessions/${id(session)}/finish`, { ...params, ...amount });
        },
      },
      payouts: {
        finish(payout: string, params: FinishPayoutParams): Promise<Payout> {
          return request("POST", `/v1/test/payouts/${id(payout)}/finish`, params);
        },
      },
      topups: {
        finish(topUp: string, params: FinishTopUpParams): Promise<TopUp> {
          return request("POST", `/v1/test/topups/${id(topUp)}/finish`, params);
        },
      },
    },
  };
}

export type KeewayServer = ReturnType<typeof createKeeway>;
