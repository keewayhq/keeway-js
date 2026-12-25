# @keeway/js

Take payments with Keeway on any website. Your customer pays in stablecoins: USDC or USDT on Base, BNB Smart Chain, Ethereum, Polygon or Arbitrum. You get paid in your Keeway business account.

This package has three parts:

- **The button.** `<keeway-button>` draws the "Pay with Keeway" button. It works in plain HTML, React, Angular and Vue.
- **The checkout.** `openCheckout()` opens the Keeway checkout over your page.
- **The server kit.** `@keeway/js/server` creates checkouts, refunds, pay outs and top ups, and checks webhooks.

No build step? Use the script tag from `widget.keeway.io` instead (see below).

## How it works

1. Your server creates a checkout session with your secret key.
2. Your page shows the button with your publishable key and the `client_secret` of that session.
3. The customer pays in the Keeway checkout.
4. Keeway sends a signed webhook to your server. Give value only after you check it.

The browser never sees your secret key and never decides if a payment went through.

| What | Looks like | Where it lives |
| ---- | ---------- | -------------- |
| Secret key | `sk_live_...` | Your server only |
| Publishable key | `pk_live_...` | Your website or app. Safe to show |
| Client secret | `cs_live_..._secret_...` | Your server makes it, the page of that one customer uses it. Don't log it or put it in an address |
| Session id | `cs_live_...` | Your records. It opens nothing on its own |

A payment must match the order to the cent. If the customer sends less or more, the order is cancelled and all of the money goes back by itself, to where it came from. To try again, create a new session.

## How a checkout ends

| Callback   | Gets                                     | What it means |
| ---------- | ---------------------------------------- | ------------- |
| `onSent`   | `{ sessionId, amount: "exact" }`         | The order is paid. Confirm on your server, then ship |
| `onSent`   | `{ sessionId, amount: "less" }`          | They sent less. The order is cancelled and all of it goes back |
| `onSent`   | `{ sessionId, amount: "more" }`          | They sent more. The order is cancelled and all of it goes back |
| `onFailed` | `{ sessionId, reason: "cancelled" }`     | The customer pressed Cancel |
| `onFailed` | `{ sessionId, reason: "expired" }`       | Time ran out |

**Only `exact` is a paid order.** Refunds come later, on your server and in the dashboard.

## Install

```sh
npm install @keeway/js
```

## 1. Create a session on your server

```ts
import { createKeeway } from "@keeway/js/server";

const keeway = createKeeway({ secretKey: process.env.KEEWAY_SECRET_KEY! });

const session = await keeway.checkout.sessions.create({
  amount: "285000.00", // a string, never a number
  currency: "NGN",
  reference: "IU-10482", // your order id
  customer: { email: "ada@customer.example" }, // optional, gets the receipt
});

// save session.id with the order
// send session.client_secret to the page
```

Amounts are decimal strings in major units. Extra decimals are cut off, never rounded. Numbers are refused, so float errors can't creep in.

## 2. Show the button

Set your publishable key once, when your page starts. It is required, and it is in your dashboard under Developers.

```ts
import { configure } from "@keeway/js"; // also in @keeway/js/react and @keeway/js/element

configure({ publishableKey: "pk_live_..." });
```

A checkout from another business, the wrong mode or a website that is not on your list gets the error `key_not_allowed`.

### Plain HTML, Angular or Vue

```ts
import "@keeway/js/element"; // registers <keeway-button>
```

```html
<keeway-button client-secret="cs_live_..._secret_..." prefix="Pay with" theme="black" shape="rect"></keeway-button>
```

### React

```tsx
import { KeewayButton } from "@keeway/js/react";

export function PayButton({ clientSecret }: { clientSecret: string }) {
  return <KeewayButton clientSecret={clientSecret} theme="black" onSent={({ sessionId, amount }) => amount === "exact" && confirmOnServer(sessionId)} />;
}
```

It takes the options and callbacks from this page, also `fetchClientSecret`, and works on server-rendered pages like Next.js. Don't write the `<keeway-button>` tag yourself on those pages: React skips functions and events on tags that came from the server, so the button can stay disabled and you can miss the events.

### Create the session on click

If you don't want to create a session on page load, let the button ask for it. It shows a loading state while your server answers.

```ts
import { button } from "@keeway/js";

button("#pay-with-keeway", {
  prefix: "Checkout with",
  theme: "outline",
  shape: "pill",
  fetchClientSecret: () => fetch("/api/keeway/session", { method: "POST" }).then((r) => r.json()).then((r) => r.clientSecret),
  onSent: ({ sessionId, amount }) => (amount === "exact" ? confirmOnServer(sessionId) : showNotPaid(amount)),
  onFailed: ({ reason }) => showNotPaid(reason),
  onError: (err) => console.error(err.code, err.message),
});
```

## Button options

The same names work in `@keeway/js`, `@keeway/react-native` and the script tag.

| Option    | Values                                     | Default      |
| --------- | ------------------------------------------ | ------------ |
| `prefix`  | `"Pay with"`, `"Checkout with"`, `"Buy with"` | `"Pay with"` |
| `theme`   | `"black"`, `"white"`, `"outline"`          | `"black"`    |
| `shape`   | `"rect"`, `"pill"`                         | `"rect"`     |
| `height`  | 40 to 55 (px)                              | 48           |
| `tagline` | `true`, `false`                            | `true`       |
| `disabled`| `true`, `false`                            | `false`      |
| `mode`    | `"popup"`, `"redirect"`                    | `"popup"`    |

- The button always ends with the Keeway icon and "Keeway". The prefix is a fixed list, not free text.
- The width fills its container, with a minimum of 160 px.
- The tagline under the button lists the methods switched on for the session, like "Stablecoins". Under the white button it takes the text color of your page.
- The button is disabled until it has a `clientSecret` or a `fetchClientSecret` function.
- Use black on light pages, white on dark pages, and outline when black is too heavy.

### Events

| Event                   | `detail`                        |
| ----------------------- | ------------------------------- |
| `keeway-sent`           | `{ sessionId, amount }`         |
| `keeway-failed`         | `{ sessionId, reason }`         |
| `keeway-close`          | none, the pop up is gone        |
| `keeway-error`          | `{ code, message }`             |

The pop up stays open after the payment, so the customer can read how it ended and save or email the receipt. `keeway-sent` comes at once, `keeway-close` when the customer closes it. To move to another page, wait for `keeway-close`. A customer who already sent the money can close the pop up before it arrives: then you get only `keeway-close`, and your webhook hears the result.

`keeway-sent` means the checkout page saw the payment. Always confirm on your server before you ship.

## Open the checkout yourself

```ts
import { openCheckout } from "@keeway/js";

openCheckout(clientSecret, {
  onSent: ({ amount }) => {}, // "exact", "less" or "more"
  onFailed: ({ reason }) => {}, // "cancelled" or "expired"
});
```

Pass `mode: "redirect"` to send the customer to `pay.keeway.io` instead of a pop up.

`getCheckoutStatus(clientSecret)` tells the page if a checkout is paid.

## 3. Check the webhook

```ts
import { verifyWebhook } from "@keeway/js/server";

app.post("/webhooks/keeway", express.raw({ type: "application/json" }), async (req, res) => {
  const event = await verifyWebhook(
    req.body.toString("utf8"),
    req.header("Keeway-Signature"),
    [process.env.KEEWAY_WEBHOOK_SECRET!, process.env.KEEWAY_WEBHOOK_SECRET_OLD ?? ""],
  );
  await saveOnce(event.id, event); // skip repeats
  if (event.type === "checkout.session.paid") {
    // mark event.data.reference paid
  }
  res.sendStatus(200);
});
```

Pass the raw body, exactly as received. While you roll a webhook secret, pass both the new and the old one, so nothing fails during the switch. TypeScript knows what `event.data` holds from `event.type`.

In a language without our kit, check it by hand. This is the same method that Stripe uses.

1. Split the `Keeway-Signature` header on `,`. Keep `t` and every `v1`. Ignore anything else.
2. Join `t`, a full stop and the raw body: `t.body`.
3. Make an HMAC-SHA256 of that text, in hex. The key is the whole secret, with `whsec_`.
4. Compare it with every `v1` in constant time. One match is enough: while you roll a secret there are two.
5. Refuse it if `t` is more than 5 minutes from your clock.

The [samples](https://github.com/keewayhq/example-integrations) do this in Go, Python, PHP, Ruby, Java, C# and Rust.

Answer 2xx within 10 seconds, then do the slow work. If you don't, we try again for 3 days, a little later each time. Each try has a fresh `t` and signature. The same event can come twice, and events can come out of order.

If you use a firewall, let in `208.77.246.240`, `208.77.246.241` and `208.77.246.242`. Webhooks come from these addresses. Others can use them too, so always check the signature.

| Event                             | When                                      |
| --------------------------------- | ----------------------------------------- |
| `checkout.session.paid`           | The order is paid                         |
| `checkout.session.payment_failed` | The customer sent less or more, or too late |
| `checkout.session.expired`        | Time ran out                              |
| `checkout.session.cancelled`      | The customer cancelled, or sent the wrong amount |
| `checkout.session.refunded`       | Your refund arrived                       |
| `payout.processing`               | A pay out has started                     |
| `payout.paid`                     | The money arrived                         |
| `payout.failed`                   | It failed and the money came back         |
| `topup.completed`                 | Money reached your balance                |

Only ship on `checkout.session.paid`.

## Refunds

Refunds are free. A refund is always the whole order, once. It goes to where the money came from: the bank account or the wallet that paid.

```ts
await keeway.checkout.refunds.create(session.id, {
  reason: "out_of_stock",
}, { idempotencyKey: "refund-IU-10482" });
```

## Pay outs

Turn on pay outs for the secret key in the dashboard, add your server's IP address and set the limits.

```ts
const payout = await keeway.payouts.create({
  amount: "120.00",
  currency: "USD",
  destination: { type: "bank", country: "NG", bank: "GTBank", account_number: "0123454821" },
  reference: "January stock",
}, { idempotencyKey: "payout-0117" });
```

- `destination.type` is `bank`, `mobile_money`, `wallet` or `user` (another Keeway user, free).
- `keeway.banks.list({ country: "NG" })` lists the banks.
- The answer is `processing`, or `needs_approval` when your rules ask for a person.
- Pay outs and top ups always need an `idempotencyKey`. Send the same key again after a dropped connection and the money moves once.

## Top ups

```ts
const topUp = await keeway.topups.create({
  amount: "150000.00",
  currency: "NGN",
}, { idempotencyKey: "topup-0042" });

// show topUp.rate and topUp.pay_to
```

## Reading

```ts
await keeway.balance.retrieve();
await keeway.transactions.list({ from: "2027-01-11", to: "2027-01-31", limit: 50 });
await keeway.payouts.list({ status: "failed" });
await keeway.webhooks.list();
```

Pay outs and top ups page with `after` (the last id you have). Transactions page with `cursor` (the `next_cursor` you got).

## Errors

```ts
import { KeewayApiError } from "@keeway/js/server";

try {
  await keeway.payouts.create(params, { idempotencyKey });
} catch (err) {
  if (err instanceof KeewayApiError) console.error(err.status, err.code, err.message, err.requestId);
}
```

## Script tag

For sites with no build step:

```html
<script src="https://widget.keeway.io/v1/keeway.js" data-publishable-key="pk_live_..." defer></script>

<keeway-button client-secret="cs_live_..._secret_..."></keeway-button>

<script>
  document.querySelector("keeway-button").addEventListener("keeway-sent", (e) => {
    if (e.detail.amount === "exact") {
      // confirm on your server
    }
  });
</script>
```

It also sets `window.Keeway` with `button`, `openCheckout`, `getCheckoutStatus` and `configure`.

## Testing

Use a `sk_test_` key. Test sessions start with `cs_test_`. Nothing in test mode touches a bank or a wallet.

A test checkout goes through the same steps as a real one. At the last step it asks how the payment should end. `testResult` picks the answer for you:

```ts
openCheckout(clientSecret, { testResult: "less", onSent: ({ amount }) => {} });
```

```html
<keeway-button client-secret="cs_test_..._secret_..." test-result="expired"></keeway-button>
```

`testResult` is `exact`, `less`, `more`, `cancelled`, `expired` or `error` (a checkout that can't load). A live checkout ignores it.

In your server tests, finish things from code. Your webhook gets the same events as in live mode.

```ts
await keeway.test.checkout.finish(session.id, { result: "exact" });
await keeway.test.payouts.finish(payout.id, { result: "failed", reason: "bank_offline" });
await keeway.test.topups.finish(topUp.id, { result: "completed" });
```

| What     | How it can end                                                                  |
| -------- | ------------------------------------------------------------------------------- |
| Checkout | `exact`, `less`, `more`, `cancelled`, `expired`                                 |
| Pay out  | `paid`, `failed` (`bank_offline`, `account_closed`, `declined`), `processing`, `needs_approval` |
| Top up   | `completed`, `expired`                                                          |

A live key gets the error `test_only`.

To point the SDK at another environment:

```ts
import { configure } from "@keeway/js";

configure({ checkoutUrl: "https://pay.staging.keeway.io", apiUrl: "https://api.staging.keeway.io" });
```

## Analytics

The button sends anonymous usage events (rendered, clicked, opened, and how it ended). They hold no personal data: no names, emails or amounts. Turn them off with `configure({ analytics: false })`.

---

Secured by [Keeway.io](https://keeway.io)
