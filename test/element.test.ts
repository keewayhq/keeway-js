import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { button } from "../src/button";
import { defineKeewayButton, type KeewayButtonElement } from "../src/element";

const SID = "cs_test_abc12345";

beforeAll(() => {
  defineKeewayButton();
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
    document.body.innerHTML = `<keeway-button prefix="Checkout with" session="${SID}"></keeway-button>`;
    const el = document.querySelector("keeway-button")!;
    const b = inner(el);
    expect(b.querySelector(".prefix")!.textContent).toBe("Checkout with");
    expect(b.querySelector(".brand svg")).not.toBeNull();
    expect(b.querySelector(".brand")!.textContent).toBe("Keeway");
    expect(b.getAttribute("aria-label")).toBe("Checkout with Keeway");
  });

  it("ignores free text prefixes", () => {
    document.body.innerHTML = `<keeway-button prefix="Free money with" session="${SID}"></keeway-button>`;
    expect(inner(document.querySelector("keeway-button")!).querySelector(".prefix")!.textContent).toBe("Pay with");
  });

  it("is disabled with no session and no createSession", () => {
    document.body.innerHTML = `<keeway-button></keeway-button>`;
    expect(inner(document.querySelector("keeway-button")!).getAttribute("aria-disabled")).toBe("true");
  });

  it("shows the tagline by default and hides it with tagline=false", () => {
    document.body.innerHTML = `<keeway-button session="${SID}"></keeway-button><keeway-button session="${SID}" tagline="false"></keeway-button>`;
    const [a, b] = Array.from(document.querySelectorAll("keeway-button"));
    expect(a!.shadowRoot!.querySelector(".tagline")!.textContent).toBe("Stablecoins");
    expect(b!.shadowRoot!.querySelector(".tagline")).toBeNull();
  });

  it("takes the page's text color for the tagline of the white button", () => {
    document.body.innerHTML = `<keeway-button session="${SID}" theme="white"></keeway-button><keeway-button session="${SID}"></keeway-button>`;
    const css = Array.from(document.querySelectorAll("keeway-button"), (el) => el.shadowRoot!.querySelector("style")!.textContent!.split(".tagline")[1]);
    expect(css[0]).toContain("color: inherit");
    expect(css[1]).toContain("color: #6B7178");
  });

  it("draws pill buttons with half-height radius", () => {
    document.body.innerHTML = `<keeway-button session="${SID}" shape="pill" height="40" theme="outline"></keeway-button>`;
    const css = document.querySelector("keeway-button")!.shadowRoot!.querySelector("style")!.textContent!;
    expect(css).toContain("border-radius: 20px");
    expect(css).toContain("height: 40px");
  });
});

describe("button()", () => {
  it("calls createSession on click, then opens checkout", async () => {
    document.body.innerHTML = `<div id="pay"></div>`;
    const createSession = vi.fn(async () => SID);
    const handle = button("#pay", { createSession, theme: "white", shape: "pill" });
    expect(inner(handle.element).getAttribute("aria-disabled")).toBe("false");

    inner(handle.element).click();
    await vi.waitFor(() => expect(document.querySelector("[data-keeway-checkout]")).not.toBeNull());
    expect(createSession).toHaveBeenCalledOnce();
    handle.destroy();
    expect(document.querySelector("keeway-button")).toBeNull();
  });

  it("reports an error when createSession fails", async () => {
    document.body.innerHTML = `<div id="pay"></div>`;
    const onError = vi.fn();
    const handle = button("#pay", { createSession: async () => { throw new Error("server down"); }, onError });
    inner(handle.element).click();
    await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "create_session_failed", message: "server down" });
  });
});
