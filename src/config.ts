import { DEFAULT_API_URL, DEFAULT_CHECKOUT_URL } from "./constants";

export interface KeewayConfig {
  /** Where the checkout runs. Default https://pay.keeway.io. */
  checkoutUrl: string;
  /** Keeway API, used for the public session summary. Default https://api.keeway.io. */
  apiUrl: string;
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
