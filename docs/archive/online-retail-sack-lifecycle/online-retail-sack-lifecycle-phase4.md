# Online Retail sack lifecycle — Phase 4

**Status: allocation and receiving submission source implementation committed; full
application and database verification pending.** Do not merge or deploy this
feature branch. No production data or financial configuration changed.

## Implemented

- Server-owned six-decimal allocation by physical piece count. The full original
  sack value is distributed deterministically across immutable line identities;
  residual micro-units remain attached to the exact piece ranges.
- Read-only review endpoint and review screen show quantity, USD original cost,
  average per piece, exact line values and the two-decimal journal amount.
- Review fingerprint binds company, sack, version, supplier, receiving location,
  original voucher/account, saved item contents and exact allocation. Submission
  requires the current reviewed fingerprint and explicit physical-count approval.
- The submission transaction checks the active USD Retail company, original
  receipt posting identity, live original journal, company-owned pending asset,
  original supplier credit and exact historical USD amounts. Missing, reversed,
  inconsistent or already-reclassified receipts are refused.
- Stock rows are locked in stable variant order and their quantity and average
  cost are read and written as decimal strings. BigInt projection preserves
  fractional legacy quantities and computes weighted inventory costs without
  binary floating-point conversion. A projection that cannot reconcile at
  ledger-cent precision is refused rather than inventing inventory value.
- Initial receiving batches preserve sack, variant, row, barcode, location,
  quantity, original exact allocation and range identity. Full range coverage
  and cost reconciliation are checked before commit.
- One transaction creates/reuses catalog identities, writes receiving inventory,
  movements, and an asset-only journal: Dr receiving inventory / Cr pending
  sack inventory. No new supplier credit is created. Retrying the same reviewed
  version/fingerprint returns the saved result without another movement or
  journal. Zero-cost receipts do not create a reclassification voucher.
- Sack Management exposes the review, submission and submitted status.
- Two protected API routes and corresponding route/access manifests.

## Activation boundaries

RETAIL_SACK_SUBMISSION_ENABLED defaults to off. The submission UI and API refuse
stock submission unless explicitly enabled. Do not enable it until the later
receiving-stock, offload, POS, adjustments, reversals and batch valuation
integration is complete and verified. Current aggregate inventory cannot
represent every possible six-decimal exact batch allocation at ledger-cent
precision; these cases fail closed. Receiving batch statuses are stored, but
ordinary POS and all other stock writers do not yet enforce those statuses.
The earlier pending financial confirmation flag also remains off by default.

## Verification

Executed the four committed isolated Node projection tests locally:
4 passed, 0 failed. Exact tested Git blobs:
- cf5a8e463fc0689833428f29b79eec13a12188a5 (projection)
- 699fd9e1ddce9c7ba831929c7c45a67836255972 (tests)

Coverage includes the USD 200/200-piece receipt, weighted existing stock,
fractional quantity, rounding rejection, invalid values and database numeric
precision overflow.

Twenty static source consistency checks passed against committed files. These
cover matching route and access manifests (2561 routes), review fingerprint,
transaction locking, original voucher checks, decimal projection, batch
identity, asset-only journal, default-off gate and UI integration.

Committed but not executed: tests/retail-sack-submission-db.test.ts, including
review fingerprint and strict input tests plus rollback-only integration for
200 pieces at USD 1, exact stock value, original USD 200 supplier payable,
two-sided asset transfer, receiving batch identity, repeated submission,
movement counts and refusal to edit submitted contents.

Full typecheck, build, browser, PostgreSQL and existing Retail regression suites
remain unverified. Previous GitHub Actions runs failed to start. These isolated
results are not release approval. Phase 5 was not started in this pass.
