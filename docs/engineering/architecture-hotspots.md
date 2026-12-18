# ERP architecture audit and cleanup plan

18 December 2026 · [PR #4021](https://github.com/hassandakik/ERP-FACTORY-SYSTEM/pull/4021) · `refactor/phase1-architecture-hotspots`

**Start with the two files where function metrics worsened.** The branch has 101 fewer application files scoring 13 or higher than main, but three more exceed 300 lines. None exceeds 500 lines.

[Open the file inventory](architecture-hotspots.csv) for the assigned phase, three scores, review signals, largest function, dependency counts and complexity measures. Filter by phase, then by path. Blank historical scores mean the path was absent. Zero means the census found no scoring signal. The eight “Cleared” rows had a previous score of at least 13 and now score zero. They are excluded from the phase totals.

## What changed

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

## Phase 1 priorities

The architecture comparison reported three findings across two files.

| File | Main to branch | First check |
| --- | --- | --- |
| FactorySupplierStatementBranch.tsx | Overlength function count 1 to 2, total excess lines 144 to 162 | Pin payment conversion and running balances before separating row construction. |
| RentalUnitCards.tsx | Functions above the cyclomatic limit 1 to 2 | Test tenant and landlord views for rent, credit and guarantee status. |

Three files newly crossed 300 lines. Review `OfflinePrepPanelContent.tsx` (299 to 305), `useNormalIntercompanyVoucher.tsx` (299 to 313) and `supplierProfitReconciliationRoutes.ts` (294 to 301). The other 31 were already over 300 on main.

## Five cleanup phases for PR #4021

Each application file goes into the first matching row. Counts describe the current snapshot. Recheck after each batch so a smaller file with a complex function stays visible. The phase numbers apply to this PR, separate from the [repository architecture program](architecture-optimization-program.md).

| Phase | Application files | Work and exit criteria |
| --- | ---: | --- |
| 1. Regressions, size and highest scores | 37 | Fix the two regressions listed above first. Review all 34 files over 300 lines and the remaining file scoring at least 16. Bring AuthenticatedApp.tsx within its stricter 150-line limit. Resolve the separate tooling failure below. Recheck the size limits and scores. |
| 2. Score 15 | 123 | Start with voucher posting, payment checks and inventory routes. Capture existing behavior before separating validation from writes. Verify ledger entries, quantities and rollback for each affected path. |
| 3. Score 14 | 65 | Use the listed signals to identify the largest decision blocks. Test permission denials, company boundaries and failure paths before extracting cohesive functions. |
| 4. Score 13 | 1,280 | Group work by domain and review financial and authorization paths first. Rerun the census after each group, including newly extracted modules. |
| 5. Lower scores and verification | 3,438 | Triage scores 1–12, including high dependency counts and naming flags. Review runtime cycles and duplicate groups. Record the rationale for retained code. Repeat the census, architecture comparison, TypeScript, regression tests with PostgreSQL and required PR checks. |

A lower score moves a file out of a priority band. It does not establish equivalent behavior. For phases 2–4, remeasure the whole band and verify that extracted files do not recreate the same problem. Keep existing limits and test thresholds.

## Verification before review

- The boundary check fails on two paths unchanged from main. The application shell at `client/src/app/AuthenticatedApp.tsx` has 175 lines against a 150-line limit. The separate tooling script `scripts/verify-offline-normal-route-browser.mjs` has 1,092 lines against 900. The script is outside the application totals.
- The synchronization checks passed 43 frontend tests and 53 backend tests. The ground-scan permission test failed because `/ground-scan-items` resolves to history. PostgreSQL was unavailable for 16 sync tests. Repeat these tests with an isolated database.
- Targeted TypeScript checks covered 50 files. The full check ran out of memory. Four raw SQL sites still need review and one approval is stale.

## Reproduce the measurements

Use a clean checkout of each listed revision with dependencies installed. Run the census at each revision and compare application paths using the score from `backlog`. An application path omitted from the backlog has score zero. Use the main SHA for the branch comparison.

```sh
node scripts/audit-architecture-census.mjs
node scripts/audit-god-file-boundaries.mjs
node scripts/audit-architecture-ratchet.mjs --compare-ref a9bc441070594bbb163a5e90151e48cefa5c4cc6
```
