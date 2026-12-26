# Running more than one app instance (audit item 4.8)

Production runs one web instance (`render.yaml` is unchanged by this work), but two instances
already overlap during every rolling deploy, and a second instance should be a configuration
change, not a code change. This page lists every single-instance assumption found in the server
and what was done about it. Status: **fixed**, **safe as is**, or **remaining**.

## Shared coordination state (migration 0071)

| Table | Used by |
|---|---|
| `scheduler_job_leases` | one lease per background job: who runs it now, the last cron slot run |
| `rate_limit_counters` | fixed-window counters of the shared rate limiters |

Both use the database clock, so instance clocks do not matter. Neither is tenant data.

## Scheduled jobs and timers

| Assumption | Status |
|---|---|
| Every cron job registered through `createSchedulerTick` (scheduler/index.ts, scheduled-jobs.ts: location stock WhatsApp, custom WhatsApp messages, Properties statements, report automation, ticket notifications, factory stock journal, idempotency reaper, mix integrity monitor, monthly net position, recurring journals, rental accrual, hourly stock report, net-position export, daily export, containers WhatsApp, convergence reconciliation, overdue check, soft-delete purge) ran on every instance | **fixed**: each tick takes the job's lease (`server/lib/clusterJobLease.ts`). One instance runs a job at a time, and a scheduled minute one instance ran is skipped by the others. The per-process overlap guard and the jobs' own database claims stay. |
| STO WhatsApp decision sweep, STO WhatsApp delivery sweep, web push retry, presence and activity-log sweeps, remote-support audit retention, export hung-run cleanup (setInterval workers) | **fixed**: `clusterSingletonTick`, one instance sweeps at a time. Per-row claims stay. |
| Startup daily-export orphan cleanup marked runs older than 5 min as failed, and startup recovery could start an export, on the new instance while the old one was still exporting | **fixed**: both run under the daily export's lease, so they wait for (skip during) a running export on another instance. |
| Fast paths that run a sweep or a batch right after a webhook (`queueStockTransferOrderWa*`) | **safe as is**: they run on the instance that received the webhook and rely on the per-row claims and locks they already take. |
| Startup work (boot data operations, historical reconciliation, initial presence/retention sweeps) | **safe as is**: idempotent repairs; runs once per instance start. |
| Per-process timers over per-process state (export buffer cleanup, WebSocket ping, screen feed/remote control cleanup, memory guard, runtime observability, operational alert evaluation, bandwidth debug, POS temp file sweep, import-undo prune) | **safe as is**: they only touch the memory of their own process. |

Behaviour notes: a tick whose lease query fails (database unreachable) does not run; a crashed
holder's lease expires after 2 minutes (renewed every 40 s while a job runs). A direct call of a
tick (tests, a manual trigger) has no slot, so it only waits for no-overlap.

## Caches

| Assumption | Status |
|---|---|
| Read microcache (`routes/performance/readMicrocache*`) | **safe as is**: already invalidated across instances over LISTEN/NOTIFY, disabled while its listener is down. |
| WebSocket broadcasts | **fixed earlier**: `server/lib/realtimeBroadcastRelay.ts` relays them over NOTIFY. |
| Company exchange-rate save clears net profit, ratios, expense breakdown, group net position (5-minute TTL) and import-cycle balance caches only on the instance that saved | **fixed**: `server/lib/clusterCacheInvalidation.ts` publishes the clear on `erp_cache_invalidate`; every instance runs the same clear (`invalidateCompanyFxRateCachesEverywhere`). |
| Stats / net-profit / import-cycle / KPI TTL caches (`ttlCache`, `reportsNetProfitCache`, `_icCache`, `_kpiCache`), 30 s | **safe as is (short TTL)**: other writes never cleared them explicitly; staleness is bounded by 30 s on every instance alike. |
| `lib/simpleCache` company and factory settings (30 s; `cache.del` on save clears only the saving instance) | **remaining (short TTL)**: another instance may serve the old settings for up to 30 s after a save. Extending the NOTIFY bus with a key-clear kind is the fix if that matters. |
| Chat ERP context (60 s), AIS destination map, barcode images, training media signed URLs | **safe as is**: short TTL or immutable content. |

## Rate limits, locks, idempotency, sessions

| Assumption | Status |
|---|---|
| Login limiter, privileged-endpoint limiters (read, migration, mutation, destructive), authenticated API write lane used the in-memory store: N instances gave N budgets, a deploy reset them | **fixed**: `server/security/postgresRateLimitStore.ts` (one atomic upsert per counted request). Store errors let the request through. `RATE_LIMIT_STORE=memory` reverts; under `NODE_ENV=test` without the variable the suites keep the memory store. |
| API read / critical-access / anonymous lanes, export, chat, metrics, edge, attendance and stock-check limiters | **remaining (by choice)**: per-process flood and cost guards on hot paths; a database write per request would cost more than it protects. With N instances each allows N times its budget. |
| Per-username login failure lockout (`security/loginFailureLockout.ts`) | **remaining**: per process, already documented in the file. Moving it needs its synchronous interface made async in the login flow; the shared login limiter above still caps an address across instances. |
| `privilegedConcurrencyLimit` (one privileged repair/import per actor at a time) | **remaining**: per process. The privileged jobs also take database advisory locks on the data they change. |
| Heavy export coordinator, endpoint concurrency slots | **safe as is**: capacity guards for the memory of one instance. |
| Sessions | **safe as is**: `connect-pg-simple` in Postgres. |
| Idempotency (POS sale ids, `financial_operation_requests`, durable claims) | **safe as is**: database rows and advisory locks. |

## State that a request on another instance cannot see

| Assumption | Status |
|---|---|
| Export jobs (`services/exportJobManager.ts`): job state in a Map, ZIP in a local temp file; the browser polls the job id | **remaining**: a poll that lands on another instance gets "not found". Needs a job table and shared file storage. |
| POS temporary PDFs (`tempPdfStore`), git import undo (`importUndoStore`), container-tracking validation progress | **remaining**: per-process, short-lived; a follow-up request on another instance misses them. |
| Remote support (screen feed, remote mouse/keyboard sessions, sequence maps) and WebSocket presence | **remaining**: bound to the socket's instance. Works when the controller and target connect to the same instance; needs the NOTIFY relay or sticky routing otherwise. |
| Uploaded pictures (worker photos, bale photos, product images, customer logos) | **fixed**: stored in `uploaded_images` (migration 0120, `server/services/uploadedImageStore.ts`). A picture left on a kept disk (a factory LAN server) is still read. |
| Uploaded documents (worker, container and shipping documents, shipping invoices) | **safe as is**: the database copy is the source; the disk is only a cache. |
| Chat attachments | **fixed**: stored in `chat_attachments` (migration 0121, `server/services/chatAttachments.ts`) and opened through `/api/chat/attachments/:id` by the two people of the conversation only. |
| Chat typing status (`typingStatus`) | **safe as is**: the app is told over the relayed WebSocket. The map only answers `GET /api/chat/typing/:userId`, which the app does not call. |
| Report builder private report store (local volume) | **remaining**: same as uploads. |

## Connection cost

Each instance keeps three LISTEN connections from its pool (realtime relay, read microcache,
cache invalidation). With `PG_POOL_MAX=8` that leaves five for requests; merging the three
listeners onto one connection is a possible follow-up.

## Tests

- `tests/multi-instance-scheduler.database.test.ts`: two scheduler loops with their own pools and
  lease holders against one database (one run per minute, no overlap, crashed lease takeover,
  interval worker).
- `tests/multi-instance-rate-limit.database.test.ts`: two Express instances share one budget.
- `tests/multi-instance-cache-invalidation.database.test.ts`: a clear published by one instance
  empties another instance's cached figures for that company only.
