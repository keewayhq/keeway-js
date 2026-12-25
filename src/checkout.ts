import { track } from "./analytics";
import { checkoutOrigin, getConfig } from "./config";
import { VERSION, isTestResult, type FailedReason, type FailReason, type SentAmount, type TestResult } from "./constants";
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

export interface SentInfo {
  sessionId: string;
  /** Only "exact" is a paid order. With "less" and "more" the order is cancelled and all of the money goes back. */
  amount: SentAmount;
}

export interface FailedInfo {
  sessionId: string;
  reason: FailReason;
}

export interface CheckoutCallbacks {
  /**
   * The customer sent money: exactly the order, less or more. Only "exact" is a paid order.
   * Confirm with your server (retrieve the session or wait for the webhook) before you ship.
   */
  onSent?: (info: SentInfo) => void;
  /** No money came: the customer cancelled, or time ran out. Create a new session to try again. */
  onFailed?: (info: FailedInfo) => void;
  /** The checkout could not load or broke. */
  onError?: (error: KeewayError) => void;
  /** The checkout page has loaded. */
  onReady?: () => void;
  /**
   * The pop up is gone, whatever the reason. On its own it says nothing about the money: a customer who
   * already sent it can close the pop up, and your webhook hears the result.
   */
  onClose?: () => void;
  /** @deprecated Use `onSent` with amount "exact". */
  onSuccess?: (result: CheckoutResult) => void;
  /** @deprecated Use `onSent` with amount "less" or "more". */
  onPaymentFailed?: (info: PaymentFailedInfo) => void;
  /** @deprecated Use `onFailed` with reason "cancelled". */
  onCancel?: (info: { sessionId: string }) => void;
  /** @deprecated Use `onFailed` with reason "expired". */
  onExpired?: (info: { sessionId: string }) => void;
}

export interface OpenCheckoutOptions extends CheckoutCallbacks {
  /** "popup" (default) shows the checkout over your page. "redirect" sends the customer to pay.keeway.io. */
  mode?: "popup" | "redirect";
  /** Test checkouts only: the answer picked for you at the last step. A live checkout ignores it. */
  testResult?: TestResult;
}

export interface CheckoutHandle {
  close(): void;
}

/** Messages the checkout page sends with postMessage. */
export type CheckoutMessage =
  | { keeway: 1; type: "ready"; sessionId: string }
  | { keeway: 1; type: "size"; sessionId: string; height: number }
  | { keeway: 1; type: "result"; sessionId: string; result: SentAmount | FailReason }
  | { keeway: 1; type: "paid"; sessionId: string }
  | { keeway: 1; type: "payment_failed"; sessionId: string; reason: FailedReason }
  | { keeway: 1; type: "closed"; sessionId: string }
  | { keeway: 1; type: "expired"; sessionId: string }
  | { keeway: 1; type: "error"; sessionId: string; code?: string; message?: string };

const TYPES = new Set(["ready", "size", "result", "paid", "payment_failed", "closed", "expired", "error"]);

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

/** Turns the result of a checkout into the callback for it. */
export function reportResult(sessionId: string, result: string, callbacks: Pick<CheckoutCallbacks, "onSent" | "onFailed">): void {
  if (result === "exact" || result === "less" || result === "more") callbacks.onSent?.({ sessionId, amount: result });
  else if (result === "cancelled" || result === "expired") callbacks.onFailed?.({ sessionId, reason: result });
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
  if (isTestResult(testResult)) url.searchParams.set("test_result", testResult);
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
  const frame = shadow.querySelector<HTMLElement>(".frame")!;
  frame.appendChild(iframe);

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
    // After the callback that says how it ended.
    queueMicrotask(() => options.onClose?.());
  };

  let ready = false;
  let told = false;
  const tell = (result: SentAmount | FailReason) => {
    if (told) return;
    told = true;
    track("keeway_sdk_checkout_result", { session_id: sessionId, result });
    reportResult(sessionId, result, options);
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
        ready = true;
        options.onReady?.();
        break;
      case "size":
        // As tall as the step on show. The style sheet keeps it inside the window.
        if (Number.isFinite(msg.height) && msg.height > 0) frame.style.setProperty("--height", `${msg.height}px`);
        break;
      case "result":
        tell(msg.result);
        break;
      case "paid":
        tell("exact");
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
        tell("expired");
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
    if (event.key !== "Escape") return;
    // The page asks before it cancels an order the customer may have paid.
    if (ready) iframe.contentWindow?.postMessage({ keeway: 1, type: "close" }, origin);
    else cancel();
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
  height: var(--height, 440px); max-height: calc(100vh - 32px);
  transition: height 0.2s ease-out;
  border-radius: 16px; overflow: hidden; background: #fff;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.25);
}
iframe { width: 100%; height: 100%; border: 0; display: block; }
@media (prefers-color-scheme: dark) { .frame { background: #171717; } }
@media (prefers-reduced-motion: reduce) { .frame { transition: none; } }
@media (max-width: 480px) {
  .frame { width: 100vw; max-width: 100vw; height: 100dvh; max-height: none; border-radius: 0; }
}
`;
