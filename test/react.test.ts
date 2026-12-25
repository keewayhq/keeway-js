import { act, createElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { KeewayButtonElement } from "../src/element";
import { KeewayButton, type KeewayButtonProps } from "../src/react";

const SID = "cs_test_abc12345";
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

it("is ready to pay with createSession on a server-rendered page", async () => {
  const createSession = vi.fn(async () => SID);
  const el = await hydrate({ createSession });
  expect(inner(el).getAttribute("aria-disabled")).toBe("false");
  inner(el).click();
  expect(createSession).toHaveBeenCalledOnce();
});

it("calls the newest handler and does not redraw for it", async () => {
  const first = vi.fn();
  const second = vi.fn();
  const el = await hydrate({ session: SID, onSuccess: first });
  const drawn = inner(el);
  await update({ session: SID, onSuccess: second });
  expect(inner(el)).toBe(drawn);
  const detail = { sessionId: SID, status: "paid" };
  el.dispatchEvent(new CustomEvent("keeway-success", { detail }));
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledWith(detail);
});

it("follows changed props and cleans up", async () => {
  const el = await hydrate({ session: SID, theme: "white" });
  await update({ session: SID, disabled: true });
  expect(el.hasAttribute("theme")).toBe(false);
  expect(inner(el).getAttribute("aria-disabled")).toBe("true");
  await update({});
  expect(document.querySelectorAll("keeway-button")).toHaveLength(1);
});
