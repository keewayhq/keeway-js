import { KeewayError, type CheckoutCallbacks } from "./checkout";
import { KeewayButtonElement, defineKeewayButton, TAG_NAME } from "./element";
import type { TestResult } from "./constants";
import type { ButtonStyleOptions } from "./options";

export interface ButtonOptions extends ButtonStyleOptions, Omit<CheckoutCallbacks, "onReady"> {
  /** A session id your server already created. */
  session?: string;
  /** Or create it on click: return the session id from your server. Shows the loading state while it runs. */
  createSession?: () => Promise<string> | string;
  /** "popup" (default) or "redirect". */
  mode?: "popup" | "redirect";
  /** Test checkouts only: the answer picked for you at the last step. */
  testResult?: TestResult;
  /** Force the disabled state. */
  disabled?: boolean;
}

export interface ButtonHandle {
  element: KeewayButtonElement;
  update(options: Partial<ButtonOptions>): void;
  destroy(): void;
}

const ATTRS = ["session", "prefix", "theme", "shape", "height", "tagline", "mode", "testResult"] as const;

/** Draws the Pay with Keeway button inside `target` (an element or a CSS selector). */
export function button(target: string | Element, options: ButtonOptions = {}): ButtonHandle {
  defineKeewayButton();
  const host = typeof target === "string" ? document.querySelector(target) : target;
  if (!host) throw new Error(`Keeway: no element matches ${String(target)}`);

  const el = document.createElement(TAG_NAME) as KeewayButtonElement;
  let current: ButtonOptions = {};

  const listeners: Array<[string, EventListener]> = [];
  const on = (type: string, fn: EventListener) => {
    el.addEventListener(type, fn);
    listeners.push([type, fn]);
  };
  on("keeway-sent", (e) => current.onSent?.((e as CustomEvent).detail));
  on("keeway-failed", (e) => current.onFailed?.((e as CustomEvent).detail));
  on("keeway-close", () => current.onClose?.());
  on("keeway-success", (e) => current.onSuccess?.((e as CustomEvent).detail));
  on("keeway-payment-failed", (e) => current.onPaymentFailed?.((e as CustomEvent).detail));
  on("keeway-cancel", (e) => current.onCancel?.((e as CustomEvent).detail));
  on("keeway-expired", (e) => current.onExpired?.((e as CustomEvent).detail));
  on("keeway-error", (e) => {
    const d = (e as CustomEvent<{ code: string; message: string }>).detail;
    current.onError?.(new KeewayError(d.code, d.message));
  });

  const apply = (next: Partial<ButtonOptions>) => {
    current = { ...current, ...next };
    for (const key of ATTRS) {
      const v = current[key];
      const attr = key === "testResult" ? "test-result" : key;
      if (v === undefined || v === null) el.removeAttribute(attr);
      else el.setAttribute(attr, String(v));
    }
    if (current.disabled) el.setAttribute("disabled", "");
    else el.removeAttribute("disabled");
    el.createSession = current.createSession;
  };

  apply(options);
  host.appendChild(el);

  return {
    element: el,
    update: apply,
    destroy() {
      for (const [type, fn] of listeners) el.removeEventListener(type, fn);
      el.remove();
    },
  };
}
