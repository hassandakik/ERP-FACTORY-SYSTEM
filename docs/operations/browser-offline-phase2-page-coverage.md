# Phase 2 — browser offline page read coverage

This change is independent of activation (Phase 1). `OFFLINE_MODE_ENABLED` remains false.
No cloud write, PC sync, LAN failover or financial posting flag is changed.
The implementation extends the existing passphrase-encrypted prepared read cache with
per-representation snapshots of successful authorized business GETs.

## Coverage

- ERP: inventory, stock items, suppliers/customers, accounts, vouchers, daybook,
  net position/profit via stats, accounting and financial reports, container/OTW tracking,
  stock transfers, purchasing, payroll, sales reports, cost centers, transporter statements.
- Factory: production, raw stock, bale lookup, loading, dispatch, shipping, daybook,
  factory POS, net position and other business JSON reports when the Factory company's
  server-resolved scope matches the active prepared company.
- Retail/POS: authorized business reads including products, inventory, sales and drafts.
- Properties: authorized business JSON reads when the pinned company matches the active prepared company.
- Zambia and other ERP companies inherit the same ERP route coverage and isolation.

Each URL (including filters, pagination and date parameters), page path and request
header representation is independent. The server must mark a successful GET after
its access boundary has authorized the exact request. Stored rows are bound to
the existing verified user/company and unlocked encrypted grant, not cookies.
Expired grants or a different identity cannot open a row. Existing 24-hour encrypted
grant and cold-start rules are unchanged. Responses include original selected pagination
headers and snapshot timestamps. The offline banner shows the oldest snapshot time
served since the last verified session. A formerly cached request denied by live
401/403 invalidates the company's grant and cached data; explicit logout removes
all expanded page snapshots for that user. Missing server eligibility on a live
successful read drops that page's previous snapshot. Storage is bounded to 300 entries / 48 MiB of
encrypted page data per prepared actor; individual bodies are limited to 2 MiB.
The old fixed prepared datasets and existing writes are not modified.

## Intentionally excluded and later phases

Only already-fetched, eligible JSON results are available. Unvisited pages, unrequested
filters/record IDs, large reports, missing lazy-loaded application assets, and evicted
data are not guaranteed. Cross-company routes, different pinned companies, authentication,
roles/permissions, privileged settings, secret-bearing JSON, external services, binary
files/photos/exports and live actions are not cached by this extension. A live 401/403/404
is never replaced with a snapshot. Phase 3 will address proactive authorized preparation
and refresh, Phase 4 shell/cold-start and company switching. No new offline write routes.

This is a development slice, not production certification or evidence that every page
works offline. A route-by-route device acceptance audit, missing endpoint review and
secure cross-company design are required before claiming full coverage.
