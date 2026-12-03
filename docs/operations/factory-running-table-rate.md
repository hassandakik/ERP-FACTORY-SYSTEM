# Factory Production: running Balance on Table rate

This is an operational display estimate, not an alternate ledger. In Factory
Overview, Production shows a separate Running Rate in Overall Balance on
Table. No current or historical batch cost is modified. The Cumulative Rate,
its published Value, existing summary values, production cost, exports, and
Net Position remain on their previous accounting paths.

The estimate starts at the first available business date and runs through
the selected end date. Each day adds original mix batches at their stored
costs, then removes eligible produced-bale weight at the resulting weighted
average. Inputs and output are grouped by date; the estimate does not assert
intraday ordering. Carry-forward rows are excluded to avoid double counting.
Material fully used up carries no value to the next day. Inconsistent history
or missing values suppress the estimate rather than inventing a rate.
Starting-date, worker, and selling-price filters do not redefine the
company-wide pool. Restricted costing roles do not receive the field.

## Review, release, and rollback

- Keep this on the feature branch until review. No migrations, jobs, vouchers,
  backfills, production configuration changes, or data corrections are needed.
- Compare the branch and its parent on the same data and end date: the original
  production-report response must match after removing the new optional field.
  Compare posted batch/bale costs, voucher entries, and the Net Position total
  and inventory line in the normal application. Do not release if they differ.
- Before deployment, rollback is simply not merging this branch.
- If deployed later under separate authorization, revert the feature commit
  with a new commit and release that revision through the usual checks. Do not
  restore or edit the production database. Re-read the report and Net Position
  and check they match the same-date baseline after the revert.
