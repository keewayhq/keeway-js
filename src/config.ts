import { DEFAULT_API_URL, DEFAULT_CHECKOUT_URL } from "./constants";

export interface KeewayConfig {
  /** Where the checkout runs. Default https://pay.keeway.io. */
  checkoutUrl: string;
  /** Keeway API, used for the public session summary. Default https://api.keeway.io. */
  apiUrl: string;
  /** pk_live_... or pk_test_.... Optional. Checks that the checkout is yours, in the right mode, on a website you allow. */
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

export function configure(next: Partial<KeewayConfig>): KeewayConfig {
  if (next.checkoutUrl !== undefined) config.checkoutUrl = trimSlash(assertHttps(next.checkoutUrl));
  if (next.apiUrl !== undefined) config.apiUrl = trimSlash(assertHttps(next.apiUrl));
  if (next.publishableKey !== undefined) config.publishableKey = publishable(next.publishableKey);
  if (next.analytics !== undefined) config.analytics = next.analytics;
  if (next.sdk !== undefined) config.sdk = next.sdk;
  return { ...config };
}

export function getConfig(): Readonly<KeewayConfig> {
  return config;
}

export function checkoutOrigin(): string {
  return new URL(config.checkoutUrl).origin;
}

function publishable(key: string): string | undefined {
  if (key && !/^pk_(live|test)_/.test(key)) {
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
