# Synchronization audit — ERP-FACTORY-SYSTEM

Scope: offline-first client sync, edge/LAN ↔ cloud, PC/desktop sync, realtime (WebSocket) freshness, multi-tab/multi-device consistency, idempotency / double submit / conflicts, derived-data consistency, intercompany two-sided documents.
Method: read-only code reading end to end (client → server → DB), plus small node/grep scripts over route registrations (scratch in `/tmp/claude-0/s/748928416110/scratchpad/sync/`). No test, build, lint or app run. Commit audited: `47b15f7f`.
Every finding is labelled **CONFIRMED** (code path read end to end), **RISK** (code read, failure depends on a runtime condition I could not observe) or **LATENT** (real defect in code that is switched off in production).

---

## 0. The one fact that reframes everything

**With one exception, none of the offline / edge / PC sync subsystems is active in production.** The product is, today, an online-only web app against one cloud PostgreSQL, with WebSocket cache invalidation. The exception is the **factory pressing-scanner queue** (A8 below): a small, separate IndexedDB outbox that is not behind the flag and is the only offline write path real users run.

- `client/src/lib/featureFlags.ts:12` — `export const OFFLINE_MODE_ENABLED = false;` (a compile-time constant, no build-time override found anywhere in `vite.config.ts`, `desktop/`, `deploy/lan/`).
- With the flag false: `ConnectivityProvider` is a stub that always reports online (`client/src/contexts/ConnectivityContext.tsx:37-55, 272-275`), `OfflineBanner`, `PendingSyncIndicator`, `OfflinePrepPanel` return null, `useFormDraft` is disabled (`client/src/hooks/useFormDraft.ts:32`), and `runSync` has no reachable caller (`OfflineBanner.tsx:132`, `OfflineModePanelView.tsx:80`, `ConnectivityContext.tsx:242`, `main.tsx:255-257` are all flag-gated).
- Server side everything is env-gated and default off: `OFFLINE_BROWSER_SYNC_ENABLED`, `OFFLINE_PC_SYNC_ENABLED`, `FACTORY_PHASE8_*`, `FACTORY_PHASE9_*`, `FACTORY_EDGE_WRITE_MODE=read-only` (`.env.example:635-643`; `docs/operations/factory-offline-operations-runbook.md:1-8, 93-97, 1053-1054`; `docs/operations/factory-lan-edge.md:102`).
- `docs/ARCHITECTURE.md:79-81` says so honestly ("Wider offline mode is behind `OFFLINE_MODE_ENABLED` and is not enabled in production"). `replit.md:37` and `:50` still advertise "Offline-First with IndexedDB … robust sync engine … conflict resolution and draft autosave" and "POS … offline capabilities" — **that is not true of the shipped build** (finding S-01).

Size of the dormant estate: `server/edge` 137 files / 14,526 LoC, `server/offline` 29 / 3,265, `client/src/lib/offline` 24 / 3,329, `scripts/edge` 14 / 2,505, `scripts/pc-sync` 9 / 1,755, `desktop/offline` + `deploy/lan` 15 / 564 → **≈26,000 LoC of sync code, ≈27,000 LoC in 138 offline/edge/pc-sync test files, 22 distinct enabling env flags**, zero production users.

So the audit is split: **(A) what actually protects production today** (online idempotency, concurrency, realtime, derived data, intercompany) and **(B) readiness of the dormant designs**.

---

## (a) Subsystem inventory

### A. Live in production

**A1. Realtime cache invalidation (WebSocket).** Server → browser only. Transport: one `ws` server on `/ws`, in-process registry (`server/wsServer.ts:28-34, 219-244`). Trigger: a global Express middleware emits `{type:"invalidate", topics?, locationIds?}` on `res.finish` for every 2xx POST/PUT/PATCH/DELETE (`server/routes/writeInvalidationSignal.ts:12-40`). Topic derived from URL prefix (`shared/realtimeInvalidation.ts:144-232`, 11 topics); unknown path ⇒ no topics ⇒ blanket invalidation (safe default). Scope: company id resolved from the session at request start, socket scope captured once at connect (`wsServer.ts:58-103, 121-143`), re-established by the client on company switch (`client/src/hooks/use-ws-invalidation.ts:166-182`). Client: single shared socket per tab, 400 ms debounce, hidden tabs defer, exponential backoff 1.5 s→30 s with jitter, **catch-up = blanket invalidation on reconnect / on tab becoming visible** (`use-ws-invalidationDispatch.ts:87-100, 124-128`). No sequence numbers, no replay log — correctness rests on "invalidate everything after any gap". No polling fallback: `refetchOnWindowFocus:false`, `refetchOnReconnect:false`, `refetchInterval:false` by default (`client/src/lib/queryClientGetQueryFn.ts:252-257`); stale times 15 s live / 5 min default / 30 min reference (`queryPolicies.ts:1-17`). Not covered: writes that do not pass through that middleware (schedulers, operator CLIs, the WhatsApp approval webhook registered ahead of it), and the *other* company of an intercompany write.

**A2. Server read microcache.** In-memory per instance, invalidated by the same topic classification, and **cross-instance via PostgreSQL LISTEN/NOTIFY** channel `erp_read_microcache_invalidate` (`server/routes/performance/readMicrocacheCoordinator.ts:8, 19-27`). Note the asymmetry with A1, which has no cross-instance path.

**A3. Chat / presence / remote support.** Chat messages are persisted then pushed as `message:new` to `userIds` (`server/routes/factory/docs-users/chatRoutes.ts:210`); presence is a company-scoped invalidate; remote-support screen feed and remote mouse control ride the same socket with in-memory stores (`server/services/screenFeedWebSocketTransport`, `screenFeedStore.ts`). Catch-up for chat = the blanket invalidation on reconnect.

**A4. Company/session consistency across tabs.** The active company lives in the server session (shared by all tabs), React state is per tab. `BroadcastChannel` + `storage` pulse tell other tabs to re-read `/api/auth/session-company` (`client/src/lib/companySessionSync.ts`); switches are serialized (`companySwitchQueue.ts`); every mutation carries `X-Expected-Company-Id` / `-Revision` (`queryClientGetAppDate.ts:188`, fetch interceptor `queryClient.ts:141`) and the server reloads the session and refuses with 409 `COMPANY_SESSION_CHANGED` when it moved (`server/security/browserMutationBoundary.ts:100-165`). The global mutation cache never queues or replays such a write (`queryClientGetAppDate.ts:225-233`).

**A5. Online request identity (idempotency).** Not one mechanism but **at least nine**, with three different atomicity models:

| # | Store | Scope | Atomic with business write? | Behaviour on 5xx |
|---|---|---|---|---|
| 1 | `accounting_posting_requests` (unique company+key, fingerprint, voucher id) | central voucher posting engine | yes, same tx | rolls back with the tx |
| 2 | `financial_operation_requests` (`durableFinancialOperation.ts`) | "new posting writers" | yes, same tx + advisory lock | rolls back; retry runs again |
| 3 | `canonical_stock_movement_requests` | stock movements | yes | rolls back |
| 4 | `vouchers.client_sale_id` + advisory lock (`posSaleIdempotency.ts`) | POS sales | yes (lookup inside tx) | rolls back |
| 5 | `operational_voucher_requests` — Phase 4 middleware, 23 POST paths + 6 patterns | payroll, advances, factory POS, vouchers | **no** — claim before handler, response captured on `finish` | row stays `processing` forever |
| 6 | `voucher_path_request_guards` — Phase 5/6 middleware | rentals, `/api/sp/*`, raw stock, containers, credit notes, imports | **no** — same response-capture pattern | row stays `processing` forever (imports partly recovered) |
| 7 | `sp_idempotency_keys` | Supplier-Partner "sensitive" actions | no — insert before, **deleted on any status ≥ 400** | key released even on 5xx |
| 8 | `retail_stock_operations`, `factory_fx_agent_wallet_operations`, `intercompany_repair_requests`, `intercompany_payment_requests` | module-specific | yes (module tx) | — |
| 9 | State guards / unique constraints / `FOR UPDATE` (233 `pg_advisory` call sites) | finalize, mark-paid, offload… | yes | — |

Client side: a `window.fetch` wrapper (`client/src/lib/accountingRequestFetchGuard.ts:68-123`) attaches `clientRequestId` to every request matching `isProtectedAccountingRequest` / `isPhase5OperationalVoucherRequest`, keyed by `METHOD:path:JSON(payload)` and persisted in `localStorage` (`accountingRequestIdentity.ts:146-185`), retained until a definite outcome, **no age or count eviction by design** (`:187-191`). POS keeps a `clientSaleId` ref rotated only on success / new sale (`usePosMutations.ts:55, 92`; `usePosCheckout.ts:201`).

**A6. Derived-data maintenance.** Canonical ledgers (voucher entries, `canonical_stock_movements`) plus denormalised tables (`inventory` per location, factory daybook mirror `factory_daybook_entries`, bale status, supplier/customer balances). Mostly written in the source transaction; a daily read-only **convergence reconciliation** at 03:30 ET over every company in one repeatable-read snapshot (`server/services/scheduler/scheduled-jobs.ts:193-207`, `scheduledConvergenceReconciliation.ts`), a nightly factory mix integrity monitor (`scheduler/index.ts:133-140`), and an integrity suite (`server/services/accounting/integrity/*`). Boot runs two repairs every start (`runBootDataOperations.ts:13-15`, `runBootHistoricalReconciliation.ts:36-38`).

**A7. Intercompany two-sided documents.** Both companies live in the same database, so both legs are written in **one transaction** (`server/routes/vouchers/intercompanyCounterpartRescale.ts:1-27`; `.agents/memory/sp-intercompany.md` "Runs everything in one DB transaction"). Linked trades and shared charges carry an integer `version` checked on edit (`server/services/intercompany/tradeSync.ts:38, 49, 146`). Closed period on either side refuses the edit (409).

**A8. Pressing-scanner offline queue (the only live offline write path).** `client/src/pages/factory/pressing-scanner/pressingOfflineQueue.ts` + `usePressingOfflineSync.ts` + `pressingConfirmClient.ts`. Native IndexedDB database `erp-factory-pressing-queue` v1, store `scans` keyed by `requestId`, index `[companyId,userId]`. Not gated by `OFFLINE_MODE_ENABLED`; the legacy queue explicitly excludes it ("Pressing scans have their own IndexedDB queue with immutable request IDs").
- *Identity:* `requestId = crypto.randomUUID()`, written to IndexedDB **before** the HTTP call and never changed. Server: unique index `factory_pressing_confirmations_request_uk (company_id, request_id)` (`shared/schema/factory/pressing-machine-tracking.ts:123`) plus a partial unique company+bale index; the insert is `ON CONFLICT DO NOTHING` inside the transaction and a same-id, same-payload retry returns the original row with `replayed:true` / HTTP 200, a same-id different-payload retry is a 409 (`server/routes/factory/recordPressingConfirmationTx.ts:76-128`; `registerFactoryPressingConfirmRoutes.ts:41-60, 131`). The client only accepts a 2xx whose receipt echoes its own `requestId` (`pressingConfirmClient.ts:47-59`).
- *Ordering / retry:* in-tab promise chain, up to 8 rows per pass every 12 s and on `online` / `visibilitychange`, stops at the first row that stays pending; backoff `min(60 s, 1.5 s × 2^attempts)`; rows stranded in `syncing` are replayed with the original id.
- *4xx handling:* 401 / `SESSION_EXPIRED` / `CSRF_TOKEN_MISMATCH` → pause, keep the row (`pressingConfirmClient.ts:77-83`); duplicate-bale → terminal `rejected` with the previous scanner's name; 0/408/429/5xx → retry; any other 4xx → terminal `rejected`, shown to the operator, never replayed (`:91-99`). No poison-message loop.
- *Scoping:* rows are partitioned by company+user; the sync loop refuses to send unless the current session is the original company and operator ("Saved scans paused: reconnect as the original company and operator"); the visible snapshot is reset on scope change. Rows are not deleted on logout — they wait for the same operator.
- *Upgrades / tabs:* handles `onversionchange` (closes) and `onblocked`. **No cross-tab lock** (no `navigator.locks`, no lease): two tabs may POST the same `requestId` concurrently; safe only because of the server unique index. Cap of 500 unresolved rows.
- Weak points are in S-15.

### B. Built, tested, switched off

**B1. Legacy browser queues (generation 1).** `localStorage["erp_offline_queue"]` (`offlineQueueHelpers.ts`) and Dexie `syncQueue` (`dbHelpers.ts:135`). Raw HTTP replay, 133-entry URL allow-list `SAFE_PATTERNS` (`offlineQueue.ts:84-231`), random non-idempotent id `${Date.now()}-${random}` (`offlineQueueHelpers.ts:75`), no user/company scope, no CSRF, 409 → `conflicts` table. Now refuses to enqueue when the new mode is on, and is unreachable when it is off — **dead code** that still reads as live.

**B2. Durable voucher outbox (Phase 1).** Dexie `offlineOperations` (v7). One operation kind only: `POST /api/vouchers/with-entries` for balanced USD journals (`operationContract.ts:41-43, 127-136`). UUID id = `clientRequestId` = `X-Idempotency-Key`; FIFO; stops at first non-acknowledged item; explicit `dependencies[]`; per-tab lease (`leaseOwner`, `leaseUntil`) inside a Dexie rw transaction (`durableOutbox.ts:101-118`); 2xx only counts if the response echoes the operation id, tenant and line signatures, otherwise `needs_review` (`operationContract.ts:203-221`); 401 pauses, 409 → `conflict`, other 4xx → `rejected` (queue halts), 408/429/5xx retry 3 s→5 min (`:246-256`). Server re-checks actor/company from the session (`server/middleware/offlineOperationScope.ts`).

**B3. Standalone browser offline mode (Phases 13–16).** Dexie `browserOperations` + `browserDeviceKeys` (v11), scoped `[companyId+userId]`, payload AES-GCM sealed with a non-extractable per-user device key, 5 kinds (payment/receipt, quick adjust, stock transfer, new stock item, POS sale). Captured only when the app already knows it is offline, never after a cut-off send (`queryClientApiRequest.ts:38-48, 76-84`). Delivered one at a time per stream to `POST /api/offline/browser-sync/operations`; cloud applies through the Phase 9 handlers and writes the receipt in the same tenant transaction (`server/offline/browserSync/browserSyncApply.ts:150-204`); replays return the stored receipt, a changed payload under the same id is refused (`:83-98`).

**B4. Offline read cache.** Dexie `offlineReadSnapshots` / `offlineReadGrants` / `offlineColdStartTickets` (v8–v9), scoped `[companyId+userId]`, 8 h unencrypted / 24 h encrypted TTL, cold-start laptops are read-only (423).

**B5. Factory LAN edge server (Phases 4–11).** A full PostgreSQL + app on the factory LAN. Exactly one writer at a time, enforced by a DB fence (`phase7_writer.state` + triggers, epochs). During an outage LAN routes write business rows **and** an outbox row in the same transaction — seven outbox tables (`factory_edge_voucher_outbox`, `_pressing_`, `_stock_`, `_pos_`, `_receiving_`, `_payment_`, `_attachment_outbox`, `shared/schema/runtime/edgeSync*.ts`). Relay scripts (`scripts/edge/relay-event-outbox.mjs`, `run-voucher-relay-loop.mjs`) POST batches signed with per-site HMAC-SHA256 over raw body + timestamp, ±300 s window, domain-separated (`server/edge/edgeSyncStageProtocol.mjs:101-151`), HTTPS required in production, rate limited 240/min. Cloud only **stages** (`factory_edge_staged_events`); business effect happens in an **operator-run CLI** (`eventStreamOperatorApply.ts`, `stagedVoucherOperatorApply.ts`) — no scheduler, no HTTP apply endpoint. Per (site, stream) strictly sequential cursor; conflicts block the stream until an Admin/Developer approve-override or reject decision.

**B6. PC full-copy sync (Phases A/B).** Desktop (Electron) with embedded PostgreSQL. Cloud → PC: DBA-installed trigger change feed `pc_sync.changes`, per-table policy `config/pc-sync-table-policy.json`, snapshot + replay with per-row `seq` rule, schema-version equality required. PC → cloud: `pc_local.outbox` written in the local business transaction (`server/offline/pcLocal/pcCapture.ts:31-41`), delivered to `POST /api/offline/pc-sync/operations`, which reuses B3's apply path. Local ids from 1,000,000,000 upward, translated by the cloud. Freshness rule: warn at 24 h, refuse new entries at 2 days. Phase E "factory request replay" (`server/offline/factoryReplay/*`, 771 LoC): a factory HTTP request made on the PC is captured (`pcLocal/factoryRequestCapture.ts`) and later **re-injected into the live Express route in-process** on the cloud (`injectRequest.ts:1-10`, `server/edge/factoryRequestApply.ts:159-195`) inside the replay's pinned transaction, after comparing every row the request touched with what the PC saw (`PHASE9_FACTORY_ROW_CHANGED` holds it for an Admin) and refusing a divergent result (`PHASE9_FACTORY_REPLAY_DIVERGED`). The route allow-list includes non-idempotent routes such as `POST /api/factory/supplier-fx-transfers` (`factoryOfflineRoutesStaff.ts:111`); exactly-once then rests entirely on the staged-event cursor/receipt, not on the route (read at header/call-site level only — not traced line by line).

### Overlap / duplication (the unification finding)

- **Five generations of client/edge write capture for one problem** (B1 ×2 stores, B2, B3, B5, B6), with **three client outboxes** (`offlineOperations`, `browserOperations`, `pc_local.outbox`) + **seven LAN outbox tables** + two dead legacy queues. B3, B5 and B6 converge on one apply library (the Phase 9 handlers) — good — but B2 is a separate path (raw replay to the live route) and B1 is a third.
- **Nine online idempotency mechanisms** (A5) with three atomicity models and three different behaviours on a 5xx.
- **Two "today" sources**: untrusted `X-Client-Date` (`getClientDate`, 144 server files) vs `getCompanyBusinessDate` (7 files).
- **Two invalidation fan-outs**: LISTEN/NOTIFY for the read cache, in-process only for WebSocket clients.
- **Two parallel ledgers**: ERP vouchers and the factory daybook mirror, plus hand-mirrored ERP/factory module trees (`.agents/memory/erp-factory-parallel-systems.md`).

---

## (b) Coverage matrix

Legend — Idem: server-side request identity. OCC: optimistic concurrency on edit (version / updatedAt / digest). Edge/Browser/PC = dormant offline coverage.

| Entity / operation | Online idem | Online edit conflict policy | WS topic | LAN edge (B5) | Browser offline (B3) | PC (B6) |
|---|---|---|---|---|---|---|
| Journal voucher create | yes (#1 + #5) | row lock, **last write wins** | accounting, inventory | yes (USD, ledger-only) | via B2 outbox | yes |
| Payment / Receipt create | yes (#1 + #5) | row lock, **LWW** (`centralPaymentReceiptLifecycleRoute.ts:124-129`) | accounting | yes | yes | yes |
| Payment / Receipt edit, delete | edit id falls back to `Date.now()` (`:164`) | **LWW** | accounting | yes, digest-checked (`beforeSha256`) | no | yes, digest |
| POS sale | yes (#4) | **LWW** on sale edit | pos, inventory, accounting | yes (`LAN-<site>-n` number) | yes | yes |
| Stock transfer create | yes (#3 + client id) | revision workflow (approve/reject) | inventory, accounting | yes | yes | yes |
| Quick adjust / stock adjustment | yes (#3) | LWW | inventory | yes, replayed as delta | yes | yes |
| Stock item master | code-unique only | **LWW** | reference | yes, field-level compare-and-set | create only | yes |
| Customers / suppliers / employees / ledger accounts | none (unique code where present) | **LWW** | reference | no (PC: customers, ledger accounts) | no | partial |
| Purchase orders, containers (ERP) | offload guarded (#6) | **LWW** | containers | receiving only | no | partial |
| Factory containers / raw stock | yes (#6) | LWW (post-offload charges: version) | factory | receiving | no | partial |
| Factory supplier payments | yes (#5) | LWW | factory | no | no | no |
| **Factory supplier FX transfers / bulk FX settlement** | **none** (S-05) | n/a | factory | no | no | no |
| **Bale transfers, mix batches, waste dispatch, production-bale batches** | **none** (S-05) | LWW | inventory / factory | no | no | no |
| Pressing scans | **yes** — unique (company, request_id) + unique company+bale, in tx; **live client offline queue (A8)** | n/a (void + restore) | scans / factory | yes | own queue (A8), not B3 | no |
| Payroll (ERP + factory) | pay actions yes (#5); run create by overlap policy | LWW | payroll | no | no | no |
| Rentals | yes (#6) | LWW | blanket | no | no | no |
| Supplier-Partner (`/api/sp/*`) | yes (#6, #7) | LWW | containers | no | no | no |
| Intercompany linked trades / shared charges | yes | **version check** | accounting (acting company only, S-07) | online-only (409) | no | no |
| Retail sacks | yes (#8) | **expected-state checks** | blanket | no | no | no |
| Files / attachments | sha256 | name/folder compare | blanket | yes ≤10 MB | no | yes |
| Permissions v2, report builder | — | **version check** | blanket | no | no | no |
| Chat | message id | n/a | dedicated events | no | no | excluded |

Coverage numbers:
- LAN edge: `node scripts/edge/audit-write-coverage.mjs` (read-only source audit) prints `uniqueApiWriteRoutes 1348, approvedCapture 39, awaitingDrillApproval 17, blocked 1306` and by module `factory-production total 543, blocked 540`, `payments-finance 28/28 blocked`, `purchasing 10/10 blocked`, `retail-pos 65/66 blocked`. **4.2 % of write routes survive a cloud outage; 0.6 % of factory-production routes.**
- Online edits: of 246 PUT/PATCH registrations, **13 (5 %)** have any expected-version/updatedAt/revision check in the route file; ≤ 23 (9 %) counting two import hops (that upper bound includes LAN evidence digests that are not live OCC).
- Online creates: 1,258 write registrations parsed; 219 sit in a file with an identity marker or under a path-level guard. Of the remaining POSTs that open a transaction and have a money/stock-looking path, 136 have no identity marker (many are state-guarded; see S-05 for the ones I read). The repo's own ratchet (coordinator-measured) reports "3 voucher writes without request identity (ceiling 3)" and "12 stock writes without journal evidence (ceiling 12)" across 1,348 write routes, 326 touching money/stock tables — consistent: voucher-producing routes are well covered, non-voucher stock/operational documents are where the gaps are. `config/ratchets.json` (`voucher-write-evidence-review` v5) records 81 reviewed sites, 48 active voucher-creation paths, 15 of them with an explicit replay guard (the rest rely on the central posting identity or state guards).
- Offline as shipped: **1 write operation** (pressing confirm) of 1,348 routes can be captured offline by a production browser.

---

## (c) Findings

### S-01 — "Offline-first" is documented but not shipped; ~26k LoC of sync code is dormant · **high** (product/strategy) · CONFIRMED
**Evidence.** `client/src/lib/featureFlags.ts:12`; stub provider `ConnectivityContext.tsx:37-55, 272-275`; `replit.md:37, 50` vs `docs/ARCHITECTURE.md:79-81`; runbook `:1-8` "NOT production-certified", `:137-139` "has not been run on real laptops or in production".
**Scenario.** Factory internet drops. A cashier or loading clerk keeps working because the product is described as offline-first. Every save fails with a network error; nothing is queued; draft autosave is also off, so a half-entered voucher is lost on reload. Only the pressing-scanner operator keeps working (A8).
**Impact.** Lost work and an operational stop during any outage; a false sense of resilience for the owner; a large maintenance tax (every schema change must regenerate `pc_sync` triggers and keep `pc-sync-table-policy.json`, the 1,348-route capture policy and 138 test files green) with no user benefit yet.
**Fix.** (1) Correct `replit.md` today. (2) Decide one target architecture and delete or archive the rest: recommended keep B3/B6 apply path (Phase 9 handlers + receipts), retire B1 entirely and fold B2 into B3. (3) Ship the smallest useful slice behind a per-company runtime flag (not a compile-time constant): draft autosave + offline reads + POS sale capture. **Effort:** S for the doc, L for the first certified slice, XL for full LAN failover.

### S-02 — Lost updates: ~95 % of edit routes are last-write-wins · **high** · CONFIRMED
**Evidence.** 13 of 246 PUT/PATCH registrations carry an expected-version check. Core money documents do not: `server/routes/vouchers/centralPaymentReceiptLifecycleRoute.ts:124-175` locks the row (`FOR UPDATE`), re-reads it, then rebuilds the whole posting from `body` — no `updatedAt`/version comparison although `vouchers.updated_at` exists (`shared/schema/erp/vouchers.ts:48`). Same shape in `centralJournalLifecycleRoute.ts:70`, `updateActiveJournalTx.ts:36`, `transfer/with-entries-parts.ts` (PUT with-entries), `pos/posEditSaleRoutes.ts`, `customers/customerMasterRoutes.ts`, `containers/containerFreightWriteRoutes.ts` (PO), `stock/transfer-adj/item-write.ts`, `factory/customer-proformas/proformas.ts:204`. Counter-examples that do it right: `services/intercompany/tradeSync.ts:49, 146`, permissions v2, retail sacks, post-offload charges.
**Scenario.** Accountant A opens Payment PV-12-2026-000410 (USD 1,000). Accountant B corrects it to USD 1,500 and saves. A, whose form still shows 1,000, fixes a typo in the narration and saves. The edit is a full replace: the voucher is back to 1,000, B's correction is gone, both saves returned 200, the audit trail shows two legitimate edits.
**Impact.** Silent loss of financial corrections and master-data changes; grows with headcount. WS invalidation narrows the window for list screens but does not refresh an open edit form.
**Fix.** One shared helper: client sends the `updatedAt` (or a `version` int) it loaded; server compares inside the existing `FOR UPDATE` block and returns 409 `STALE_DOCUMENT` with the current row. Start with vouchers (7 routes), POS sale edit, purchase orders, proformas, stock items, parties; add a ratchet like the existing write-evidence one. The LAN handlers already compute `beforeSha256` digests for the same documents — reuse them. **Effort:** M for the voucher family, L for all 246.

### S-03 — Middleware idempotency guards strand `processing` rows; identical retries are blocked forever with no operator tool · **high** · CONFIRMED (frequency = RISK)
**Evidence.** Phase 5/6: claim is a separate autocommit insert before the handler (`server/services/accounting/voucherPathto6Boundary.ts:53-77`); completion runs on `res.finish` and for `status >= 500` simply returns unless it is one of two import paths (`:95-133`). A retry then polls 100 × 50 ms and answers 409 `ACCOUNTING_REQUEST_OUTCOME_UNCERTAIN` (`voucherPathto6BoundaryHelpers.ts:80-95`; `voucherPathto6Boundary.ts:238-244`). Phase 4 is the same (`operationalVoucherRequestBoundary.ts:223-236, 251-256`). The client marks the identity uncertain on 409/5xx and never evicts it (`accountingRequestFetchGuard.ts:115-120`; `accountingRequestIdentity.ts:187-191, 219-230, 241-248`). `grep` for `voucher_path_request_guards` / `operational_voucher_requests` outside the boundary, schema and tests returns nothing: **no cleanup job, no admin endpoint, no script, no retention**. Guarded families return 500 freely — 222 `status(500)` sites and 57 `throw new Error(...)` business refusals in `routes/rental`, `routes/sp`, `routes/factory/raw-stock`, `routes/payroll` alone.
**Scenario 1 (rolled back).** A rental payment POST hits a business refusal thrown as a plain `Error` → 500, transaction rolled back, guard row left `processing`. The user fixes nothing (the cause was a transient DB error) and clicks Save again: 5 s wait, then "may still have completed. Reconcile its result before retrying" — every time, for ever, on that browser, because the identity is keyed by the identical payload. The user learns to change the narration by one character, which mints a new identity.
**Scenario 2 (committed).** The process stops after the business commit but before `finish` completes its write (deploy restart, crash, out-of-memory kill by the host — I did not find an in-app hard kill; this is a RISK whose frequency depends on restarts). Same 409. The user applies the same workaround → **a second payment is posted**. The guard that exists to prevent duplicates has trained the user to bypass it, and nothing shows which case they are in.
**Impact.** Blocked money operations with a misleading message; a realistic path to duplicate postings; unbounded tables holding full JSON response bodies.
**Fix.** Move these families onto the transaction-owned model that already exists (`withDurableFinancialOperation`, `durableFinancialOperation.ts:205-241`), where a rollback releases the claim and a commit is replayable. Interim: (a) on 5xx, verify "no posting exists for this key" (as the import path already does at `:100-131`) and delete the claim; (b) a reaper that resolves `processing` rows older than N minutes the same way; (c) an admin screen listing unresolved identities with the linked voucher, if any; (d) retention (e.g. 90 days) on completed rows. **Effort:** M.

### S-04 — Three different failure semantics across nine idempotency mechanisms; SP keys are released after a possibly-committed 5xx · **medium** · CONFIRMED (duplicate = RISK)
**Evidence.** `server/routes/sp/spAccessControl.ts:252-262` deletes the key when `res.statusCode >= 400`, which includes 5xx raised after the handler's transaction committed. Contrast #5/#6 (never release on 5xx) and #2 (release only by rollback). Edit identity falls back to a timestamp: `centralPaymentReceiptLifecycleRoute.ts:164` `clientRequestId || \`payment-receipt-update-${voucherId}-${Date.now()}\``. POS dedupe ignores soft-deleted sales (`server/services/pos/posSaleIdempotency.ts:46-56`, `isNull(vouchers.deletedAt)`), so a late retry after a cancel re-creates the sale.
**Scenario.** A sensitive SP action commits, then a post-commit step (notification, audit insert) throws → 500 → key deleted → the user's retry runs the action a second time.
**Impact.** Duplicate SP postings in a narrow window; more importantly nobody can state the system's idempotency contract in one sentence.
**Fix.** One library, one table shape, one rule ("the claim lives and dies with the business transaction"), then migrate #5, #6, #7. **Effort:** M–L.

### S-05 — Money/stock create routes with no server-side dedupe · **high** · CONFIRMED for the routes listed
**Evidence (each read).**
- `POST /api/factory/supplier-fx-transfers` — `server/routes/factory/suppliers/fx/transfers.ts:42-56` strict body schema with no identity field (a `clientRequestId` would be rejected), `:112-121` inserts the transfer and posts its journal; not in the Phase 4 or 5 path lists; not in the client's protected list. `POST /api/factory/suppliers/:brokerId/bulk-fx-settlement` (`fx/bulk-settlement.ts:25-27`) same.
- `POST /api/bale-transfers` — `server/routes/registerBaleTransferCreateRoutes.ts:68-103`: inserts a transfer and sets every bale's location to the destination **without checking the bale is currently at the source**; a repeat creates a second transfer document. The factory daybook row is written **after** the transaction in a swallowed try/catch (`:107-129`).
- `POST /api/waste-dispatches` — `server/routes/stockAdjustmentWasteRoutes.ts:74-81` numbers the dispatch `count(*)+1` outside the transaction; a sequential double submit gets the next number and consumes stock twice; two concurrent different dispatches get the same number and collide on the posting identity (`:118`).
- Also without identity markers: `POST /api/factory/mix-batches` (`mix-batches/create.ts`), `POST /api/production-bales/create-batch`, `POST /api/payroll/runs`, `POST /api/voucher-entries`, `POST /api/factory/customer-orders`, `POST /api/factory/dispatch-batches/:id/generate-invoice` (not individually traced — RISK).
**Scenario.** On a slow link the FX transfer request times out in the browser (`apiRequest` timeout is 300 s, `queryClientApiRequest.ts:23`) after the server committed. The clerk sees an error and saves again: two transfers, two journals, the broker's balance is reduced twice.
**Impact.** Duplicate money (supplier FX) and duplicate stock consumption (waste) with clean-looking documents. The client-side `isPending` button lock does not cover timeouts, reloads or mobile retries.
**Fix.** Add these paths to the identity policy and wrap handlers in `withDurableFinancialOperation`; add a current-location predicate to the bale update; allocate waste numbers from a locked counter like `voucherNumbering.ts`. Extend the write-evidence ratchet from "voucher writes" to "any write to a money/stock table". **Effort:** M.

### S-06 — Realtime: a login anywhere forces every connected browser in every company to refetch · **medium** · CONFIRMED
**Evidence.** `writeInvalidationSignal.ts:16` resolves the company at request start; for `POST /api/auth/login` the session has none, so `companyId` is null; `classifyRealtimeWrite("/api/auth/login")` returns no topics; the broadcast is `{type:"invalidate"}` with `{companyId:null}` (`:32-35`). `shouldDeliverBroadcastToCompanies(_, null)` returns true for every socket, including unauthenticated ones (`server/lib/broadcastScope.ts:34`). The middleware is mounted before the auth routes (`server/routes/applicationRoutes.ts:100` vs `:134`). On the client a topic-less message sets `blanket=true` (`queryMatchesPendingInvalidation.ts`, `mergePendingInvalidation`) and refetches all active queries.
**Scenario.** Shift start: 40 users log in over ten minutes. Each login makes every visible tab of every tenant re-download all its active queries — on a server whose own blueprint budgets 320 MB heap and 8 pool connections (`render.yaml`).
**Impact.** Bandwidth and DB load spikes unrelated to data change, on a codebase that has a dedicated "bandwidth" programme; cross-tenant activity signal. Same for any other 2xx write made without a selected company.
**Fix.** Do not broadcast when no company resolves; add `/api/auth/*` to `usesDedicatedRealtimeEvents`; make unscoped delivery opt-in. **Effort:** S.

### S-07 — Realtime gaps: other company of an intercompany write, non-HTTP writers, narrow factory topics, single process · **medium** · CONFIRMED
**Evidence.**
- Broadcast targets only the acting session's company (`writeInvalidationSignal.ts:16, 34`) although intercompany postings write the counterpart company's vouchers in the same transaction (`intercompanyCounterpartRescale.ts`).
- No `broadcast` call in `server/services/scheduler/*`, `server/edge/*`, or CLIs (grep: 6 call sites in total, all HTTP/chat/presence). The WhatsApp stock-transfer approval webhook is registered before the middleware (`server/routes.ts:19` vs `:28`), so an approval that moves stock emits nothing.
- `/api/factory/supplier-payments`, `/api/factory/pos/sale`, `/api/factory/stock-entry`, `/api/factory/containers/*` classify as topic `factory` only (`shared/realtimeInvalidation.ts:186-218`), which matches `/api/factory/*` queries but not `/api/accounts`, `/api/voucher*`, `/api/inventory`, `/api/locations` although those writes post vouchers and move stock.
- `wss.clients` is process-local (`wsServer.ts:232`). During a rolling deploy, or the day a second instance is added, writes handled by one instance never reach sockets on the other. The read microcache already solved this with LISTEN/NOTIFY.
- Nothing listens to `erp:realtime-status` (`queryMatchesPendingInvalidation.ts:140-142` is the only reference): the user is never told the live link is down, and there is no polling fallback.
**Scenario.** Company A posts an intercompany transfer. Company B's cashier has the daybook open: nothing changes until she navigates away and back (stale time 15 s only applies on remount). Or: a POS till behind a proxy that blocks WebSockets shows the price and stock it loaded at 08:00 all day, with no indicator.
**Impact.** Decisions on stale stock/price/balance; not data corruption (server validates), but oversells surface as errors at save time or as negative stock.
**Fix.** Publish invalidations through the existing NOTIFY channel and fan out to sockets in every instance; let services enqueue invalidations for extra company ids inside the transaction (emit on commit); widen the four factory prefixes; show a small "live updates paused" chip and enable a 60 s poll for live queries while disconnected. **Effort:** M.

### S-08 — Document dates default to an unvalidated browser date · **medium** · CONFIRMED
**Evidence.** `server/lib/dateUtils.ts:8-14` returns any well-formed `X-Client-Date`. Used as the default posting/payment/transfer date in 144 files, e.g. `routes/payroll/core/mark-paid.ts:153`, `routes/fiscal-transfers/executeStockTransferCreate.ts:193`, `routes/containers/registerContainerListCreateRoutes.ts:151`, `routes/stockTransferImportRoutes.ts:161-236`. The safer `getTrustedClientDate` (±1 day) is used in 3 files, `getCompanyBusinessDate` in 7.
**Scenario.** A till PC with a dead CMOS battery boots as 2019-01-01. Every document saved without an explicit date is posted in 2019: outside today's reports, possibly into a closed period (refused) or an open old one (accepted).
**Impact.** Mis-dated postings and stock movements, period leakage. This is also the clock-skew answer for the dormant offline modes, which replay the captured `clientDate`.
**Fix.** Make `getClientDate` delegate to `getTrustedClientDate`, or better to the company business date, and log clamps. **Effort:** S.

### S-09 — Post-commit "non-fatal" mirror writes and boot-time repairs show accepted drift · **medium** · CONFIRMED
**Evidence.** Factory daybook mirror written outside the source transaction with errors swallowed: `registerBaleTransferCreateRoutes.ts:107-129`, `vouchers/registerVoucherPaymentCreateRoutes.ts:138`, `vouchers/registerVoucherJournalCreateRoutes.ts:139`, `vouchers/centralJournalCreateRoute.ts:189`, `factory/fxAgentWalletDraftLifecycle.ts:215` (93 "non-fatal" sites in `server/` overall). Every boot runs `runPhase3PayrollDaybookRepair` (`runBootDataOperations.ts:13-15`) and `repairCompletedOrderBaleStatuses` (`runBootHistoricalReconciliation.ts:36-38`). Repair surface: **74 write routes** whose path contains repair/recalc/rebuild/backfill/fix/reconcile/sync/orphan/cleanup (recalc 19, repair 16, fix 10, …), 32 such files in `scripts/`, 13 dated SQL files in `scripts/repairs/`, 281 repair-named source files under `scripts/` + `server/`.
**Scenario.** The daybook insert fails after a journal commits (pool exhausted). The voucher exists, the factory daybook does not show it, and the only trace is a log line.
**Impact.** Two ledgers that are supposed to agree can silently differ; the amount of repair tooling is the measured cost of historical drift.
**Fix.** Move mirror writes into the source transaction (most already are), or replace swallowed writes with a transactional outbox row retried by a worker. Turn the two boot repairs into detectors that alert rather than silently fixing, so recurrence is visible. **Effort:** M.

### S-10 — Drift detection exists but is daily, read-only and log/notification based · **low–medium** · CONFIRMED
**Evidence.** `scheduled-jobs.ts:193-207` (03:30 ET, all companies, repeatable-read snapshot, "never mutates"); `scheduledConvergenceReconciliation.ts:36-60`; mix integrity `scheduler/index.ts:133-140`. Schedulers run inside the single web process (`startSchedulersIfEnabled.ts`).
**Gap.** Up to 24 h to notice; results are log lines and a notification, not a tracked open-items list with ownership; a restart at 03:30 skips the run; a second instance would run it twice.
**Fix.** Persist each run and its discrepancies; show open discrepancies in the existing Conflict Center; run on a leader lock. **Effort:** M.

### S-11 — LAN edge covers 4 % of write routes and applies by hand · **high if relied upon** · LATENT (by design, documented)
**Evidence.** Coverage numbers in (b). Apply is an operator CLI with no scheduler (`docs/operations/factory-lan-edge.md:110`); any conflict blocks its whole stream until a human decides (`applyStagedEventOnce.mjs:53, 91-117, 169-172`); a single `siteId` + one shared HMAC secret per cloud (`edgeSyncReceiver.ts:52, 89`); staging requires clocks within ±300 s and answers a generic 401 otherwise (`edgeSyncStageProtocol.mjs:143`). **Version skew:** I found no runtime check that the LAN box and the cloud run the same build/schema — only versioned protocol strings (`factory-lan-voucher-stage/v1`, `.v1` event kinds) and a certification-time `BUILD_VERSION_MISMATCH` in `scripts/edge/certify-offline.mjs:143-151`. PC sync does require schema-version equality at runtime; the LAN edge does not. A cloud deploy during an outage means events captured by the old build are applied by new handlers.
**Scenario.** A two-day outage. The factory can journal, take POS cash and record pressing, but cannot run loading, dispatch, mix batches, bale stock entry, payroll or supplier payments (540 of 543 factory-production routes refuse with 423). On reconnection an operator must apply each stream by hand; one below-zero stock conflict on sale #37 holds the 400 sales behind it. If the LAN box drifted six minutes without NTP, staging fails with "auth failed".
**Impact.** The outage tolerance the architecture implies is not there for the factory's core workflows.
**Fix.** Either scope the promise down ("cash, journals and pressing survive") or invest in the factory-production families first; add a supervised auto-apply loop for conflict-free events with per-event (not per-stream) parking; report clock skew as its own error; plan per-site keys. **Effort:** XL.

### S-12 — Latent client defects if the flag is turned on as-is · **medium** · LATENT
- `localDrafts` is keyed by entity/mode/company/location, **not user** (`client/src/lib/offlineDraft.ts:26-28, 64-66`; schema `dbHelpers.ts:139`): on a shared till the next cashier is offered the previous cashier's draft.
- `refPool` (pre-allocated bale label numbers) has no company or user scope (`dbHelpers.ts:197`, `refPool.ts:16-36`): numbers fetched under company A are used after switching to B.
- B2 treats any non-409 4xx as terminal `rejected` and halts the whole queue (`durableOutbox.ts:245-253`); a 403 from an expired CSRF token or a 423 would park every later voucher until someone intervenes.
- Dexie has 11 schema versions; v7–v11 add stores without upgrade functions (fine), but the Dexie `ERPDatabase` registers no `versionchange`/`blocked` handling of its own (the pressing queue, a separate native database, does), so behaviour when an old tab holds the DB open during an upgrade is left to Dexie defaults and is untested.
- No `navigator.storage.persist()`, `storage.estimate()` or `navigator.locks` call anywhere in `client/src`; on iOS Safari script-writable storage is evicted after 7 days without use — unsynced operations would vanish.
- B1's `SAFE_PATTERNS` list (`offlineQueue.ts:84-231`) still reads as an approval list of 133 replayable endpoints, including payroll mark-paid, deletes and bulk operations, none of them idempotent. It is unreachable today; it should be deleted so it can never be re-enabled.
**Fix.** Add `userId` to drafts and `companyId` to the ref pool; classify 401/403/423/428 as "paused"; add a `versionchange` handler; request persistent storage and surface quota; delete B1. **Effort:** M.

### S-13 — WebSocket scope is captured once and sockets survive without a session · **low** · CONFIRMED
**Evidence.** `wsServer.ts:121-152`: a socket whose session is `missing` stays open with null scope and still receives unscoped messages; scope is not re-checked when a user's company access is revoked or the session expires. Messages carry topics only (chat is user-scoped), so the exposure is activity timing, not data.
**Fix.** Close sockets with no resolvable session; re-validate scope on a timer or on permission change. **Effort:** S.

### S-15 — The one live offline queue (pressing scans): late scans are dated at sync time; storage is not persistent; no cross-tab lock · **medium** · CONFIRMED (date), RISK (eviction, tab race)
**Evidence.**
- *Date attribution.* The server stamps `confirmedAt: now` and `productionDate = factoryLocalDate(now)` at the moment the queued scan is **received** (`server/routes/factory/recordPressingConfirmationTx.ts:33-37, 98-100`); `deviceCapturedAt` is stored but only displayed. Reports compute the production day from `confirmed_at` (`factoryPressingReportRoutesConditions.ts:23`, used at `factoryPressingReportRoutesReport.ts:31, 48`). `safeDeviceTimestamp` accepts any parseable date with no bounds (`factoryPressingConfirmationRoutesReceipt.ts:40-44`).
- *Durability.* The queue never requests persistent storage (no `navigator.storage.persist()` in `client/src`); the row is the only copy of the scan until it syncs. Unsynced rows are capped at 500 (`PRESSING_MAX_UNRESOLVED`) and wait for the *same* operator on the *same* device (`usePressingOfflineSync.ts`, "reconnect as the original company and operator").
- *Tabs.* No lease or `navigator.locks`; serialization is per tab only. Two tabs send the same `requestId`; the server answers one 201 and one 200-replayed, so there is no duplicate — but both tabs spend the request, and correctness depends on a single unique index.
- *Terminal 4xx.* Every 4xx other than 401/CSRF is terminal (`pressingConfirmClient.ts:97-99`). A 409 from the company-session guard (`COMPANY_SESSION_CHANGED`, A4) arriving in the small window after the pre-send actor check would mark a valid scan `rejected` (RISK — not reproduced).
**Scenario.** Wi-Fi in the pressing hall is down from 22:00 to 07:00. The night operator scans 180 bales; they sync when the day operator's tablet reconnects — but only if the night operator logs in again on that tablet. When they do sync, all 180 are counted in **tomorrow's** production date and in the morning hours, so the night shift's output is under-reported and the day's over-reported. If the tablet is a shared iPad that is cleared or not opened for a week, the scans are gone and the bales remain "not pressed" with no server trace.
**Impact.** Wrong per-day / per-operator production figures after any outage (payroll or incentive disputes if pay is output-based); silent loss is possible on storage eviction; unsynced work is invisible to supervisors because the server knows nothing about it.
**Fix.** Use `deviceCapturedAt` for `productionDate` when it is within a bound (not in the future, not older than e.g. 36 h, and not before the operator's session start), otherwise fall back to `now` and flag the row; call `navigator.storage.persist()` when the scanner opens and show the result; report the count/age of unsynced rows to the server on every successful request (a heartbeat) so supervisors see stuck devices; wrap the sync pass in `navigator.locks.request`; treat `COMPANY_SESSION_CHANGED` as "paused". **Effort:** S–M.

### S-14 — Verification gaps · **medium**
Tested well (file names under `tests/`): double submit and identity conflicts (`failure-mode-double-submit`, `central-posting-idempotency`, `operational-voucher-idempotency`, `voucher-path-request-boundary-postgres`), last-unit races (`concurrency-last-unit-pos-sale`, `-retail-sale`), offload/finalize/payroll concurrency, edge protocol, receiver, staging, outbox, apply and drills (≈138 files), PC change feed and snapshot, WS reconnect/hidden-tab/traffic (`tests/ui/use-ws-invalidation-recovery-paths`, `ws-invalidation-traffic`, `realtime-hardening`), cross-tab company switch (`tests/ui/company-cross-tab-sync`, `e2e/company-cross-tab.mjs`).
Not found: any lost-update test (there is nothing to test — S-02); recovery of a stranded `processing` guard; crash between business commit and response capture; unscoped/blanket broadcast on login; counterpart-company invalidation; multi-instance broadcast; real-device offline runs (the runbook says so itself); Dexie upgrade with a pending queue; storage eviction.

---

## (d) What is genuinely good

1. **Honest fail-closed posture.** The team recognised that generation-1 replay was unsafe and blocked it in code (`db.ts:38-40`, `offlineQueueHelpers.ts:43-47`, `offlineQueue.ts:233-236`) instead of shipping it. Offline stays off until certified.
2. **Exactly-once apply is done properly.** `applyStagedEventOnce.mjs:38-166`: cursor `FOR UPDATE`, strict `last+1` ordering, staged evidence re-validated, business effect, read-after-apply verification, receipt insert and cursor advance in **one transaction on one connection**; handlers bind drizzle to that same client (`paymentApply.ts:76`, 20+ handlers). A lost acknowledgement returns the stored receipt; divergent replays are refused. The one handler with its own transaction (POS sale) is documented and relies on `clientSaleId` dedupe. `browserSyncApply.ts:150-204` has the same shape.
3. **Signed, domain-separated, replay-bounded edge channel** with HTTPS enforcement, rate limits, and staging separated from applying.
4. **Writer fencing at the database** (epochs + triggers), not only in the app.
5. **Voucher numbering** is gapless, per company/type/year, allocated under a row lock inside the posting transaction (`voucherNumbering.ts:1-26`); LAN sales get a distinct `LAN-<site>-n` series and local ids a reserved range, so no collisions with cloud numbers.
6. **Central posting engine** with a unique (company, key) identity + payload fingerprint in the voucher's transaction, and the transaction-owned `withDurableFinancialOperation` as the right pattern to converge on.
7. **Client request identity** that survives reloads and is only released on a definite outcome; POS keeps one sale id across retries.
8. **Company-switch safety**: expected-company headers checked against a reloaded session, serialized switches, cross-tab reconciliation, socket re-scoping.
9. **Realtime design basics**: tenant-scoped, safe blanket default for unknown paths, debounce, hidden-tab deferral, jittered backoff, catch-up on reconnect, origin-echo suppression for scan patches, cross-instance cache invalidation via NOTIFY.
10. **Intercompany legs are atomic** (single database, single transaction) and linked trades are versioned.
11. **Daily convergence reconciliation** on a consistent snapshot, plus ratchets (`config/ratchets.json`) that stop identity coverage from regressing.
12. **Test volume and failure-mode focus** are far above average for this size of system.
13. **The pressing-scan queue is a correct small outbox** (A8): id minted and persisted before send, server unique index + in-transaction replay answer, receipt echo check, bounded backoff, auth pause, terminal rejections surfaced, per-operator partitioning. It is the template the wider offline mode should copy — and it is ~500 lines, against ~26,000 dormant.

---

## (e) Score: **56 / 100**

| Area | Weight | Score | Why |
|---|---|---|---|
| Client offline (as shipped) | 15 | 5 | One operation (pressing scan) works offline and is built correctly; everything else is off, draft autosave off, docs claim otherwise. Design quality of the dormant B2/B3 is high. |
| Idempotency / double submit | 20 | 13 | Core vouchers, POS, stock transfers strong; nine mechanisms, stranded-claim defect, unguarded FX/bale/waste creates. |
| Conflicts / concurrent edits | 15 | 5 | Row locks prevent corruption, but 95 % of edits are silent last-write-wins. |
| Edge ↔ cloud | 15 | 9 | Protocol and apply are excellent; 4 % route coverage, manual apply, not certified, not live. |
| Realtime | 15 | 10 | Solid client engine and safe defaults; login blanket storm, counterpart-company and background-writer gaps, single process, no disconnected indicator or polling fallback. |
| Derived-data consistency | 10 | 6 | Mostly transactional + daily reconciliation; swallowed mirror writes, boot repairs, 74 repair endpoints. |
| Verification | 10 | 8 | Very broad; missing the lost-update, stranded-claim and multi-instance cases, and any real-device offline evidence. |
| **Total** | 100 | **56** | |

Read the number as: **production online integrity ≈ 65/100, offline/edge promise as delivered ≈ 15/100, engineering quality of the dormant designs ≈ 80/100.**

### Priority order
1. S-06 (S) and S-08 (S) — one-day fixes with immediate effect.
2. S-03 (M) — unblock users and close the duplicate path.
3. S-05 (M) — identity on supplier FX, bale transfer, waste dispatch, mix batch.
4. S-02 (M→L) — version check on vouchers first.
5. S-07 (M) — NOTIFY fan-out, counterpart company, disconnected indicator.
6. S-15 (S–M) — pressing scans: capture-time dating, persistent storage, unsynced-device visibility.
7. S-01 / S-11 / S-12 — decide the offline strategy, correct `replit.md`, delete generation 1.

### Not verified (stated so nobody over-reads this report)
- No code was executed against a database; every "CONFIRMED" is a static end-to-end read. Frequencies (how often a guard row is stranded, how often mirrors drift) are not measured — production row counts in `voucher_path_request_guards` / `operational_voucher_requests` with `status='processing'` would settle S-03 in one query.
- `server/offline/factoryReplay` and most of the 20+ Phase 9 handlers were read at entry-point level only.
- The six extra routes in S-05 marked RISK, the S-15 `COMPANY_SESSION_CHANGED` race, and multi-instance behaviour (the deployment appears to be single-instance) are unproven.
