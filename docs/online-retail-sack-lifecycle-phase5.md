# Online Retail sack lifecycle — Phase 5

Status: source implementation committed; full application and PostgreSQL
verification pending. Do not merge or deploy this feature branch. No production
inventory, financial configuration or supplier balances were changed.

## Implemented

- Retail Inventory now includes a Location Inventory by Sack workspace. The
  existing aggregate catalog remains available and its historical supplier
  receipt filter retains its existing semantics. An explicit link opens exact
  tracked stock when a sack reference has been selected.
- Exact remaining pieces and original cost are computed from validated
  submitted sack ranges, not from whole-variant quantity or weighted catalog
  cost. Separate sacks sharing the same variant never combine.
- Filters: current or last location, original sack reference or permanent
  sack code/ID, supplier, status, item name/SKU/barcode, category, brand, size
  and color. The sack selector is searchable and paginated.
- Receiving and available stock are separately displayed. Sold and discarded
  ranges remain visible in history, including fully exhausted sacks, but do
  not contribute to remaining stock quantity or value.
- Original receiving location, original item descriptors, current or last
  location, original reference and permanent sack identity are preserved.
- Exact decimal range values and six-decimal average cost are calculated
  using integer micro-units. Totals cover all matching rows before pagination.
- Two protected read-only API routes and both route manifests are committed.
  Access follows the existing unrestricted Retail administrator/import
  permission boundary. Company ownership and expected active-company IDs are
  checked. No cross-company route scope is requested.
- Phase 9 replaced the original 500-sack and 250,000-range limits with paged source reads. Location, sack and supplier filters still narrow the source set.
  Over-limit queries refuse with a narrowing instruction rather than silently
  return incomplete totals. Ordinary untracked stock is not included.

## Verification

Five isolated Node projection tests executed against exact Git blob copies:
5 passed, 0 failed.

- e026a53e3b3211a30b42e5a4cfaa6bac9c6623af (projection)
- c10bb1216d42e9a61a0bf8c326345ad3273a1169 (tests)
- 7c883fa5f30d0ae2dd31f7bb5293aeb10fd03bf5 (allocation dependency)
- bdfb83bab01eada9638a759d708bfdfa3f9efc01 (transition dependency)

Tests cover identical variants from different sacks, partial offload and sale
simulation, exact micro-unit remainder, totals before pagination, combined
filters, exhausted history, duplicate source and missing item refusal.
These are pure planner tests, not live offloading or POS integration tests.

21 static checks passed before the final location-query narrowing refinement;
the two route manifests contain 2563 registrations. The refinement is
committed but has not been exercised in PostgreSQL.

Committed tests/retail-sack-location-inventory-db.test.ts for malformed
filters, complete persisted range coverage, legacy/pending receipt exclusion,
company isolation, source selection, location totals and no voucher writes.
The PostgreSQL fixture, full typecheck, application build, browser and ordinary
Retail regression suites have not run.

## Remaining activation boundaries

The workspace reads the recorded batch state only. Live ordinary stock
writers have not yet been integrated with that state. Consequently submission
remains gated off, and the exact view must not be treated as verified live
inventory until offload, sale, return, transfer, adjustment and accounting
integration tests pass. No Phase 6 activation or implementation was performed
in this focused pass.
