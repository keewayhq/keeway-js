declare const __KEEWAY_VERSION__: string;
declare const __KEEWAY_POSTHOG_KEY__: string;

export const VERSION: string =
  typeof __KEEWAY_VERSION__ === "string" ? __KEEWAY_VERSION__ : "0.0.0-dev";

/** Public PostHog project key, baked in at build time. Empty means analytics is off. */
export const POSTHOG_KEY: string =
  typeof __KEEWAY_POSTHOG_KEY__ === "string" ? __KEEWAY_POSTHOG_KEY__ : "";

export const POSTHOG_HOST = "https://us.i.posthog.com";

export const DEFAULT_CHECKOUT_URL = "https://pay.keeway.io";
export const DEFAULT_API_URL = "https://api.keeway.io";

/** Prefix is a fixed list, not free text. It always ends with the icon and "Keeway". */
export const PREFIXES = ["Pay with", "Checkout with", "Buy with"] as const;
export type Prefix = (typeof PREFIXES)[number];

export const THEMES = ["black", "white", "outline"] as const;
export type Theme = (typeof THEMES)[number];

export const SHAPES = ["rect", "pill"] as const;
export type Shape = (typeof SHAPES)[number];

export const MIN_HEIGHT = 40;
export const MAX_HEIGHT = 55;
export const MIN_WIDTH = 160;

export const DEFAULTS = {
  prefix: "Pay with" as Prefix,
  theme: "black" as Theme,
  shape: "rect" as Shape,
  height: 48,
  tagline: true,
};

/** Payment methods a session can offer. Which ones are on is decided by the server. */
export type PaymentMethod = "bank_transfer" | "stablecoin" | "keeway_balance" | "card";

/** What we say until the server answers: the one method that is on for everyone. */
export const DEFAULT_METHODS: PaymentMethod[] = ["stablecoin"];

const METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: "Naira",
  stablecoin: "stablecoins",
  keeway_balance: "your Keeway balance",
  card: "card",
};

/** "Naira or stablecoins", "Naira, stablecoins or your Keeway balance". */
export function taglineFor(methods: readonly string[]): string {
  const labels = methods
    .filter((m): m is PaymentMethod => m in METHOD_LABELS)
    .map((m) => METHOD_LABELS[m]);
  if (labels.length === 0) return taglineFor(DEFAULT_METHODS);
  const last = labels.pop()!;
  const line = labels.length ? `${labels.join(", ")} or ${last}` : last;
  return line[0]!.toUpperCase() + line.slice(1);
}

/** What the customer sent, against the order. Only "exact" is a paid order. Less and more go back in full. */
export type SentAmount = "exact" | "less" | "more";

/** Why a checkout failed: the customer cancelled, or time ran out. */
export type FailReason = "cancelled" | "expired";

/** How a test checkout can end. "error" is a checkout that can't load. */
export const TEST_RESULTS = ["exact", "less", "more", "cancelled", "expired", "error"] as const;
/** Names from before 0.4. The checkout still takes them. */
export const OLD_TEST_RESULTS = ["paid", "underpaid", "overpaid", "late", "refunded"] as const;
export type TestResult = (typeof TEST_RESULTS)[number] | (typeof OLD_TEST_RESULTS)[number];

export function isTestResult(value: unknown): value is TestResult {
  return ([...TEST_RESULTS, ...OLD_TEST_RESULTS] as unknown[]).includes(value);
}

/** Why a payment did not count. All of the money goes back to the customer. */
export type FailedReason = "underpaid" | "overpaid" | "late" | "wrong_coin" | "already_paid";

/** Keeway icon, 43 x 47 viewBox. Never recolour it. */
export const ICON_VIEWBOX = "0 0 43 47";
export const ICON_PATH =
  "M5.7079 2.23623C7.36548 1.11109 9.32 2.53609 9.32 4.53947V37C9.32 38.6569 10.6631 40 12.32 40H14.72C16.3769 40 17.72 38.6569 17.72 37V31.7539C17.72 31.1812 17.9892 30.6418 18.4469 30.2976C19.3177 29.6425 20.5648 29.893 21.1152 30.8334L25.6111 38.5153C26.1493 39.4349 27.1348 40 28.2003 40H30.6544C33.0505 40 34.4797 37.3296 33.1506 35.3359L27.5745 26.9718C26.6923 25.6484 26.9962 23.8664 28.2673 22.9103L32.3592 19.8322C33.8774 18.6901 33.9652 16.4422 32.5406 15.1853L32.013 14.7197C30.9548 13.786 29.3889 13.7161 28.2516 14.5517L22.4965 18.7809C20.5152 20.2368 17.72 18.8221 17.72 16.3635V3C17.72 1.34315 19.0631 0 20.72 0H30C37.1797 0 43 5.8203 43 13V34C43 41.1797 37.1797 47 30 47H13C5.8203 47 0 41.1797 0 34V13C0 8.52294 2.26318 4.57447 5.7079 2.23623Z";

export const BRAND_TEAL = "#0E7C8B";
export const BRAND_TEAL_LIGHT = "#66D0DE";
