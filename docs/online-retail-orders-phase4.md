# Phase 4 — customer WhatsApp phone verification

The existing signed public catalog POST accepts a strict request-code action
with the customer's international phone and a random checkout request UUID.
A normal checkout now requires a six-digit WhatsApp code; unverified requests
cannot reserve inventory. The guest route is intentionally excluded from the
connector's authenticated operational tools. No public route or ERP permission
has been added, and no connector operation is enabled.

Codes are generated cryptographically and stored only as keyed SHA-256 HMACs,
bound to company, phone and request UUID. The key is a distinct private server
secret. Each code expires in five minutes; incorrect guesses are durably
counted (maximum five). A new request revokes a prior unused code for the same
phone. Issuance is serialized per company, limited to one per phone per minute,
three per phone per hour, ten per phone per day, thirty per company per ten
minutes and two hundred per company per day. Existing per-IP route limits
remain in place. Duplicate issuance UUIDs never send twice. The provider call
is outside the transaction and never automatically retried.

A verified code is consumed with the reservation transaction, so stock
conflicts do not consume it. A committed request can be replayed with the
same phone, request UUID, code and basket for up to 48 hours; the existing
request hash prevents a changed order. Challenges older than 49 hours are
purged by the reservation expiry scheduler. No code is returned in API
responses or stored in browser storage. UI holds the code only in memory.

Configure RETAIL_ONLINE_OTP_ENABLED=true, RETAIL_ONLINE_OTP_SECRET (a separate
random secret of at least 32 characters), and RETAIL_ONLINE_OTP_INSTANCE_ID
(the expected enabled main GREEN API instance). The sender uses only that
instance and the requested E.164 number; no fallback. Existing company
allowlist and ordering flag are still required. Production additionally needs
RETAIL_ONLINE_PRODUCTION_ENABLED=true, which is off by default. Staff
notifications retain their explicit company destination and enable flag.
This PR does not configure production or send any live messages. Before rollout,
verify the provider account and authorized recipient in a controlled pilot.

Verification: run checkout API/UI tests, the new disposable PostgreSQL phone
verification integration suite, and the actual Chromium catalog flow with an
injected fake WhatsApp sender. Never use a real customer number in testing.
