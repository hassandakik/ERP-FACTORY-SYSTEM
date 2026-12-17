# Phase 5 — Retail staff order inbox

Open **Retail → Inventory → Online orders**. Only active-company Owner/Admin
roles without a location restriction or POS view-only setting may see or decide
these company-wide reservations. Server checks canonical role and assigned
location, not client state. Session, CSRF and expected-company mutation guards
remain in place. There is no support for unauthenticated/staff-link decisions.

The inbox has bounded pages of 20, status and customer/phone/reference filters,
refresh, delivery/pickup details, exact reserved variant/location quantities,
staff WhatsApp acceptance/failure/unknown state, and recorded decision history.
The customer WhatsApp link opens a conversation only upon explicit staff action.
No customer contact is automatically sent by Phase 5. No cost, provider message
body, OTP, request hash, or credentials are exposed.

- Approve pending, unexpired orders: retain the hold until cancellation or future
  fulfillment. Inventory rows are locked before approval and the deadline is
  rechecked after waiting, preventing an expiry/stock-issue race.
- Reject pending or cancel approved orders: require a reason, release availability
  without changing physical stock or accounting. No sale or voucher is posted.
- Expired, rejected, cancelled and completed orders cannot be approved.
- Same-decision retries are idempotent; conflicting concurrent decisions fail.
  Each successful transition records actor, previous and new state, reason and
  time in a company-scoped ledger, including prior approval before cancellation.
- Expired status is derived from the deadline even if the scheduler is delayed.

New routes are restricted human staff workflows. The GET returns customer PII
and the POST makes an approval/release decision, requiring human confirmation.
Both are deliberately excluded from AI connector tools; do not enable tools
until independently reviewed authorization and PII handling exist. Review
the exact route manifest additions and regenerate pinned static connector evidence.

Run the staff route and UI regressions, all retail DB suites, and manifest/permission
tests. Use synthetic data on disposable PostgreSQL; no production test or deployment.
