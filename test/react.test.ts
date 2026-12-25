import { act, createElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { KeewayButtonElement } from "../src/element";
import { KeewayButton, type KeewayButtonProps } from "../src/react";

const SECRET = "cs_test_abc12345_secret_s3cr3t";
let root: Root;

beforeAll(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

/** Server render, then hydrate, like Next.js does. */
async function hydrate(props: KeewayButtonProps) {
  document.body.innerHTML = `<div id="app">${renderToString(createElement(KeewayButton, props))}</div>`;
  await act(async () => {
    root = hydrateRoot(document.querySelector("#app")!, createElement(KeewayButton, props));
  });
  return document.querySelector("keeway-button")!;
}

const update = (props: KeewayButtonProps) => act(async () => root.render(createElement(KeewayButton, props)));
const inner = (el: KeewayButtonElement) => el.shadowRoot!.querySelector("button")!;

it("is ready to pay with fetchClientSecret on a server-rendered page", async () => {
  const fetchClientSecret = vi.fn(async () => SECRET);
  const el = await hydrate({ fetchClientSecret });
  expect(inner(el).getAttribute("aria-disabled")).toBe("false");
  inner(el).click();
  expect(fetchClientSecret).toHaveBeenCalledOnce();
});

it("calls the newest handler and does not redraw for it", async () => {
  const first = vi.fn();
  const second = vi.fn();
  const el = await hydrate({ clientSecret: SECRET, onSent: first });
  const drawn = inner(el);
  await update({ clientSecret: SECRET, onSent: second });
  expect(inner(el)).toBe(drawn);
  const detail = { sessionId: "cs_test_abc12345", amount: "exact" };
  el.dispatchEvent(new CustomEvent("keeway-sent", { detail }));
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledWith(detail);
});

it("follows changed props and cleans up", async () => {
  const el = await hydrate({ clientSecret: SECRET, theme: "white" });
  await update({ clientSecret: SECRET, disabled: true });
  expect(el.hasAttribute("theme")).toBe(false);
  expect(inner(el).getAttribute("aria-disabled")).toBe("true");
  await update({});
  expect(document.querySelectorAll("keeway-button")).toHaveLength(1);
});
