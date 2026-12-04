# Online Retail sack lifecycle — Phase 6

**Status: source implementation committed; integration verification pending.**
Do not merge or deploy this feature branch. No production data, accounting
configuration or environment flags were changed. Phase 7 was not started.

## Implemented

- Sack Management and exact Location Inventory by Sack expose full, partial and
  bulk offload, with source-specific remaining quantity, item selection, main
  destination, completed movement receipts and paginated per-sack history.
- Full offload uses every remaining receiving piece, independent of the active
  inventory filters. Partial offload accepts a positive whole-piece quantity
  per variant and splits immutable ranges without changing the original
  allocation. Bulk requests support up to 50 sacks and 50,000 item transfers,
  committing all selected sacks or rolling the entire request back.
- The first offload pins a main destination for that sack. Later partial
  offloads must use the same destination and asset accounts. This is a
  deliberate design choice to preserve cumulative ledger rounding; normal
  downstream available-stock transfers are separate lifecycle work.
- Company-owned active locations, USD Retail company, active inventory asset
  accounts, current version, original submission posting and exact prior
  offload event/range/journal evidence are validated before movement.
  Missing, reversed, altered or overlapping prior evidence is refused.
  Prior history verification is bounded at 5,000 events per sack.
- Stock rows are locked in a stable order and valued using original allocated
  cost, with exact decimal-string projections and paired movement records.
  Material aggregate discrepancies are refused. The receiving and destination
  aggregate inventory values must reconcile at ledger-cent precision.
- If inventory accounts differ, post Dr destination inventory / Cr receiving
  inventory. If accounts are shared or the cumulative booked delta is zero,
  no separate journal is needed. The original supplier credit and total
  original sack cost stay unchanged.
- Cumulative rounding posts differences between successive rounded cumulative
  allocated values: e.g. USD 1 over three pieces moves as 0.33, 0.34, 0.33
  when there are distinct accounts. The exact piece values remain
  0.333334, 0.333333, 0.333333.
- Parent request and individual sack movement identities are durable and
  version checked. A retry of the same canonical request returns the prior
  result; changed contents or a stale version are refused. The UI preserves
  the exact failed request for retry and refreshes saved stock before allowing
  a new selection. Movement history and relevant cached reads are refreshed.
- Three administrator/import-permission API routes with active-company
  scope and no cross-company overrides.

## Verification performed

Node 22.16.0, exact committed Git blob copies:
```
node --test tests/retail-sack-offload.node.test.mjs
# 7 passed, 0 failed
```
- 2131709b2194c7a0d5f085a5acaac21b0d2636fc (offload planner)
- 643bdf5d422974199a2d6a542dee2d4d4b0a7928 (stock projection)
- cf5a8e463fc0689833428f29b79eec13a12188a5 (receipt projection)
- 7c883fa5f30d0ae2dd31f7bb5293aeb10fd03bf5 (allocation)
- 290f518e0075ffd3dc5efd957945d556ec036f2f (test suite)

Tests cover 80 then 120 pieces of a 200-piece sack, exact provenance,
cumulative cents, destination pinning, duplicate and oversell rejection,
mixed-cost aggregate rows, fractional legacy quantities, final micro-cent
residual, zero cost and material discrepancy refusal.

29 static source/manifest assertions passed (2,566 registered routes in each
manifest). These are not a live Express route-stack test or full typecheck.

## Remaining acceptance gates

Committed tests/retail-sack-offload-db.test.ts for rollback-only integration:
partial/full 200-piece transfer, actual distinct-account ledger balances,
supplier credit unchanged, replay, stale version and tampered prior history,
bulk rollback on a later failing sack, same variant in two different sacks,
shared-account transfers without journals, cross-company denial, fractional
cent journals and zero-cost sacks. Not executed in this session.

GitHub Actions run 47164652723 returned startup_failure with zero jobs.
A complete repository checkout, PostgreSQL integration tests, application
typecheck/build, existing Retail regressions and browser tests remain
unverified. The exact batch and aggregate valuation may differ at sub-cent
precision, and material mismatches fail closed. More work in Phase 7 is
required to ensure all existing stock writers, POS, returns, adjustments
and corrections preserve the batch identities.

RETAIL_SACK_OFFLOAD_ENABLED defaults to false. Leave it and the earlier
submission/financial confirmation flags disabled until the entire lifecycle
passes its integration and accounting checks. No production activation or
Phase 7 work was performed in this pass.
