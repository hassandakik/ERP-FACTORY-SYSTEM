# Phase 5 architecture review

The review covers the branch at `acf78a48f3a304fa3f1576592152a0f4f631a870` following the sync at `1e744a78a`. The comparison uses the sync's main parent `1345df27b0defffb1852e9ee37a3a1b33be049b6`. The census uses zero history depth for structural metrics. It covers tracked source, from a clean checkout. The dependency graph is static and cannot prove the absence of cycles through unresolved or computed imports.

## Dec 19 follow-up against the synced main

The unchanged no-growth gate compared `19183d1e` with exact main `b0ed1a07`: 621 findings across 284 files. The first remediation batch reduced this to **598 findings across 275 files**. See [remaining no-growth worklist](remaining-no-growth.csv). The branch is still draft and phase remediation is not complete.

The batch preserves push-account boundaries, ledger amount presentation, chat typing updates, stock import availability, container tracking facets, reprint behavior and existing FX and product validation rules. The local build, focused UI and architecture tests, 22 isolated PostgreSQL tests after all 92 migrations, and 10,624 differential validation cases passed. Full TypeScript now has no client diagnostics; the same 66 server diagnostics remain. No rule, threshold, exception, posting behavior or production configuration changed.

## Local evidence

- The census scanned 14,070 source files with zero skips and zero parse errors. All 9,846 application files are within 300 lines. The highest score is 12. The 4,926 scored files include 172 fan-in, 34 fan-out and 16 naming flags. Categories overlap.
- Main had three runtime cycles, the pre-review branch had two, and the reviewed revision has zero. The graph including type imports still has 100 cycles. Eight imports were unresolved and 21 dynamic targets were unknown.
- Exact duplicate groups went from 36 on main to 32. All remaining exact group hashes also occur on main. Normalized groups went from 129 to 130. Both totals count groups, so overlapping locations must not be added together.
- The unmodified architecture comparison reports 593 length, 21 cyclomatic and three cognitive metric increases across 282 files. None of those paths were modified by the Phase 5 code commit. These 617 findings remain open. No thresholds or exclusions changed.
- Local runs passed 31 architecture tests, 18 offline frontend tests and 72 backend tests in six suites with isolated PostgreSQL. The backend suites covered currency valuation, ZMW policy, standalone purchase order repair, historical replay, scheduler state and daily export. Interrupted workers were rerun sequentially. The server bundle succeeded with an existing duplicate package script warning.
- The SQL scanner reported 745 automatically verified sites, 781 reviewed and zero outstanding. Updated review records cover relocated sites and the stock history query's server-selected fragments and bound values.
- The focused TypeScript compiler run reported no diagnostics in the nine changed source and test files using direct dependencies and relevant re-exports. It omitted the rest of the dependency graph. Full client and server type checks exceeded workspace memory. CI and hosted PR checks were intentionally deferred.

## Reading the review

[Review inventory](review.csv) lists every scored application file and any additional paths with metric growth. It orders the growth findings first, then sorts by score. Each named or anonymous function location points to the start of the longest or most branched function. The other maxima can belong to different functions. The comparison column reports increases in counts or excess over policy limits, not raw function sizes. A missing baseline score counts as zero.

This is rule-based triage. Apply all relevant decisions below to each row. Retention leaves the original thresholds and findings in effect. Prioritize growth in security and money or inventory paths, followed by remaining growth, then stable files in descending score order. Risk labels come from path names and need confirmation before changing business logic.

| Signal | Disposition and rationale |
| --- | --- |
| Comparison growth | Open for remediation. Check the changed function against the main version before extracting independent validation or calculation steps. A lower aggregate score cannot offset growth in another module. |
| Large function, cyclomatic, cognitive estimate or nesting | Retain stable implementations until behavior tests cover branch ordering. On the client preserve hook order and callback state. In financial code preserve rounding, write sequencing and rollback. In access checks preserve rejection order and scope. |
| Parameters | Keep existing calling conventions until callers can migrate together. Consider an options object for related arguments when changing the contract. |
| Fan-in | More than 30 importers makes a path change costly. Keep shared entry points stable and move individual callers only when the narrower import breaks a cycle or reduces eager dependencies. |
| Fan-out | More than 20 dependencies warrants checking composition and startup costs. Split by independent load boundary, avoiding a new barrel that only hides direct imports. |
| Facade | Small files with static imports and no functions may carry registration side effects or preserve an import path. Verify those uses before inlining. |
| Large class | Keep the Dexie table bindings on ERPDatabase. Keep animation lifecycle state together in snowfallAnimation and cache invalidation state with the read microcache store. Separating methods without changing ownership would still couple them through mutable state. |

## Names and dependency boundaries

- Keep AccountsLegacy, AnalyticsLegacy, useAnalyticsLegacy and SalesReportLegacy distinguishable from the newer screens until their callers migrate. Keep reportsLegacy as the stock entry history report factory while those reports use it.
- Keep FactoryStockAllocationV5 and spSalesFormExportV2 distinct from other allocation and sales form formats. The latter also supplies an import path for the parameter type.
- Keep accessControlV2 and openingBalanceAssignmentRoutesV5 aligned with their action and registration contracts. The historicalReplayRoutesV4 entry point re-exports registerHistoricalReplayRoutesV4. Change the pair and its callers together.
- Keep canonicalCostsV6, exactScopeV6, timelineAmbiguityV6, missingSupplierTimelineV7 and productionReadinessV8 distinguishable during replay investigations. The stages identify costing, selected corrections, ambiguous events, gaps and apply readiness respectively.
- The offline preparation panel now imports the pack builder directly. The readiness type stays type-only. Voucher rate validation reads the same company and exchange rate implementations without loading the storage aggregate and its purchasing dependencies.

## Duplicate review

[Candidate locations](duplicates.csv) identifies each group by matching mode and index. A main match means the same hash occurred in a main duplicate group, regardless of membership. Identifier normalization can conflate distinct queries, captured variables and UI events. Keep those matches separate pending the contract comparison indicated in the file. Exact matches also require checking outer bindings.

The scheduler's two status probes now share a lightweight database module. This preserves the 23-hour window, partial-success handling and lazy loading of export dependencies. Historical replay now constructs zero summaries in one place and shares the selected and exact empty scope factory. The general scope intentionally lacks the extra source corrections map. Every invocation creates fresh mutable collections.

| Exact groups | Why keep the remaining implementations separate for now |
| --- | --- |
| 1, 2, 18, 19 | The edge handlers depend on their operation's denied roles and actor policy. In particular, read-only exclusions and POS exclusions differ. Require an operation-by-role denial matrix before sharing authorization. |
| 3 | Pagination helpers capture route-specific defaults and caps. Pass both explicitly when unifying these contracts. |
| 4–6, 8 | The network guards wrap different fetch paths. Cache keys, visibility waits and cleanup must follow the owning request lifecycle. |
| 7, 10–17 | Rendering and export callbacks use view-specific data and state. Extract only after comparing label output, exports, presentation and revision behavior with fixtures. |
| 9 | The expense classifier crosses the browser and server boundary. Compare account hierarchy inputs before promoting the predicate to a shared module. |
| 20, 26 | Keep sync and cash account queries tied to the existing company and transaction contexts. |
| 21, 25, 27, 28, 32 | Pay, freight, reconciliation tolerances and transfer totals affect money or inventory. Require matching rounding, sign and bucket examples before combining implementations. |
| 22–24 | Preserve pressing, allocation and worker routing contracts until equivalent filtering and invalid-input behavior are covered. |
| 29 | The two tracking integrations can share an error mapper once provider response handling is covered in both paths. |
| 30–31 | Remote mouse and keyboard listeners own separate event streams and cleanup. A shared subscription helper would need explicit stream ownership. |
