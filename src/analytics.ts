import { getConfig } from "./config";
import { POSTHOG_HOST, POSTHOG_KEY, VERSION } from "./constants";

/**
 * Anonymous usage events. No personal data: no names, emails, amounts or IPs we read.
 * The distinct id is random per page load and person profiles are off.
 */
export type SdkEvent =
  | "keeway_sdk_button_rendered"
  | "keeway_sdk_button_clicked"
  | "keeway_sdk_checkout_opened"
  | "keeway_sdk_checkout_result"
  | "keeway_sdk_checkout_succeeded"
  | "keeway_sdk_checkout_cancelled"
  | "keeway_sdk_checkout_expired"
  | "keeway_sdk_checkout_payment_failed"
  | "keeway_sdk_checkout_failed";

let pageId: string | undefined;

function anonId(): string {
  if (!pageId) {
    const c = globalThis.crypto;
    pageId = c && "randomUUID" in c ? c.randomUUID() : Math.random().toString(36).slice(2);
  }
  return `sdk_${pageId}`;
}

export function track(event: SdkEvent, properties: Record<string, string | number | boolean | undefined> = {}): void {
  const { analytics, sdk } = getConfig();
  if (!analytics || !POSTHOG_KEY || typeof window === "undefined") return;
  const body = JSON.stringify({
    api_key: POSTHOG_KEY,
    event,
    distinct_id: anonId(),
    properties: {
      ...properties,
      sdk,
      sdk_version: VERSION,
      host: window.location?.hostname,
      $process_person_profile: false,
    },
  });
  try {
    const url = `${POSTHOG_HOST}/capture/`;
    if (navigator.sendBeacon?.(url, new Blob([body], { type: "text/plain" }))) return;
    void fetch(url, { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
  } catch {
    // Analytics must never break checkout.
  }
}
