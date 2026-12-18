# ERP architecture audit and cleanup plan

18 December 2026 · [PR #4021](https://github.com/hassandakik/ERP-FACTORY-SYSTEM/pull/4021) · `refactor/phase1-architecture-hotspots`

## Phase 5 review at acf78a48f

[Review decisions and evidence](phase-five/README.md) · [All 4,926 scored files](phase-five/review.csv) · [Duplicate groups](phase-five/duplicates.csv)

The clean census found zero runtime cycles, zero application files over 300 lines and zero scores above 12. The score 1–12 review is recorded. Verification remains open. The no-growth comparison against the synced main parent reports 617 increases across 282 files. Full TypeScript runs exceeded available memory. Hosted checks were deferred by request.

## Phase 4 after synchronizing with main

**Phase 4 hotspot worklist complete.** The [remaining worklist](architecture-phase-four-remaining.csv) contains no application files scoring 13 or higher or exceeding 300 lines. The December 18 scan covered 9,845 application files with no parse errors. The maximum score was 12.

| Application area | Files scanned | Remaining hotspots |
| --- | ---: | ---: |
| Client | 4,611 | 0 |
| Server | 4,893 | 0 |
| Shared and other | 341 | 0 |
| Total | 9,845 | 0 |

After incorporating main at `1345df27`, two files scored 13 and one reached 302 lines. The production planner now separates allocation validation from readiness checks. The settings route checks protected fields before updating the company. The settings persistence hook shares its option type with the settings module. The existing scoring policy and line limits are unchanged.

The server worklist fell from 245 files at `8ec69fabb` to zero. The changes separate input validation, invoice and stock processing, transaction handling, financial reporting, and historical replay. The worklist uses the existing architecture scoring and line limits. Lower-scoring review signals remain outside this worklist.

The earlier frontend worklist fell from 18 to zero. The changes separate keyboard navigation, table rendering, export preparation, stock availability and payment allocation. All 18 modules now score 9 or lower and stay within 300 lines.

### Earlier backend checkpoints

Nine additional modules fell below 13 after the 38-file pass at `b52b4981`. Five overlapping edits were reconciled separately to reduce function length. Those five are counted once. A separate pass at `62e85c29` moved nested helpers out of 28 previously reviewed modules and passed 135 focused tests.

The census at `fdbcf8eb` covered 14,028 source files with no skips or parse errors. It found 267 application files scoring 13. Against `9334083e`, the no-growth check also flagged 108 other files for longer functions. Its 222 findings include 106 increases in maximum length, 107 in total length and nine in the number of oversized functions. These files were outside the score-13 worklist at that snapshot. Rerun both checks before closing Phase 4.

The offline downloader now imports the pack builder directly, and the preparation views use type-only imports for state. This removes the new runtime dependency cycles from the module split.

Three Properties suites passed 21 tests after the route groups were separated. Four intercompany voucher and offline suites passed 21 tests. On the isolated PostgreSQL instance, browser sync and rental reads passed 20 tests, weekly bonus decisions passed four, and dispatch, FX and historical cost checks passed 63. The SQL register and all three version checks passed. Both full TypeScript projects hit memory limits. Targeted TypeScript batches passed, and full-project verification remains open.

### UI verification

The next 24 components separate screen sections, table cells, and action controls. Inlining the extracted render functions in the transpiled code reproduced the prior syntax trees. Six focused suites passed 26 tests.

### Inventory replay verification

The historical sales cost pass separated checkpoint comparisons, merged inventory recovery, and replay diagnostics. Eleven isolated suites passed 186 tests and skipped 12. Scoped TypeScript diagnostics on the 16 replay modules were clean.

### Earlier verification before the route split

After reconciling the parallel module splits at `ef473c1e`, the next pass separated report filters, voucher creation and edits, payment button states, offline queue selection and stock transfer updates. Six focused UI suites passed 62 tests. Three Properties route suites passed 17 tests with longer local waits. Nine historical cost suites passed 169 tests after separating offload, receipt and issue reversals. The date parser produced identical results on 546 inputs. Local PostgreSQL refused connections and two backend test workers exited under memory pressure. Full database and TypeScript verification remains open.

Factory permission checks follow their original first-match order. Company selection and role denials run before the tenant database scope is established. Supplier Partner confirmation and request key reservation are separate checks. The authenticated shell handles access decisions before mounting a workspace. Five backend suites passed 107 tests and three UI suites passed 13 tests. The full TypeScript run and larger client and server batches exceeded memory. The branch still requires further refactoring and verification.

## Historical measurements before synchronization

**Historical Phase 4 checkpoint · 907 of 1,421 targeted files now score below 13.** The [file comparison](architecture-phase-four.csv) tracks the original cohort at `910f3c9e`. Filter the last column to 4 for the remaining work.

| Review area | Starting files | Still scoring 13 |
| --- | ---: | ---: |
| Authorization and security | 7 | 0 |
| Financial or inventory | 661 | 238 |
| Other application code | 753 | 276 |
| Total | 1,421 | 514 |

Across 9,788 application files, none exceed 300 lines or score above 13. There are 4,432 files at scores 1–12 for Phase 5. The comparison with main at `7a416dbe` found no architecture regressions and used no exceptions.

This pass separates validation, rendering, query decisions and collection logic into named functions. The longest function in the offline capture validator fell from 281 to 39 lines. Its peak cyclomatic complexity fell from 149 to 16. The new stock capture validator scores zero. The SQL review queue still contains four unreviewed sites and one stale approval.

The intercompany stock planner now separates company-scoped lookup, historical proof validation, source creation and destination matching. Its peak cyclomatic complexity fell from 74 to 10 and its longest function from 252 to 74 lines. All 40 import and mapping tests passed before and after the change. The shared container and weekly bonus calculations passed the same 38 tests before and after extraction.

All seven authorization files moved below 13. Focused checks covered login, access updates, audit logs, POS restrictions and the permission matrix. The original ledger test mock lacked the non-POS middleware export. The updated mock allows the existing assertions to run.

These results cover the audited base only. A repository-wide TypeScript run exceeded available memory, so changed sources were checked in batches. The synchronized inventory above supersedes these counts.

## Phase 3 results

[Compare the 66 modules before and after Phase 3](architecture-phase-three.csv). The census at `727a6abe` identified seven client and 59 server modules. Of these, 34 moved to score 13 and 32 to lower scores. The table includes those files in their new groups.

| Remaining work | Application files after Phase 3 |
| --- | ---: |
| Phases 1–3 · score 14 or higher or over 300 lines | 0 |
| Phase 4 · score 13 | 1,421 |
| Phase 5 · scores 1–12 | 3,527 |
| No scoring signals | 4,838 |

The offline selection parser now validates related filters in smaller functions. Its longest function fell from 153 to 61 lines and peak cyclomatic complexity fell from 108 to 19. New tests cover malformed, duplicate and oversized ID lists and unsafe stock group names. Other changes separate permission decisions, report rendering and tracking fallbacks, and replace long internal argument lists with typed objects in stock, offload and payment workflows. The CSV records remaining complexity and dependency signals for follow-up.

### Verification

- The census covered 13,975 source files with zero skips and zero parse errors. All 9,786 application files stayed within 300 lines. The two runtime cycles and 36 duplicate candidate groups remain for Phase 5.
- The architecture comparison with main at `7a416dbe` found zero regressions and used zero exceptions. Boundary checks, the history-aware size audit and three release tests passed.
- 118 frontend tests and 489 backend tests passed. A follow-up run passed 70 backend tests across 12 suites with overlapping coverage. Lint and targeted TypeScript checks passed for all 93 changed TypeScript files.
- The raw SQL audit reproduced the same four unreviewed sites and one stale approval as Phase 2. No approvals changed.

## Phase 2 results

[Compare all 124 modules before and after Phase 2](architecture-phase-two.csv). The starting point is the Phase 1 commit `396ca6bb`. The original plan listed 123 files at score 15. Remeasuring after Phase 1 brought the starting count to 124. The new stock group helper scores zero. Of the 124 existing modules, 92 now score 13 and 32 score below 13.

| Remaining work | Application files after Phase 2 |
| --- | ---: |
| Phases 1 and 2 · score 15 or higher or over 300 lines | 0 |
| Phase 3 · score 14 | 66 |
| Phase 4 · score 13 | 1,387 |
| Phase 5 · scores 1–12 | 3,495 |
| No scoring signals | 4,838 |

The census covered 13,975 source files, including 9,786 application files. No files were skipped and none had parse errors. The two runtime cycles and 36 groups of exact duplicate candidates remain for Phase 5. The score-13 and lower groups include the modules that moved out of Phase 2. A module can still have a long function or complex business rules after its nesting decreases.

Changes covered 42 client, 78 server and four shared modules. Voucher forms separate keyboard movement from selection. The request wrapper separates company scoping from Factory request settings and preserves the single CSRF retry. Accounting and inventory changes isolate posting decisions, stock allocation and historical replay cases. Three Factory paths now use the same company-scoped stock group lookup.

### Verification

- Separate clean censuses of the branch and main at `7a416dbe` fed the repository architecture comparison. It reported zero regressions and applied zero exceptions. Targeted TypeScript diagnostics passed for all 125 changed TypeScript files, including the new test. The JavaScript table policy passed its syntax check.
- The boundary and history-aware file-size checks reported zero warnings or violations. The three release checks passed. Lint passed on the changed code and tests.
- The backend run passed 446 tests in 45 suites, including voucher posting, payroll, transfer quantities, inventory replay, reporting and permissions. Two additional PostgreSQL tests cover stock group reuse and recovery from a code collision within the correct company. The isolated database had all 92 migrations applied.
- The frontend run covered 323 tests in 43 suites. Three request suites initially failed because the interceptor reassigned a constant. After fixing the header handoff, all 59 tests in the six rerun suites passed, including all three affected suites. These counts overlap.
- The raw SQL register still has four unreviewed sites and one stale approval. The full TypeScript run exceeded the workspace memory limit. Full repository verification and hosted CI remain part of Phase 5.

## Phase 1 results

The follow-up census covered 9,785 application files, including 58 additional files since the starting audit. No file exceeded 300 lines or scored 16 or higher. The application shell dropped from 175 to 120 lines against its 150-line limit. Moving the browser fixture into its own module brought the verification script from 1,092 to 792 lines against a 900-line limit. The boundary check passed without changing limits.

| Remaining work | Files after Phase 1 |
| --- | ---: |
| Phase 2 · score 15 | 124 |
| Phase 3 · score 14 | 66 |
| Phase 4 · score 13 | 1,295 |
| Phase 5 · scores 1–12 | 3,463 |

These counts include files that moved into a lower band and newly extracted modules. The number of files scoring at least 13 fell from 1,494 to 1,485. The census found 2 runtime dependency cycles and 36 groups of exact duplicate candidates. The longest function in `OfflineSavedWorkspace.tsx` fell from 428 to 115 lines. The selection parser in `offlinePreparationSelections.ts` still has peak cyclomatic complexity 108 and belongs in Phase 3.

The supplier statement now builds FX and opening commission rows separately. Rental cards separate guarantee status from rent and credit labels. Focused tests in `tests/ui/architecture-phase-one.test.tsx` exercise posted USD balances, optional vouchers, read-only adjustments and both rental views.

The architecture comparison against `7a416dbe` reported zero regressions. Lint, the history-aware file-size audit, 128 frontend tests, 21 backend tests and three release checks passed. A separate run of 25 offline tests after removing circular dependencies also passed, with overlapping coverage. The sync included 67 passing UI tests across MHD, filters and the updated screens. Targeted TypeScript checks passed for 116 client, 26 server and three shared files. The SQL register still shows the same four unreviewed queries and one stale approval. Full verification remains in Phase 5.

## Starting inventory at 0046ba09

[Open the file inventory](architecture-hotspots.csv) for the assigned phase, three scores, review signals, largest function, dependency counts and complexity measures. Filter by phase, then by path. Blank historical scores mean the path was absent. Zero means the census found no scoring signal. The eight “Cleared” rows had a previous score of at least 13 and now score zero. They are excluded from the phase totals.

## Changes before Phase 1

| Measure | Original 87ddadc5 | Main a9bc4410 | Branch 0046ba09 |
| --- | ---: | ---: | ---: |
| Application files | 9,405 | 9,551 | 9,727 |
| Files with any review signal | 4,851 | 4,950 | 4,943 |
| Score 13 or higher | 1,564 | 1,595 | 1,494 |
| Score 16 or higher | 35 | 42 | 7 |
| Over 300 lines | 0 | 31 | 34 |
| Files with a function over 75 lines | 3,803 | 3,840 | 3,780 |
| Files with cyclomatic complexity above 10 | 2,955 | 3,044 | 3,028 |
| Files with estimated cognitive complexity above 15 | 1,978 | 2,047 | 1,974 |
| Runtime dependency cycles | 2 | 3 | 3 |
| Groups of exact duplicate candidates | 36 | 36 | 36 |

The branch census analyzed 13,907 files with zero skipped files and zero parse errors. Eight unresolved imports were outside application code. The scores combine size, function complexity, dependencies and other review signals. A signal alone does not establish a defect.

All 35 original top-priority files now score below 16. Of those, 20 still score at least 13. Of the original 166 files scoring 15, 45 improved and 121 still score 15. The complete original score-13 group had 1,305 files. The earlier count of 738 covered only part of the export.

Relative to main, 102 files fell below 13 and one rose above 12, `server/services/intercompany/verifyLinkedReceiptStock.ts` (8 to 13). Review its stock checks before extracting logic. All seven current scores of 16 or more match main. Start the offline review with `OfflineSavedWorkspace.tsx` (score 20, longest function 428 lines) and `offlinePreparationSelections.ts` (peak cyclomatic complexity 108).

## Original Phase 1 priorities

The architecture comparison reported three findings across two files.

| File | Main to branch | First check |
| --- | --- | --- |
| FactorySupplierStatementBranch.tsx | Overlength function count 1 to 2, total excess lines 144 to 162 | Pin payment conversion and running balances before separating row construction. |
| RentalUnitCards.tsx | Functions above the cyclomatic limit 1 to 2 | Test tenant and landlord views for rent, credit and guarantee status. |

Three files newly crossed 300 lines. Review `OfflinePrepPanelContent.tsx` (299 to 305), `useNormalIntercompanyVoucher.tsx` (299 to 313) and `supplierProfitReconciliationRoutes.ts` (294 to 301). The other 31 were already over 300 on main.

## Five cleanup phases for PR #4021

Each application file goes into the first matching row. Counts describe the starting snapshot. Recheck after each batch so a smaller file with a complex function stays visible. The phase numbers apply to this PR, separate from the [repository architecture program](architecture-optimization-program.md).

| Phase | Application files | Work and exit criteria |
| --- | ---: | --- |
| 1. Regressions, size and highest scores | 37 | Fix the two regressions listed above first. Review all 34 files over 300 lines and the remaining file scoring at least 16. Bring AuthenticatedApp.tsx within its stricter 150-line limit. Resolve the separate tooling failure below. Recheck the size limits and scores. |
| 2. Score 15 | 123 | Start with voucher posting, payment checks and inventory routes. Capture existing behavior before separating validation from writes. Verify ledger entries, quantities and rollback for each affected path. |
| 3. Score 14 | 65 | Use the listed signals to identify the largest decision blocks. Test permission denials, company boundaries and failure paths before extracting cohesive functions. |
| 4. Score 13 | 1,280 | Group work by domain and review financial and authorization paths first. Rerun the census after each group, including newly extracted modules. |
| 5. Lower scores and verification | 3,438 | Triage scores 1–12, including high dependency counts and naming flags. Review runtime cycles and duplicate groups. Record the rationale for retained code. Repeat the census, architecture comparison, TypeScript, regression tests with PostgreSQL and required PR checks. |

A lower score moves a file out of a priority band. It does not establish equivalent behavior. For phases 2–4, remeasure the whole band and verify that extracted files do not recreate the same problem. Keep existing limits and test thresholds.

## Verification at the start of Phase 1

- The boundary check fails on two paths unchanged from main. The application shell at `client/src/app/AuthenticatedApp.tsx` has 175 lines against a 150-line limit. The separate tooling script `scripts/verify-offline-normal-route-browser.mjs` has 1,092 lines against 900. The script is outside the application totals.
- The synchronization checks passed 43 frontend tests and 53 backend tests. The ground-scan permission test failed because `/ground-scan-items` resolves to history. PostgreSQL was unavailable for 16 sync tests. Repeat these tests with an isolated database.
- Targeted TypeScript checks covered 50 files. The full check ran out of memory. Four raw SQL sites still need review and one approval is stale.

## Reproduce the measurements

Use a clean checkout of each listed revision with dependencies installed. Run the census at each revision and compare application paths using the score from `backlog`. An application path omitted from the backlog has score zero. Use the main SHA for the branch comparison.

```sh
node scripts/audit-architecture-census.mjs
node scripts/audit-god-file-boundaries.mjs
node scripts/audit-architecture-ratchet.mjs --compare-ref f06a38ec51d995466690229537fbed4273a397e2
```
