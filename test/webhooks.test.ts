import { describe, expect, it } from "vitest";
import { signWebhook, verifyWebhook } from "../src/server/webhooks";

const body = JSON.stringify({ id: "evt_1", type: "checkout.session.paid", created_at: "2026-12-17T09:00:00Z", data: { id: "cs_test_12345678" } });
const now = 1_797_500_000;

describe("verifyWebhook", () => {
  it("accepts a valid signature", async () => {
    const header = await signWebhook(body, "whsec_a", now);
    const event = await verifyWebhook(body, header, "whsec_a", { now });
    expect(event.type).toBe("checkout.session.paid");
  });

  it("accepts the old or new secret while rolling", async () => {
    const header = await signWebhook(body, "whsec_old", now);
    await expect(verifyWebhook(body, header, ["whsec_new", "whsec_old"], { now })).resolves.toBeTruthy();
  });

  it("rejects a tampered body", async () => {
    const header = await signWebhook(body, "whsec_a", now);
    await expect(verifyWebhook(body.replace("paid", "expired"), header, "whsec_a", { now })).rejects.toThrow(/does not match/);
  });

  it("rejects an old timestamp", async () => {
    const header = await signWebhook(body, "whsec_a", now - 600);
    await expect(verifyWebhook(body, header, "whsec_a", { now })).rejects.toThrow(/tolerance/);
  });

  it("rejects a missing or malformed header", async () => {
    await expect(verifyWebhook(body, null, "whsec_a", { now })).rejects.toThrow(/missing/);
    await expect(verifyWebhook(body, "nonsense", "whsec_a", { now })).rejects.toThrow(/malformed/);
  });
});
