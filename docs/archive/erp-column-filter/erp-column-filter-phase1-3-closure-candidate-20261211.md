# ERP column filters — Phase 1–3 closure candidate, 2026-12-11

Status: **verified integration candidate; full certification remains open**. This checkpoint supersedes the unresolved functional regressions in the previous runtime verification note. Do not treat a passing targeted suite or SQL register as proof that every filter, permission and export across the ERP has been certified.

## Immutable evidence

- Integration implementation commit: `b7392e0a1eb23d51a8df49adf6d6ba19b494b553`, tested tree `5c79bee04748b981a3637dfae4ae289e8b2d6a7d`.
- Audit/permission cleanup commit: `72bd786a8084aad899a7ac540724563aaec5a45a`, tested tree `32ff99308228d13c08a0340f0562368d8f859fa0`.
- Reconciled main: `2420d5b8f2ea31cb81c64000d1fcc7b5d423b001`; comparison before this documentation commit: 65 ahead, zero behind.
- Disposable PostgreSQL 18 database: 75 migrations applied and verified. No production database access.
- Implementation candidate: full TypeScript check, production build, 146 frontend tests in 21 files, 130 backend tests in 22 files; all passed.
- Final audit/permission candidate: full TypeScript check (`npm run check -- --singleThreaded`), production build, and 60 additional passing tests in `tests/security-raw-sql-checker.test.ts`, `tests/access-control-v2-effective-permissions.test.ts`, `tests/active-company-permission-context.test.ts`. Total 336 passing test executions across the two stages (not a full-repository suite or a claim of 336 unique cases).
- Raw SQL audit: 1,507 detected sites, 755 automatically verified, 752 individually reviewed, zero outstanding; eight changed/new fingerprints reviewed against the actual SQL construction/bind/tenant-authority path, two obsolete approvals removed. No changes to SQL execution logic in the audit cleanup.
- Inline role audit passed (server 5/client 8 baseline). Two comparisons converted to equivalent named role permissions (`pos.terminal`, `company.admin`), without expanding access.
- GitHub tree/blob hashes matched local verified trees. Disposable environment stopped. No CI triggered intentionally (commits use [skip ci]); no merge into main, production writes or deployment.

## Regression closures

1. Net Position: canonical helper enters an authorized single-company scope, checks existing request and database scope, denies unauthorized company, preserves context isolation. Updated local fixture to avoid reserved GC ID 1. Test explicitly distinguishes current financial valuation (physical 22.51 less signed shortage 10 = 12.51) from physical valuation; does not alter accounting formulas. HTTP report parity and broader Net Position suites passed.
2. Expanded OTW container detail: one controlled per-item rule state shared by both responsive renderers; scoped by active tenant, role and cost grant. Original totals and export datasets preserved. Prior one-layout-only failure reproduced and resolved.
3. Barcode and archived stock: refuse wrong-company/malformed/duplicate-row payloads, hide stale/error results, company/role query scope and cancellation, protect selected-print actions, used filtering before limits, accessible controls. Four added safety/UI cases passed, including restricted archive cost facets and company refusal.

## Phase 3 inventory evidence matrix

Historical revision-4 inventory has 701 unique IDs, 28 assigned to Phase 3. Two are previously approved workflow exclusions; 26 are eligible. This is a traceability matrix, not a fresh full ERP inventory or per-column acceptance sign-off.

| IDs | Surface and evidence | Remaining certification |
| --- | --- | --- |
| 6c9f4ef174b011, a18dcf3b90c36b | Pending/used barcodes; safety, selection reset and used-before-limit tests | Every date/status facet and browser/mobile action combination |
| eab059b103a0d4 | Combined inventory; complete-loader and malformed preview tests | Explicit monetary facet/role eligibility and each column, grouped/item export parity |
| 9e574dae8ccfe0 | Applied inventory repair; applied-complete scope and conditional cost columns | Every eligible field, restricted roles, export |
| c14f94fc2cd9f1 | Opening stock detail; selected item and UI scope | Date/status/rate/value permissions and per-field verification |
| 696ee2143f0b1c | Archived stock; group filter, restricted cost facet and tenant refusal tested | Other fields, action and export parity |
| e5573fb6a5abae, 64a02a8ca285d3, fd38a1bf2d0daf | Comparison overall/period/item; representative labels, completeness and pagination tested | Every applicable field, sort, device and export |
| c215a3a5d101d1, 484ffdfeb29b46, f0f4d9d9bd3703, 882c393f0aa123 | Stock Flow adjustment/period/sales/stock-in; completeness and representative filters | Every field, cost grant, sort and export |
| 55d87f7cc4f191, d6cccb5222b8af | Stock purchases/sales; representative history filters | All columns and selling-rate versus cost permissions |
| ee35a93d6a60d2, 7957ae12874d96 | Monthly/voucher history; scoped history, pinned opening balance | Every eligible field and export |
| cc86aa4a015a40 | Grouped OTW; shared desktop/mobile rule state and totals tests | Full column/grant/browser/export combinations |
| a694b2f7c533fa | Stock Query directory; ERP/Properties source and directory coverage | All route variants and filters |
| 838d9801a5b401 | Transfers list; list scope coverage | All column/status/role combinations |
| 548756b9a61c94, 6a6917b31bde12, 476c181c91b3f9, 6d88021bd448e7 | Read-only revision and stock-movement drilldowns; revision access/history suites and conditional cost fields | Every detail and monthly quantity/rate/value field, export and mobile |
| 3f2efc948d6730, fd1ca4644d4b56 | Stock item directory and location detail; server header and location filter tests | Full field/location grants and export parity |
| 89bed0a13c8e9c, 75e98282b42810 | Previously excluded matrix/revision editor workflows | Retain exclusion unless scope is explicitly changed |

## Remaining release and phase gates

- Do not close Phase 1 on the historical inventory alone: reconcile current source/mounted routes and obtain the required independent evidence for the unresolved historical scope. The previously provisionally accepted inventory is not a complete certification.
- Phase 2 shared engine and security checks have passing focused evidence, not a fresh all-consumer acceptance matrix.
- Phase 3: complete the per-column, role, sorting, pagination, actual browser/device, monetary-facet and export evidence for the 26 eligible surfaces above; particularly Combined Inventory cost grants and revision/detail drilldowns. No confirmed disclosure is inferred merely from missing certification.
- LAN site/company authorization requires owner approval; leave fail-closed, do not invent a production company ID. Phase 8 inspection designs are separate.
- No production merge, deployment, full CI or later-phase rollout was performed. Retain tracking issues #3815, #3822, #3831 as open until their acceptance requirements are met.
