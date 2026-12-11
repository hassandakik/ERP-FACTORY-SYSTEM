# Full system audit — 9 December 2026

Audited commit: `47b15f7f` (main). Scope: 13,403 tracked files, about 1.9 million lines
(client 611k, server 631k, tests 537k, shared 35k, scripts 53k).

**Overall score: 52 / 100.**

The codebase is disciplined on the things it measures (zero type escapes, strict validation on
every write route, real database guards on the ledger). It is weak on the things the ratchets do
not measure, and right now nothing enforces the ratchets at all.

## How this was done

- Ran the real toolchain on main under Node 24: typecheck, production build, lint, every ratchet.
- Ten separate deep audits, one per area, each with file-and-line evidence. Their full reports
  are in this folder.
- The most serious claims were re-checked by hand (the code-agent route, the employee-group
  routes, GitHub Actions status, branch protection).
- Limits: static analysis, plus read-only Render metrics and deploy events for the backend
  audit. Nothing was run in a browser, on a phone, or against production data. No database was
  available, so query timings are not measured. The clone was shallow
  (96 commits), so history-based checks are partial.

## Scorecard

| Area | Score | Report |
|---|---:|---|
| CI and checks | 30 | [audit-ci.md](audit-ci.md) |
| Translation and RTL | 34 | [audit-i18n.md](audit-i18n.md) |
| God files and architecture | 43 | [audit-architecture.md](audit-architecture.md) |
| UI unification | 46 | [audit-ui.md](audit-ui.md) |
| Business-logic unification | 52 | [audit-unification.md](audit-unification.md) |
| Backend and database speed | 54 | [audit-backend-perf.md](audit-backend-perf.md) |
| Frontend speed | 54 | [audit-frontend-perf.md](audit-frontend-perf.md) |
| Synchronization | 56 | [audit-sync.md](audit-sync.md) |
| Mobile | 58 | [audit-mobile.md](audit-mobile.md) |
| Security | 58 | [audit-security-data.md](audit-security-data.md) |
| UI quality | 60 | [audit-ui.md](audit-ui.md) |
| Data integrity | 74 | [audit-security-data.md](audit-security-data.md) |

The overall figure is the plain average of the twelve.

## Toolchain results on main

| Check | Result |
|---|---|
| Typecheck | passes, 44 s |
| Production build | passes, 12 s; 594 assets, 22.9 MB raw, 6.0 MB gzip |
| First-page payload | 45 files, 2.17 MB raw, about 501 KB gzip |
| Lint | **fails**: 1 error (`server/services/intercompany/applyHistoricalOtwRehearsalTx.ts:34`) |
| Company-scope gate | **fails**: 3 unreviewed findings (judged not to be real leaks) |
| Layering ratchet | **fails**: raw fetch 613 vs 610, route-to-db 1,343 vs 1,338, module mocks 2,765 vs 2,751 |
| Translation baseline | **fails**: 3,079 actionable literals vs 2,520 allowed |
| UI-unification ratchet | **fails**: 8 new raw export downloads in the cutover panels |
| Type escapes, float money, untested money routes | pass, all zero |

All five failures arrived in the last few days, mostly through one 228-commit pull request that
merged with no checks.

## The findings that matter most

### 1. Nothing is guarding main (CI, 30)

- GitHub Actions has not run a job since 4 December. The last 1,000 runs are all
  `startup_failure`; earlier ones failed on the Actions spending limit.
- Main has no branch protection. The API says the plan does not support it.
- 13 of the last 295 merged pull requests had a green required check. Since 5 December, 56 of 56
  merged with no checks, at a median of 15 seconds after opening.
- Render deploys every commit on main and runs migrations at start. In four days there were two
  migration-number collisions and one pull request titled "production outage".
- When CI did work, a run took about 55 minutes and 200 billable minutes, and passed 8–33% of the
  time.

### 2. Three security holes to close this week (Security, 58)

- **Code agent in production.** `POST /api/chatbot/apply-patch` lets any company Admin or Owner
  write any file under the server's working directory, and a sibling route can push with the
  stored GitHub token. Confirmed in `server/routes/chatbot/registerChatbotPatchApplyRoutes.ts`.
- **Cross-company employee groups.** Update, delete and member-list routes take a group id with no
  company check. Confirmed in `server/routes/registerEmployeeGroupCrudRoutes.ts:98-121`.
- **WebSocket has no origin check** while production cookies are `SameSite=None`. Likely
  exploitable from another site; not tested live.
- Also: 213 write routes are open to every role, the chatbot ignores role and cost-visibility
  limits and sends unredacted data to three AI vendors, and login throttling trusts a spoofable
  header.

### 3. Translation is the weakest product area (34)

- English is rendered first, then a DOM observer rewrites text by matching English strings
  against 27 chained dictionaries. Only 608 strings use real keys, against 30,730 raw literals.
- Real coverage is about 63% of string occurrences (49% of distinct strings). The repo's own
  audit reports about 90% because it counts a string as covered if it merely appears in a
  dictionary file.
- Catch-all templates corrupt text: the POS sidebar reads "Additional pointof ofsale tools", and
  some toasts can show raw `${...}` code.
- Business data gets translated: an account named "Cash Sales" is rewritten in Arabic; a "No"
  cell becomes "Numéro" in French.
- 44% of the dictionary is machine output. In a 70-entry sample, about 54% of Arabic and 26% of
  French were wrong ("Sync Failed" became "Episode Five").
- Right-to-left: about 6,970 left/right utilities against 59 direction-neutral ones.
- Numbers, dates and plurals ignore the chosen language. Server messages, WhatsApp and email are
  English only.

### 4. God files were sliced, not fixed (Architecture, 43)

- The "0 god files" number is true and nearly meaningless. 3,146 of 8,489 application files
  begin with `// Extracted from ./X`; 965 say it was done to stay under the size cap.
- The modules are the same size as before: Settings is 181 files and 27k lines, Vouchers 127
  files, bale stock entry 102, Payroll 82.
- `usePayrollState` holds 77 `useState` calls and returns 154 values. One component takes 72
  props. 289 functions return bags of 30 or more properties.
- 1,308 functions are 200 lines or longer; 1,194 have complexity of 20 or more. Lint has no
  length or complexity rule.
- Routes hold the business logic: 319k lines (51% of the server) and 5,892 database call sites,
  against 3,185 in services.
- Five Vite plugins rewrite application source at build time (72 rewrites). Tests do not run
  them, so tests and production run different code.
- 14 stacked `window.fetch` patches; 4,765 hard-coded `/api/` strings; no client API layer.

### 5. Business logic is half unified (52)

- Ledger posting is genuinely unified: one engine, about 184 call sites. 63 direct
  `voucher_entries` writers still bypass it; database triggers catch those.
- Stock is not. ERP's `adjustInventory` has 33 callers and 32 direct writes go around it.
  Factory has no helper: 90 direct write sites on bales, 36 on raw stock.
- A Factory transaction is written to three places (ledger, daybook, customer balances) and
  reconciled afterwards.
- 15 tables have two or three schema definitions with different columns. The old `suppliers`
  definition lacks `company_id` and 28 server files still use it.
- Two exchange-rate stores with opposite conventions (ERP divides, Factory multiplies).
- 98 files sum the ledger themselves; 50 use the balance engine.
- Seven permission stores and 275 inline role checks sit behind the one route manifest.
- The three "unification certified" scripts only check that files and strings exist.

### 6. Speed (Frontend 54, Backend 54)

- Production restarts about 24 times a day: 85 deploys in 78 hours, one per commit to main, 8 of
  them failed at start. Each restart drops every live connection, and two competing shutdown
  handlers can fail requests in flight.
- `render.yaml` does not describe what runs. It declares a 320 MB heap and a 256 MB database;
  live is a 2 GB web instance and a 1 GB database. Load is light (web CPU peaks at 4%), so the
  problems are per-request latency, growth with data, and restarts, not saturation.
- Every request pays 5–8 database round trips before its handler starts (session, roles,
  permissions, settings, session touch). Nothing is cached between requests.
- 309 read paths query inside a loop. A 5,000-line ledger month fires 5,000 queries at a pool
  of 8.
- "Pagination" on six endpoints slices an array the handler already loaded. Callers with no page
  parameter silently get the first 100 rows.
- 336 of 720 foreign keys have no index. There is no trigram index behind 74 wildcard searches.
- The database schema (454 KB) ships to the browser because of one import. ExcelJS (930 KB) is a
  static dependency of 42 chunks; opening Vouchers needs 3.2 MB of JavaScript.
- About 21 requests in six sequential steps run before a page asks for its own data.
- 44% of write endpoints make every open tab in the company refetch everything. An idle tab
  sends about 12.7 requests a minute.
- The blocking stylesheet is 758 KB; 27% is duplicated colour fallbacks.

### 7. Synchronization (56)

- Offline-first is documented but switched off. `OFFLINE_MODE_ENABLED` is a hard-coded `false`.
  About 26k lines of sync code and 138 test files are dormant.
- Only 13 of 246 edit routes check a version. Payment, receipt and journal edits overwrite each
  other silently.
- Two idempotency guards leave rows stuck in `processing` after any server error. The same retry
  is then refused forever and there is no tool to clear it.
- Supplier FX transfers, bulk FX settlement, bale transfers and waste dispatches have no
  server-side duplicate protection.
- Every login makes every connected browser in every company refetch everything.
- The one live offline queue (pressing scans) is well built, but dates late scans at sync time,
  so an overnight outage moves output to the next day.

### 8. UI and mobile (UI quality 60, UI unification 46, Mobile 58)

- 232 raw tables in 197 files against 337 using the shared table. Retail has 21 raw and none
  shared. No list is virtualized outside three screens.
- 86% of dialog forms have no form element and no validation library.
- Payment is red on one page and green on another. 29 files hold their own colour maps.
- 234 local number and date formatters. The user's date-format setting is honoured in 74 files.
- 53% of queries show nothing useful when they fail. 207 icon-only buttons have no accessible
  name. 38 destructive actions may lack a confirmation.
- Several "canonical" components have no users at all.
- The native apps cannot scan (no camera permission), Android Back exits the app, and there is no
  native path for export, print or share. CI never builds them.
- The mobile "certification" covers 61 of about 125 ERP routes, and none of the accounting pages.
- 314 of 336 number fields open the wrong keyboard. 42% of tables have a phone layout.

### What is good

- Zero `any`, zero lint suppressions, zero float money.
- All 1,348 write routes have strict input schemas. Undeclared routes return 404.
- The ledger is protected in the database: balanced-voucher trigger, closed-period guards,
  append-only hash-chained audit log, row security on 55 core tables.
- No client-to-server or shared-to-app imports; only two runtime import cycles.
- One responsive UI, one toast system, no `window.confirm`, near-complete dark mode.
- 298 lazy route boundaries and sound query defaults.
- Intercompany postings are atomic; voucher numbering is gapless under a lock.

---

## Fix plan, easiest to hardest

Effort is for one focused engineer or agent stream. Phases 2 onward can run in parallel streams.
The projected scores are estimates, not measurements.

### Phase 0 — Stop the bleeding (hours to 3 days) → about 58

Each item is under a day.

| # | Fix | Area |
|---|---|---|
| 0.1 | Gate the code-agent write, push and repo-URL routes off in production; rotate the stored GitHub token | Security |
| 0.2 | Add the company check to the four employee-group routes | Security |
| 0.3 | Add an origin check to the WebSocket upgrade | Security |
| 0.4 | Fix the lint error; review the 3 company-scope findings | CI |
| 0.5 | Move the 8 cutover panels onto the shared export and API helpers so the UI and layering ratchets pass | UI |
| 0.6 | Turn off auto-deploy on Render; deploy only a commit that passed the gate | CI |
| 0.7 | Fix GitHub Actions (spending limit, then the startup failure) or pick one enforced replacement gate | CI |
| 0.8 | Stop direct pushes to main; move the repo to a plan with branch protection | CI |
| 0.9 | Add a check that fails on duplicate migration numbers | CI |
| 0.10 | One shutdown path that drains requests before closing the database pool; make `render.yaml` match what runs | Speed |
| 0.11 | Delete the catch-all translation templates and the entries containing raw `${` | Translation |
| 0.12 | Stop the translator rewriting table cells, select options and other data | Translation |
| 0.13 | Scope the login broadcast to the user's own sessions | Sync |
| 0.14 | Fix the `/api/user-preferences` topic typo; pause the heartbeat in hidden tabs; stop the year-round Christmas poll | Speed |
| 0.15 | Correct `replit.md`: offline mode is off | Docs |

### Phase 1 — Quick wins (1 to 2 weeks) → about 66

Each item is one to three days.

| # | Fix | Area |
|---|---|---|
| 1.1 | Break the schema import in `shared/erpRouteAccess.ts` so the schema leaves the client bundle | Speed |
| 1.2 | Load ExcelJS on demand inside `lib/excelHelper.ts` | Speed |
| 1.3 | Load the translator lazily in the two mobile nav sheets | Speed |
| 1.4 | Fix `manualChunks` so the login page stops loading every icon and Radix | Speed |
| 1.5 | Remove the duplicated colour fallbacks from the stylesheet | Speed |
| 1.6 | Memoise the seven app-wide context values; scope `watch()` in both voucher forms | Speed |
| 1.7 | Add the missing foreign-key indexes, `(company_id, created_at)` on logs, and trigram indexes for search | Speed |
| 1.8 | Cache role and permission maps for 15–30 s; stop touching the session on every response; serve static files before the session | Speed |
| 1.9 | Add lock and idle-transaction timeouts | Speed |
| 1.10 | Add a reaper and an admin view for stuck idempotency rows | Sync |
| 1.11 | Add request identity to supplier FX, bulk FX, bale transfer and waste dispatch; number waste inside the transaction | Sync |
| 1.12 | Validate the `X-Client-Date` header against a sane window | Sync |
| 1.13 | Date pressing scans at capture time; request persistent storage | Sync |
| 1.14 | One `NumericInput` with the right keyboard; codemod the 314 number fields | Mobile |
| 1.15 | Fix safe-area padding in landscape and the double bottom padding | Mobile |
| 1.16 | Add camera permissions to Android and iOS; install the Back-button handler; fix app name and version | Mobile |
| 1.17 | Accessible names on the 207 icon buttons; confirmations on the 38 destructive actions; disable the 31 buttons while saving | UI |
| 1.18 | One global query-error surface so failed queries are visible | UI |
| 1.19 | One status and voucher-type colour map; delete the 29 local ones | UI |
| 1.20 | Throttle on the real client address; restrict localhost CORS to development; raise the password minimum | Security |
| 1.21 | Review the 213 any-role write routes, starting with company settings and payroll | Security |
| 1.22 | Add a test that fails when a translation changes text but contains no target-language letters | Translation |
| 1.23 | Delete the dead storage duplicates, orphans and the unused canonical components | Architecture |

### Phase 2 — Medium (2 to 6 weeks, in parallel streams) → about 75

| # | Fix | Area |
|---|---|---|
| 2.1 | Rebuild the gate: a 10-minute pull-request check (typecheck, lint, ratchets, affected tests) and the full suite on merge or nightly | CI |
| 2.2 | Type-check the tests; add type-aware lint rules such as unhandled promises; lint `scripts/` | CI |
| 2.3 | Add function-length, complexity, prop-count and return-bag ratchets so new code cannot repeat the slicing | Architecture |
| 2.4 | Put the migration job in the required set; add backup-then-migrate and a post-deploy smoke test | CI |
| 2.5 | Delete the 790 stale registered workflows and the unreferenced scripts | CI |
| 2.6 | Fix the top 15 query-in-loop read paths (ledger report, container export, credit notes) | Speed |
| 2.7 | Real SQL pagination on the six bridged endpoints; make truncation explicit | Speed |
| 2.8 | Stream Excel exports from a cursor | Speed |
| 2.9 | One bootstrap endpoint to replace the 21-request startup waterfall; one query-key factory | Speed |
| 2.10 | Map the 204 unmapped write URLs to realtime topics | Speed |
| 2.11 | Version checks on voucher, payment, receipt and journal edits | Sync |
| 2.12 | Fan realtime out through the existing LISTEN/NOTIFY channel; notify the counterpart company; show a disconnected indicator | Sync |
| 2.13 | Native export, print and share through Capacitor; build the apps in CI; test iOS sign-in on a real phone | Mobile |
| 2.14 | Phone card layouts for the 53 widest tables; extend mobile certification to every route with WebKit | Mobile |
| 2.15 | One table component; migrate the 232 raw tables, Retail first | UI |
| 2.16 | One dialog-form pattern with validation; migrate the 192 dialog forms | UI |
| 2.17 | One formatter module tied to the user's language and date setting; remove the 234 local ones | UI |
| 2.18 | Enforce role and cost visibility in the chatbot; redact data sent to AI vendors | Security |
| 2.19 | Clean orphan rows and validate the 24 `NOT VALID` constraints | Data |
| 2.20 | Replace the spreadsheet parser used on uploads | Security |
| 2.21 | Human review of the 8,326 machine-translated entries; one glossary to settle the 321 conflicts | Translation |
| 2.22 | Web-vitals collection and slow-query logging that names the query | Speed |

### Phase 3 — Hard (1 to 3 months) → about 85

| # | Fix | Area |
|---|---|---|
| 3.1 | Move translation to real keys: extend `t()` with interpolation and plurals, codemod the 30,730 literals module by module, then delete the DOM translator | Translation |
| 3.2 | Server returns message codes, not English; WhatsApp, email, PDF and Excel follow the user's language | Translation |
| 3.3 | Codemod the 6,970 left/right utilities to direction-neutral ones; add the Radix direction provider; mirror icons | Translation |
| 3.4 | A typed client API layer generated from shared contracts; replace the 4,765 URL strings and the 14 fetch patches with one pipeline | Architecture |
| 3.5 | Remove the five build-time source-rewriting plugins by making the changes in source | Architecture |
| 3.6 | Route the 32 direct ERP stock writes through `adjustInventory`; build the equivalent helper for Factory bales and raw stock | Unification |
| 3.7 | Route the 63 direct `voucher_entries` writers through the posting engine | Unification |
| 3.8 | Reports read from the balance and stock engines; one net-position rule set | Unification |
| 3.9 | Finish permissions V2; collapse the seven stores; remove the 275 inline role checks | Unification |
| 3.10 | Real theme tokens instead of colour aliasing; retire the 34 page stylesheets | UI |
| 3.11 | Paginate the 155 unbounded list endpoints; virtualize long tables; move export work to a worker | Speed |
| 3.12 | Extend row security to the 370 uncovered tenant tables; separate the runtime database role from the migration owner | Data |

### Phase 4 — Hardest (3 to 6 months and beyond) → 90+

| # | Fix | Area |
|---|---|---|
| 4.1 | Recompose the god modules properly, one at a time: Payroll, location inventory, POS, stock items, Settings, Vouchers, raw-stock offload | Architecture |
| 4.2 | Move business logic out of `server/routes` into services; end the step-chaining pattern | Architecture |
| 4.3 | Restructure the 20 directories of 100+ files into feature folders | Architecture |
| 4.4 | One definition per table; merge the forked supplier, worker, product and container masters | Unification |
| 4.5 | One exchange-rate store with one convention | Unification |
| 4.6 | Derive the Factory daybook and customer balances from the ledger instead of writing three times | Unification |
| 4.7 | Decide offline: delete the 26k dormant lines, or ship it using the pressing-scan outbox as the template | Sync |
| 4.8 | Make the server safe to run on more than one instance | Speed |

## Decisions needed from the owner

1. **GitHub plan and Actions budget.** Branch protection and CI both need a paid plan or a
   raised spending limit. Without one, pick the replacement gate in 0.7.
2. **Deploy cadence.** Item 0.6 trades instant hot fixes for about 24 fewer restarts a day.
3. **Native apps.** Keep them (about two weeks to make them work) or retire them and rely on the
   installable web app.
4. **Offline mode.** Ship it or delete it.
5. **Code agent.** Remove it from production entirely, or keep it behind a super-admin flag on a
   non-production host.
