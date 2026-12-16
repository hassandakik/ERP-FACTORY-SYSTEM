# HMD connector Phase 13 PostgreSQL matrix

`scripts/hmd-connector-phase13-matrix.mjs` is a development-only qualification runner for the canonical HMD connector bindings. It creates one uniquely named database on an explicitly confirmed loopback PostgreSQL 18 server, applies every registered ERP migration plus the connector-owned isolated security schema, runs the 17 PostgreSQL-backed connector suites serially, records every pass/fail/skip, and force-drops only that generated database in cleanup.

The runner refuses non-loopback hosts, any admin database other than `postgres`, a missing exact confirmation, PostgreSQL majors other than 18, and dirty ERP or connector checkouts. It never connects to production and does not claim that the whole ERP repository is green.

Run from a clean committed ERP checkout with the connector checkout as its sibling:

```sh
NODE_ENV=test \
PHASE13_TEST_ADMIN_URL=postgresql://postgres:synthetic-password@127.0.0.1:55432/postgres \
HMD_PHASE13_CONFIRMATION=CREATE_AND_DROP_DISPOSABLE_DATABASE \
npm run verify:hmd-connector:phase13 -- \
  --connector-root ../hmd-system-connector \
  --output ../hmd-artifacts/phase13-matrix-result.json
```

The result contains the exact commit and tree for both repositories, PostgreSQL server identity and migration count, a digest of the connector security schema, the command and bounded evidence claims for every applicable suite, and an explicit reason for every skip. Output from each suite is hashed; a failing suite additionally includes a short diagnostic tail. Any failure makes the command fail after the remaining scenarios have run.

## PostgreSQL target

Repository source is authoritative for this development qualification: `render.yaml` records the reviewed PostgreSQL 18 resource and declares `postgresMajorVersion: "18"`; the active main, security, release and certification workflows also use PostgreSQL 18. No production API or database inspection is required.

PostgreSQL 16 is deliberately not treated as an alternate acceptance target. The canonical Report Builder migration uses transaction-local `transaction_timeout`, which PostgreSQL 16 does not provide. The matrix records that case as non-applicable with an explicit skip reason instead of weakening its transaction or statement timeouts. This is a distinct compatibility limitation, not a passing test.

## Scope

The matrix runs the existing purchase, linked purchase/receipt, tracking, inventory, accounting, attendance, POS draft, complete bounded Retail stock-count read, exact minimized Retail sale/refund read, financial report, and durable automation database suites. Those suites contain the public connector registry entry-point checks and their own synthetic fixtures for current authorization, company/location boundaries, exact approvals, replay, concurrency, rollback, and business/financial read-back where applicable.

The run is not Phase 13 final certification. Frontend, browser, mobile, full backend, performance, security specialist, packaging/client-installation, production configuration, and post-merge certification remain separate gates.
