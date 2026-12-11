# Phase 1 — Repository Measurement Baseline (2026-11-23)

**Scope:** baseline inventory only. No accounting, inventory, permissions, runtime, database, or production changes.

**Source:** GitHub committed Git tree at [`154374e9ccc23f5fe4e815f86a8bcf9c4647ef07`](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/commit/154374e9ccc23f5fe4e815f86a8bcf9c4647ef07); recursively enumerated with `truncated=false`. This is a reproducible snapshot, **not** a claim of working runtime or green CI.

## Verified repository-wide counts

| Signal | Count |
|---|---:|
| Tracked files | 10,428 |
| Application TypeScript/TSX files (`server/`, `client/src/`, `shared/`) | 6,761 |
| All `.ts` files | 6,912 |
| All `.tsx` files | 2,031 |
| Filename-matched tests/specs (all roots) | 2,360 |
| Files within `tests/` | 2,165 |
| SQL files | 148 |
| Files within `migrations/` | 120 |
| Runtime npm dependencies | 99 |
| Development npm dependencies | 41 |
| npm script aliases | 106 |
| Groups of byte-identical Git blobs | 8 |
| Additional paths sharing identical blobs | 9 |
| Sum of tracked blob sizes (not checkout/disk size) | 90,052,223 bytes |

## Largest source and maintenance surfaces (file counts)

| Directory | Files |
|---|---:|
| `client/src/pages/` | 2,451 |
| `tests/` | 2,165 |
| `server/routes/` | 1,736 |
| `server/services/` | 1,089 |
| `docs/` | 578 |
| `client/src/components/` | 358 |
| `scripts/` | 297 |
| `client/src/lib/` | 161 |
| `client/src/i18n/` | 141 |
| `server/edge/` | 132 |
| `migrations/` | 120 |
| `server/lib/` | 118 |
| `.agents/` | 102 |
| `shared/schema/` | 96 |
| `client/src/hooks/` | 83 |
| `server/chat/` | 71 |
| `server/storage/` | 69 |
| `android/` | 54 |
| `server/middleware/` | 46 |
| `client/` | 34 |
| `client/src/app/` | 30 |
| `server/helpers/` | 30 |
| `client/src/erp-core/` | 28 |
| `.github/` | 26 |
| `client/src/styles/` | 20 |
| `server/offline/` | 19 |
| `server/security/` | 17 |

## Largest application TS/TSX files by byte size

| File | Bytes |
|---|---:|
| `client/src/lib/labelHtml.ts` | 71,393 |
| `client/src/i18n/wave8ReleaseTranslations.part3.ts` | 58,136 |
| `client/src/i18n/phase3RemainingTranslations.part12.ts` | 55,770 |
| `client/src/i18n/phase3RemainingTranslations.part17.ts` | 53,798 |
| `client/src/i18n/phase3RemainingTranslations.part10.ts` | 53,407 |
| `client/src/i18n/phase3RemainingTranslations.part04.ts` | 53,357 |
| `client/src/i18n/phase3RemainingTranslations.part11.ts` | 52,904 |
| `client/src/i18n/phase3RemainingTranslations.part18.ts` | 52,725 |
| `client/src/i18n/phase3RemainingTranslations.part06.ts` | 52,646 |
| `client/src/i18n/sharedInterfaceTranslations.ts` | 52,084 |
| `client/src/i18n/phase3RemainingTranslations.part07.ts` | 51,982 |
| `client/src/i18n/phase3RemainingTranslations.part05.ts` | 51,964 |
| `client/src/i18n/phase3RemainingTranslations.part20.ts` | 51,932 |
| `client/src/i18n/phase3RemainingTranslations.part03.ts` | 51,662 |
| `client/src/i18n/phase3RemainingTranslations.part02.ts` | 51,172 |

**Caution:** byte size is not line count, complexity, or quality. Large translation modules are not necessarily refactor targets.

## Specific baseline findings

1. **Surface area:** `client/src/pages` and `server/routes` are particularly large, so prioritize business-capability ownership and unmounted/duplicate route inventories over automatic file splitting.
2. **Test volume != business coverage:** test/spec filenames do not prove successful workflow correctness; document positive-path tests by voucher, inventory, dispatch, POS, rental, payroll, and intercompany operation.
3. **Automation maintenance:** 106 npm scripts warrant checking for overlapping gates, stale aliases, and expensive duplicate work.
4. **Source-size policy:** existing `scripts/audit-file-lines.mjs` enforces 300/500-line policy. File-by-file warnings and grandfathered files must be obtained by actually running its audit; do not infer them from byte sizes.
5. **Documentation consistency:** `replit.md` still contains migration/testing guidance that conflicts with `docs/ARCHITECTURE.md` and `docs/engineering/system-quality-program.md`. Consolidate instructions only after reviewing which are authoritative.
6. **Safety-first:** do not simplify financial posting, currency conversion, inventory reversal, tenancy, or retries without characterization tests and transaction-level assertions.

## Existing measurements to reuse, not reinvent

- `npm run audit:type-escapes`
- `npm run audit:god-files`
- `npm run audit:file-lines`
- `npm run audit:write-routes`
- `npm run audit:company-scope`
- `npm run audit:query-risks`
- `npm run audit:ratchets`
- `npm run audit:toolchain`
- `npm run audit:doc-index`
- `npm run lint`
- `npm run typecheck` and backend/frontend tests

## Outstanding verification (do not call Phase 1 fully certified yet)

The GitHub tree provides a **complete tracked-file census**, but source/AST execution and runtime inspection were not available in this GitHub-only pass. The following were **not independently measured**:

- Total function declarations and cyclomatic/cognitive complexity distribution;
- Structural or semantic duplication (identical blob paths only measure exact file duplicates);
- Live and unused import/dependency edges, circular dependencies;
- Database query counts, N+1 behavior, index coverage, and EXPLAIN plans;
- Actual test assertions and green/failing test suite status at the snapshot;
- Successful workflow coverage and performance baselines under seeded workload;
- Production telemetry, memory, API latency percentiles, and build-stage times.

Those are required for a complete Phase 1 engineering baseline. Run the listed audits on this pinned SHA in an isolated checkout, collect machine-readable output, and append results without changing the snapshot being measured.

## Change policy

Do not merge the measurement PR into production merely to treat the baseline as certified. Follow-on remediation should be separately reviewed, and must not change accounting balances or inventory values unintentionally.


## CI verification addendum — 2026-11-23

The dedicated **Engineering Phase 1 Baseline** workflow [run 45216846245](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45216846245) completed with GitHub conclusion **success** at commit `63e64504fb41c924fb7e5291a8b132d73191`. The workflow executes the AST/static-import profiler and existing `audit:type-escapes`, `audit:company-scope`, `audit:god-files`, `audit:doc-index`, and `audit:toolchain` commands. The workflow uploaded artifact `engineering-phase-1-static-baseline` (GitHub artifact ID `14838787442`, 7,714 compressed bytes; unexpired at inspection).

**Evidence boundary:** A successful job is evidence that its commands exited successfully, not that every repository gate, database operation or production behavior passed. The artifact metadata is confirmed, but its JSON payload could not be downloaded through the available GitHub repository API interface; consequently exact function/branch/import-cycle/duplicate-source totals and ranked AST hotspots are **not independently inspected or reported here**. The earlier Git-tree inventory above is separately verified and remains the authoritative pinned census. This addendum does not silently replace the pinned baseline with latest-branch measurements.

At inspection, latest PR head was `6754454a4b3a82bc65280b7e5291a8b132d73191`; its Engineering Phase 1 Baseline runs `45220157183` and `45220166132` were **queued**, not passed. Thus the original successful workflow is evidence for an earlier commit, not latest-head certification. Runtime profiling, PostgreSQL query plans, real workflow coverage and full-suite CI remain outside this static-baseline certification.

## Verified latest-head static CI and downloaded artifact — 2026-11-23

At branch head `93f6280fea28004b776d202d18b1f24956fa7ea8`, [Engineering Phase 1 Baseline run 45228503114](https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM/actions/runs/45228503114) **succeeded**. Its static-baseline job succeeded in locked dependency installation, profiler syntax, AST/source measurements, and the five structural gates (`audit:type-escapes`, `audit:company-scope`, `audit:god-files`, `audit:doc-index`, `audit:toolchain`). Artifact `engineering-phase-1-static-baseline` ID **14846310822** was downloaded and its JSON payload inspected (generated 2026-11-23 17:31:59 UTC). The artifact's embedded `revision` is **`f26d3cb0154936fdf03ecde18451f6f3c5f93869`**, different from the PR branch head: this appears to reflect the pull-request checkout/merge ref. **Do not represent its counts as measurements of the exact head commit.** The original pinned Git-tree census above remains a separate historical snapshot.

### Artifact-measured static metrics (checkout revision `f26d3cb...`)

| Metric | Measured |
|---|---:|
| Tracked files | 10,444 |
| Application source files | 6,755 |
| Source lines | 1,141,969 |
| Source bytes | 46,315,038 |
| Function-like AST nodes | 59,330 |
| Branch AST nodes | 68,646 |
| Resolved static import edges | 34,242 |
| Unresolved internal import specifiers | 273 |
| Static import cycle groups | 57 |
| Normalized identical-source groups | 2 |
| Runtime / development npm dependencies | 99 / 41 |
| npm scripts | 106 |

These are syntactic counts and heuristics, **not** measured cyclomatic/cognitive complexity, proof of unused imports, or production defects.

### Prioritized inspection hotspots (not automatic refactor instructions)

- **Branch-node concentrations:** `client/src/lib/parent-routes.ts` (82), `client/src/lib/excelImport.ts` (79), `client/src/lib/offlineQueue.ts` (75), `server/routes/trainingMediaRoutes.ts` (75), `server/middleware/factoryBackendAccessRequirementSecondary.ts` (74). The inventory repair and company-deletion modules also deserve behavior-protected review.
- **Function-like nodes:** `client/src/lazyPages.ts` (188, largely lazy import factories), `server/services/accounting/goldenCoastPhase2Accounts.test.ts` (83, test code), `client/src/pages/git-mockup/useAgentCardState.ts` (74), `client/src/pages/factory/useFactoryMonthlyProductionMatrixState.tsx` (59).
- **Import cycles:** 57 static groups, including `shared/factoryAccessPagesFinanceOther.ts` / `shared/factoryAccessPagesPrimary.ts` / `shared/factoryAccessRegistry.ts`, and `client/src/contexts/CompanyContext.tsx` / `client/src/hooks/useCompanySessionFollower.ts`. Verify runtime consequences before changing imports.
- **Longest files:** large translation tables dominate line counts; do not mistake localization data for complex business logic.
- **Unresolved imports (273):** require categorization into aliases, dynamic/build-time resolution, and actual missing dependencies before treating as errors.

**Phase 1 static baseline status: complete for the measured CI checkout and five named structural checks.** It does not certify all required repository checks or full PR CI: the separate Phase 5 strict query-classification workflow is failing, and other PR workflows may remain queued/in progress. Runtime/DB measurements, live latency, query plans, business workflow coverage, and production behavior verification belong to subsequent isolated phases. No production/database/accounting behavior was changed to complete this report.
