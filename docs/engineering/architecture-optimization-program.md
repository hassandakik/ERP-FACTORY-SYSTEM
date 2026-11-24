# Architecture optimization program

Branch `refactor/system-architecture-god-file-elimination` (PR #3432). This document is the
12-phase roadmap, the measured before/after state, the verification evidence and the
architectural exceptions. Numbers come from `scripts/audit-architecture-census.mjs`; rerun it
on any commit to reproduce them. Nothing here was deployed or merged, and no database
records were changed.

## Status

| Phase | Scope | Status |
|---|---|---|
| 1 | Unified engineering standards | Implemented, unverified (CI pending on the final commit) |
| 2 | Repository census | Implemented, unverified |
| 3 | Regression safety foundation | Implemented, unverified |
| 4 | Backend God-file elimination | Partial |
| 5 | Frontend God-file elimination | Partial |
| 6 | God-function elimination | Partial |
| 7 | God-module and dependency restructuring | Partial |
| 8 | Naming and file organization | Implemented, unverified |
| 9 | Duplication and unnecessary abstraction cleanup | Partial |
| 10 | Permanent automated enforcement | Implemented, unverified |
| 11 | Full-system regression and performance verification | Partial |
| 12 | Final independent architecture audit | Partial (measured comparison below; no independent reviewer yet) |

"Partial" means work exists and the remaining scope is listed under that phase below.

## Measured before and after

Application source only (`code-line-policy` categories), measured by the census.
Before: `7580793` (branch head when this round started). After: `57365c7`.

| Metric | Before | After |
|---|---:|---:|
| Application files | 7,352 | 7,341 |
| Physical lines | 1,125,008 | 1,121,935 |
| Logical statement lines | 345,112 | 344,654 |
| Files over 300 lines | 112 | 116 |
| Files over 500 lines | 0 | 0 |
| Numbered `PartN`/`StepN`/`SectionN`/`HelperN` modules | 1,308 | 0 |
| Functions over 75 lines | 5,108 | 5,093 |
| Functions over 200 lines | 1,416 | 1,409 |
| Functions over cyclomatic 10 | 3,464 | 3,460 |
| Functions over cognitive estimate 15 | 2,198 | 2,196 |
| Functions nested deeper than 4 | 217 | 217 |
| Functions with more than 5 parameters | 182 | 182 |
| Runtime dependency cycles | 13 | 2 (both documented below) |
| All dependency cycles incl. type-only | 57 | 51 |
| Cross-layer runtime imports (client↔server, shared→app) | 0 | 0 |
| Exact duplicate function groups | 47 | 45 |
| Identifier-normalized duplicate groups | 132 | 127 |
| Unreachable modules (dead-code report) | 96 | 85 |
| Unresolved imports reported by the census | 1,659 | 6 |

Files over 300 lines rose by four. Three files crossed 300 by a few lines when Prettier
rewrapped lines after identifiers were renamed (`HistoricalReplaySafetyPanel.tsx` 301,
`use-screen-feed-state.ts` 306, `useContinuousPressingScannerState.ts` 304).
`server/services/ticketNotifications.ts` is 401 lines: it was 290 dense lines that the
changed-file Prettier gate expanded. It remains under the 500-line cap and is in the backlog.

The 1,659 → 6 drop in unresolved imports is a census accuracy fix, not a code change: Node
built-ins, stylesheets and packages declared by nested manifests used to be reported as
unresolved. The six left are browser URLs evaluated inside Playwright pages, a package only
the desktop/e2e toolchains install, and `dotenv/config` in one maintenance script.

Not measured: test coverage, API latency, query counts and plans, bundle sizes, memory,
startup time and CI duration. No baseline-vs-final run was made for these, so no figures are
claimed.

## Verification evidence

Local runs used Node 24.22.2 and a disposable PostgreSQL 16 database (`heliumdb` on
localhost; CI uses PostgreSQL 18).

- Focused regression lanes (`node scripts/run-architecture-regression.mjs`):
  - Baseline on unchanged `main` (`1064d5f`): backend 474/474, frontend 133/133, 0 skipped.
    Two suites that only exist on this branch were excluded from the baseline run.
  - Branch `db1190d`: backend 477/477, frontend 136/136, 0 skipped, 0 missing, protected
    golden artifacts byte-identical to the frozen baseline.
- Full frontend suite at `db1190d`: 3,666/3,666 passed.
- Full backend suite: see the PR description for the latest run.
- `npm run check` (tsc): 0 errors on every merge.
- `tests/route-manifest.test.ts`: passes; `config/route-manifest.json` is unchanged, so route
  registration order, guard chains and handler names are unchanged.
- `node scripts/verify-raw-sql-allowlist.mjs`: 0 errors, 0 outstanding.
- Architecture debt ratchet against `main`: 0 findings.

Two source-text tests needed their literals updated (no behaviour change): a call-stack
filter that named the old `useFactoryContainerLoadingScanModel` module, and a literal call
that Prettier now prints with a space after the comma.

## What changed, by phase

### Phases 1, 2 and 10 — standards, census and enforcement
- One source of thresholds: `config/ratchets.json` → `code-line-policy` (300 warning, 500 cap,
  `reviewTargets` for function length 75, cyclomatic 10, cognitive 15, nesting 4,
  parameters 5). The census, the ratchet and `audit-file-lines` all read it.
- Census: built-ins, assets and nested-manifest packages resolve correctly; inline
  `import { type X }` is a type edge; every function records an identifier-normalized body
  hash; the summary reports numbered files and files over 300/500; every backlog entry
  records its domain, risk class and owning phase(s).
- Ratchet (`scripts/lib/architecture-ratchet.mjs`): debt is compared per module, but a
  function that only moved, was renamed or was reformatted keeps its existing debt (matched
  by body hash; files mapped through git rename detection with no rename limit). Editing a
  function still counts as new debt. Before this, the gate failed on the branch's own head
  with false positives from moved code, and on a large rename git silently stopped detecting
  renames.
- Exceptions: `config/architecture-exceptions.json`. Each entry names one file and one
  metric, a technical justification, an owner, a different reviewer and an expiry within
  180 days. Patterns and expired entries fail. It is empty.
- CI: the `Architecture census` job (tests, census, ratchet) is now a dependency of
  `ci-gate` ("Check / Build / Lint / Test"), the required status check, so it can no longer be
  bypassed as a separately named job.
- Regression runner: a selected suite containing a skipped or todo test now fails the lane
  and is listed, instead of passing because one other test in the file passed.

### Phase 3 — regression foundation
`config/architecture-regression.json`: 74 suites in 12 domains (ledger/vouchers, FX reports,
supplier/customer, inventory/production, dispatch/containers, intercompany, payroll/attendance,
properties, purchases/sales/POS/retail, security/API/transactions, exports, notifications).
Protected artifacts: `config/route-manifest.json`, the report characterization snapshot and
the inventory costing snapshot; regeneration is refused.

### Phase 8 — naming
All 1,308 numbered application modules were renamed after their
responsibility, with their exported symbols, `stepNResult`-style locals, imports, `vi.mock`
paths, `Extracted from` markers, ratchet keys and raw-SQL approvals. Ten file names built by
concatenating a function name onto the parent file name were moved to the folder's kebab-case
convention. Version numbers that are product concepts (`V5` stock allocation, `phase9` edge
protocol) are kept.

### Phase 7 — dependencies
Eleven runtime cycles were broken by moving shared code to its owner (scheduler helpers,
remote-support audit rows, storage system settings, offload/watch-user dialog helpers,
container tracking fallback, factory daybook, factory workers, accounts legacy, POS price list)
or by deleting dead code (CreateProformaDrawer).

### Phases 4, 5 and 6 — files and functions
No application file exceeds 500 lines. Function-level work done this round:
`ticketNotifications.materializeOneEvent` and `recordSameChatAlias` were split into named
steps with byte-identical SQL. The remaining function backlog is the largest open item.

### Phase 9 — duplication and dead code
- Eleven unreachable modules deleted (CreateProformaDrawer family, Properties container-trading
  page, POSDaybookEditPanel, CreateErpTestCompanyDialog, containerSyncTranslations and an
  orphaned copy of the voucher-correction mirror-line helper).
- Six POS hook wrappers that only re-returned another hook's result were removed.
- `companyIdFor`/`positiveInt` (session company scope) were byte-identical in six
  stock-allocation-v5 modules; they now live once in `container-plan-request.ts`.

## Documented exceptions

| Item | Why it stays | Reassess |
|---|---|---|
| Runtime cycle `zambiaVoucherRatePolicy → storage → containers-store/purchase-orders → zambiaPurchaseCosting → zambiaVoucherRatePolicy` | Storage is only used inside async function bodies, so there is no load-order hazard. Breaking it means importing the two store functions directly, and four financial tests stub the `storage` facade the policy reads; that change needs its own reviewed PR. | Next accounting refactor |
| Runtime cycle through `downloadOfflinePrepDatasets.ts` → `() => import("@/pages/factory/FactorySettings")` | Deliberate lazy prefetch of page chunks for offline preparation; the edge is a dynamic import executed on demand. | When offline prefetch is reworked |
| 45 unreachable modules still in the tree (old Factory Net Position page, production-bonus panels, Intercompany Payments, stock-entry history reports, `universalExcelExport.ts`, `phase8OperatorApply.ts`, four shared components) | Each is still read by a test, script, workflow or doc, or its family root is. Deleting them is a product decision, not a refactor. | Owner decision |
| `server/services/ticketNotifications.ts` at 401 lines | Prettier expansion of previously dense code; under the cap. | Phase 6 backlog |

## Remaining backlog

The census report (`artifacts/architecture-census/report.json`, uploaded by CI for 30 days)
holds the full prioritized backlog: 4,577 application candidates, 1,789 of them in
financial or inventory code. By owning phase: Phase 6 functions 4,377, Phase 7 fan-in/fan-out
128, Phase 9 facade review 122, Phase 4 backend files 68, Phase 5 frontend files 49,
Phase 8 legacy/version names 17. Highest-scoring entries include `client/src/lib/queryClient.ts`,
`server/routes/helpers/auditHelpers.ts`, `client/src/App.tsx`, `server/routes/factoryRoutes.ts`,
the credit-sales and POS import registrars, `server/auth.ts` and the container costing and
inventory rewind services. Two `trackViaCmaProviders.ts` implementations (container-tracking
and factory-container-tracking) are a duplication lead.

Financially sensitive function splits (costing, rewind, FX valuation, dispatch posting,
payroll) should each land in a separate PR with characterization tests that pin their
voucher and stock output before the split.

## How to reproduce

```bash
node scripts/audit-architecture-census.mjs
```

```bash
node scripts/audit-architecture-ratchet.mjs --compare-ref "$(git rev-parse origin/main)"
```

```bash
ARCHITECTURE_REGRESSION_DISPOSABLE_DB=1 NODE_ENV=test DATABASE_URL=postgresql://postgres:postgres@localhost:5432/heliumdb node scripts/run-architecture-regression.mjs --lane backend
```

```bash
node scripts/run-architecture-regression.mjs --lane frontend
```
