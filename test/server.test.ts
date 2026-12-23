// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createKeeway, KeewayApiError, signWebhook, verifyWebhook, type KeewayEvent } from "../src/server";

function setup(status = 200, body: unknown = { ok: true }) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "x-request-id": "req_header" } }));
  const keeway = createKeeway({ secretKey: "sk_test_abc", apiUrl: "https://api.test/", fetch: fetch as unknown as typeof globalThis.fetch });
  const sent = () => {
    const [url, init] = fetch.mock.calls.at(-1)!;
    return {
      call: `${init.method} ${url.replace("https://api.test", "")}`,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    };
  };
  return { keeway, fetch, sent };
}

describe("createKeeway", () => {
  it("needs a secret key", () => {
    expect(() => createKeeway({ secretKey: "pk_test_abc" })).toThrow(/publishable/);
    expect(() => createKeeway({ secretKey: "" })).toThrow(/sk_live_/);
  });

  it("calls the right address for everything", async () => {
    const { keeway, sent } = setup();
    const k = { idempotencyKey: "key-1" };
    const bank = { type: "bank", country: "NG", bank: "GTBank", account_number: "0123454821" } as const;
    const calls: [() => Promise<unknown>, string][] = [
      [() => keeway.checkout.sessions.create({ amount: "10", currency: "NGN", reference: "A" }), "POST /v1/checkout/sessions"],
      [() => keeway.checkout.sessions.retrieve("cs_1"), "GET /v1/checkout/sessions/cs_1"],
      [() => keeway.checkout.sessions.expire("cs_1"), "POST /v1/checkout/sessions/cs_1/expire"],
      [() => keeway.checkout.refunds.create("cs_1"), "POST /v1/checkout/sessions/cs_1/refunds"],
      [() => keeway.checkout.refunds.list("cs_1"), "GET /v1/checkout/sessions/cs_1/refunds"],
      [() => keeway.payouts.create({ amount: "10", currency: "USD", destination: bank }, k), "POST /v1/payouts"],
      [() => keeway.payouts.retrieve("po_1"), "GET /v1/payouts/po_1"],
      [() => keeway.payouts.list({ status: "paid", limit: 5, after: "po_1" }), "GET /v1/payouts?status=paid&limit=5&after=po_1"],
      [() => keeway.topups.create({ amount: "10", currency: "NGN" }, k), "POST /v1/topups"],
      [() => keeway.topups.retrieve("tu_1"), "GET /v1/topups/tu_1"],
      [() => keeway.topups.list(), "GET /v1/topups"],
      [() => keeway.banks.list({ country: "NG" }), "GET /v1/banks?country=NG"],
      [() => keeway.balance.retrieve(), "GET /v1/balance"],
      [() => keeway.transactions.list({ from: "2027-01-01", to: "2027-01-31", kinds: ["checkout", "payout"] }), "GET /v1/transactions?from=2027-01-01&to=2027-01-31&kinds=checkout%2Cpayout"],
      [() => keeway.webhooks.create({ url: "https://a.test" }), "POST /v1/webhooks"],
      [() => keeway.webhooks.retrieve("we_1"), "GET /v1/webhooks/we_1"],
      [() => keeway.webhooks.list(), "GET /v1/webhooks"],
      [() => keeway.webhooks.update("we_1", { paused: true }), "PATCH /v1/webhooks/we_1"],
      [() => keeway.webhooks.delete("we_1"), "DELETE /v1/webhooks/we_1"],
      [() => keeway.test.checkout.finish("cs_1", { result: "underpaid", amount: "4" }), "POST /v1/test/checkout/sessions/cs_1/finish"],
      [() => keeway.test.payouts.finish("po_1", { result: "failed", reason: "bank_offline" }), "POST /v1/test/payouts/po_1/finish"],
      [() => keeway.test.topups.finish("tu_1", { result: "completed" }), "POST /v1/test/topups/tu_1/finish"],
    ];
    for (const [call, want] of calls) {
      await call();
      expect(sent().call).toBe(want);
      expect(sent().headers.Authorization).toBe("Bearer sk_test_abc");
    }
  });

  it("cuts amounts to two decimals and refuses numbers", async () => {
    const { keeway, sent } = setup();
    await keeway.checkout.refunds.create("cs_1", { amount: "50000.999", reason: "out_of_stock" });
    expect(sent().body).toEqual({ amount: "50000.99", reason: "out_of_stock" });
    await keeway.checkout.refunds.create("cs_1", { reason: "out_of_stock" });
    expect(sent().body).toEqual({ reason: "out_of_stock" });
    expect(() => keeway.topups.create({ amount: 10 as never, currency: "NGN" }, { idempotencyKey: "a" })).toThrow(/string/);
  });

  it("needs your own idempotency key to move money", async () => {
    const { keeway, fetch, sent } = setup();
    const params = { amount: "10", currency: "USD", destination: { type: "user", username: "chidi_eze" } } as const;
    expect(() => keeway.payouts.create(params, undefined as never)).toThrow(/idempotencyKey/);
    expect(() => keeway.topups.create({ amount: "10", currency: "NGN" }, {} as never)).toThrow(/idempotencyKey/);
    expect(fetch).not.toHaveBeenCalled();
    await keeway.payouts.create(params, { idempotencyKey: "payout-0117" });
    expect(sent().headers["Idempotency-Key"]).toBe("payout-0117");
  });

  it("turns an API error into KeewayApiError with its request id", async () => {
    const { keeway } = setup(403, { error: { code: "test_only", message: "This works only with a test key", request_id: "req_body" } });
    const e = await keeway.balance.retrieve().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(KeewayApiError);
    expect(e).toMatchObject({ status: 403, code: "test_only", requestId: "req_body" });
  });

  it("copes with an answer that is not JSON", async () => {
    const { keeway } = setup(502, "<html>Bad gateway</html>");
    await expect(keeway.balance.retrieve()).rejects.toMatchObject({ status: 502, code: "api_error", requestId: "req_header" });
  });
});

describe("KeewayEvent", () => {
  it("knows the data from the type", async () => {
    const raw = JSON.stringify({ id: "evt_1", type: "checkout.session.payment_failed", data: { reason: "late" } });
    const event: KeewayEvent = await verifyWebhook(raw, await signWebhook(raw, "whsec_a"), "whsec_a");
    expect(event.type === "checkout.session.payment_failed" && event.data.reason).toBe("late");
  });
});
