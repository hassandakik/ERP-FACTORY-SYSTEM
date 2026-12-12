# Backend + Database Speed, Scalability and Runtime Stability Audit

Repo: `/home/user/ERP-FACTORY-SYSTEM` (HEAD 47b15f7f). Read-only audit. No database was started, the app was not run, and no typecheck/lint/build/test was run.

How the numbers were produced:
- **Static counts** come from scripts in `/tmp/claude-0/s/748928416110/scratchpad/beperf/` (TypeScript-AST scans `scan.cjs`, `txcheck.cjs`, `txindirect.cjs`, `txawaits.cjs`, `fanout.cjs`; SQL parser `schema.cjs`) or from the repo's own audits run unchanged (`p6d.json`, `heavy.json`, `exportbuf.json`).
- **Live figures** come from the Render API, read-only: service and database metrics and the service event list for 2026-12-06T00:00Z to 2026-12-09T10:00Z. No environment variables, logs or database contents were read.
- Nothing here is a measured query timing or `EXPLAIN`. Anything I could not confirm by opening the code or the metrics is marked **unverified**.

---

## (a) Metrics

### Code and schema (static)

| Area | Metric | Value | Source |
|---|---|---|---|
| Size | Non-test server `.ts` files scanned | 4,102 | `scan.cjs` |
| Size | Server bundle `dist/index.js` | 20 MB | coordinator measurement |
| Queries | Direct db/tx/storage/pool call sites | 11,781 | `scan.cjs` |
| Queries | Query call sites inside loops | 1,483 in 807 loops, 544 files (601 read, 288 raw-exec, 594 write; 545 inside a transaction) | `scan.cjs` |
| Queries | Loops outside migration/repair/admin/one-off files | 653 | `hotLoops.json` |
| Queries | Read-only loops on those paths | 309 (168 in routes, 117 in services, 6 in storage) | `hotLoops.json` |
| Queries | `.map(async …)` fan-out loops with queries | 23 | `scan.cjs` |
| Queries | `Promise.all([...])` literals issuing 4+ global-pool queries / 8+ | 27 / 8 (largest 22) | `fanout.cjs` |
| Queries | `db.select()` with no projection (whole row) | 2,134 of 4,795 selects (44.5%) | `scan.cjs` |
| Queries | Select chains carrying `.limit(` | 1,274 of 4,795 | `scan.cjs` |
| Queries | `ILIKE` uses / with leading `%` | 189 / 74 | grep |
| Queries | `LOWER(col) LIKE/=` | 85 | grep |
| Repo audit | Program-6D findings today | 7,768 in 4,291 files (3,202 possibly-unbounded-read, 2,151 broad-select, 1,490 sequential, 625 looped-db-op, 214 select-star, 86 high "possible N+1") | `audit-program6d-database-query-risks.mjs --json` |
| Repo audit | 6D classification entries / still matching a live finding | 992 / 76 (916 stale) | classification JSON vs report |
| Repo audit | 6D strict validation today | FAILS: 11 high findings unclassified | `validate-program6d-query-classifications.mjs --strict` |
| Repo audit | Heavy-list audit | 168 GET handlers returning arrays; 155 "medium" (no LIMIT), 4 "high"; `/api/factory/daybook` and `/api/factory/v5/stock-allocation` reported unprotected | `audit-heavy-list-endpoints.mjs` |
| Repo audit | Export-buffer audit | 129 in-memory buffer sites (49 `xlsx.writeBuffer`, 35 `Buffer.concat`, 23 `res.end(buffer)`, 22 PDF chunk arrays); reports "0 unprotected" | `audit-large-export-buffers.mjs` |
| Transactions | `.transaction(cb)` sites | 845 (callback length p50 33, p90 129, p99 207 lines; 141 over 100 lines; 13 over 200) | `txcheck.cjs` |
| Transactions | Awaited calls inside tx callbacks / that use `tx` | 4,181 / 4,000 | `txawaits.cjs` |
| Transactions | Direct global `db.`/`pool.` inside tx callbacks | 0 | `txcheck.cjs` |
| Transactions | `storage.*` calls inside tx callbacks | 16 (6 confirmed not passing `tx`, 2 confirmed passing it, 8 not opened) | `scan.cjs` + reading |
| Transactions | Indirect global-db helper calls inside tx | 24 (7 callees) | `txindirect.cjs` |
| Transactions | `FOR UPDATE` sites | 353 `.for("update")` + 343 raw SQL | grep |
| Transactions | Advisory-lock sites / `SKIP LOCKED` | 236 / 9 | grep |
| Transactions | Non-default isolation level | 31 (24 repeatable read, 7 serializable) | grep |
| Transactions | Automatic retry on 40001/40P01 | 1 route (`/api/accounts/all`) | grep |
| Transactions | `idle_in_transaction_session_timeout` / `lock_timeout` | 0 occurrences / 13 maintenance sites only | grep |
| Pool | Main pool, code defaults | max 10, min 2, connect timeout 8 s, idle 120 s, `statement_timeout` 30 s, slow-query threshold 1,000 ms | `server/lib/databaseConfig.ts`, `server/db.ts:76` |
| Pool | Session-store pool default | 3 | `server/startup/sessionMiddleware.ts` |
| Schema | Tables / indexes / FKs / triggers / functions | 551 / 802 (180 unique, 74 partial) / 756 / 307 / 254 | grep over `migrations/*.sql` |
| Schema | FKs with no index led by the FK column | 336 of 720 parsed (47%) | `schema.cjs` |
| Schema | Tables with `company_id` / without a `company_id`-leading index | 420 / 63 | `schema.cjs` |
| Schema | Tables with `deleted_at` / with a `deleted_at IS NULL` partial index | 24 / 6 | `schema.cjs` |
| Schema | GIN or trigram indexes | 0 | grep |
| Schema | Money columns | 645 `numeric`, 0 float/double | grep |
| Schema | `jsonb` columns | 123–130 | grep / `schema.cjs` |
| Schema | `NOT VALID` constraints / `VALIDATE CONSTRAINT` | 24 / 0 | grep |
| Schema | RLS-enabled tables / policies | 73 / 74 | grep |
| Schema | Triggers on `voucher_entries` / `vouchers` | 18 (12 `BEFORE` row on insert) / 17 | grep |
| Schema | Log/event/history/outbox tables | 76 | `schema.cjs` |
| Schema | Migrations | 57 files, 7.1 MB; baseline is 43,891 lines | `ls`, `wc` |
| Runtime | Memory-guard per-path concurrency rules | 10 (all `/export` paths share one slot; queue depth 8, wait 20 s, then `429`) | `server/runtimeMemoryGuard.mjs:122-137` |
| Runtime | Memory-guard thresholds, code defaults | soft 1,200 MB / hard 1,500 MB RSS | `server/runtimeMemoryGuard.mjs` |
| Runtime | Module-level `Map`/`Set` / written at runtime | 261 / 49 (4 never delete; 2 with no cap or TTL hint) | `scan.cjs` |
| Runtime | `cron.schedule` / `setInterval` sites | 24 / 29 | grep |
| Runtime | Sync fs calls (all / routes+services) | 103 / 26 | grep |
| Runtime | Outbound `fetch(` sites | 31 | grep |
| Cache | Microcached read paths | 62 exact + 8 patterns, TTL 10–300 s | `readMicrocacheReadLocationIds.ts` |
| Cache | Microcache bounds | 128 entries, 5 MB per body, 64 MB total | `readMicrocacheStore.ts:44-46` |
| Layering | Route files importing `server/db` directly | 1,343 (ratchet baseline 1,338, failing) | coordinator measurement |
| Writes | Write routes / touching money or stock tables | 1,348 / 326 | coordinator measurement |

### Live production (Render API, 2026-12-06T00:00Z to 2026-12-09T10:00Z)

| Metric | Value |
|---|---|
| Web service limits | 1 CPU, 2 GB memory, 1 instance |
| Database limits | 0.5 CPU, 1 GB memory |
| Web RSS, hourly samples | 304–330 MB just after boot; 430–530 MB typical in working hours; maximum 682 MB (34% of limit) |
| Web CPU, hourly values | 0.002–0.038 of 1 CPU |
| Database CPU, hourly values | 0.012–0.123 of 0.5 CPU |
| Database memory | about 800 MB until 2026-12-06T10:00Z, then 140–550 MB (series restarts at 11:00Z, so the database restarted in that hour — inferred) |
| Database active connections | 4 idle, 9–18 in working hours, peak 27 |
| Deploys ended | 85 in 78 hours: 77 succeeded, 8 failed with non-zero exit code 1 |
| Densest deploy burst | 16 successful deploys in 97 minutes (2026-12-08T18:16Z–19:53Z) |
| Distinct web instance ids seen in hourly samples | 33 |
| Runtime failures | 1 incident, 3 events on 2026-12-06T10:07:55–10:08:00Z: health check returned 503, then the process exited with code 1 twice |
| Hourly samples with instance count 0 | 3 (2026-12-06T21:00Z, 2026-12-07T09:00Z, 2026-12-07T12:00Z); database connections were 0 at two of them |

Reading of the live data: aggregate load is very light (peak 4% of one CPU on the web service, 25% of the database's half CPU). The system is not saturated. The risks below are per-request latency, growth with data volume, and restarts, not current throughput.

### Static query counts for hot endpoints (lower bounds from reading code; not measured)

| Endpoint | Database statements | Evidence |
|---|---|---|
| Any authenticated API call, before the handler | 5–8 round trips | BP-03 |
| Retail POS sale | 6 or more per sale line, plus 3 or more inside `adjustInventory` per line, plus 12 `BEFORE` row triggers per voucher line | `validateSaleRequest.ts:232`, `buildSaleItems.ts:79`, `deductSaleInventory.ts:62`, `server/inventoryHelper.ts:82-200` |
| Factory POS sale | 15 + 21 static query sites in the two write files; per-request count **unverified** | `pos-financial/sale-write-helpers.ts:134` and sibling |
| Factory stock entry | 4 or more per bale inside one transaction (200 bales: 800+) | `stockEntryRoutes.ts:110`, `:194` |
| Remove physical bales | about 10 per bale | `removePhysicalBalesTx.ts:55` |
| `GET /api/accounts/all` | 7 in parallel, microcached 30 s | `loadAccountListBalances.ts:46` |
| Voucher sidebar sources | 9 in parallel of 11 | `loadVoucherSidebarSources.ts:72` |
| Ledger report by month | 3 + 1 per statement line | `reportsLedgerRoutes.ts:115-140` |
| Sales-purchase full reconciliation | 22 in parallel | `server/routes/sp/buildFullReconciliation.ts:35` |

---

## (b) Findings

Severity index: **high** BP-01, 02, 03, 04, 05, 06, 20 · **medium** BP-07, 08, 09, 10, 11, 12, 13, 14, 15, 19, 21 · **low** BP-16, 17, 18, 22. No finding is rated critical: live load is light and memory headroom is large, so nothing here is failing at today's volume except the restart behaviour in BP-01/BP-20.

### BP-01 — Production restarts about once an hour, and the declared configuration is not what runs (high)
**Evidence.**
- Render events: 85 deploys ended in 78 hours; 77 succeeded, each replacing the single instance. 16 happened in 97 minutes on 2026-12-08. 8 failed with exit code 1 at start. `docs/RUNBOOK.md:11-56` states that auto-deploy fires on every commit to `main` regardless of CI.
- `render.yaml` declares `plan: starter`, `--max-old-space-size=320`, `MEMORY_SOFT_RSS_MB=384`, `MEMORY_HARD_RSS_MB=448`, `PG_POOL_MAX=8`, database `basic-256mb`. Live limits are 2 GB / 1 CPU and 1 GB / 0.5 CPU. Live RSS sat at 504 MB for four consecutive hours on one instance, which the 448 MB hard limit would not allow (4 samples then restart, `runtimeMemoryGuard.mjs`), so the blueprint's guard values are not the live ones (inferred; live env vars were not read). RSS right after boot is 304–330 MB, so the blueprint's 384 MB soft limit would be reached almost at idle.
- `server/runtimeObservability.mjs` alerts at a hard-coded RSS of 1,200 MB.
**Impact.** Every deploy drops all WebSocket clients, empties the microcache and the in-memory rate-limit counters, reruns the boot repairs (BP-17) and briefly doubles database connections (peak 27 against 4 idle). With the shutdown defects in BP-20, requests in flight can fail at each of those 77 restarts. Nobody can state the effective pool size or memory thresholds from the repo.
**Fix.** Gate auto-deploy on CI and batch deploys (a release branch or a deploy window during working hours). Make `render.yaml` match live, or delete it. Log the effective pool and guard settings at boot.
**Effort.** S. **Gain.** Restarts fall from about 24 a day to a handful; configuration becomes auditable. **Risk.** Slower delivery of hot fixes.

### BP-02 — Read endpoints with per-row queries (N+1) on unbounded result sets (high)
**Evidence (confirmed by reading).**
- `server/routes/reportsLedgerRoutes.ts:56-68` loads every pre-period entry as rows and sums in JS; `:115-140` runs one query per statement line inside `Promise.all(voucherEntriesData.map(async …))`. A 5,000-line month fires 5,000 queries at a pool of 10.
- `server/routes/containers/containerDocumentsRoutes.ts:163-263` (`GET /api/containers/export-all`): per container → supplier, purchase orders, offload, offload items; per order → line items; per line → `getStockItemById`. Three nested levels, sequential.
- `server/routes/registerCreditNoteReadRoutes.ts:59-100`: per entry ledger lookup, then up to 3 queries per note item.
- `server/routes/factory/stock/removePhysicalBalesTx.ts:55`: about 10 statements per bale.
- 309 read-only query loops exist outside migration/repair code (`beperf/hotLoops.json`); top 40 in Appendix A.
**Impact.** Latency grows linearly with rows. `Promise.all` fan-out queues hundreds of acquisitions behind a 10-connection pool, delaying the auth queries of every other user.
**Fix.** Replace per-row lookups with joins or one `inArray` fetch plus a Map; compute opening balances with `SUM()` in SQL.
**Effort.** M for the top 15, L for all 309. **Gain.** Query count per request drops from O(rows) to a constant (latency gain unverified). **Risk.** Low; diff results against current output.

### BP-03 — Fixed overhead of 5–8 database round trips per request before the handler runs (high)
**Evidence (confirmed by reading).** For an ordinary authenticated API call:
1. session `SELECT` (connect-pg-simple, separate pool of 3) — `server/startup/sessionMiddleware.ts`;
2. `user_company_roles` select, memoised per request only — `server/services/security/activeCompanyPermissionContext.ts:67-81`;
3. role permissions + user overrides, "nothing is cached across requests" — `server/services/security/userFeatureOverrideStore.ts:58-69`;
4. a `set_config` round trip (12 settings) whenever a pooled connection last served a different request, because the scope signature includes the request id — `server/db.ts` (`ensureDatabaseClientScope`);
5. session `touch` `UPDATE` on every response (`rolling: true`, no `disableTouch`).
`express.static` is registered after the session middleware (`server/index.ts`, `startup/staticServing.ts`), so asset requests carrying the cookie also pay 1 and 5.
**Impact.** A fixed latency floor on every call, a write (and WAL) per request for the session touch, and a 3-connection session pool that every request passes through twice.
**Fix.** Cache role/permission maps in-process for 15–30 s keyed by (user, company), invalidated through the existing NOTIFY channel; drop the request id from the connection scope signature (set it only in transactions that write audited tables); touch the session at most once a minute; mount static serving before the session middleware.
**Effort.** M. **Gain.** Roughly halves round trips for small reads (unverified). **Risk.** Medium: the permission staleness window must be agreed; audit triggers rely on the request settings.

### BP-04 — "Pagination" and "export streaming" are bridges that still load everything (high)
**Evidence (confirmed by reading).**
- `server/runtime/apiPagination.mjs:93-131` monkey-patches `res.json`: for 6 paths and 2 patterns it slices an array the handler already built. Database and heap cost are unchanged. Callers that send no pagination parameter receive the first 100 rows with only an `X-Default-Limit-Applied: true` header; no client code reads that header (grep over `client/src`: 0 hits).
- `server/runtime/exportBuffer.mjs:231-262` still calls the original ExcelJS `writeBuffer()` (whole workbook in memory) and only afterwards copies the buffer to a temp file; when the response is wrapped, as it is by `compression`, it returns the in-memory buffer directly (`:219-226`). It patches `Buffer.concat`, `Buffer.from`, `res.send` and the ExcelJS prototype process-wide (`:181-205`, `:284`).
- The repo's export audit marks all 129 buffer sites "protected" because that file is preloaded.
- All paths containing `/export` share one concurrency slot (`runtimeMemoryGuard.mjs:126`); the next user waits up to 20 s, then gets `429 ENDPOINT_BUSY`.
**Impact.** Memory spikes are queued and truncated, not removed. Silent truncation to 100 rows is a data-completeness risk for any caller not updated; one candidate is `client/src/components/StockNameUpdateImport.tsx:56` (query key `/api/stock-items`); user impact **unverified**.
**Fix.** Push LIMIT/OFFSET or keyset pagination into SQL for each bridged path, then delete the bridge; stream exports with ExcelJS `WorkbookWriter` over a row cursor; make truncation explicit in the response body.
**Effort.** L. **Gain.** Removes the largest heap allocations and the export queue. **Risk.** Medium; many client callers.

### BP-05 — Unbounded list endpoints (high)
**Evidence.** Repo audit: 155 GET handlers return an array from a select with no LIMIT (`beperf/heavy.json`). 6D audit: 3,202 "possibly-unbounded-read" sites. 1,274 of 4,795 select chains carry `.limit(`. Confirmed by reading: `/api/bale-transfers`, `/api/factory/customers`. The audit's `/api/chatbot/all-history` entry is a false positive (the handler passes a limit of 200).
**Impact.** Payload and heap grow with data age; this is why the pagination bridge exists.
**Fix.** A shared `paginate()` helper with a hard server maximum; default date windows on transactional lists.
**Effort.** L. **Gain.** Bounded memory and latency. **Risk.** Client contracts.

### BP-06 — Index gaps against the query shapes in use (high)
**Evidence (schema parsed from `migrations/`).**
- 336 of 720 foreign keys have no index led by the FK column, including `container_offloads(container_id)`, `container_offload_items(offload_id, stock_item_id)`, `credit_note_items(voucher_id)`, `container_charges(container_id)`, `customer_order_bale_removals(order_id)`. The N+1 loops in BP-02 query these columns.
- `vouchers` has 6 indexes: primary key, `voucher_number` unique, `(company_id)`, `(company_id, voucher_date)`, and two partial uniques. Code filters on `voucherType` at 122 sites, on `COALESCE(effective_date, voucher_date)` at 209 sites (no index can serve it), on `deleted_at IS NULL` at 574 sites, and on `voucher_number LIKE` at 90 sites.
- `audit_log` has single-column indexes only; no `(company_id, created_at)`.
- 63 of 420 tenant tables have no `company_id`-leading index, while 73 tables enforce RLS on company.
- 0 trigram/GIN indexes against 74 leading-wildcard `ILIKE` sites; the shared search helper adds `regexp_replace(lower(col))` per row (`server/lib/searchNormalization.ts:12-24`).
- 6 of 24 soft-delete tables have a `deleted_at IS NULL` partial index.
**Impact.** Sequential scans on child tables that grow forever; slow cascaded deletes; search cost linear in company rows. Size of the effect is **unverified** (no `EXPLAIN` possible here).
**Fix.** Add the missing FK indexes with `CREATE INDEX CONCURRENTLY`; `(company_id, created_at)` on log tables; `pg_trgm` GIN indexes on searched name/code/reference columns; an expression index or generated column for the effective-date predicate; `(company_id, voucher_type, voucher_date) WHERE deleted_at IS NULL` on `vouchers`.
**Effort.** M. **Gain.** Large on joins, deletes and search once tables grow. **Risk.** Write overhead per index; rank with `pg_stat_statements` first.

### BP-07 — Heavy trigger chain on every voucher line (medium)
**Evidence.** 18 triggers on `voucher_entries` and 17 on `vouchers`. 12 are `BEFORE … FOR EACH ROW` on insert (closed-period guard, target guard, two dispatch guards, intercompany guard, four Properties guards, statement-handover guard, currency normalise, company sync), plus deferred balance and cost-centre triggers. `erp_voucher_entries_closed_period_guard` runs `erp_assert_voucher_open(voucher_id)` per row (`migrations/0001_baseline_schema.sql:2083-2112`).
**Impact.** A 20-line journal executes about 240 PL/pgSQL calls, most doing their own lookups. Bulk postings (payroll, imports, intercompany) pay this per line. Timing **unverified**.
**Fix.** Add `WHEN` clauses so feature-specific guards fire only for affected companies or voucher types; convert per-row parent checks to statement-level triggers with transition tables.
**Effort.** M. **Gain.** Lower write latency and lock hold time. **Risk.** High care needed: these are integrity controls.

### BP-08 — Nested pool acquisition inside transactions (medium)
**Evidence.** Direct `db.` inside transaction callbacks: 0. But `storage.*` (global pool) is called while a transaction holds a connection: `server/routes/containers/accounting/costingVoucherResync.ts:158`, `sync-voucher.ts:122`, `offload/recalc.ts:161,166`, `vouchers/transfer/with-entries-parts.ts:111`, and `server/routes/postPosImportSale.ts:104` (inside a per-item loop). 24 more indirect cases through 7 helpers, for example `getCurrentExchangeRate` ×4.
**Impact.** Each such request needs two connections at once. Ten concurrent requests on these paths exhaust a 10-connection pool and all wait for the 8 s connect timeout. These reads also see pre-transaction state.
**Fix.** Pass `tx` to the storage call (the storage layer accepts it elsewhere) and add a lint rule mirroring the existing direct-`db` discipline.
**Effort.** S. **Gain.** Removes a pool-deadlock class. **Risk.** Low.

### BP-09 — No lock or idle-transaction timeouts; almost no retry on serialization failure (medium)
**Evidence.** About 700 `FOR UPDATE` sites and 236 advisory-lock sites; the pool sets only `statement_timeout=30s` (`server/db.ts:76`). `lock_timeout` appears only in 13 maintenance paths. `idle_in_transaction_session_timeout`: 0 occurrences. 31 transactions use repeatable read or serializable; only `/api/accounts/all` retries.
**Impact.** A blocked writer waits up to 30 s holding a pool connection. A request that stalls mid-transaction holds row locks indefinitely. Users see errors for conflicts a retry would resolve.
**Fix.** Set `lock_timeout` (about 5 s) and `idle_in_transaction_session_timeout` (about 60 s) in the pool `options`; one `withRetry` wrapper for 40001/40P01 around idempotent posting transactions.
**Effort.** S. **Gain.** Faster failure and recovery under contention. **Risk.** Low; maintenance jobs already set their own values.

### BP-10 — Read microcache invalidation only follows authenticated HTTP writes in the writer's company (medium)
**Evidence.** The key includes user, company, factory company, role, location and POS station (`buildReadMicrocacheKey.ts:226-241`), so there is no cross-tenant leak. Invalidation runs only after an authenticated HTTP write with a 2xx status (`readMicrocacheGates.ts:16-35`; `!req.session?.userId` returns early). Not covered: scheduler postings, webhook writes, boot repairs, edge-sync applies, intercompany writes into another company. TTLs reach 300 s. A cache miss serialises the body twice (`readMicrocacheStore.ts:206`, then `originalJson(body)` at `:267`). Per-user keys with a 128-entry cap give little sharing between users.
**Impact.** Lists can be stale for up to the TTL after non-HTTP or cross-company writes. Whether a 300-s path carries live balances is **unverified** (`/api/bank-accounts` is a candidate: the client reads `account.balance`, and the path is filed under a "reference" topic that accounting writes do not invalidate).
**Fix.** Publish invalidation from the posting services after commit instead of from HTTP middleware; include target company ids for intercompany writes; reuse the serialised string for the response.
**Effort.** M. **Gain.** Correct freshness, less CPU per miss. **Risk.** Low.

### BP-11 — Single-instance assumptions block horizontal scaling (medium)
**Evidence.** WebSocket fan-out iterates `wss.clients` in-process (`server/wsServer.ts:224-247`) with no cross-instance relay. Rate limiting uses the express-rate-limit in-memory store (`server/middleware/apiRateLimit.ts`). Endpoint concurrency slots, export job state and screen-feed state are per process. The scheduler overlap guard is per process (`schedulerTickGuard.ts`), with database claims for the posting jobs. Sessions are in Postgres. Live: instance count is 1.
**Impact.** A second instance would miss realtime invalidations for half the users. During each deploy two instances overlap, so every scheduled job without a database claim can run twice (**unverified** per job).
**Fix.** Relay broadcasts through NOTIFY (the microcache already does this); move schedulers to a dedicated worker service; database claims for every job.
**Effort.** M. **Gain.** Enables a second instance. **Risk.** Medium.

### BP-12 — WebSocket server has no payload cap, backpressure or dead-peer cleanup (medium)
**Evidence.** `new WebSocketServer({ server, path: "/ws" })` (`server/wsServer.ts:119`): default `maxPayload` is 100 MiB. The session is resolved after the connection is accepted, and a socket with no session stays open. `client.send(data)` with no `bufferedAmount` check. Ping every 30 s with no pong tracking or `terminate()`.
**Impact.** One client can make the server buffer 100 MB per message. Slow consumers accumulate send buffers. Half-open sockets linger.
**Fix.** `maxPayload` of about 1 MB for JSON, reject unauthenticated upgrades, heartbeat with terminate, drop sends above a buffered threshold.
**Effort.** S. **Gain.** Removes a memory-exhaustion path. **Risk.** Low.

### BP-13 — Recalculation on read (medium, partly unverified)
**Evidence.** The ledger report sums all historical entries in JS per request (BP-02). The memory guard caps `/api/stats/net-profit` at 1 concurrent request and `/api/factory/net-position`, `/api/factory/raw-stock`, `/api/factory/bale-ledger`, `/api/ledger-accounts` at 2, with comments naming them heavy (`runtimeMemoryGuard.mjs:122-137`). `/api/accounts/all` runs 7 aggregate queries per uncached call. Query counts for the capped dashboards were not traced.
**Impact.** Dashboard cost grows with ledger history; concurrency is capped instead of cost.
**Fix.** Maintain per-account period balances (monthly snapshot updated in the posting transaction) and compute "balance as of" as snapshot + delta.
**Effort.** L. **Gain.** Dashboard reads become O(accounts). **Risk.** Medium: must reconcile with the ledger.

### BP-14 — Observability cannot name the slow query (medium)
**Evidence.** The slow-query log records duration and threshold only: no SQL text, fingerprint or route (`server/lib/databaseTelemetry.ts:45-54`). Timing covers `pool.query` only; statements inside transactions go through `pool.connect()` and are neither timed nor counted (`server/db.ts`), so per-request query counts miss every write path. No tracing or error-reporting library is in `package.json`. `docs/engineering/architecture-optimization-program.md` states: "Not measured: test coverage deltas, API latency, live query counts and plans, runtime memory, startup time and CI duration."
What exists: event-loop delay histogram (p95/p99) and utilisation (`server/runtimeObservability.mjs`), per-route p95 with budgets (`server/lib/performanceDashboard.ts`), slow-request and pool-pressure logs.
**Impact.** The next slow endpoint is found by guesswork; the hard-coded path list in the memory guard is the visible result.
**Fix.** Log a normalised statement fingerprint and route template with each slow query; time transaction clients too; enable `pg_stat_statements` and `auto_explain`; export the existing per-route numbers to a store that survives a restart (they are lost about once an hour today).
**Effort.** S–M. **Gain.** Makes every other fix measurable. **Risk.** Low (keep parameters out of logs).

### BP-15 — The repo's performance audits scan source patterns, and their allowlist is stale (medium)
**Evidence.** All runnable audits are regex scans; none executes a query. 6D classifications: 992 entries, 916 match no current finding id; 891 were recorded on one day (2026-07-19); 5 boilerplate rationales cover 891 entries (106 unique rationales in total). The strict validator fails today on 11 unclassified high findings. The export audit cannot fail while the bridge file exists. The heavy-list audit hard-codes 7 paths. `scripts/audit-database-performance.mjs` needs a database and reads `pg_stat` aggregates only.
**Impact.** Green or grandfathered audits give false assurance; the confirmed N+1s in BP-02 are not flagged as defects.
**Fix.** A per-route query-count budget test against a seeded database; prune stale ids; make the export audit look for streaming APIs instead of the bridge.
**Effort.** M. **Gain.** Regressions caught by measurement. **Risk.** Low.

### BP-16 — Growth tables without retention (low)
**Evidence.** 76 log/event/history/outbox tables. Deletes exist for `user_presence` and `user_activity_log` (`server/services/presenceMaintenance.ts:30-49`), remote-support rows of `audit_log` (`remoteSupportAuditRetention.ts:45-55`) and old soft-deletes. No delete found for general `audit_log`, `login_history` or `factory_row_history`. Every voucher write adds audit rows through statement triggers.
**Impact.** Storage and index growth on a 1 GB-memory database; current table sizes **unverified**.
**Fix.** Time-partition the largest logs and archive by month, with a documented retention period.
**Effort.** M. **Risk.** Audit and legal retention must be agreed first.

### BP-17 — Boot runs repairs before listening, 24 times a day (low)
**Evidence.** `server/index.ts` runs `warmupDb → runBootDataOperations → runBootHistoricalReconciliation → listen`. `server/runBootHistoricalReconciliation.ts:14-16` hard-codes a Render service id and database name. `npm start` runs `migrate.mjs deploy` first. With BP-01 this path ran 77 times in 78 hours; 8 further starts exited with code 1 (cause **unverified**, logs not read).
**Impact.** Deploy time grows with company count; repair work is repeated on every deploy (duration **unverified**).
**Fix.** Move idempotent repairs to a release command or a post-listen job; remove environment-specific ids from code.
**Effort.** S. **Risk.** Low.

### BP-18 — Whole-row selects on wide tables (low)
**Evidence.** 2,134 `select()` without projection; widest tables are `factory_containers` (85 columns), `containers` (51), `factory_workers` (50), `factory_bales` (32), `vouchers` (29).
**Impact.** Larger payloads and heap per row on list endpoints.
**Fix.** Projections on list endpoints first.
**Effort.** M. **Risk.** Low.

### BP-19 — Single requests fan out to as many parallel queries as the pool holds (medium)
**Evidence (`fanout.cjs`, confirmed by reading the top sites).** 27 `Promise.all([...])` literals issue 4 or more global-pool queries; 8 issue 8 or more against a default pool of 10: `server/routes/sp/buildFullReconciliation.ts:35` (22), `server/chat/erpContextStep.ts:24` (10), `server/routes/accounts/loadVoucherSidebarSources.ts:72` (9), `server/routes/admin/companySettingsRoutes.ts:35` (9), `server/routes/admin/deleted-items/loadDeletedItems.ts:110` (9), `server/services/retail/retailAudit.ts:29` (9), `server/helpers/groupIntercompany.ts:91` (8), `server/routes/import/intercompany-receiving-helpers.ts:55` (8).
**Impact.** One request takes the whole pool; each connection also pays the `set_config` scope round trip (BP-03). Two such requests at once queue everyone else.
**Fix.** Combine into fewer statements (CTEs or `UNION ALL`), or cap in-request concurrency at 3–4.
**Effort.** S–M. **Gain.** Removes pool spikes. **Risk.** Low.

### BP-20 — Shutdown and crash handling can drop requests in flight (high, because it runs about 24 times a day)
**Evidence (confirmed by reading).**
- Two independent SIGTERM handlers. `server/startup/listenWithRetry.ts:56-76` ends the database pool and calls `process.exit(0)`, while `server/runtimeLifecycleGuard.mjs:60-120` is still draining requests. A request that needs another query after the pool has ended fails (static reading; not observed).
- The lifecycle guard never calls `process.exit`; its 25 s timer only sets `process.exitCode`. On the memory-hard-limit path there is no signal, readiness is not flipped (`server/runtimeHealthGuard.mjs:22-27` reacts to SIGTERM/SIGINT only) and no code closes WebSocket clients, so exit depends on `server.close()` finishing.
- `server/startup/registerProcessErrorHandlers.ts:6-14`: any unhandled rejection or uncaught exception calls `process.exit(1)` in production with no drain.
- Live: on 2026-12-06T10:07:55Z the health check returned 503 and the process exited with code 1 twice within 5 seconds, in the same hour that the database restarted. The causal link is inferred from timing, not from logs.
**Impact.** Each of the 77 deploys, and any stray rejection, can fail the requests in flight. A database restart takes the app down with it.
**Fix.** One shutdown path: flip readiness, stop accepting, close WebSocket clients, wait for in-flight requests with a hard deadline, then end the pool and exit. Route unhandled rejections through the same path. Let the pool reconnect after a database restart instead of exiting.
**Effort.** S. **Gain.** Deploys and database restarts stop producing user-visible errors. **Risk.** Low.

### BP-21 — Inventory row locks are taken in caller order, with no retry (medium, frequency unverified)
**Evidence.** `adjustInventory` (`server/inventoryHelper.ts:82-200`) takes `SELECT … FOR UPDATE` on one `(location_id, stock_item_id)` row per call and runs 3 or more statements. 30 of 31 call sites have no sort within 40 lines above the call (heuristic; `removePhysicalBalesTx.ts` does order its locks). Deadlock errors are returned to the user (BP-09).
**Impact.** Two sales or transfers touching the same two items in opposite order can deadlock; one is aborted after `deadlock_timeout`. Not observed; no production error data was read.
**Fix.** Sort lines by `(location_id, stock_item_id)` before the loop, or lock all rows in one ordered `SELECT … FOR UPDATE`; add the retry wrapper from BP-09.
**Effort.** S. **Gain.** Removes a deadlock class and cuts statements per line. **Risk.** Low.

### BP-22 — Some outbound calls have no timeout (low)
**Evidence.** AI clients are built with no `timeout` or `maxRetries` (`server/chat/aiProviders.ts:23-37`), so SDK defaults apply. Two loopback self-HTTP calls have no abort signal: `server/routes/factory/raw-stock/historicalReplayGuardRoutesHelpers.ts:53` (to the concurrency-capped `/api/factory/net-position`) and `server/routes/chatbot/transactions.ts:146`. Covered: Green API calls (`whatsappGreenApiTransport.ts:15-21`) and FX calls (5 s, `server/runtime/fxFetchTimeout.mjs`).
**Impact.** A stalled provider holds a request open for the SDK default; a loopback call can wait in the endpoint queue of the same process.
**Fix.** Explicit timeouts on the AI clients; call the service function directly instead of HTTP to self.
**Effort.** S. **Risk.** Low.

---

## (c) What is genuinely good

- **Transaction discipline.** 0 direct uses of global `db`/`pool` inside 845 transaction callbacks; 4,000 of 4,181 awaited calls inside transactions use `tx`; no HTTP, PDF or AI call was found inside a transaction.
- **Money types.** 645 `numeric` columns, no floats.
- **Pool hygiene.** Bounded pool, connect timeout, `statement_timeout`, pool-pressure logging, per-connection tenant scope with RLS on 73 tables, scope reset on every lease.
- **Microcache engineering.** Bounded entries and bytes, per-user keys, in-flight coalescing, a write-generation guard against caching a read that raced a write, cross-instance invalidation over LISTEN/NOTIFY, cache disabled when the listener is down.
- **Scheduler guard.** Per-job overlap guard, lazy imports, idempotency keys and database claims for the jobs that post.
- **Memory guard.** Clear ladder: sample, shed with 503, forced GC, controlled restart; health paths exempt. Live RSS peaked at 682 MB of 2 GB, so it is a backstop, not a daily event.
- **Leak discipline.** Of 49 runtime-written module-level collections, 45 have deletion and a cap or TTL; `screenFeedStore` prunes every 60 s. Live RSS on the longest-lived instance (14 hours) was flat at 371–373 MB through six idle night hours and rose to 528 MB with daytime activity; instances do not live long enough to rule out a slow leak.
- **HTTP basics.** Compression, 2 MB body limit, per-user rate-limit lanes (600 read / 120 write per minute), keep-alive above the proxy idle timeout, immutable caching for hashed assets.
- **Realtime client.** WebSocket reconnect uses exponential backoff with jitter (`client/src/hooks/use-ws-invalidation.ts:53-58`), which matters with 24 restarts a day.
- **Runtime telemetry.** Event-loop delay histogram, utilisation and per-route p95 budgets are already collected in-process.
- **Schema ownership.** Numbered migrations with a startup gate; no runtime DDL.
- **Outbound timeouts** on WhatsApp and FX calls.

---

## (d) Score: 54 / 100

| Dimension | Weight | Score | Reason |
|---|---|---|---|
| Queries | 20 | 8 | 309 read-path query loops, confirmed N+1 on ledger report and container export, 44% whole-row selects, 73% of selects with no limit, fan-outs as wide as the pool |
| Schema / indexes | 15 | 8 | Correct numeric types and core composite indexes; 47% of FKs unindexed, no trigram, voucher filters not indexed, 12 row triggers per voucher line |
| Transactions / locking | 20 | 14 | Excellent `tx` discipline; missing lock and idle timeouts, retries and lock ordering; a few nested acquisitions |
| Caching / payloads | 15 | 8 | Careful microcache; pagination and exports handled by post-hoc bridges; per-request auth overhead uncached |
| Runtime stability | 20 | 10 | Ample live headroom and good guards; about 24 restarts a day, competing shutdown handlers, exit on any unhandled rejection, single instance, unbounded WebSocket |
| Observability | 10 | 6 | Event-loop and per-route p95 exist; slow queries are anonymous, transactions untimed, no tracing, audits static |

---

## Appendix A — Top 40 query-in-loop sites by volume heuristic (non-migration paths)

Heuristic weight = (queries in loop body) × (50 for bales, 20 for entries/items/rows/vouchers, 10 for workers/containers/orders/accounts). `r/x/w` = read / raw-exec / write call sites. `TX` = inside a transaction. Full list: `/tmp/claude-0/s/748928416110/scratchpad/beperf/hotLoops.json`.

| # | Site | r/x/w | Loop over |
|---|---|---|---|
| 1 | server/routes/factory/stock/removePhysicalBalesTx.ts:55 | 6/0/4 | baleIds (confirmed: about 10 queries per bale, lock-ordered) |
| 2 | server/routes/factory/bales/balesFinalizeRoutes.ts:82 TX | 3/0/3 | balesToFinalize |
| 3 | server/routes/factory/bales/registerBaleReimportRoute.ts:63 TX | 3/0/3 | createdBales |
| 4 | server/routes/factory/stock/postStockEntryInventoryTx.ts:81 | 3/0/3 | bales (confirmed: cached per product, so per distinct item, not per bale) |
| 5 | server/routes/baleRoutes.ts:170 TX | 3/0/2 | bales |
| 6 | server/routes/factory/customer-orders/bale-scanning/bulk-import.ts:157 TX | 1/2/2 | candidateBales |
| 7 | server/routes/factory/products/registerProductExcelImportRoute.ts:80 | 4/0/5 | rows |
| 8 | server/routes/factory/mix-batches/consume.ts:59 TX | 3/0/5 | entries |
| 9 | server/routes/factory/customer-orders/verify-recover/recoverBalesAtomic.ts:103 TX | 1/0/2 | baleReferences |
| 10 | server/routes/voucher-entries/bulk-delete.ts:66 | 4/1/2 | voucherIds |
| 11 | server/routes/vouchers/syncJournalToOrderCharge.ts:69 | 3/2/2 | ledgerCrEntries |
| 12 | server/services/scheduler/maintenancePurgeOldSoftDeletes.ts:88 | 7/0/0 | candidates |
| 13 | server/routes/inventory-movement/location-imports.ts:127 | 2/0/4 | items |
| 14 | server/services/retail/verifyReversedRetailSaleMovements.ts:122 | 6/0/0 | sales |
| 15 | server/storage/accounting/voucher-writes.ts:51 TX | 3/0/3 | containerUpdates |
| 16 | server/routes/factory/customer-orders/finalize-loading/unfinalize.ts:82 | 1/0/1 | orderBales |
| 17 | server/routes/factory/employee-pos/employeeLedgerWasteRoutes.ts:75 TX | 1/1/0 | bales |
| 18 | server/routes/factory/employee-pos/registerWasteDispatchSubmitRoute.ts:134 TX | 1/1/0 | balesToDispose |
| 19 | server/routes/factory/stock/stockEntryRoutes.ts:110 TX | 1/0/1 | bales |
| 20 | server/routes/factory/stock/stockEntryRoutes.ts:194 TX | 1/0/1 | createdBales |
| 21 | server/routes/offloadRoutes.ts:103 | 1/1/3 | rows |
| 22 | server/routes/vouchers/centralJournalCreateRouteHelpers.ts:42 | 3/0/2 | ledgerCreditEntries |
| 23 | server/routes/vouchers/syncJournalToOrderChargeTx.ts:36 | 3/0/2 | ledgerCreditEntries |
| 24 | server/routes/baleProductRoutes.ts:196 TX | 1/0/3 | rows |
| 25 | server/routes/containers/containerFreightWriteRoutesVoucherResync.ts:188 | 0/0/4 | existingEntries |
| 26 | server/routes/factory/mix-batches/registerMixBatchDeleteRoute.ts:135 TX | 2/0/2 | batchSourceRows |
| 27 | server/routes/payroll/_payrollAccountingHelper.ts:190 | 2/2/0 | workerRows |
| 28 | server/routes/postPosImportSale.ts:103 TX | 3/0/1 | items (confirmed: also takes a second pool connection per item) |
| 29 | server/routes/registerCreditSalesImportCommitRoutes.ts:113 | 3/0/1 | items |
| 30 | server/services/factory/raw-stock-recalc/apply.ts:31 TX | 6/1/1 | containerIds |
| 31 | server/routes/reportsLedgerRoutes.ts:115 | 3/0/0 | voucherEntriesData via `.map(async)` (confirmed N+1) |
| 32 | server/routes/registerCreditNoteReadRoutes.ts:75 | 3/0/0 | noteItems via `.map(async)` (confirmed) |
| 33 | server/routes/containers/containerDocumentsRoutes.ts:174 | 5/0/0 | allContainers (confirmed, nested 3 deep) |
| 34 | server/routes/factory/employee-pos/pos-financial/sale-write-helpers.ts:134 TX | 1/0/2 | sale items |
| 35 | server/routes/erp-payroll/registerPayrollBonusCalculationRoutes.ts:147 | 3/0/0 | activeEmployees (nested loops at :153, :172) |
| 36 | server/services/rental/rentalDueScheduledPaymentService.ts:98 | 3/0/0 | rows |
| 37 | server/services/scheduledWhatsAppMessages.ts:119 | 3/0/0 | recipients |
| 38 | server/routes/factory/suppliers/linkedSupplierGroups.ts:40 | 3/0/0 | linkedSuppliers |
| 39 | server/routes/erp-payroll/summaries.ts:49 | 1/0/0 | workers via `.map(async)` |
| 40 | server/routes/registerProductionBaleReadRoutes.ts:126 | 1/0/0 | batches via `.map(async)` |

Only the rows marked "confirmed" were opened; the rest are scanner output.

## Appendix B — Global pool use inside transactions

Direct `storage.*` inside a transaction callback, confirmed not passing `tx`:
`server/routes/containers/accounting/costingVoucherResync.ts:158`, `server/routes/containers/accounting/sync-voucher.ts:122`, `server/routes/containers/offload/recalc.ts:161` and `:166`, `server/routes/vouchers/transfer/with-entries-parts.ts:111`, `server/routes/postPosImportSale.ts:104`.
Confirmed passing `tx` (not a problem): `server/routes/stock/groups-items/items.ts:292`, `server/routes/auth/userAdministrationRoutes.ts:118`.
Not opened (8): `/tmp/claude-0/s/748928416110/scratchpad/beperf/globalDbInTx.json`.
Indirect helpers (24 call sites): `trackRow` ×9, `linkSourceRow` ×7 (migration rehearsal), `getCurrentExchangeRate` ×4, `existingCustomerLedgerAccountId`, `isAdmin`, `ensureCompanyLocation`, `getSpAccount` — `/tmp/claude-0/s/748928416110/scratchpad/beperf/txindirect.json`.

## Appendix C — Not verified

- Any query timing, plan or table size (no database).
- Live environment variables: effective pool size, heap cap and memory-guard thresholds.
- Cause of the 8 failed deploys and of the 2026-12-06 exit (logs not read); the link to the database restart is inferred from timing.
- Whether the three zero-instance samples were real gaps or sampling artefacts.
- User impact of the 100-row default truncation.
- Whether any 300-second cached path returns live balances.
- How often inventory lock-order deadlocks occur.
- Which scheduled jobs lack a database claim and can double-run during deploy overlap.
- Boot duration.
- Appendix A rows not marked "confirmed", and the 8 unopened sites in Appendix B.
