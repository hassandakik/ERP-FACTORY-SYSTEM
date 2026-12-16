# Online Retail order checkout (Phase 2)

The existing signed catalog link remains the entry point. GET /shared-stock/data returns its existing public product array and an X-Catalog-Ordering header. The guest cart appears only when that header is enabled. POST /shared-stock/data accepts JSON with the same signed company header, no ERP session, and invokes the existing tenant-scoped reservation transaction. The company is resolved from the signed token, never from request data. The request is limited to 100 whole pieces and 100 variants, one pending order per phone, and rate limited. Errors do not disclose customer records. The guest receives only the reservation reference, status and expiry.

The checkout is deliberately default-off and enabled only in development/test with RETAIL_ONLINE_ORDERING_ENABLED=true and RETAIL_ONLINE_ORDER_COMPANIES set to a comma-separated list of company IDs. Production remains blocked until Phase 4 provides verified phone ownership. The catalog continues to hide prices and exact inventory quantities as before; the cart shows the piece count and the store confirms prices. Price visibility and currency remain future settings.

A lost response preserves the exact request ID and payload in memory for retry. No customer details are persisted in browser storage. Live catalog refresh preserves unavailable order lines for explicit removal. Quantity sufficiency and price are validated by the reservation transaction; adding to the cart never reserves inventory. No payment or accounting post occurs.

The public guest route is not a connector operation. It intentionally accepts signed catalog tokens for guest order creation, while internal staff approvals and connector operations remain out of scope. The route-access manifest must include the new signed-token registration. Pinned connector audit evidence must be reconciled before release; no connector tool should be enabled for this route.

## Verification

Run the repository backend suite, the guest checkout tests, and:

- node --test tests/retail-catalog-cart.node.test.mjs
- node --import tsx --test scripts/db/test-retail-orders.ts (fully migrated disposable PostgreSQL, retail_order_test)
- npm run verify:route-access-coverage

Browser verification: use a signed test catalog for an enabled test company. At desktop and mobile widths, select two variants, change quantities, submit pickup or delivery details, test unavailable items, verify the reference and 24-hour hold, and retry an interrupted submission. Test disabled/expired links. Do not create production orders.

For repeatable real-browser verification on the seeded disposable database, run
`node --import tsx --test scripts/db/test-retail-catalog-browser.ts` immediately
after the reservation database test. Set PUPPETEER_EXECUTABLE_PATH to an installed
Chromium executable. This exercises the real guest route and inventory database
through the shipped static catalog at 1440px and 360px, including a deliberately
lost successful response, retry, expiry, delivery and disabled/invalid links.
