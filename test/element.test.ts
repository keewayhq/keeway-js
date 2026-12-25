import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { button } from "../src/button";
import { configure } from "../src/config";
import { defineKeewayButton, type KeewayButtonElement } from "../src/element";

const SECRET = "cs_test_abc12345_secret_s3cr3t";

beforeAll(() => {
  defineKeewayButton();
  configure({ publishableKey: "pk_test_abc" });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
});

afterEach(() => {
  document.body.innerHTML = "";
});

function inner(el: KeewayButtonElement) {
  return el.shadowRoot!.querySelector("button")!;
}

describe("<keeway-button>", () => {
  it("always ends with the icon and Keeway", () => {
    document.body.innerHTML = `<keeway-button prefix="Checkout with" client-secret="${SECRET}"></keeway-button>`;
    const el = document.querySelector("keeway-button")!;
    const b = inner(el);
    expect(b.querySelector(".prefix")!.textContent).toBe("Checkout with");
    expect(b.querySelector(".brand svg")).not.toBeNull();
    expect(b.querySelector(".brand")!.textContent).toBe("Keeway");
    expect(b.getAttribute("aria-label")).toBe("Checkout with Keeway");
  });

  it("ignores free text prefixes", () => {
    document.body.innerHTML = `<keeway-button prefix="Free money with" client-secret="${SECRET}"></keeway-button>`;
    expect(inner(document.querySelector("keeway-button")!).querySelector(".prefix")!.textContent).toBe("Pay with");
  });

  it("is disabled with no client secret and no fetchClientSecret", () => {
    document.body.innerHTML = `<keeway-button></keeway-button>`;
    expect(inner(document.querySelector("keeway-button")!).getAttribute("aria-disabled")).toBe("true");
  });

  it("shows the tagline by default and hides it with tagline=false", () => {
    document.body.innerHTML = `<keeway-button client-secret="${SECRET}"></keeway-button><keeway-button client-secret="${SECRET}" tagline="false"></keeway-button>`;
    const [a, b] = Array.from(document.querySelectorAll("keeway-button"));
    expect(a!.shadowRoot!.querySelector(".tagline")!.textContent).toBe("Stablecoins");
    expect(b!.shadowRoot!.querySelector(".tagline")).toBeNull();
  });

  it("takes the page's text color for the tagline of the white button", () => {
    document.body.innerHTML = `<keeway-button client-secret="${SECRET}" theme="white"></keeway-button><keeway-button client-secret="${SECRET}"></keeway-button>`;
    const css = Array.from(document.querySelectorAll("keeway-button"), (el) => el.shadowRoot!.querySelector("style")!.textContent!.split(".tagline")[1]);
    expect(css[0]).toContain("color: inherit");
    expect(css[1]).toContain("color: #6B7178");
  });

  it("draws pill buttons with half-height radius", () => {
    document.body.innerHTML = `<keeway-button client-secret="${SECRET}" shape="pill" height="40" theme="outline"></keeway-button>`;
    const css = document.querySelector("keeway-button")!.shadowRoot!.querySelector("style")!.textContent!;
    expect(css).toContain("border-radius: 20px");
    expect(css).toContain("height: 40px");
  });
});

describe("button()", () => {
  it("calls fetchClientSecret on click, then opens checkout", async () => {
    document.body.innerHTML = `<div id="pay"></div>`;
    const fetchClientSecret = vi.fn(async () => SECRET);
    const handle = button("#pay", { fetchClientSecret, theme: "white", shape: "pill" });
    expect(inner(handle.element).getAttribute("aria-disabled")).toBe("false");

    inner(handle.element).click();
    await vi.waitFor(() => expect(document.querySelector("[data-keeway-checkout]")).not.toBeNull());
    expect(fetchClientSecret).toHaveBeenCalledOnce();
    handle.destroy();
    expect(document.querySelector("keeway-button")).toBeNull();
  });

  it("reports an error when fetchClientSecret fails", async () => {
    document.body.innerHTML = `<div id="pay"></div>`;
    const onError = vi.fn();
    const handle = button("#pay", { fetchClientSecret: async () => { throw new Error("server down"); }, onError });
    inner(handle.element).click();
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "fetch_client_secret_failed", message: "server down" });
  });

  it("says so when it gets an id in place of the client secret", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    document.body.innerHTML = `<div id="pay"></div>`;
    const onError = vi.fn();
    const handle = button("#pay", { clientSecret: "cs_test_abc12345", onError });
    inner(handle.element).click();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "invalid_client_secret" });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("says so when there is no publishable key", async () => {
    configure({ publishableKey: "" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    document.body.innerHTML = `<div id="pay"></div>`;
    const onError = vi.fn();
    const handle = button("#pay", { clientSecret: SECRET, onError });
    inner(handle.element).click();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "missing_publishable_key" });
    expect(log).toHaveBeenCalledOnce();
  });
});
