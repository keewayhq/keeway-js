import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configure } from "../src/config";
import { openCheckout, parseCheckoutMessage } from "../src/checkout";

const SID = "cs_test_abc12345";
const SECRET = `${SID}_secret_s3cr3t`;

function frame(): HTMLIFrameElement {
  const overlay = document.querySelector("[data-keeway-checkout]")!;
  return overlay.shadowRoot!.querySelector("iframe")!;
}

function post(data: unknown, origin = "https://pay.keeway.io", source?: Window | null) {
  window.dispatchEvent(new MessageEvent("message", { data, origin, source: source === undefined ? frame().contentWindow : source }));
}

beforeEach(() => {
  configure({ publishableKey: "pk_test_abc" });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: SID, status: "open", methods: [] }))));
});

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  vi.unstubAllGlobals();
});

describe("parseCheckoutMessage", () => {
  it("accepts known messages for this session only", () => {
    expect(parseCheckoutMessage({ keeway: 1, type: "result", sessionId: SID }, SID)?.type).toBe("result");
    expect(parseCheckoutMessage(JSON.stringify({ keeway: 1, type: "closed", sessionId: SID }), SID)?.type).toBe("closed");
    expect(parseCheckoutMessage({ keeway: 1, type: "result", sessionId: "cs_other_123456" }, SID)).toBeNull();
    expect(parseCheckoutMessage({ keeway: 1, type: "hack", sessionId: SID }, SID)).toBeNull();
    expect(parseCheckoutMessage("not json", SID)).toBeNull();
  });
});

describe("openCheckout", () => {
  it("takes a client secret, not an id", () => {
    expect(() => openCheckout(SID)).toThrow(expect.objectContaining({ code: "invalid_client_secret" }));
  });

  it("needs a publishable key", () => {
    configure({ publishableKey: "" });
    expect(() => openCheckout(SECRET)).toThrow(expect.objectContaining({ code: "missing_publishable_key" }));
    expect(document.querySelector("[data-keeway-checkout]")).toBeNull();
  });

  it("opens an iframe on pay.keeway.io and locks scroll", () => {
    openCheckout(SECRET);
    const src = new URL(frame().src);
    expect(src.origin).toBe("https://pay.keeway.io");
    expect(src.pathname).toBe(`/c/${SID}`);
    expect(src.searchParams.get("embed")).toBe("web");
    expect(src.searchParams.get("key")).toBe("pk_test_abc");
    expect(document.documentElement.style.overflow).toBe("hidden");
  });

  it("keeps the secret out of the part of the address that is sent", () => {
    openCheckout(SECRET);
    const [sent, hash] = frame().src.split("#");
    expect(hash).toBe("s3cr3t");
    expect(sent).not.toContain("s3cr3t");
  });

  it("is as tall as the page says, and ignores a height that makes no sense", () => {
    openCheckout(SECRET);
    const box = frame().parentElement!;
    post({ keeway: 1, type: "size", sessionId: SID, height: 512 });
    expect(box.style.getPropertyValue("--height")).toBe("512px");
    for (const height of [0, -5, "9px;color:red", undefined]) post({ keeway: 1, type: "size", sessionId: SID, height });
    expect(box.style.getPropertyValue("--height")).toBe("512px");
  });

  it("ignores messages from other origins or windows", () => {
    const onSent = vi.fn();
    openCheckout(SECRET, { onSent });
    post({ keeway: 1, type: "result", sessionId: SID, result: "exact" }, "https://evil.example");
    post({ keeway: 1, type: "result", sessionId: SID, result: "exact" }, "https://pay.keeway.io", window);
    expect(onSent).not.toHaveBeenCalled();
  });

  it("closes on Escape before the page has loaded", async () => {
    const onClose = vi.fn();
    openCheckout(SECRET, { onClose });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await Promise.resolve();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("has its own close button until the page has loaded", async () => {
    const onClose = vi.fn();
    const button = () => document.querySelector("[data-keeway-checkout]")!.shadowRoot!.querySelector<HTMLButtonElement>("button");
    openCheckout(SECRET, { onClose });
    expect(button()!.getAttribute("aria-label")).toBe("Close");
    button()!.click();
    await Promise.resolve();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-keeway-checkout]")).toBeNull();

    openCheckout(SECRET);
    post({ keeway: 1, type: "ready", sessionId: SID });
    expect(button()).toBeNull();
  });

  it("reports errors", () => {
    const onError = vi.fn();
    openCheckout(SECRET, { onError });
    post({ keeway: 1, type: "error", sessionId: SID, code: "rate_unavailable", message: "Try again" });
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "rate_unavailable", message: "Try again" });
  });

  it("says what the customer sent, once, before the pop up closes", async () => {
    const calls: string[] = [];
    openCheckout(SECRET, { onSent: (i) => calls.push(`sent ${i.amount}`), onClose: () => calls.push("close") });
    post({ keeway: 1, type: "result", sessionId: SID, result: "exact" });
    expect(document.querySelector("[data-keeway-checkout]")).not.toBeNull();
    post({ keeway: 1, type: "closed", sessionId: SID });
    await Promise.resolve();
    expect(calls).toEqual(["sent exact", "close"]);
  });

  it.each(["less", "more"] as const)("stays open after %s, so the customer can read it", (result) => {
    const onSent = vi.fn();
    const onFailed = vi.fn();
    openCheckout(SECRET, { onSent, onFailed });
    post({ keeway: 1, type: "result", sessionId: SID, result });
    expect(onSent).toHaveBeenCalledWith({ sessionId: SID, amount: result });
    expect(document.querySelector("[data-keeway-checkout]")).not.toBeNull();
    post({ keeway: 1, type: "closed", sessionId: SID });
    expect(document.querySelector("[data-keeway-checkout]")).toBeNull();
    expect(onSent).toHaveBeenCalledTimes(1);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it.each(["cancelled", "expired"])("fails when it is %s", (reason) => {
    const onFailed = vi.fn();
    openCheckout(SECRET, { onFailed });
    post({ keeway: 1, type: "result", sessionId: SID, result: reason });
    post({ keeway: 1, type: "closed", sessionId: SID });
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledWith({ sessionId: SID, reason });
  });

  it("closing without a result is not a failure", async () => {
    const onFailed = vi.fn();
    const onClose = vi.fn();
    openCheckout(SECRET, { onFailed, onClose });
    post({ keeway: 1, type: "closed", sessionId: SID });
    await Promise.resolve();
    expect(onFailed).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks the page to close on Escape once it has loaded", () => {
    const onClose = vi.fn();
    openCheckout(SECRET, { onClose });
    post({ keeway: 1, type: "ready", sessionId: SID });
    const ask = vi.spyOn(frame().contentWindow!, "postMessage").mockImplementation(() => {});
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(ask).toHaveBeenCalledWith({ keeway: 1, type: "close" }, "https://pay.keeway.io");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("passes the test result to the page, and only a known one", () => {
    openCheckout(SECRET, { testResult: "less" });
    expect(new URL(frame().src).searchParams.get("test_result")).toBe("less");
    openCheckout(SECRET, { testResult: "free" as never });
    expect(new URL(frame().src).searchParams.has("test_result")).toBe(false);
  });

  it("closes when the publishable key does not fit the checkout", async () => {
    const answer = { error: { code: "key_not_allowed", message: "This publishable key does not match the checkout" } };
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(answer), { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    const onError = vi.fn();
    openCheckout(SECRET, { onError });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "key_not_allowed" });
    expect(fetch.mock.calls[0]![0]).toBe(`https://api.keeway.io/v1/checkout/sessions/${SID}/public`);
    expect(fetch.mock.calls[0]![1].headers).toMatchObject({ Authorization: "Bearer pk_test_abc", "Keeway-Client-Secret": SECRET });
    expect(document.querySelector("[data-keeway-checkout]")).toBeNull();
  });

  it("stays open when the status can't be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const onError = vi.fn();
    openCheckout(SECRET, { onError });
    await new Promise((r) => setTimeout(r, 0));
    expect(onError).not.toHaveBeenCalled();
    expect(document.querySelector("[data-keeway-checkout]")).not.toBeNull();
  });

  it("refuses a secret key in the browser", () => {
    expect(() => configure({ publishableKey: "sk_live_abc" })).toThrow(/publishableKey/);
  });
});
