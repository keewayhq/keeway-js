import { KeewayError, type CheckoutCallbacks } from "./checkout";
import { KeewayButtonElement, defineKeewayButton, TAG_NAME } from "./element";
import type { TestResult } from "./constants";
import type { ButtonStyleOptions } from "./options";

export interface ButtonOptions extends ButtonStyleOptions, Omit<CheckoutCallbacks, "onReady"> {
  /** The `client_secret` of a session your server already created. */
  clientSecret?: string;
  /** Or get it on click: return the `client_secret` from your server. Shows the loading state while it runs. */
  fetchClientSecret?: () => Promise<string> | string;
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

const ATTRS = {
  clientSecret: "client-secret",
  prefix: "prefix",
  theme: "theme",
  shape: "shape",
  height: "height",
  tagline: "tagline",
  mode: "mode",
  testResult: "test-result",
} as const;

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
  on("keeway-error", (e) => {
    const d = (e as CustomEvent<{ code: string; message: string }>).detail;
    current.onError?.(new KeewayError(d.code, d.message));
  });

  const apply = (next: Partial<ButtonOptions>) => {
    current = { ...current, ...next };
    for (const [key, attr] of Object.entries(ATTRS)) {
      const v = current[key as keyof typeof ATTRS];
      if (v === undefined || v === null) el.removeAttribute(attr);
      else el.setAttribute(attr, String(v));
    }
    if (current.disabled) el.setAttribute("disabled", "");
    else el.removeAttribute("disabled");
    el.fetchClientSecret = current.fetchClientSecret;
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
