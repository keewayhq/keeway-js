# @keeway/js

Take payments with Keeway on any website. Your customer pays by bank transfer (naira) or USDC on Base. You get paid in your Keeway business account.

This package has three parts:

- **The button.** `<keeway-button>` draws the "Pay with Keeway" button. It works in plain HTML, React, Angular and Vue.
- **The checkout.** `openCheckout()` opens the Keeway checkout over your page.
- **Server helpers.** `@keeway/js/server` creates checkout sessions and checks webhooks.

No build step? Use the script tag from `widget.keeway.io` instead (see below).

## How it works

1. Your server creates a checkout session with your secret key.
2. Your page shows the button with that session id.
3. The customer pays in the Keeway checkout.
4. Keeway sends a signed webhook to your server. Give value only after you check it.

The browser never sees your secret key and never decides if a payment went through.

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
});

// send session.id to the page
```

Amounts are decimal strings in major units. Extra decimals are cut off, never rounded. Numbers are refused, so float errors can't creep in.

## 2. Show the button

### Plain HTML, Angular or Vue

```ts
import "@keeway/js/element"; // registers <keeway-button>
```

```html
<keeway-button session="cs_live_..." prefix="Pay with" theme="black" shape="rect"></keeway-button>
```

### React

```tsx
import "@keeway/js/element";

export function PayButton({ sessionId }: { sessionId: string }) {
  return (
    <keeway-button
      session={sessionId}
      theme="black"
      onkeeway-success={() => confirmOnServer(sessionId)}
    />
  );
}
```

For TypeScript, add the tag to JSX once:

```ts
import type { KeewayButtonElement } from "@keeway/js";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "keeway-button": React.DetailedHTMLProps<React.HTMLAttributes<KeewayButtonElement>, KeewayButtonElement> & Record<string, unknown>;
    }
  }
}
```

### Create the session on click

If you don't want to create a session on page load, let the button ask for it. It shows a loading state while your server answers.

```ts
import { button } from "@keeway/js";

button("#pay-with-keeway", {
  prefix: "Checkout with",
  theme: "outline",
  shape: "pill",
  createSession: () => fetch("/api/keeway/session", { method: "POST" }).then((r) => r.json()).then((r) => r.id),
  onSuccess: ({ sessionId }) => confirmOnServer(sessionId),
  onCancel: () => {},
  onExpired: () => {},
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
- The tagline under the button lists the methods switched on for the session, like "Naira or USDC".
- The button is disabled until it has a `session` or a `createSession` function.
- Use black on light pages, white on dark pages, and outline when black is too heavy.

### Events

| Event             | `detail`                         |
| ----------------- | -------------------------------- |
| `keeway-success`  | `{ sessionId, status: "paid" }`  |
| `keeway-cancel`   | `{ sessionId }`                  |
| `keeway-expired`  | `{ sessionId }`                  |
| `keeway-error`    | `{ code, message }`              |

`keeway-success` means the checkout page saw the payment. Always confirm on your server before you ship.

## Open the checkout yourself

```ts
import { openCheckout } from "@keeway/js";

openCheckout(sessionId, {
  onSuccess: ({ sessionId }) => {},
  onCancel: () => {},
});
```

Pass `mode: "redirect"` to send the customer to `pay.keeway.io` instead of a pop up.

## 3. Check the webhook

```ts
import { verifyWebhook } from "@keeway/js/server";

app.post("/webhooks/keeway", express.raw({ type: "application/json" }), async (req, res) => {
  const event = await verifyWebhook(
    req.body.toString("utf8"),
    req.header("Keeway-Signature"),
    [process.env.KEEWAY_WEBHOOK_SECRET!, process.env.KEEWAY_WEBHOOK_SECRET_OLD ?? ""],
  );
  if (event.type === "checkout.session.paid") {
    // mark the order paid
  }
  res.sendStatus(200);
});
```

Pass the raw body, exactly as received. While you roll a webhook secret, pass both the new and the old one, so nothing fails during the switch.

## Script tag

For sites with no build step:

```html
<script src="https://widget.keeway.io/v1/keeway.js" defer></script>

<keeway-button session="cs_live_..."></keeway-button>

<script>
  document.querySelector("keeway-button").addEventListener("keeway-success", (e) => {
    // confirm on your server
  });
</script>
```

It also sets `window.Keeway` with `button`, `openCheckout` and `configure`.

## Testing

Use a `sk_test_` key. Test sessions start with `cs_test_` and never move real money.

To point the SDK at another environment:

```ts
import { configure } from "@keeway/js";

configure({ checkoutUrl: "https://pay.staging.keeway.io", apiUrl: "https://api.staging.keeway.io" });
```

## Analytics

The button sends anonymous usage events (rendered, clicked, opened, paid, cancelled). They hold no personal data: no names, emails or amounts. Turn them off with `configure({ analytics: false })`.

---

Secured by [Keeway.io](https://keeway.io)
