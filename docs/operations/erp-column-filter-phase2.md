# Phase 2: opt-in shared Excel DataTable
Issue #3822. Phase 1 remains provisional (#3815). Do not migrate arbitrary tables without completing their deferred dataset, permission, totals and export checks.

## API
`ExcelDataTable` wraps the existing `DataTable`, `ColumnFilterMenu`, and loaded adapter. Each permitted column opts in with `excelFilter: { label, kind, value }`; stable IDs identify rules. No action, phone-hidden, or row-span field is inferred from text. Use source values (text as text, numbers as numbers, dates as ISO calendar dates) rather than formatted strings. A row-span grid requires a separately qualified projection. Complete loaded mode requires `filtering: { mode: "loaded", complete: true, scope }`; never pass a capped result or page. Key scope includes company, effective role, dataset, toolbar scope and other identity changes. Changing the permitted field set remounts loaded state. Scope/column rules never grant access.

Server mode uses `useScopedExcelHeaderState(scope)`, `state` and `resultState` envelopes, `requestKey`, `onChange` and `loadOptions`. Compute request rules using `scopedHeaderEncoded(scope, state)`. Reset page to 1 when rules change, key requests by scope/rules/page, pass the successful response's actual scope/rules/requestKey as resultState, and mark pending for stale page/window transitions. Apply permitted rules, facets, counts and ordering on the authorized full report server-side before pagination. Use matching field IDs and existing shared contract. Invalid/stale scope is not a successful page. Do not use client sorting/filtering for server pages. The owner must explicitly validate endpoint authorization, complete data, redaction and exports before activation.

Strict >/< (or before/after) comparisons are opt-in in loaded mode and in server mode when the endpoint implements and validates them. Daybook, Retail Catalog, Retail Sales History, and Retail Stock Count History have matching contract, SQL predicate and UI support. Other legacy contracts deliberately reject strict rules until their adapters are qualified. Existing numeric/date inclusive bounds, text Contains/Equals, dependent facets, blanks, sort, search, include/exclude selection, clear and size caps remain. Select all/Deselect all operate across the entire field. Search-specific selection controls preserve choices outside the search and label partial facet pages as loaded matches, not all matches. No silent truncation. Phase 12 retains work on performance of very large datasets.

## Pilot
Factory Stock Query → selected item → In-hand by location. Existing read-only report SQL selects company/product/location aggregate rows without pagination. Only Location, Bales, KG are eligible. Original product KPIs, sales, and exports remain untouched. No database writes. Current main changes are revalidated for each later integration.

## Defects addressed in this branch
- FILTER-001: Daybook Equals binds the lowered literal; Contains still escapes LIKE wildcards.
- FILTER-007: paged Retail stock-count history/facets use the existing assigned-location guard and allowed-location predicate, the same boundary as legacy reads. No actual live disclosure is claimed.

- Retail catalog and history exclusion predicates coalesce SQL NULL to FALSE before negation, so excluding a nonblank value does not accidentally remove blank rows. Sales history also explicitly recognizes the blank selection.

## Verification
Targeted local/manual verification only. CI not requested. Source tests supplied; full React/DB integration and authorized role/mobile runtime replay must be recorded before production certification. Other Phase 1 defects remain tracked.
