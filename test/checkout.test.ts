import { afterEach, describe, expect, it, vi } from "vitest";
import { configure } from "../src/config";
import { openCheckout, parseCheckoutMessage } from "../src/checkout";

const SID = "cs_test_abc12345";

function frame(): HTMLIFrameElement {
  const overlay = document.querySelector("[data-keeway-checkout]")!;
  return overlay.shadowRoot!.querySelector("iframe")!;
}

function post(data: unknown, origin = "https://pay.keeway.io", source?: Window | null) {
  window.dispatchEvent(new MessageEvent("message", { data, origin, source: source === undefined ? frame().contentWindow : source }));
}

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  configure({ publishableKey: "" });
  vi.unstubAllGlobals();
});

describe("parseCheckoutMessage", () => {
  it("accepts known messages for this session only", () => {
    expect(parseCheckoutMessage({ keeway: 1, type: "paid", sessionId: SID }, SID)?.type).toBe("paid");
    expect(parseCheckoutMessage(JSON.stringify({ keeway: 1, type: "closed", sessionId: SID }), SID)?.type).toBe("closed");
    expect(parseCheckoutMessage({ keeway: 1, type: "paid", sessionId: "cs_other_123456" }, SID)).toBeNull();
    expect(parseCheckoutMessage({ keeway: 1, type: "hack", sessionId: SID }, SID)).toBeNull();
    expect(parseCheckoutMessage("not json", SID)).toBeNull();
  });
});

describe("openCheckout", () => {
  it("rejects a bad session id", () => {
    expect(() => openCheckout("x")).toThrow(/session id/);
  });

  it("opens an iframe on pay.keeway.io and locks scroll", () => {
    openCheckout(SID);
    const src = new URL(frame().src);
    expect(src.origin).toBe("https://pay.keeway.io");
    expect(src.pathname).toBe(`/c/${SID}`);
    expect(src.searchParams.get("embed")).toBe("web");
    expect(document.documentElement.style.overflow).toBe("hidden");
  });

  it("calls onSuccess on a paid message from the checkout frame", () => {
    const onSuccess = vi.fn();
    openCheckout(SID, { onSuccess });
    post({ keeway: 1, type: "paid", sessionId: SID });
    expect(onSuccess).toHaveBeenCalledWith({ sessionId: SID, status: "paid" });
    expect(document.querySelector("[data-keeway-checkout]")).toBeNull();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("ignores messages from other origins or windows", () => {
    const onSuccess = vi.fn();
    openCheckout(SID, { onSuccess });
    post({ keeway: 1, type: "paid", sessionId: SID }, "https://evil.example");
    post({ keeway: 1, type: "paid", sessionId: SID }, "https://pay.keeway.io", window);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("cancels on Escape and on a closed message", () => {
    const onCancel = vi.fn();
    openCheckout(SID, { onCancel });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    openCheckout(SID, { onCancel });
    post({ keeway: 1, type: "closed", sessionId: SID });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("reports expiry and errors", () => {
    const onExpired = vi.fn();
    const onError = vi.fn();
    openCheckout(SID, { onExpired });
    post({ keeway: 1, type: "expired", sessionId: SID });
    expect(onExpired).toHaveBeenCalledWith({ sessionId: SID });

    openCheckout(SID, { onError });
    post({ keeway: 1, type: "error", sessionId: SID, code: "rate_unavailable", message: "Try again" });
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "rate_unavailable", message: "Try again" });
  });

  it("tells you about a failed payment and stays open for the next try", () => {
    const onPaymentFailed = vi.fn();
    const onSuccess = vi.fn();
    openCheckout(SID, { onPaymentFailed, onSuccess });
    post({ keeway: 1, type: "payment_failed", sessionId: SID, reason: "underpaid" });
    expect(onPaymentFailed).toHaveBeenCalledWith({ sessionId: SID, reason: "underpaid" });
    expect(document.querySelector("[data-keeway-checkout]")).not.toBeNull();
    post({ keeway: 1, type: "paid", sessionId: SID });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("passes the test result to the page, and only a known one", () => {
    openCheckout(SID, { testResult: "late" });
    expect(new URL(frame().src).searchParams.get("test_result")).toBe("late");
    openCheckout(SID, { testResult: "free" as never });
    expect(new URL(frame().src).searchParams.has("test_result")).toBe(false);
  });

  it("closes when the publishable key does not fit the checkout", async () => {
    const answer = { error: { code: "key_not_allowed", message: "This publishable key does not match the checkout" } };
    const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(answer), { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    configure({ publishableKey: "pk_test_abc" });
    const onError = vi.fn();
    openCheckout(SID, { onError });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "key_not_allowed" });
    expect(fetch.mock.calls[0]![0]).toContain(`/v1/checkout/sessions/${SID}/public?key=pk_test_abc`);
    expect(document.querySelector("[data-keeway-checkout]")).toBeNull();
  });

  it("stays open when the status can't be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    configure({ publishableKey: "pk_test_abc" });
    const onError = vi.fn();
    openCheckout(SID, { onError });
    await new Promise((r) => setTimeout(r, 0));
    expect(onError).not.toHaveBeenCalled();
    expect(document.querySelector("[data-keeway-checkout]")).not.toBeNull();
  });

  it("refuses a secret key in the browser", () => {
    expect(() => configure({ publishableKey: "sk_live_abc" })).toThrow(/publishableKey/);
  });
});
