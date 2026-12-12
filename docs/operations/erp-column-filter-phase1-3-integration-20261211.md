# Phase 1–3 integrated filtering candidate — 2026-12-11

Status: source integration candidate, NOT release-certified. No production merge, deployment, or CI requested.

Pinned parents:
- main: 3edd42adb45bb5863007f66a1e5ebc72f4ce7708
- Phase 3 (includes Phase 2): a6e9cf1e67c18a13fee446f0ceb56d67e78dfd54
- verification corrections: 098798cce25336a4692a3fe7ed1a14f71c6d7214

Exact recursive Git tree comparison against each branch's main merge base (c86b54e80388083d39701e7492c2b9f005418515 and c707f53e01137282441a75e6b3fa7eabf05ef5c7) found 93 and 131 changed files, 213 unique. Applied 202 exact uncontested blob changes on current main. Reconciled all 11 competing paths:
- column-filter-menu: retain main ToggleGroup UI and Phase 2 search-selection behavior.
- Retail catalog filter UI, shared contract, query predicate, tests: combine price facets, authorized location scope, strict comparisons and null-safe selections.
- Stock Flow detail model, detail renderer, stock-in renderer: preserve complete-history snapshot, original report scope, incomplete-data warning, totals/export protections, and per-column filtering. Include company role in query identity.
- Stock Item Vouchers model: preserve correction-branch company/role cache keys, refetch and error handling; carry Phase 3 filter scope and add cancellable fetch.
- Retail sales history route: preserve correction-branch extracted query and matching export. Port Phase 2 strict operators and null-safe selection semantics into shared retailSalesHistoryHeaderQuery; add SQL-generation regression cases.
- Retail stock count query: retain allowed location predicate, strict operators and null-safe exclusions. The identical route authorization change was copied intact.

No conflict markers or arbitrary preference for the older branch. The two original branches remain intact. Only the candidate branch is intended to receive the integration.

## Required release evidence

1. Phase 1 revision 4 (701 IDs, 44 historically open scope checks) must be reconciled against the integrated candidate, including approved workflow exclusions and actual scope/permission evidence. Do not convert source-only claims into runtime passes.
2. Full TypeScript, application build, focused actual Vitest, PostgreSQL fixture tests, and existing regression suites. Verify exact exported rows, all allowed facets, company/role/location switching, hidden cost fields, and unchanged financial and stock totals.
3. Browser desktop/mobile, zero-result recovery, partial page/large dataset behavior, and disposable tenant access tests. No live data mutations.
4. Phase 4 contains further work and is not integrated by this candidate. Preserve its distinct branch and separately reconcile tracking field contracts.
5. Keep trackers #3815, #3822, #3831 open until their actual acceptance checks pass. No production deployment or full verification claimed.
