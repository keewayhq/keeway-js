# Checkout API contract

The SDKs code against this contract. keeway-api serves it (internal/checkout) and also serves the checkout page at pay.keeway.io/c/{id}. Change this file, the API and the SDKs together.

## Keys

- Secret keys: `sk_live_...` and `sk_test_...`. Server only. A business can hold two active keys at once, so a key can be rolled without downtime.
- Publishable keys: `pk_live_...` and `pk_test_...`. Safe in a website or app. Required to open a checkout in a website or app and to read its status. It does nothing else.
- Session ids: `cs_live_...` and `cs_test_...`. Safe in logs and addresses: they open nothing on their own.
- Client secrets: `{session id}_secret_{letters and numbers}`. They let one browser or app use one checkout. Only the create and retrieve answers hold them, never a webhook or a log.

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
  "expires_in_minutes": 30,
  "customer": { "name": "Ada Okafor", "email": "ada@customer.example" }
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
  "result": null,
  "livemode": true,
  "amount": "285000.00",
  "currency": "NGN",
  "reference": "IU-10482",
  "description": "Order IU-10482",
  "methods": ["bank_transfer", "stablecoin"],
  "client_secret": "cs_live_..._secret_...",
  "url": "https://pay.keeway.io/c/cs_live_...#...",
  "metadata": { "order_id": "IU-10482" },
  "created_at": "2026-12-17T09:00:00Z",
  "expires_at": "2026-12-17T09:30:00Z",
  "paid_at": null
}
```

`expires_at` is null for payment links and invoices with no end. After payment the session also has `payment_method`, and `coin` and `network` for stablecoins. `status` is `open`, `paid`, `expired`, `cancelled` or `refunded`.

`result` is how it ended for the customer: they sent money (`exact`, `less` or `more`), or it failed (`cancelled` or `expired`). It is null while the session is open. Only `exact` is a paid order. `less` and `more` make `status` `cancelled` and send all of the money back. A refund later changes `status`, never `result`.

`methods` comes from PostHog flags on the server. `keeway_balance` is only in the list when `checkout_method_keeway_balance` is on for the business. `card` is not offered yet.

Errors: `{ "error": { "code": "invalid_amount", "message": "...", "request_id": "..." } }`, and the same id in the `x-request-id` header.

## GET /v1/checkout/sessions/{id}

Secret key. Returns the session above. Merchants call this to confirm a payment.

## POST /v1/checkout/sessions/{id}/expire

Secret key. Ends an open session.

## Everything else a secret key can do

| Address                                       | Notes |
| --------------------------------------------- | ----- |
| `POST`, `GET /v1/checkout/sessions/{id}/refunds` | `{ reason? }`. Always the whole order, once, to the account or wallet that paid. `amount` is only taken when it is the order's amount |
| `POST`, `GET /v1/payouts`, `GET /v1/payouts/{id}` | `Idempotency-Key` required. Lists take `limit`, `after`, `status` |
| `POST`, `GET /v1/topups`, `GET /v1/topups/{id}` | `Idempotency-Key` required. NGN by bank, GHS by mobile money |
| `GET /v1/banks?country=NG`                    | |
| `GET /v1/balance`                             | |
| `GET /v1/transactions`                        | `from` and `to` together, `limit`, `cursor` |
| `POST`, `GET /v1/webhooks`, `GET`, `PATCH`, `DELETE /v1/webhooks/{id}` | `secret` is only in the create answer |
| `POST /v1/test/checkout/sessions/{id}/finish` | `{ result, method?, amount? }`. Test keys only, else `test_only` |
| `POST /v1/test/payouts/{id}/finish`           | `{ result, reason? }` |
| `POST /v1/test/topups/{id}/finish`            | `{ result }` |

The exact shapes are the types in `src/server/types.ts`. Each key does only what is turned on for it, else `key_not_allowed`.

## GET /v1/checkout/sessions/{id}/public

Headers: `Authorization: Bearer pk_...` and `Keeway-Client-Secret`, both required. The key, its mode and the website must fit, else `403 key_not_allowed`. A wrong client secret gets the same `404` as an unknown id. Any website may call it (CORS). The button calls it to build the tagline.

```json
{ "id": "cs_live_...", "status": "open", "methods": ["bank_transfer", "stablecoin"] }
```

Return nothing else: no amount, reference or merchant data.

## Checkout page: pay.keeway.io/c/{id}#{secret}

The part after `#` is what follows `_secret_` in the client secret. Browsers never send it with an address, so it is in no log on the way. The page sends the whole client secret in the `Keeway-Client-Secret` header. Receipts and invoices open with a `token` that works for documents only.

Query: `embed=web` (pop up), `embed=rn` (React Native WebView) or none (redirect), plus `origin`, `v`, `key` (the publishable key, required with `embed`) and, for test sessions, `test_result`.

When embedded, the page talks to the SDK with messages shaped like:

```json
{ "keeway": 1, "type": "result", "result": "exact", "sessionId": "cs_live_..." }
```

| `type`    | When                                      | Extra fields        |
| --------- | ----------------------------------------- | ------------------- |
| `ready`   | Page loaded                               |                     |
| `size`    | The page changed height. The web pop up and the sheet in the app follow it, up to the window | `height`, in px |
| `result`  | It ended: `exact`, `less`, `more`, `cancelled` or `expired`. Sent once | `result` |
| `closed`  | Close the pop up. On its own it says nothing about the money |                     |
| `error`   | Something failed                          | `code`, `message`   |

- Web: `window.parent.postMessage(msg, origin)`, using the `origin` query value. Only send to that origin.
- React Native: `window.ReactNativeWebView.postMessage(JSON.stringify(msg))`.
- The SDK can ask the page to close, on Escape, with `{ "keeway": 1, "type": "close" }` (web) or an Escape key press (React Native). The page asks the customer first if money may be on its way.
- `test_result` picks the answer at the last step of a test checkout: a `result`, or `error`.
- The page has no support chat. A shop's own support email shows when it has one.
- The page draws its own close button and the "Secured by Keeway.io" footer.

## Webhooks

`POST` to the merchant's URL with header:

```
Keeway-Signature: t=1797500000,v1=<hex hmac-sha256 of "t.body">
```

- During a secret roll, send one `v1` per active secret.
- Events: `checkout.session.paid`, `.payment_failed`, `.expired`, `.cancelled`, `.refunded`, `payout.processing`, `payout.paid`, `payout.failed`, `topup.completed`. What each one holds is in `src/server/webhooks.ts`.
- `Keeway-Version` holds the version of the event shape, like `2027-01-11`.

```json
{ "id": "evt_...", "object": "event", "type": "checkout.session.paid", "livemode": true, "created_at": "...", "data": { "id": "cs_live_...", "object": "checkout.session", "status": "paid", "result": "exact", "livemode": true, "amount": "285000.00", "currency": "NGN", "reference": "IU-10482", "method": "bank_transfer", "paid_at": "...", "metadata": { "order_id": "IU-10482" } } }
```

- Each delivery also carries `Keeway-Event-Id`. Retries back off from 1 minute to 12 hours, 16 attempts over about three days, each signed again with a fresh `t`. Answer 2xx within 10 seconds to stop them. Redirects count as failures.
- The same event can come twice, and events can come out of order. Keep the ids you have handled, and trust `data.status`, not the order.
- Secrets look like `whsec_...`. Rolling one keeps the old secret signing for 24 hours unless the business picks now, 3 days or 7 days.
- `payment_failed` carries `reason`, `amount_received`, `amount_expected` and `refund_status`. `refunded` carries `refund_amount`, `refund_currency` and `total_refunded`.

## Hosting

- `pay.keeway.io` points at keeway-api (it serves `/c/{id}` and `/c/assets/*`).
- `widget.keeway.io` is a Railway service built from this repo's `Dockerfile` (Caddy serving `dist/widget`). `/v1/keeway.js` is cached for 5 minutes.
