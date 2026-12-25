import { DEFAULT_API_URL, DEFAULT_CHECKOUT_URL } from "./constants";
import { KeewayError } from "./error";

export interface KeewayConfig {
  /** Where the checkout runs. Default https://pay.keeway.io. */
  checkoutUrl: string;
  /** Keeway API, used to read the status of a checkout. Default https://api.keeway.io. */
  apiUrl: string;
  /** Required. pk_live_... or pk_test_..., from Developers in your dashboard. Safe to show in a website. */
  publishableKey?: string;
  /** Anonymous usage events (no personal data). Default true. */
  analytics: boolean;
  /** Which SDK is talking: set by the widget bundle. */
  sdk: "js" | "widget";
}

const config: KeewayConfig = {
  checkoutUrl: DEFAULT_CHECKOUT_URL,
  apiUrl: DEFAULT_API_URL,
  analytics: true,
  sdk: "js",
};

let haveKey: () => void;
const key = new Promise<void>((resolve) => (haveKey = resolve));

/** Settles once there is a publishable key: a button can be on the page before that. */
export function publishableKeySet(): Promise<void> {
  return key;
}

export function configure(next: Partial<KeewayConfig>): KeewayConfig {
  if (next.checkoutUrl !== undefined) config.checkoutUrl = trimSlash(assertHttps(next.checkoutUrl));
  if (next.apiUrl !== undefined) config.apiUrl = trimSlash(assertHttps(next.apiUrl));
  if (next.publishableKey !== undefined) {
    config.publishableKey = publishable(next.publishableKey);
    if (config.publishableKey) haveKey();
  }
  if (next.analytics !== undefined) config.analytics = next.analytics;
  if (next.sdk !== undefined) config.sdk = next.sdk;
  return { ...config };
}

export function getConfig(): Readonly<KeewayConfig> {
  return config;
}

/** The publishable key, or an error that says how to set it. */
export function requirePublishableKey(): string {
  if (!config.publishableKey) {
    throw new KeewayError("missing_publishable_key", 'Keeway: set your publishable key first, with configure({ publishableKey: "pk_..." })');
  }
  return config.publishableKey;
}

export function checkoutOrigin(): string {
  return new URL(config.checkoutUrl).origin;
}

function publishable(key: string): string | undefined {
  if (key && !/^pk_(live|test)_[A-Za-z0-9]+$/.test(key)) {
    throw new Error("Keeway: publishableKey must start with pk_live_ or pk_test_. Never put a secret key in a website");
  }
  return key || undefined;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function assertHttps(url: string): string {
  const u = new URL(url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) {
    throw new Error(`Keeway: ${url} must use https`);
  }
  return url;
}
