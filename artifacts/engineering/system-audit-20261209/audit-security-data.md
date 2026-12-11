# Security, Tenant Isolation and Data Integrity Audit — ERP-FACTORY-SYSTEM

Commit audited: `47b15f7f` (main, shallow clone: 96 commits reachable). Read-only static audit; no database or running app was available.
Confidence classes: CONFIRMED (traced statically through middleware order to handler and query), LIKELY (code path confirmed, one link not provable statically), NEEDS-RUNTIME-CHECK.
Effort: S ≤1 day, M ≤1 week, L ≤1 month, XL >1 month.

STATUS: FINAL.

Limits of this audit: no runtime verification (browser cookie behaviour, actual Postgres role attributes in the cloud, live data violating NOT VALID constraints); git history is shallow, so the committed-secret scan covers the tracked tree plus 96 commits only; the project's typecheck/lint/test suites were not run by instruction.

---

## (a) Metrics

| Metric | Value | Source |
|---|---|---|
| Routes declared in `config/route-access-manifest.json` | 2,609 | node analysis of manifest |
| Auth mode: session / public / signed-token / service-token / inherited | 2,596 / 7 / 2 / 1 / 3 | manifest |
| Session routes whose guard chain lacks `requireAuth`/`requireLogin` | 0 | manifest `guards` field |
| Manifest enforced at runtime? | YES — undeclared `/api/*` path returns 404 before any handler | `server/security/access/manifestAccessBoundary.ts:171-262` |
| Routes with `roles:"any"` + `permission:"none"` + no policy | 396 (213 are writes) | manifest |
| Write routes with a strict Zod `validateRequest` schema | 1,348 / 1,348; strictness asserted at registration | `scripts/audit-write-validation.mjs`, `server/lib/validateRequest.ts` |
| **Sampled routes manually traced** | **34** (target was 40; budget cut) | manual |
| — authentication present | 34 / 34 (100%) | |
| — company filter correct | 30 / 34 (88%); the 4 gaps are all employee/worker-group routes | |
| — role/permission adequate for the action | 27 / 34 (79%) | |
| Route handlers with `:id` and an id-only `WHERE` | 189; 2 with no company marker in handler (both covered by manifest policy / pinned company) | own heuristic |
| Storage functions keyed only by id | 53; 122 route call sites; 27 without a nearby company check, reviewed manually | own scan |
| Tables / with `company_id` / with RLS ENABLE+FORCE | 550 / 420 / 55 | `migrations/0001`–`0055` |
| `company_id` tables protected by app-layer filters only | 370 (88%) | computed |
| `company_id` tables with no FK to `companies` | 168 of 420 | computed |
| Tables with nullable `company_id` | 14 | computed |
| RLS maintenance-scope elevations | 9 call sites, 0 in `server/routes` | grep |
| Constraints: PK / FK / CHECK | 550 / 756 / 457 | migrations |
| `NOT VALID` constraints never validated | 16 FKs + 8 CHECKs; 0 `VALIDATE CONSTRAINT` statements in any migration | grep |
| Money column types | 0 float/real; 12 distinct `numeric(p,s)` shapes; 19 unconstrained `numeric`; 20 text-typed money-like columns | migrations |
| Timestamp columns | 514 `timestamp without time zone` vs 277 `timestamptz`; no `TZ` pinned in `render.yaml` or LAN compose | migrations |
| Raw SQL sites (repo scanner) | 1,468: 742 auto-verified, 726 reviewed allowlist, 0 outstanding; ~10 riskiest dynamic sites re-checked by hand, no injection found | `scripts/verify-raw-sql-allowlist.mjs`, `docs/security/raw-sql-allowlist.json` |
| XSS sinks in client | 0 real `dangerouslySetInnerHTML`, 3 `innerHTML` (static content) | grep |
| Repo's own company-scope audit at HEAD | **FAILS**: exit 1, 3 unreviewed findings, 49 reviewed; registry holds 52 accepted reviews | `node scripts/audit-company-scope.mjs --fail-on-findings` |
| Repo's security-posture script | 16/16 pass — all are source-presence checks | `scripts/audit-security-posture.mjs` |
| Dependency-audit allowlist (`ACCEPTED`) | 0 entries; blocks high + critical only | `scripts/verify-dependency-audit.mjs:39` |
| GitHub Actions `uses:` pinned by 40-hex SHA | 215 / 215; untrusted `${{ }}` in `run:` = 0 | own scan |
| Unscoped WebSocket broadcasts | 0 of 6 `broadcast()` call sites | grep |
| Committed secrets in tracked tree | none found (`.env.production` is 2 comment lines) | git grep with redaction |

---

## (b) Findings — Security and tenant isolation

### SEC-01 — In-app "Code Agent" lets any company Admin/Owner write arbitrary files on the production server and push with the stored GitHub token
- Severity: **Critical** · Confidence: **CONFIRMED** (static)
- Evidence:
  - `server/routes/chatbot/registerChatbotPatchApplyRoutes.ts:36-123` — `POST /api/chatbot/apply-patch`, guards `requireAuth > requireNonPOS > requireRole("Admin","Owner")`; writes `req.body.newContent` to `resolveWorkspacePath(filePath)` with `fs.writeFileSync`. No `NODE_ENV` gate, no feature flag, no password re-confirmation. History logging failure is swallowed as non-fatal (`:105`), so the write can succeed without a trail.
  - `server/lib/codeAgentTools.ts:14,22-31` — `WORKSPACE_ROOT = process.cwd()`; the only restriction is "inside cwd". No extension or directory allowlist; `dist/`, `node_modules/`, `server/`, `.git/` are all writable.
  - `server/startup/staticServing.ts:22-30` — the SPA is served from `dist/public`, inside cwd (`package.json:66`).
  - `server/routes/chatbot/patches.ts:68-160` — `POST /api/chatbot/git-push` runs `git add/commit/push` with the token from `system_settings` / `GITHUB_TOKEN`.
  - `server/routes/chatbot/github-settings.ts:59-104` — `PATCH /api/chatbot/github-settings` (Admin/Owner/Developer of any company) overwrites the GLOBAL `system_settings` rows `github_repo_url` / `github_token`; `repoUrl` has no scheme/host allowlist. `server/lib/githubPush.ts:44-55,107` attaches the stored token as the URL username for whatever host is configured; `git push <repoUrl>` has no `--` separator.
  - Manifest: `POST /api/chatbot/apply-patch` roles `Developer, Admin, Owner`, permission `none`, no policy.
- Impact: Admin and Owner are per-company roles. One company's Admin/Owner can (1) create or replace same-origin files under `dist/public`, which the CSP (`script-src 'self'`) trusts and which are served to every company's users; (2) replace server-side files that take effect on the next lazy import or restart; (3) repoint the global repo URL so the stored GitHub credential is sent to a host of their choosing; (4) push commits to the source repository. This crosses every tenant boundary and the RLS layer.
- Fix: remove the code-agent write/push routes from the production build, or hard-gate them on `NODE_ENV !== "production"` + Developer-only + an explicit env switch. If kept: directory allowlist excluding `dist`, `node_modules`, `.git`, dotfiles; host allowlist (`github.com`) and `--` before the remote argument; GitHub settings Developer-only; `requirePasswordConfirmation`; fail closed when the history row cannot be written; rotate the stored GitHub token.
- Effort: S (disable) / M (harden)

### SEC-02 — Cross-tenant IDOR on employee/worker groups (read, modify, delete, take over)
- Severity: **High** · Confidence: **CONFIRMED** (static)
- Evidence:
  - `server/routes/registerEmployeeGroupCrudRoutes.ts:98-105` `PATCH /api/employee-groups/:id` → `storage.updateEmployeeGroup(id, req.body)`; no company check. Schema at `:29-38` accepts `companyId: z.number()` and the body goes straight to `.set(updates)` (`server/storage/employees.ts:41-51`), so a group's `company_id` can be rewritten.
  - `:107-114` `DELETE /api/employee-groups/:id` → `storage.deleteEmployeeGroup(id)` (`server/storage/employees.ts:53-56`, id only).
  - `:116-123` `GET /api/employee-groups/:id/members` → employee code, names, email, department of any group id (`server/storage/employees.ts:72-87`, join has no company predicate).
  - `server/routes/employeeGroupRoutes.ts:86-93` `DELETE /api/worker-groups/:id` → same unscoped delete.
  - `registerEmployeeGroupCrudRoutes.ts:125-145` add-member checks the group's company but not the employee's.
  - Manifest: all eight routes `roles:"any"`, `permission:"none"`, no policy. `employee_groups` / `employee_group_members` have no RLS policy.
- Impact: any signed-in user of company A can enumerate ids to read staff PII of company B, delete B's payroll groups, or move them into A.
- Fix: load the group with `and(eq(id), eq(companyId, sessionCompany))` in all four handlers; drop `companyId` from the update schema and never spread `req.body` into `.set()`; verify the employee's company on add; add RLS to both tables; require an HR/payroll permission key.
- Effort: S

### SEC-03 — 213 write routes are callable by every role; several change company-wide configuration or payroll
- Severity: **High** · Confidence: **CONFIRMED** for the cited routes; breadth across all 213 is LIKELY (not each one was traced)
- Evidence: manifest entries with `"roles":"any","permission":"none"`, no policy, and no in-handler role check:
  - `server/routes/registerBaleReprintAndSettingsRoutes.ts:153-172` `POST /api/company-settings` — any role sets `timezone`, `netPositionAdjustment`, `parentCreditAccountId`, `spPosPayableAccountId`, `spPosProfitAccountId`, `spPosProfitBaselineDate`, invoice footer (`shared/schema/common.ts:160-194`).
  - `server/routes/payroll/worker-stats-advances/deductionsRoutes.ts:78-108` `POST /api/payroll/workers/:id/deductions` — any role creates payroll deductions; `workerId` not checked against the company.
  - `server/routes/factory/registerInsuranceMemberRoutes.ts:97-200` — insurance member create/update/toggle/delete (also renames / soft-deletes ledger accounts).
  - Also: bale products, production bale delete/status, bale transfers, dashboard account lists, file folders, WhatsApp schedules, SP containers/prepaid, container-tracking settings.
- Impact: a POS cashier or restricted Manager can alter settings that drive financial reports and payroll inputs. The only blanket write guards are View Only and Create Only.
- Fix: default-deny in the manifest validator — a write rule must declare a role allow-list or a permission key (fail the manifest test otherwise); then classify the 213 routes, starting with company-settings, payroll and insurance.
- Effort: M

### SEC-04 — Cross-site WebSocket hijacking: `/ws` has no Origin check while production cookies are `SameSite=None`
- Severity: **High** · Confidence: **LIKELY** (code path confirmed; browser third-party-cookie behaviour NEEDS-RUNTIME-CHECK)
- Evidence: `server/wsServer.ts:101` `new WebSocketServer({ server, path: "/ws" })` — no `verifyClient` / Origin validation; session resolved from the cookie on connect (`:52-93`); unauthenticated sockets are not closed. `render.yaml:66-67` sets `CAPACITOR_ENABLED=true`, so `server/startup/sessionMiddleware.ts:49` issues `SameSite=None`. The HTTP origin guard does not run on upgrades. Authenticated sockets accept remote-support messages (`server/wsServerHelpers.ts:106-124`).
- Impact: a page on another origin opened by a signed-in user can open the socket as that user, receive that user's chat messages and company invalidation topics, and speak the screen-feed / remote-control protocol with the victim's role.
- Fix: validate `Origin` in the upgrade handler with the same trusted-host logic as `originGuard`; re-check session validity (idle/absolute timeout, credential version) on upgrade; close sockets on logout, company switch and credential change.
- Effort: S

### SEC-05 — Chatbot bypasses role and cost-visibility controls, exposes source code, and sends unredacted ERP data to three LLM vendors
- Severity: **Medium-High** · Confidence: **CONFIRMED** (static)
- Evidence:
  - `server/lib/aiActionPermission.ts:33-50` — "read" tier = any chatbot-enabled user of any role. `server/routes/chatbot/messages.ts:53-90` calls `chat()` with only `companyId`.
  - `server/runChatWithProviders.ts:106-112`, `server/chat/promptsBuildSystemPromptSections.ts:55-97`, `server/chat/erpContext.ts:124-232` — cost, profit, margin, employee balances, customer/supplier phone numbers go into the prompt; no role, `fld_cost_price` or `hiddenErpCostFields` filter in `server/chat`.
  - `server/runChatWithProviders.ts:87-93` — `code_read` / `code_edit` intents chosen by regex on the message with no role check; `server/chat/codeAgentContext.ts:46-90` reads project source files, greps the tree, lists directories.
  - Providers: Gemini, OpenAI, xAI (`server/chat/aiProviders.ts:22-35`), no redaction step. `docs/security/security-privacy.md:25,45-48` states no data goes to third parties.
- Impact: a low-privilege user with chatbot access can obtain cost/profit/payroll figures the API hides from them and can read server source. PII and financials leave to external processors, contradicting the privacy document. ERP free text is concatenated into the system prompt (prompt-injection surface; mitigated because writes are drafts needing human approval).
- Fix: pass role and permission context into `chat()`; build context through the same field filters as the API; restrict code intents to Developer and non-production; add a minimisation/redaction layer; correct the privacy document; delimit ERP data as untrusted.
- Effort: M

### SEC-06 — Spreadsheet parser swap hides, but does not fix, the SheetJS advisories
- Severity: **Medium** · Confidence: **CONFIRMED** (version); exploitability of specific advisories NEEDS-RUNTIME-CHECK
- Evidence: `package.json:219` `xlsx-js-style ^1.2.0`; the bundled library identifies itself as SheetJS `0.18.5` (2022 build). The SheetJS prototype-pollution and ReDoS fixes landed in later releases (0.19.3, 0.20.2). `.agents/memory/spreadsheet-security-dependency-boundary.md` records the swap as the remediation. `npm audit` keys advisories on the package name `xlsx`, so the gate cannot see the fork. Server parses uploads with it: `server/routes/git/spGitTrackingImportRoutes.ts:109`, `server/routes/git/registerGitExcelImportRoutes.ts:54`, `server/routes/factory/products/registerBaleImportValidationRoute.ts:29`, `server/routes/factory/products/productImportRoutes.ts:65` (20 read sites server + client).
- Impact: an authenticated uploader may trigger prototype pollution or CPU exhaustion in the single Node process that serves all tenants.
- Fix: parse uploads with `exceljs` (already a dependency) or a current SheetJS build; keep `xlsx-js-style` for write-only styling; parse in a worker with size, row and time limits.
- Effort: M

### SEC-07 — Throttling is keyed on a client-controlled header; no lockout; no second factor; weak password floor
- Severity: **Medium** · Confidence: **CONFIRMED** (static)
- Evidence: `server/routes/auth/coreAuthRoutes.ts:52-53` and `server/middleware/apiRateLimit.ts:42-46` key on the left-most `X-Forwarded-For` value; with `trust proxy = 1` (`server/index.ts:113`) that value is client-supplied. No per-username counter or lockout. `LOGIN_RATE_LIMIT_MAX` is env-tunable with no production ceiling. Minimum password length 6 (`coreAuthSessionRoutes.ts:104`, `registerUserAccountRoutes.ts:117`). Passkeys optional, no TOTP. Unknown username returns before bcrypt (`coreAuthRoutes.ts:70-71`) — username timing oracle.
- Fix: key on `req.ip`; add per-username and global failure counters with backoff; minimum 10–12 characters plus a breached-password check; require passkey/TOTP for Developer/Admin/Owner; dummy bcrypt compare for unknown users.
- Effort: S–M

### SEC-08 — Credentialed CORS and origin-guard exemption for `http(s)://localhost` are unconditional
- Severity: **Medium** · Confidence: **CONFIRMED** (static); exploitability depends on local software
- Evidence: `server/middleware/capacitorCors.ts:12-27` echoes `Access-Control-Allow-Origin` + `Allow-Credentials: true` for `http://localhost`, `https://localhost`, `capacitor://localhost`, `ionic://localhost` on every deployment and reflects requested headers. `server/security/originGuard.ts:62-70` passes the same origins for writes.
- Impact: anything able to serve a page at `http://localhost` on a user's device gets full API access as that user, including fetching the CSRF token.
- Fix: allow only the native-scheme origins and only when `CAPACITOR_ENABLED=true`; drop `http://localhost`; move the native app to token auth so browser cookies can return to `SameSite=Lax`.
- Effort: S

### SEC-09 — The repo's own security gate is red on main; the gates are heuristics or presence checks
- Severity: **Medium** (process) · Confidence: **CONFIRMED**
- Evidence: `node scripts/audit-company-scope.mjs --fail-on-findings` → exit 1, 3 unreviewed findings. It is the first command of `npm run check:security` (`scripts/run-program-6-focused-security-checks.mjs:7`), the "Focused security readiness" job in `.github/workflows/security.yml`.
- Assessment of the three sites — **none is a real cross-company leak**:
  - `server/services/accounting/accountMigration/statementHandoverPreview.ts:71-83`, `server/services/intercompany/linkedReceiptLocalCharges.ts:61-64`, `server/services/intercompany/propertiesFreightHandover.ts:61-71` each query by a ledger-account id that was already loaded with a company predicate (for example `eq(ledgerAccounts.companyId, …)` with `FOR UPDATE`) inside a scoped transaction, and the tables involved are RLS-protected.
- What the script verifies: (1) a file reading `req.body|query.companyId` contains one of 16 marker strings anywhere in the file; (2) SQL touching 14 "high-risk" tables mentions `company_id`; (3) a file doing `.from(<high-risk table>)` mentions `companyId` anywhere. It cannot see the SEC-02 class and covers 14 of 420 tenant tables. `scripts/audit-security-posture.mjs` (16/16 pass) checks that certain strings exist in source, not that behaviour is correct.
- Impact: "closed" security programmes rest on a gate that is failing at HEAD (so merges do not wait for it) and that would not have caught the confirmed IDOR.
- Fix: make the Security workflow a required check for main (including the local-merge path); register or annotate the 3 sites; replace the heuristic with a test asserting that every non-RLS tenant-table access goes through a company-bound helper.
- Effort: S (gate) / M (better test)

### SEC-10 — RLS depends on the runtime DB role; LAN edge connects as cluster superuser; runtime role equals migration owner
- Severity: **Medium** · Confidence: **CONFIRMED** for LAN compose; **NEEDS-RUNTIME-CHECK** for the cloud role
- Evidence: `deploy/lan/compose.yaml:8-10,44-46` — app `PGUSER: erp_edge` is the image's `POSTGRES_USER` (superuser bypasses RLS even with FORCE). `deploy/lan/prepare-restricted-role.sql` creates the restricted role as NOLOGIN preparation only. `package.json:66` runs `scripts/db/migrate.mjs deploy` with the same `DATABASE_URL` as the server at every start. No boot assertion that `rolsuper` / `rolbypassrls` are false.
- Impact: on LAN the database tenant layer and audit triggers are advisory; in the cloud, any SQL-injection or code-write primitive (see SEC-01) can set the maintenance GUC, drop triggers or alter audit tables.
- Fix: separate the migration owner from a least-privilege runtime login (no DDL, NOBYPASSRLS, no UPDATE/DELETE on audit tables); assert it at startup; finish the restricted-role rollout on LAN.
- Effort: M

### SEC-11 — One secret signs and encrypts everything; repair-token expiry is optional
- Severity: **Low-Medium** · Confidence: **CONFIRMED**
- Evidence: `SESSION_SECRET` is used for session cookies (`sessionMiddleware.ts:33`), repair tokens (`server/services/factory/repairToken.ts:65-73`), retail discount approvals (`retailDiscountApproval.ts:83`), cursors (`server/lib/continuousCursor.ts:16`), report-builder tokens (`reportBuilderRouteSupport.ts:136`) and as the AES-GCM key source for the stored GitHub token (`server/routes/chatbot/_helpers.ts:10-14`). `verifyRepairToken` enforces expiry only when the payload carries `expiresAt` (`repairToken.ts:108`); no purpose/audience field.
- Good: production refuses the dev fallback key; HMAC-SHA256; constant-time compare.
- Fix: per-purpose keys via HKDF with labels; make `expiresAt` and `purpose` mandatory; document rotation (rotating today invalidates the encrypted GitHub token).
- Effort: S

### SEC-12 — Remote support: controller-initiated with no server-side consent step for the target
- Severity: **Medium** · Confidence: **LIKELY** (server confirmed; client UX not fully traced)
- Evidence: `server/services/remoteControlSessionService.ts:124-206` — a Developer/Admin/Owner/Manager (`remoteControlSessionServiceHelpers.ts:136`) creates an `active` session against a target user's tab; no accept/deny state. Mouse and keyboard control are unlocked by the controller re-entering the controller's own password (`server/services/remoteControlCommandService.ts:60-86`). Developer may select a tab in any company. State is in process memory.
- Good: 10-min default / 15-min max, heartbeats, target can stop (`remoteControlSessionRoutes.ts:102-116`), tenant gate for frames (`screenFeedTenantGate.ts`), sensitive-route keyboard block, fail-closed audit write (`registerRemoteControlSessionSetupRoutes.ts:133-167`).
- Fix: explicit target-side accept with a persistent banner before any frame or input flows; record consent in the audit row; cover the feature in the privacy document.
- Effort: M

### SEC-13 — Cost/price hiding fails open and is largely client-side
- Severity: **Medium** · Confidence: **CONFIRMED** for the fail-open helper; **LIKELY** for breadth
- Evidence: `server/helpers/exportVisibility.ts:36-38` — on any error resolving visibility the helper returns "visible". `hiddenErpCostFields` is enforced server-side only in `server/routes/voucher-entries/loadVoucherViewEntries.ts`; other responses rely on the client to hide columns. The chatbot ignores it (SEC-05).
- Impact: users configured not to see cost can read it from API responses or exports.
- Fix: fail closed; apply one server-side response filter for cost fields across list/detail/export endpoints; add a test per endpoint family.
- Effort: M

### SEC-14 — File handling residuals
- Severity: **Low-Medium** · Confidence: **CONFIRMED**
- Evidence: `server/routes/payroll/core/_helpers.ts:128-139` — `workerUpload` uses multer disk storage with no size limit or file filter and takes the extension from the original name; used at `server/routes/factory-workers/photos.ts:27`. Worker and bale photos are served to any authenticated user who knows the filename (`photos.ts:69-83`, `server/routes/factory-intelligence/bale-trace-photos.ts:240-254`); path traversal is correctly blocked with `path.basename` + base-dir checks.
- Impact: disk exhaustion by one authenticated user; photo access not bound to company.
- Fix: size limit + MIME/extension allowlist; look up the owning record and its company before serving.
- Effort: S

### SEC-15 — CSRF, session and passkey residuals
- Severity: **Low** · Confidence: **CONFIRMED**
- Evidence: `server/security/csrfProtection.ts:40` skips the token check when the session has no token; `:45` logs the first 8 characters of expected and received tokens. `originGuard.ts` allows writes with neither Origin nor Referer. `server/routes/passkeyRoutesHelpers.ts:5-20` derives the WebAuthn RP ID from `req.hostname` and the expected origin from `x-forwarded-proto` + Host when `PASSKEY_RP_ID` / `PASSKEY_ORIGIN` are unset, and `render.yaml` does not set them. Session-store URL is built with an unencoded password (`sessionMiddleware.ts:57-59`).
- Fix: require a token on every authenticated mutation; stop logging token prefixes; pin passkey RP ID and origin in production config and refuse to start without them.
- Effort: S

---

## (b) Findings — Database and data integrity

### DATA-01 — 24 constraints were added `NOT VALID` and never validated, including the core voucher-entry checks
- Severity: **High** · Confidence: **CONFIRMED** (schema); whether violating rows exist is NEEDS-RUNTIME-CHECK
- Evidence: `migrations/0001_baseline_schema.sql:30802` (`voucher_entries_amounts_non_negative … NOT VALID`), `:30818` (`voucher_entries_single_side … NOT VALID`); 16 NOT VALID foreign keys — `voucher_entries` → `ledger_accounts`, `bank_accounts`, employee, fixed asset, factory supplier; `user_company_roles` → `users`; `user_locations` → `users`; `user_location_cash_accounts` → company/user; `inventory` → `locations`; `stock_transfer_items` → transfer and source location; `container_offloads` → location; `import_logs` → container; `chat_messages` → company; `factory_mix_batch_sources` → supplier. No `VALIDATE CONSTRAINT` appears in migrations 0001–0055.
- Impact: new rows are checked, but historic rows may hold negative or two-sided entries and orphaned account references that reports silently include or drop. Role rows pointing at deleted users are an authorisation-data hazard.
- Fix: run a read-only violation count per constraint in production; repair; `VALIDATE CONSTRAINT` in a dedicated migration; add a CI check that fails on any remaining unvalidated constraint.
- Effort: M

### DATA-02 — Tenant key is weakly enforced in the schema
- Severity: **High** · Confidence: **CONFIRMED**
- Evidence: 370 of 420 `company_id` tables have no RLS policy; 168 have no FK from `company_id` to `companies`; 14 allow NULL `company_id`. Child tables commonly reference parents by id alone, so the database cannot prevent a child row in company A pointing at a parent in company B (the SEC-02 `companyId` rewrite is one path that produces this).
- Impact: isolation for 88% of tenant tables is only as good as each handler; orphan and cross-company rows are representable.
- Fix: extend RLS in waves (HR/payroll, factory, retail first); add the missing FKs and NOT NULLs; use composite `(company_id, id)` FKs on the highest-value parent-child pairs.
- Effort: L

### DATA-03 — Voucher numbering and deletion semantics
- Severity: **Medium** · Confidence: **CONFIRMED** (schema); operational impact NEEDS-RUNTIME-CHECK
- Evidence: `migrations/0001_baseline_schema.sql:30858` `vouchers_voucher_number_unique UNIQUE (voucher_number)` — global, not per company, so companies share one number space (collision and information-leak risk through sequence gaps). `:43071` `voucher_entries_voucher_id_fkey … ON DELETE CASCADE` — a hard delete of a voucher silently removes its ledger lines; protection relies on closed-period triggers and row-audit triggers rather than on `RESTRICT`.
- Fix: unique on `(company_id, voucher_number)`; change the FK to `RESTRICT` and require void/reversal instead of delete for posted vouchers.
- Effort: M

### DATA-04 — Inconsistent money and time types
- Severity: **Medium** · Confidence: **CONFIRMED**
- Evidence: 12 distinct `numeric(p,s)` shapes for monetary columns, 19 unconstrained `numeric`, 20 text-typed money-like columns; 514 `timestamp without time zone` vs 277 `timestamptz`, with no `TZ` pinned in `render.yaml` or `deploy/lan/compose.yaml`. In server code `decimal.js` is the money library, yet 458 `Number(` conversions on money-named values and 1,526 `toFixed(2)` calls remain.
- Impact: rounding differences between modules; date-boundary errors in period and day-close logic when server and business timezones differ.
- Fix: standard domains (`money numeric(18,2)`, `rate numeric(18,6)`, `qty numeric(18,4)`); migrate text money columns; pin `TZ=UTC` and convert new columns to `timestamptz`; lint rule banning `Number()` on money fields.
- Effort: L

### DATA-05 — Migration and recovery discipline
- Severity: **Medium** · Confidence: **CONFIRMED** (docs and scripts)
- Evidence: migrations are forward-only; several mix DDL with data backfills in one transaction (0009, 0016, 0019, 0020, 0052, 0054); they run automatically at every production start under the application role (`package.json:66`). A `.gitignore` SQL pattern conflicts with tracked migrations (`.agents/memory/ignored-tracked-migrations.md`), so a new migration can be left uncommitted without notice. `docs/operations/database-backup-rollback-recovery.md` states production RPO/RTO are not certified; the weekly restore rehearsal in `nightly-training-audit.yml` uses a disposable CI database, not a production backup.
- Fix: run migrations as a separate release step with a dedicated owner role; split large backfills from DDL; fix the ignore pattern and add a CI check for untracked migration files; perform and record a real production-backup restore with measured RPO/RTO.
- Effort: M

### DATA-06 — Secondary audit tables are mutable
- Severity: **Low-Medium** · Confidence: **CONFIRMED**
- Evidence: only `audit_log` carries append-only, hash-chain and no-truncate triggers (`migrations/0001_baseline_schema.sql:36055-36069`). Module audit tables do not; `server/routes/admin/dependentDeletedItemPermanentRoutes.ts:135` deletes rows from `factory_duty_audit_log`. `account_statement_handover_vouchers` (`migrations/0053_account_statement_handover.sql`) has unique constraints but no primary key.
- Fix: apply the same append-only trigger to all `*_audit_log` tables; add the missing primary key.
- Effort: S

---

## (c) What is genuinely strong

- **Single runtime access boundary.** Every `/api` request is resolved against the manifest; undeclared routes 404; the company is bound from database membership, not from client input (`server/security/access/companyScopeStage.ts`). A client `companyId` that differs from the bound company is refused unless the rule declares a cross-company allowance.
- **Row-level security with FORCE on 55 core tables** (vouchers, voucher_entries, ledger_accounts, bank_accounts, customers, stock, inventory, cost centres), fail-closed when no scope is set, scope pushed per pooled connection lease (`server/db.ts:92-140`), maintenance elevation absent from route code.
- **Database-enforced accounting invariants**: deferred constraint trigger for balanced vouchers (`0001:37371`), closed-period guards (`:37378`, `:37448`), statement-level ledger row-audit triggers (`:37350-37427`), append-only hash-chained `audit_log` with truncate protection.
- **Strict request validation** on every write route; non-strict schemas throw at registration. Mass assignment is therefore rare (SEC-02 is the exception found).
- **Injection posture**: 1,468 raw SQL sites all classified; parameterised Drizzle elsewhere; no injection found in the riskiest dynamic sites; minimal XSS surface; web-push endpoint host allowlist against SSRF (`server/services/webPushTransport.ts:30-59`); path-traversal guards on file serving.
- **Session hardening**: Postgres store, `regenerate()` on login, httpOnly/secure, idle and absolute lifetime, credential-version revocation, bcrypt cost 12, legacy hashes refused, master password disabled in production, `SESSION_SECRET` mandatory in production.
- **CSP** in production (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`) plus helmet defaults.
- **Edge sync receiver**: per-site HMAC with domain separation, ±300 s window, constant-time compare, HTTPS required, staging tables only (`server/edge/edgeSyncStageProtocol.mjs:128-162`).
- **CI supply chain**: all 215 action references SHA-pinned, `permissions: {}` default, no untrusted interpolation; `repair-intake.yml` runs on `workflow_run` for main without checkout.
- **Migration runner**: checksums, advisory lock, per-migration transaction, history table (`scripts/db/migrate.mjs`).
- **Money arithmetic**: no float columns; `decimal.js` with HALF_UP; zero `parseFloat` in server code.
- **Deployment hygiene**: no committed secrets found; LAN compose refuses to start without passwords and terminates TLS; dev seed gated on development; boot-time env validation.

---

## (d) Scores

### Security: 58 / 100

| Area | Weight | Score | Reason |
|---|---|---|---|
| Authentication and session | 15 | 10 | Solid session mechanics; spoofable throttle key, no lockout/MFA, 6-char floor |
| Authorisation and tenant isolation | 25 | 15 | Excellent boundary + RLS core; confirmed IDOR; 213 role-less writes; 88% of tenant tables app-filter only |
| Injection and input handling | 15 | 13 | Strict validation, classified SQL; outdated spreadsheet parser, unbounded upload |
| Browser/transport (CSRF, CORS, WS, headers) | 10 | 5 | Good CSP/CSRF; no WS Origin check with `SameSite=None`; localhost CORS |
| High-risk features (code agent, AI, remote control) | 20 | 5 | Production file-write and git-push for tenant admins; chatbot bypasses visibility; no target consent |
| Secrets, config, supply chain | 10 | 8 | No leaked secrets, pinned CI; single multi-purpose secret |
| Assurance process | 5 | 2 | Gate red on main; gates are heuristics/presence checks |

Removing or gating the code agent (SEC-01) and fixing SEC-02/SEC-04 — all effort S — would move this to roughly 72.

### Data integrity: 74 / 100

| Area | Weight | Score | Reason |
|---|---|---|---|
| Accounting invariants in the database | 25 | 22 | Balance trigger, period locks, audit triggers; core entry checks unvalidated |
| Referential integrity and constraints | 20 | 13 | 756 FKs / 457 CHECKs, but 24 NOT VALID, 168 tenant tables without company FK |
| Tenant integrity at schema level | 15 | 8 | 55 RLS tables; nullable `company_id`; no composite tenant FKs; global voucher numbers |
| Types and precision | 15 | 11 | No floats, decimal library; mixed scales, text money, naive timestamps |
| Auditability | 10 | 9 | Hash-chained append-only main log; secondary logs mutable |
| Migrations, backup and recovery | 15 | 11 | Checksummed runner, rehearsal; auto-run under app role, RPO/RTO uncertified |
