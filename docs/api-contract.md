# Checkout API contract

The SDKs code against this contract. keeway-api does not serve it yet. Build these endpoints and the checkout page to match, or change this file and the SDKs together.

## Keys

- Secret keys: `sk_live_...` and `sk_test_...`. Server only. A business can hold two active keys at once, so a key can be rolled without downtime.
- Session ids: `cs_live_...` and `cs_test_...`. Safe to show in the browser.

## POST /v1/checkout/sessions

Headers: `Authorization: Bearer sk_...`, `Idempotency-Key: <uuid>`, `Keeway-Sdk: js/<version>`.

```json
{
  "amount": "285000.00",
  "currency": "NGN",
  "reference": "IU-10482",
  "description": "Order IU-10482",
  "success_url": "https://merchant.example/thanks",
  "cancel_url": "https://merchant.example/cart",
  "metadata": { "order_id": "IU-10482" },
  "expires_in_minutes": 30
}
```

- `amount` is a decimal string in major units. The server stores minor units or decimals, never floats, and truncates past two decimals.
- `currency` is `NGN` or `USD`.
- Fees are worked out on the server. The request carries no fee.

Response `201`:

```json
{
  "id": "cs_live_...",
  "object": "checkout.session",
  "status": "open",
  "livemode": true,
  "amount": "285000.00",
  "currency": "NGN",
  "reference": "IU-10482",
  "description": "Order IU-10482",
  "methods": ["bank_transfer", "usdc_base"],
  "url": "https://pay.keeway.io/c/cs_live_...",
  "metadata": { "order_id": "IU-10482" },
  "created_at": "2026-12-17T09:00:00Z",
  "expires_at": "2026-12-17T09:30:00Z",
  "paid_at": null
}
```

`methods` comes from PostHog flags on the server. `keeway_balance` is only in the list when `checkout_method_keeway_balance` is on for the business. `card` is not offered yet.

Errors: `{ "error": { "code": "invalid_amount", "message": "..." } }` with an `x-request-id` header.

## GET /v1/checkout/sessions/{id}

Secret key. Returns the session above. Merchants call this to confirm a payment.

## POST /v1/checkout/sessions/{id}/expire

Secret key. Ends an open session.

## GET /v1/checkout/sessions/{id}/public

No key. CORS open. The button calls it to build the tagline.

```json
{ "id": "cs_live_...", "status": "open", "methods": ["bank_transfer", "usdc_base"] }
```

Return nothing else: no amount, reference or merchant data.

## Checkout page: pay.keeway.io/c/{id}

Query: `embed=web` (pop up), `embed=rn` (React Native WebView) or none (redirect), plus `origin` and `v`.

When embedded, the page talks to the SDK with messages shaped like:

```json
{ "keeway": 1, "type": "paid", "sessionId": "cs_live_..." }
```

| `type`    | When                                      | Extra fields        |
| --------- | ----------------------------------------- | ------------------- |
| `ready`   | Page loaded                               |                     |
| `paid`    | Payment confirmed                         |                     |
| `closed`  | Customer pressed close                    |                     |
| `expired` | Session timed out                         |                     |
| `error`   | Something failed                          | `code`, `message`   |

- Web: `window.parent.postMessage(msg, origin)`, using the `origin` query value. Only send to that origin.
- React Native: `window.ReactNativeWebView.postMessage(JSON.stringify(msg))`.
- The page draws its own close button and the "Secured by Keeway.io" footer.

## Webhooks

`POST` to the merchant's URL with header:

```
Keeway-Signature: t=1797500000,v1=<hex hmac-sha256 of "t.body">
```

- During a secret roll, send one `v1` per active secret.
- Events: `checkout.session.paid`, `checkout.session.expired`, `checkout.session.cancelled`, `checkout.session.refunded`.

```json
{ "id": "evt_...", "type": "checkout.session.paid", "created_at": "...", "data": { "id": "cs_live_...", "status": "paid", "amount": "285000.00", "currency": "NGN", "reference": "IU-10482" } }
```
