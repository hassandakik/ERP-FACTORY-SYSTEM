# Architecture optimization program

Branch `refactor/system-architecture-god-file-elimination` (PR #3432). This document is the
12-phase roadmap, the measured before/after state, the verification evidence and the
architectural exceptions. Numbers come from `scripts/audit-architecture-census.mjs`; rerun it
on any commit to reproduce them. The PR records the current merge and validation state.
No production database records are changed by this refactor.

## Status

| Phase | Scope | Status |
|---|---|---|
| 1 | Unified engineering standards | Implemented and locally verified; final PR checks required |
| 2 | Repository census | Implemented and locally verified; final PR checks required |
| 3 | Regression safety foundation | Implemented and locally verified; final PR checks required |
| 4 | Backend God-file elimination | Implemented and locally verified (no backend file over 300 lines; fan-in/fan-out backlog is Phase 7) |
| 5 | Frontend God-file elimination | Implemented and locally verified (no frontend file over 300 lines) |
| 6 | God-function elimination | Partial |
| 7 | God-module and dependency restructuring | Partial |
| 8 | Naming and file organization | Implemented and locally verified; final PR checks required |
| 9 | Duplication and unnecessary abstraction cleanup | Partial |
| 10 | Permanent automated enforcement | Implemented and locally verified; final PR checks required |
| 11 | Full-system regression and performance verification | Regression gates and build comparison verified; full release CI required; runtime performance unmeasured |
| 12 | Final independent architecture audit | Independent review complete; findings covered by reproduced regressions; final revision checks in PR |

"Partial" means work exists and the remaining scope is listed under that phase below.
The file-size/naming cleanup and enforcement are the implemented branch deliverable;
function-complexity, coupling and additional duplication candidates remain explicit review
backlog. The measured counts are not evidence that every candidate needs a code change.
Local verification covers the integrated source tree, including the completion fixes below.
Release evidence is the final revision's complete PR checks; earlier-head CI does not certify a later head.

## Measured before and after

Application source only (`code-line-policy` categories). Both columns were produced by the
same census script (this branch's version) so the comparison is like for like:
**Before** is current `main` (`2183b74`, the merge base). **After** is this branch at
`9a3487b`. The branch contains all of `main`, so the difference is this program's work.

| Metric | Before (main) | After (branch) |
|---|---:|---:|
| Application files | 7,514 | 7,592 |
| Physical lines | 1,129,851 | 1,131,712 |
| Files over 300 lines | 0 | 0 |
| Files over 500 lines | 0 | 0 |
| Numbered `PartN`/`StepN`/`SectionN`/`HelperN` modules | 1,344 | 0 |
| Functions over 75 lines | 5,172 | 4,989 |
| Functions over 200 lines | 1,391 | 1,319 |
| Functions over cyclomatic 10 | 3,481 | 3,298 |
| Functions over cognitive estimate 15 | 2,203 | 2,106 |
| Functions nested deeper than 4 | 217 | 209 |
| Functions with more than 5 parameters | 188 | 180 |
| Runtime dependency cycles | 13 | 2 (both documented below) |
| All dependency cycles incl. type-only | 57 | 55 |
| Cross-layer runtime imports (client↔server, shared→app) | 0 | 0 |
| Exact duplicate function groups | 46 | 42 |
| Identifier-normalized duplicate groups | 135 | 128 |
| Unreachable modules (`scripts/report-dead-code.mjs`) | 96 | 85 |
| Prioritized backlog candidates | 4,969 | 4,569 |

Files and lines grow slightly because splitting a function into named steps adds
signatures, and moving code into a module adds its imports. No file was compressed to meet a
limit.

The census on `main` resolves imports with this branch's resolver fixes; with the old
census, `main` reported 1,659 unresolved imports (Node built-ins, stylesheets and packages
declared by nested manifests). Both columns now report 6: browser URLs evaluated inside
Playwright pages, a package only the desktop/e2e toolchains install, and `dotenv/config` in
one maintenance script.

Not measured: test coverage deltas, API latency, live query counts and plans, runtime
memory, startup time and CI duration. No baseline-vs-final run was made for these, so no
figures are claimed. A paired build/bundle diagnostic is recorded below.

## Verification evidence

Local runs used Node 24.22.2 and a disposable PostgreSQL 16 database (`heliumdb` on
localhost; CI uses PostgreSQL 18).

- Focused regression lanes (`node scripts/run-architecture-regression.mjs`):
  - Baseline on unchanged `main` (`1064d5f`): backend 474/474, frontend 133/133, 0 skipped.
    Two suites that only exist on this branch were excluded from the baseline run.
  - Branch `db1190d`: backend 477/477, frontend 136/136, 0 skipped, 0 missing, protected
    golden artifacts byte-identical to the frozen baseline.
- Full frontend suite at `db1190d`: 3,666/3,666 passed.
- Full backend suite before the `main` merge: 14,183 passed, 32 skipped (pre-existing
  environment-gated suites), 1 local-only failure from agent worktrees inside the checkout
  (lockfile hygiene test; passes in CI).
- After merging `main` (26 conflicts): the targeted backend run over every changed area,
  595 files / 5,632 tests, and the frontend run, 121 files / 1,448 tests, all passed.
- Final head: PR CI is the record (`.github/workflows/pr-checks.yml`, required context
  "Check / Build / Lint / Test", which now depends on the architecture census job).
- `npm run check` (tsc): 0 errors on every merge.
- `tests/route-manifest.test.ts`: passes; `config/route-manifest.json` is unchanged, so route
  registration order, guard chains and handler names are unchanged.
- `node scripts/verify-raw-sql-allowlist.mjs`: 0 errors, 0 outstanding.
- Architecture debt ratchet against `main` at `9a3487b`: 0 findings.
- Untranslated-text PR ratchet: 2,522 → 2,519 after the read-route batch.
- Read-route batch: SQL literals across all 51 touched files compared before/after (66 of 67
  kept; the one removed is the duplicate `UPDATE` above); 288 related backend test files,
  2,982 tests passed, plus `tsc` and the route-manifest test (the one local failure was the
  lockfile-hygiene gate tripping on agent worktrees inside the checkout; it does not apply in CI).

Two source-text tests needed their literals updated (no behaviour change): a call-stack
filter that named the old `useFactoryContainerLoadingScanModel` module, and a literal call
that Prettier now prints with a space after the comma.

## Completion review — 24 November 2026

The first integration candidate included `main` at `d244d19be` and preserves its CI workflow
separation. Both architecture census and the branch-specific focused regression matrix are
now dependencies of the required **Check / Build / Lint / Test** gate. Selected jobs must
succeed; missing, skipped, cancelled and failed results are rejected. The 296 CI contract
tests pass, including the added architecture selection and dependency checks.

The independent review identified three no-growth comparison gaps. Function matching is
now one-to-one, reserves original-module occurrences before moves, and compares changed
parameter/complexity metrics even when the body hash stays the same. Copying existing debt
and renaming an ordinary module to a numbered filename are rejected. Four reproduced
regressions pass after the fix; 40 architecture/regression-plan/file-policy tests pass.
No threshold or exception was added.

Nine existing messages gained real Arabic/French translations. The untranslated-text PR
comparison is **2,519 → 2,513**, with no module increases. Container and PO identifiers in
the journal-label template are explicitly opaque: values such as `start` and `today` stay
verbatim through Arabic/French/English round trips. Other templates retain recursive
message translation. The five relevant suites pass 43 tests.

A fresh tab without working Web Crypto now leaves remote support disabled and still renders
ERP. Neither the control-session hook nor the screen-feed hook binds an empty tab identity.
The missing/unavailable/throwing-crypto regressions were reproduced before repair; the two
remote-support suites pass 40 tests afterward.

Independent review of `2183b74` through `3a669f6` found identical normalized SQL expressions
(1,434), literal route method/path pairs (1,119), and transaction call sites (328). All
583 raw-SQL approvals retained their substantive review fields. The protected route manifest
is unchanged. Old/new financial-snapshot display models matched on 2,000 deterministic
fixtures. These static/differential checks complement the PostgreSQL regression lanes;
they do not establish production latency or full workflow certification.

The local focused lanes pass **477/477 backend tests** on disposable PostgreSQL 18 and
**137/137 frontend tests**, with no skipped or missing tests and all protected golden files
intact. The official clean-head architecture ratchet reports **zero findings** on
`fd3275e89`; its 7,567 application files have zero 300/500-line violations and zero numbered
module names. Full lint passes 7,741 files with zero errors and zero warnings. A first run under concurrent heavy compilation timed out
in one permission-gating test; the complete lane passed on the next run without changing
its timeout or assertion. Parallel native type checking exceeded workspace memory; the same compiler and project
passed using `--singleThreaded` without excluding files or checks. The production build and
bundle/runtime dependency verifiers also pass. Final PR checks are still required before merge.

Build diagnostics use one run of each revision with Node 24.22.3 and the same dependency
lockfile. Main built in 51.1 seconds and the integration candidate in 56.8 seconds under
varying shared-worker load; these single samples are not a speed-regression threshold.
Both builds produced 509 JavaScript chunks. Their uncompressed JavaScript totals were
21,042,438 and 21,042,161 bytes; gzip totals were 5,480,843 and 5,489,075 bytes (+0.15%).
The server bundle changed from 18,269,580 to 18,268,077 bytes. The final post-review build
and full release checks remain tied to the PR revision, not to these diagnostic samples.

### Integration with the notifications release

Candidate `e200bfd3` passed all 48 executed GitHub checks, including the mobile browser
suite; two bot jobs were skipped by their normal conditions. As the final job completed,
notifications PR #3419 advanced `main` to `ce9ec6aaf`. The branch then integrated that
release before attempting the merge.

The new notification calls were carried into the renamed FX and attendance handlers,
preserving their success guards and post-write ordering. The application keeps push-account
ownership and notification startup intent handling alongside the extracted cold-start helper.
Notification presentation and Factory/ERP event catalogs were split by responsibility, with
their original entries and ordering retained. Financial and inventory formulas remain unchanged.

The frozen regression baseline advances to the independently merged `ce9ec6aaf` release:
the route and access manifests are byte-identical to that commit, while both financial and
inventory golden artifacts are byte-identical to both that commit and the original
`fba40c568` baseline. This adopts the notification release's new routes using the existing
pinning mechanism; no snapshot was regenerated and no new override or exception was added.
The combined candidate must pass the same required checks and regression lanes again.

The frozen regression baseline later advances to the independently merged `a344f6d5c` release.
Retail sack lifecycle (#3635) had added its routes to `config/route-manifest.json` without moving
the baseline, so main itself failed both regression lanes. At `a344f6d5c` the route manifest is
byte-identical to main, and both financial and inventory golden artifacts are byte-identical to the
previous `0197ce118` baseline. Individual access (#3666) does not change the frozen manifest: its
two routes, GET and PUT `/api/user-feature-overrides/:userId`, are exact reviewed entries in
`routeManifestAdditions` (`config/ratchets.json`), the same way main's three pending Retail reads
are. No snapshot was regenerated and no exception was added.

The integrated source tree has 7,612 application files, none over 300 lines. Reviewed
extractions keep all 37 lifecycle emission sites, notification rule guards, transaction
boundaries, and payment/receipt prompt fallbacks intact. Local verification passes 44
ERP/Factory notification cases, 110 notification/authorization/scheduler cases, 56 notification
UI cases, the 137-case focused frontend lane, and 43 translation cases. The production build
and runtime dependency checks pass. Full TypeScript and the clean-commit architecture
comparison remain release gates for the final integrated revision.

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
  one-to-one by body hash and non-line metrics; files mapped through git rename detection
  with no rename limit). Added copies cannot reuse an existing occurrence. Changed parameter
  or complexity metrics still enter the debt comparison. Before this, the gate failed on the branch's own head
  with false positives from moved code, and on a large rename git silently stopped detecting
  renames.
- Exceptions: the `architecture-exceptions` section of `config/ratchets.json`. Each entry names one file and one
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
At `e200bfd3`, no application file exceeded 300 lines. Five files the branch's renames
and splits had pushed to 301–388 lines were brought back by moving cohesive blocks verbatim:
PO-file spreadsheet input, retail promotion input validation, connectivity sync-log side
effects, and two single-use locals. The subsequent notifications integration retains the same
file policy and applies cohesive splits where the incoming release exceeds the warning.

Function splits landed in four reviewed batches, each a separate merge with tsc, the focused
regression lanes and the ratchet run before merging:
- 35 page modules (factory, accounting, reports, settings pages), including a
  financial-snapshot total consolidation whose outputs were checked identical; it only
  affects client display totals.
- 14 server infrastructure modules (scheduler, notifications, uploads, chatbot import).
- 25 shared client modules (hooks, contexts, lib helpers).

- 26 server modules containing both reads and writes (reports, stats, employee and staff-tracking updates,
  exchange rates, sheets and sacks, transporter statements). Merged after the owner approved
  regenerating the raw-SQL audit register; the allowlist of reviewed approvals is unchanged,
  0 outstanding. The restock and deduct handlers for sheets and sacks ran a byte-identical
  `UPDATE` with the same parameters in the same transaction; it is now one helper.
Splits keep every SQL string byte-identical (checked with a literal diff against the base),
and every split function keeps its signature, so route registration and response shapes are
unchanged (`config/route-manifest.json` is byte-identical). Costing, rewind, FX valuation,
dispatch posting and payroll calculations were not split in this program.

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
| Runtime cycle through `downloadOfflinePrepDatasets.ts` → `() => import("@/pages/factory/factorysettings/FactorySettings")` | Deliberate lazy prefetch of page chunks for offline preparation; the edge is a dynamic import executed on demand. | When offline prefetch is reworked |
| Voucher-entry party names are looked up by id without a company filter in `server/routes/helpers/auditHelpers.ts` (pre-existing on `main`) | Ids come from rows already loaded under the company scope, so no cross-company data is returned today; adding the filter changes a query and belongs in a reviewed security PR. Splitting the lookup out of the file also trips the file-level company-scope audit, so it stays in place. | Next security pass |
| 85 unreachable modules still in the tree (most are `server/edge/*.d.mts` declaration shims; the rest include the old Factory Net Position page, production-bonus panels, Intercompany Payments, stock-entry history reports, `universalExcelExport.ts`, `stagedVoucherOperatorApply.ts`, four shared components) | Each is still read by a test, script, workflow or doc, or its family root is. Deleting them is a product decision, not a refactor. | Owner decision |

## Remaining backlog

The census report (`artifacts/architecture-census/report.json`, uploaded by CI for 30 days)
holds the full prioritized backlog: 4,569 application candidates (measured at `9a3487b`), 1,824 of them in
financial or inventory code. By owning phase (an entry can have several): Phase 6 functions
4,385, Phase 7 fan-in/fan-out 128, Phase 9 facade review 123, Phase 8 legacy/version names 17,
Phase 5 frontend files 2, Phase 4 backend files 1. Highest-scoring entries include `client/src/lib/queryClient.ts`,
`server/routes/helpers/auditHelpers.ts`, `client/src/App.tsx`, `server/routes/factory/factoryRoutes.ts`,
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
