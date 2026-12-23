// The SDK uses closed shadow roots. Open them in tests so we can look inside.
if (typeof Element !== "undefined") {
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init: ShadowRootInit) {
    return attach.call(this, { ...init, mode: "open" });
  };
}
