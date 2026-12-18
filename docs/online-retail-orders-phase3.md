# Phase 3 — Staff WhatsApp order notifications

Each successful reservation atomically inserts one notification snapshot containing
the store, full reservation reference, customer contact/details, fulfillment,
ordered variant details, total pieces and UTC hold deadline. It is never generated
for an unsuccessful reservation or repeated checkout request. It does not approve
an order, send to the customer, or post any accounting. The message contains no
cost or payment information. Customer-provided line breaks are flattened.

The scheduler checks the durable outbox every minute when explicitly enabled.
Use the existing main GREEN API instance (WhatsApp settings ID 1), with a specific
company-to-staff destination and expected instance ID. There is no global recipient
broadcast or alternative-instance fallback. Only explicitly allowlisted companies can
send. Configuration is private server environment, not public catalog data.
Example (synthetic values):

- RETAIL_ONLINE_ORDER_COMPANIES=801
- RETAIL_ONLINE_WHATSAPP_ENABLED=true
- RETAIL_ONLINE_WHATSAPP_DESTINATIONS={"801":{"instanceId":"1234567890","chatId":"96170000000@c.us"}}

Use an authorized staff number or restricted staff group. Production sending is
blocked until the verified-phone rollout, even with these settings. Do not enable
or test against real WhatsApp recipients in CI.

## Delivery ledger and operations

`retail_online_whatsapp_outbox` is company scoped with RLS, storing the snapshot,
pinned destination on first claim, attempts and outcome. A worker atomically
claims a queued row before any network request. Provider acceptance is recorded
only with a valid provider message ID; it does not prove human delivery.
Definitive rate-limit responses permit at most three attempts with a two-minute
delay; configuration changes cannot redirect previously claimed work. All other
explicit provider rejections are failed. Timeout, unknown response or interrupted
worker becomes uncertain and is never automatically replayed. Pending work for
expired, rejected or already decided orders is skipped; a message already in flight
cannot be recalled. Sending failures do not change inventory or reservation status.
Missing/disabled settings leave work queued until configured or the order expires.
No external provider errors, customer details or credential URLs are logged.

For review, inspect the company-scoped ledger using authorized database access.
For uncertain sends, check the exact staff chat and order reference before any
manual resend. Staff order inbox, delivery status UI and approvals are later work.
No new public endpoint or connector tool is added: this internal automatic
notification is not a callable connector operation.

## Verification

- `npx vitest run tests/retail-order-whatsapp.test.ts`
- On the disposable migrated retail_order_test database after
  `scripts/db/test-retail-orders.ts`, run
  `node --import tsx --test scripts/db/test-retail-order-whatsapp.ts`.
  The integration test uses a fake transport and never contacts GREEN API.
