# Releasing widget and pay changes

widget.keeway.io and pay.keeway.io sit behind the Cloudflare proxy. Any change
that touches either one ends with a cache purge. Do every step, in order.

## Widget (this repo, dist/widget/v1/keeway.js)

1. Push to main. Wait for CI to pass.
2. Wait for the keeway-widget Railway deploy to show SUCCESS.
3. Purge the widget in Cloudflare (keeway.io zone, Caching, Configuration,
   Custom Purge, URL): `https://widget.keeway.io/v1/keeway.js`.
4. Check it: `curl -sI https://widget.keeway.io/v1/keeway.js` shows
   `cf-cache-status: MISS` or `EXPIRED`, then the new file is served.
5. npm releases (@keeway/js) follow the tag steps in the README. The npm
   package does not need a purge.

## Pay page (keeway-api, internal/checkout/page)

1. Push keeway-api to main. Wait for CI and the keeway-api deploy.
2. Purge in Cloudflare (Custom Purge, URL):
   `https://pay.keeway.io/c/assets/pay.js`,
   `https://pay.keeway.io/c/assets/pay.css`,
   `https://pay.keeway.io/c/assets/icon.svg`.
   The page links assets with `?v=<hash>`, so new code is picked up even
   without this. The purge clears old copies anyway.
3. Open a test session link (`cs_test_...`) on pay.keeway.io and check it loads.

## Notes

- Browsers keep what Cloudflare tells them to. While the zone's Browser Cache
  TTL overrides origin headers, a purge does not reach a browser that already
  has the old widget. Set Browser Cache TTL to "Respect existing headers"
  (or a Cache Rule for widget.keeway.io) so our 5 minute header wins.
- Purge by URL works on every Cloudflare plan.
