import type { FailReason, PaymentMethod, SentAmount, TestResult } from "../constants";
import type { Amount } from "./money";
import type { WebhookEventType } from "./webhooks";

export type { FailReason, PaymentMethod, SentAmount, TestResult } from "../constants";

export type Currency = "NGN" | "USD";
export type Coin = "USDC" | "USDT";
export type Network = "base" | "bnb" | "ethereum" | "polygon" | "arbitrum";
/** Up to 20 keys. Do not put personal data here. */
export type Metadata = Record<string, string>;

/** Amounts are decimal strings in major units, like "285000.00". Never a float. */
export type AmountInput = string | bigint;

export interface List<T> {
  object: "list";
  data: T[];
  has_more: boolean;
}

export interface CursorList<T> extends List<T> {
  /** Pass it back as `cursor` for the next page. Null on the last one. */
  next_cursor: string | null;
}

export interface ListParams {
  /** 1 to 100. Default 25. */
  limit?: number;
  /** The id of the last row you have, for the next page. */
  after?: string;
}

// --- Checkout ----------------------------------------------------------------

export interface CreateSessionParams {
  amount: AmountInput;
  currency: Currency;
  /** Your order id. Shown to the customer and sent back in webhooks. */
  reference: string;
  description?: string;
  /** Where Keeway sends the customer after paying, when the checkout runs as a redirect. */
  success_url?: string;
  cancel_url?: string;
  metadata?: Metadata;
  /** Minutes until the session expires. The server applies its own limits. */
  expires_in_minutes?: number;
  /** Who is paying. The email gets the receipt and any refund link. */
  customer?: { name?: string; email?: string };
}

export type CheckoutStatus = "open" | "paid" | "expired" | "cancelled" | "refunded";

/**
 * How a checkout ended for the customer. They sent money ("exact", "less" or "more"), or it failed
 * ("cancelled" or "expired"). Only "exact" is a paid order. A refund later does not change it.
 */
export type CheckoutResultCode = SentAmount | FailReason;

export interface CheckoutSession {
  /** For your records and logs. It opens nothing on its own. */
  id: string;
  object: "checkout.session";
  /** Send this to your page or app, over HTTPS, for this customer only. Do not log it or put it in an address. */
  client_secret: string;
  status: CheckoutStatus;
  /** Null while it is open. */
  result: CheckoutResultCode | null;
  livemode: boolean;
  amount: Amount;
  currency: Currency;
  reference: string;
  description?: string | null;
  methods: PaymentMethod[];
  /** Hosted checkout page, for redirects and payment links. It holds the client secret: give it to the customer only. */
  url: string;
  success_url?: string | null;
  cancel_url?: string | null;
  metadata: Metadata;
  created_at: string;
  /** Null when the link has no end. */
  expires_at: string | null;
  paid_at: string | null;
  /** How it was paid. Missing until then. */
  payment_method?: PaymentMethod;
  /** The coin and network the customer chose, for stablecoins. */
  coin?: Coin;
  network?: Network;
  customer?: { name: string | null; email: string | null };
}

export interface CreateRefundParams {
  reason?: string;
}

export type RefundStatus = "needs_approval" | "pending" | "sent" | "cancelled" | (string & {});

export interface Refund {
  id: string;
  object: "refund";
  session_id: string;
  livemode: boolean;
  /** "order" is one you asked for. "failed_payment" goes back by itself after a wrong amount. */
  kind: "order" | "failed_payment";
  status: RefundStatus;
  amount: Amount;
  currency: string;
  /** What the customer gets, and in which coin or currency. */
  send_amount: Amount;
  send_currency: string;
  network: Network | null;
  network_name?: string;
  /** The wallet that paid, where a stablecoin refund goes. */
  address?: string;
  tx_hash: string | null;
  reason: string | null;
  created_at: string;
  sent_at: string | null;
}

// --- Pay outs ------------------------------------------------------------------

export type PayoutDestination =
  | {
      type: "bank";
      /** Two letters, like "NG". */
      country: string;
      /** A name or code from `banks.list`. */
      bank: string;
      account_number: string;
      account_name?: string;
      /** India only. */
      ifsc?: string;
    }
  | { type: "mobile_money"; country: string; network: string; phone: string; account_name?: string }
  | { type: "wallet"; address: string; coin?: Coin; network?: Network }
  | { type: "user"; username: string };

export interface CreatePayoutParams {
  amount: AmountInput;
  /** "USD", or the currency of the country you pay to. */
  currency: string;
  destination: PayoutDestination;
  reference?: string;
  metadata?: Metadata;
}

export type PayoutStatus = "processing" | "needs_approval" | "paid" | "failed";

export interface Payout {
  id: string;
  object: "payout";
  livemode: boolean;
  /** "needs_approval": your approval rules ask for a person first. */
  status: PayoutStatus;
  amount: Amount;
  currency: string;
  /** In USD. */
  fee: Amount;
  /** What left your balance, in USD. */
  total: Amount;
  receive_amount: Amount | null;
  receive_currency: string | null;
  /** Account numbers are shortened to the last 4. */
  destination: Record<string, unknown>;
  reference: string;
  metadata: Metadata;
  failure_reason: string | null;
  created_at: string;
  finished_at: string | null;
}

// --- Top ups -------------------------------------------------------------------

export interface CreateTopUpParams {
  amount: AmountInput;
  currency: "NGN" | "GHS";
  reference?: string;
  metadata?: Metadata;
  /** For cedis: the number that gets the prompt to pay. */
  mobile_money?: { phone: string; network: string };
}

export type TopUpStatus = "pending" | "completed" | "expired" | "failed";

export interface TopUp {
  id: string;
  object: "topup";
  livemode: boolean;
  status: TopUpStatus;
  amount: Amount;
  currency: string;
  /** Local currency for one dollar. */
  rate: string;
  /** In USD. */
  fee: Amount;
  receive_amount: Amount;
  receive_currency: "USD";
  /** Where to send the money. */
  pay_to: Record<string, unknown>;
  reference: string;
  metadata: Metadata;
  created_at: string;
  expires_at: string;
  finished_at: string | null;
}

// --- Banks, balance and transactions -------------------------------------------

export interface Bank {
  code: string;
  name: string;
  type: "bank" | "mobile_money" | (string & {});
}

export interface Balance {
  object: "balance";
  livemode: boolean;
  available: { currency: "USD"; amount: Amount }[];
  /** Coins you keep instead of turning into fiat. */
  stablecoins: { coin: Coin; network: Network; amount: Amount }[];
}

export type TransactionKind =
  | "checkout"
  | "payout"
  | "send"
  | "topup"
  | "deposit"
  | "received"
  | "refund"
  | "checkout_refund"
  | "card"
  | "other";
export type TransactionStatus = "settled" | "processing" | "needs_approval" | "failed" | "reversed";

export interface ListTransactionsParams {
  /** Days like "2027-01-11". Send both. */
  from?: string;
  to?: string;
  q?: string;
  kinds?: TransactionKind[];
  statuses?: TransactionStatus[];
  currencies?: string[];
  /** In USD. */
  min?: string;
  max?: string;
  /** 1 to 100. Default 25. */
  limit?: number;
  cursor?: string;
}

export interface Transaction {
  id: string;
  object: "transaction";
  livemode: boolean;
  type: TransactionKind;
  status: TransactionStatus;
  description: string;
  detail: string;
  /** Below zero when money left. */
  amount: string;
  currency: "USD";
  local_amount: string | null;
  local_currency: string | null;
  checkout: Record<string, unknown> | null;
  reference: string;
  created_at: string;
}

// --- Webhook endpoints -----------------------------------------------------------

export interface CreateWebhookParams {
  url: string;
  name?: string;
  /** Leave it out for every event. */
  events?: WebhookEventType[];
}

export interface UpdateWebhookParams {
  url?: string;
  name?: string;
  events?: WebhookEventType[];
  version?: string;
  paused?: boolean;
}

export interface WebhookEndpoint {
  id: string;
  object: "webhook_endpoint";
  livemode: boolean;
  name: string;
  url: string;
  events: WebhookEventType[];
  version: string;
  status: "working" | "failing" | "paused";
  paused: boolean;
  created_at: string;
}

// --- Test mode ---------------------------------------------------------------------

export interface FinishCheckoutParams {
  /** The result "error" only exists on the page, see `testResult`. */
  result: Exclude<TestResult, "error"> | "late" | "refunded";
  /** Default: the first one the checkout offers. */
  method?: "bank_transfer" | "stablecoin";
  /** What came in, with "less" or "more". */
  amount?: AmountInput;
}

export type FinishPayoutParams =
  | { result: "failed"; reason?: "bank_offline" | "account_closed" | "declined" }
  | { result: "paid" | "processing" | "needs_approval" };

export interface FinishTopUpParams {
  result: "completed" | "expired";
}
