import { track } from "./analytics";
import { publishableKeySet } from "./config";
import { ICON_PATH, ICON_VIEWBOX, taglineFor, type TestResult } from "./constants";
import { KeewayError, openCheckout, type CheckoutHandle, type FailedInfo, type SentInfo } from "./checkout";
import { ariaLabel, resolveStyle, toBool, type ResolvedStyle } from "./options";
import { defaultMethods, fetchSessionSummary, isClientSecret } from "./session";
import { buttonCss } from "./styles";

export const TAG_NAME = "keeway-button";

const OBSERVED = ["client-secret", "prefix", "theme", "shape", "height", "tagline", "disabled", "mode", "test-result"] as const;

/** Events the element fires. In React 19 listen with onkeeway-sent etc. */
export interface KeewayButtonEventMap {
  /** The customer sent money: exact, less or more. Only "exact" is a paid order. */
  "keeway-sent": CustomEvent<SentInfo>;
  /** No money came: cancelled or expired. */
  "keeway-failed": CustomEvent<FailedInfo>;
  /** The pop up is gone, whatever the reason. */
  "keeway-close": CustomEvent<null>;
  "keeway-error": CustomEvent<{ code: string; message: string }>;
}

const Base: typeof HTMLElement =
  typeof HTMLElement === "undefined" ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

export class KeewayButtonElement extends Base {
  static get observedAttributes(): readonly string[] {
    return OBSERVED;
  }

  #root: ShadowRoot;
  #busy = false;
  #methods: string[] = defaultMethods();
  #handle: CheckoutHandle | null = null;
  #rendered = false;
  #summaryFor: string | null = null;
  #fetchClientSecret: (() => Promise<string> | string) | undefined;

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: "closed" });
  }

  get clientSecret(): string | null {
    return this.getAttribute("client-secret");
  }
  set clientSecret(value: string | null) {
    if (value) this.setAttribute("client-secret", value);
    else this.removeAttribute("client-secret");
  }

  /** Called on click when no `client-secret` is set. Return the `client_secret` of the session your server created. */
  get fetchClientSecret(): (() => Promise<string> | string) | undefined {
    return this.#fetchClientSecret;
  }
  set fetchClientSecret(fn: (() => Promise<string> | string) | undefined) {
    this.#fetchClientSecret = typeof fn === "function" ? fn : undefined;
    if (this.isConnected) this.render();
  }

  get #style(): ResolvedStyle {
    return resolveStyle({
      prefix: this.getAttribute("prefix"),
      theme: this.getAttribute("theme"),
      shape: this.getAttribute("shape"),
      height: this.getAttribute("height"),
      tagline: this.getAttribute("tagline"),
    });
  }

  get #disabled(): boolean {
    if (this.hasAttribute("disabled") && toBool(this.getAttribute("disabled"), true)) return true;
    return !this.clientSecret && !this.#fetchClientSecret;
  }

  connectedCallback(): void {
    // A property set before the element upgraded lands on the instance. Re-apply it.
    if (Object.prototype.hasOwnProperty.call(this, "fetchClientSecret")) {
      const fn = (this as { fetchClientSecret?: () => Promise<string> | string }).fetchClientSecret;
      delete (this as { fetchClientSecret?: unknown }).fetchClientSecret;
      this.#fetchClientSecret = fn;
    }
    this.render();
    if (!this.#rendered) {
      this.#rendered = true;
      const s = this.#style;
      track("keeway_sdk_button_rendered", {
        prefix: s.prefix,
        theme: s.theme,
        shape: s.shape,
        height: s.height,
        tagline: s.tagline,
      });
    }
  }

  disconnectedCallback(): void {
    this.#handle?.close();
    this.#handle = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  /** Re-draws the button. */
  render(): void {
    const s = this.#style;
    const disabled = this.#disabled;
    this.#loadMethods();
    const content = this.#busy
      ? `<span class="spinner" aria-hidden="true"></span>`
      : `<span class="prefix">${s.prefix}</span><span class="brand"><svg class="icon" viewBox="${ICON_VIEWBOX}" aria-hidden="true" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="${ICON_PATH}"/></svg>Keeway</span>`;
    this.#root.innerHTML = `<style>${buttonCss(s.theme, s.height, s.shape === "pill")}</style><button type="button" part="button" aria-label="${ariaLabel(s.prefix)}" aria-disabled="${disabled}" aria-busy="${this.#busy}">${content}</button>${
      s.tagline ? `<div class="tagline" part="tagline">${taglineFor(this.#methods)}</div>` : ""
    }`;
    this.#root.querySelector("button")!.addEventListener("click", () => void this.#onClick());
  }

  #loadMethods(): void {
    const id = this.clientSecret;
    if (!isClientSecret(id) || this.#summaryFor === id) return;
    this.#summaryFor = id;
    void publishableKeySet().then(() => fetchSessionSummary(id)).then((summary) => {
      if (!summary || this.clientSecret !== id) return;
      this.#methods = summary.methods.length ? summary.methods : defaultMethods();
      this.render();
    });
  }

  #setBusy(busy: boolean): void {
    this.#busy = busy;
    this.render();
  }

  async #onClick(): Promise<void> {
    if (this.#busy || this.#disabled) return;
    const s = this.#style;
    track("keeway_sdk_button_clicked", { prefix: s.prefix, theme: s.theme, shape: s.shape });
    this.#setBusy(true);
    let clientSecret = this.clientSecret;
    try {
      if (!clientSecret) clientSecret = await this.#fetchClientSecret!();
    } catch (err) {
      this.#setBusy(false);
      this.#emitError(err);
      return;
    }

    const stopBusy = setTimeout(() => this.#setBusy(false), 10_000);
    const done = () => {
      clearTimeout(stopBusy);
      this.#handle = null;
      this.#setBusy(false);
    };
    try {
      this.#handle = openCheckout(clientSecret, {
        mode: this.getAttribute("mode") === "redirect" ? "redirect" : "popup",
        testResult: (this.getAttribute("test-result") ?? undefined) as TestResult | undefined,
        onReady: () => {
          clearTimeout(stopBusy);
          this.#setBusy(false);
        },
        onSent: (info) => this.#emit("keeway-sent", info),
        onFailed: (info) => this.#emit("keeway-failed", info),
        onClose: () => {
          done();
          this.#emit("keeway-close", null);
        },
        onError: (error) => {
          done();
          this.#emitError(error);
        },
      });
    } catch (err) {
      done();
      this.#emitError(err);
    }
  }

  #emit<K extends keyof KeewayButtonEventMap>(type: K, detail: KeewayButtonEventMap[K]["detail"]): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  #emitError(err: unknown): void {
    const e = err instanceof KeewayError ? err : new KeewayError("fetch_client_secret_failed", String((err as Error)?.message ?? err));
    if (e.code === "missing_publishable_key" || e.code === "invalid_client_secret") console.error(e.message);
    this.#emit("keeway-error", { code: e.code, message: e.message });
  }
}

/** Registers <keeway-button>. Safe to call more than once and on the server. */
export function defineKeewayButton(): void {
  if (typeof customElements === "undefined") return;
  if (!customElements.get(TAG_NAME)) customElements.define(TAG_NAME, KeewayButtonElement);
}

declare global {
  interface HTMLElementTagNameMap {
    "keeway-button": KeewayButtonElement;
  }
}
