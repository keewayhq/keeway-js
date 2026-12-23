import { track } from "./analytics";
import { checkoutOrigin, getConfig } from "./config";
import { TEST_RESULTS, VERSION, type FailedReason, type TestResult } from "./constants";
import { KeewayError } from "./error";
import { getCheckoutStatus } from "./session";

export { KeewayError } from "./error";

export interface CheckoutResult {
  sessionId: string;
  /** What the checkout page saw. Always confirm on your server before you give value. */
  status: "paid";
}

export interface PaymentFailedInfo {
  sessionId: string;
  reason: FailedReason;
}

export interface CheckoutCallbacks {
  /** The customer paid. Confirm with your server (retrieve the session or wait for the webhook) before you ship. */
  onSuccess?: (result: CheckoutResult) => void;
  /**
   * The wrong amount came, or it came late. It never counts as paid and all of it goes back by itself.
   * The checkout stays open, so the customer can pay again.
   */
  onPaymentFailed?: (info: PaymentFailedInfo) => void;
  /** The customer closed the checkout. */
  onCancel?: (info: { sessionId: string }) => void;
  /** The session ran out of time. Create a new one to try again. */
  onExpired?: (info: { sessionId: string }) => void;
  onError?: (error: KeewayError) => void;
  /** The checkout page has loaded. */
  onReady?: () => void;
}

export interface OpenCheckoutOptions extends CheckoutCallbacks {
  /** "popup" (default) shows the checkout over your page. "redirect" sends the customer to pay.keeway.io. */
  mode?: "popup" | "redirect";
  /** Test checkouts only: how it ends when you press pay. A live checkout ignores it. */
  testResult?: TestResult;
}

export interface CheckoutHandle {
  close(): void;
}

/** Messages the checkout page sends with postMessage. */
export type CheckoutMessage =
  | { keeway: 1; type: "ready"; sessionId: string }
  | { keeway: 1; type: "paid"; sessionId: string }
  | { keeway: 1; type: "payment_failed"; sessionId: string; reason: FailedReason }
  | { keeway: 1; type: "closed"; sessionId: string }
  | { keeway: 1; type: "expired"; sessionId: string }
  | { keeway: 1; type: "error"; sessionId: string; code?: string; message?: string };

const TYPES = new Set(["ready", "paid", "payment_failed", "closed", "expired", "error"]);

export function parseCheckoutMessage(data: unknown, sessionId: string): CheckoutMessage | null {
  let value = data;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const m = value as Record<string, unknown>;
  if (m.keeway !== 1 || typeof m.type !== "string" || !TYPES.has(m.type)) return null;
  if (m.sessionId !== sessionId) return null;
  return m as unknown as CheckoutMessage;
}

const SESSION_ID = /^[A-Za-z0-9_-]{8,128}$/;

export function isSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID.test(value);
}

export function checkoutUrl(sessionId: string, embed: "web" | "redirect", testResult?: TestResult): string {
  const { checkoutUrl: base } = getConfig();
  const url = new URL(`${base}/c/${encodeURIComponent(sessionId)}`);
  if (embed === "web") {
    url.searchParams.set("embed", "web");
    url.searchParams.set("origin", window.location.origin);
  }
  if (testResult && TEST_RESULTS.includes(testResult)) url.searchParams.set("test_result", testResult);
  url.searchParams.set("v", VERSION);
  return url.toString();
}

let open: CheckoutHandle | null = null;

/** Opens the Keeway checkout for a session your server created. */
export function openCheckout(sessionId: string, options: OpenCheckoutOptions = {}): CheckoutHandle {
  if (!isSessionId(sessionId)) {
    const err = new KeewayError("invalid_session", "Keeway: a valid checkout session id is required");
    options.onError?.(err);
    throw err;
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new KeewayError("no_browser", "Keeway: openCheckout runs in the browser only");
  }

  track("keeway_sdk_checkout_opened", { session_id: sessionId, mode: options.mode ?? "popup" });

  if (options.mode === "redirect") {
    window.location.assign(checkoutUrl(sessionId, "redirect", options.testResult));
    return { close() {} };
  }

  open?.close();

  const origin = checkoutOrigin();
  const overlay = document.createElement("div");
  overlay.setAttribute("data-keeway-checkout", "");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Keeway checkout");
  const shadow = overlay.attachShadow({ mode: "closed" });
  shadow.innerHTML = `<style>${OVERLAY_CSS}</style><div class="backdrop" part="backdrop"><div class="frame"></div></div>`;

  const iframe = document.createElement("iframe");
  iframe.src = checkoutUrl(sessionId, "web", options.testResult);
  iframe.title = "Keeway checkout";
  iframe.allow = "clipboard-write";
  iframe.setAttribute("referrerpolicy", "strict-origin");
  shadow.querySelector(".frame")!.appendChild(iframe);

  const previousOverflow = document.documentElement.style.overflow;
  const previousFocus = document.activeElement as HTMLElement | null;
  document.documentElement.style.overflow = "hidden";
  document.body.appendChild(overlay);
  iframe.focus();

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.removeEventListener("message", onMessage);
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    document.documentElement.style.overflow = previousOverflow;
    previousFocus?.focus?.();
    if (open === handle) open = null;
  };

  const cancel = () => {
    if (done) return;
    finish();
    track("keeway_sdk_checkout_cancelled", { session_id: sessionId });
    options.onCancel?.({ sessionId });
  };

  const fail = (error: KeewayError) => {
    if (done) return;
    finish();
    track("keeway_sdk_checkout_failed", { session_id: sessionId, code: error.code });
    options.onError?.(error);
  };

  const onMessage = (event: MessageEvent) => {
    if (event.origin !== origin || event.source !== iframe.contentWindow) return;
    const msg = parseCheckoutMessage(event.data, sessionId);
    if (!msg) return;
    switch (msg.type) {
      case "ready":
        options.onReady?.();
        break;
      case "paid":
        finish();
        track("keeway_sdk_checkout_succeeded", { session_id: sessionId });
        options.onSuccess?.({ sessionId, status: "paid" });
        break;
      case "payment_failed":
        track("keeway_sdk_checkout_payment_failed", { session_id: sessionId, reason: msg.reason });
        options.onPaymentFailed?.({ sessionId, reason: msg.reason });
        break;
      case "closed":
        cancel();
        break;
      case "expired":
        finish();
        track("keeway_sdk_checkout_expired", { session_id: sessionId });
        options.onExpired?.({ sessionId });
        break;
      case "error":
        fail(new KeewayError(msg.code ?? "checkout_error", msg.message ?? "Keeway: checkout failed"));
        break;
    }
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") cancel();
  };

  window.addEventListener("message", onMessage);
  document.addEventListener("keydown", onKey);

  const handle: CheckoutHandle = { close: cancel };
  open = handle;

  // A key from another business or mode, or a website that is not on its list.
  if (getConfig().publishableKey) {
    getCheckoutStatus(sessionId).catch((e: unknown) => {
      if (e instanceof KeewayError && e.code === "key_not_allowed") fail(e);
    });
  }
  return handle;
}

const OVERLAY_CSS = `
:host { all: initial; }
.backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  background: rgba(10, 14, 20, 0.55);
  display: flex; align-items: center; justify-content: center;
}
.frame {
  width: 440px; max-width: calc(100vw - 32px);
  height: min(760px, calc(100vh - 32px));
  border-radius: 16px; overflow: hidden; background: #fff;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.25);
}
iframe { width: 100%; height: 100%; border: 0; display: block; }
@media (max-width: 480px) {
  .frame { width: 100vw; max-width: 100vw; height: 100dvh; border-radius: 0; }
}
`;
