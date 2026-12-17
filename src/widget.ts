import { button } from "./button";
import { KeewayError, openCheckout } from "./checkout";
import { configure } from "./config";
import { VERSION } from "./constants";
import { defineKeewayButton } from "./element";

configure({ sdk: "widget" });
defineKeewayButton();

const Keeway = { button, openCheckout, configure, KeewayError, version: VERSION };

declare global {
  interface Window {
    Keeway: typeof Keeway;
  }
}

if (typeof window !== "undefined") window.Keeway = Keeway;

export default Keeway;
