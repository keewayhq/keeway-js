import { button } from "./button";
import { KeewayError, openCheckout } from "./checkout";
import { configure } from "./config";
import { VERSION } from "./constants";
import { defineKeewayButton } from "./element";
import { getCheckoutStatus } from "./session";

configure({ sdk: "widget" });
defineKeewayButton();

const Keeway = { button, openCheckout, getCheckoutStatus, configure, KeewayError, version: VERSION };

declare global {
  interface Window {
    Keeway: typeof Keeway;
  }
}

if (typeof window !== "undefined") window.Keeway = Keeway;

export default Keeway;
