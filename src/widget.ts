import { button } from "./button";
import { KeewayError, openCheckout } from "./checkout";
import { configure } from "./config";
import { VERSION } from "./constants";
import { defineKeewayButton } from "./element";
import { getCheckoutStatus } from "./session";

configure({ sdk: "widget" });
// <script src="https://widget.keeway.io/v1/keeway.js" data-publishable-key="pk_live_..." defer></script>
const script = typeof document === "undefined" ? null : (document.currentScript as HTMLScriptElement | null);
if (script?.dataset.publishableKey) configure({ publishableKey: script.dataset.publishableKey });
defineKeewayButton();

const Keeway = { button, openCheckout, getCheckoutStatus, configure, KeewayError, version: VERSION };

declare global {
  interface Window {
    Keeway: typeof Keeway;
  }
}

if (typeof window !== "undefined") window.Keeway = Keeway;

export default Keeway;
