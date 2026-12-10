# Linked periodic receipt suspension: qualification handoff

This draft contains a verified inventory planning step. It intentionally does not change the Suspend route,
post a stock movement, toggle a voucher, or deploy. It covers historical-periodic receipts only.

- **Invariants:** Use the immutable receipt identity, original canonical movement, current locked location row,
  and the independently posted dated settlement when the receipt previously covered negative stock. Subtract
  the original net inventory delta from current inventory; do not restore the old preimage over intervening
  sales/transfers. Permit signed balances, keep the negative layer at its verified cost, and reject inconsistent
  resulting signs instead of inserting a balancing value. Receipts with perpetual GIT posting are a separate case.
- **Remaining integration:** Add a versioned, idempotent stock suspension action under the existing receiving
  permission and durable transaction. Bind original receipt and lifecycle identities under lock, prevent double
  reversals, append the canonical compensation and dated inventory-value evidence, and create any incremental
  shortage layer. Stock quantity/value, shortage layers, accounting period, and lifecycle event must commit or
  roll back together. Do not make duty/transport optional as a side effect. Old status-only holds need explicitly
  authorized reconciliation, with only their verified still-owed charges put back into posting.
- **Required end-to-end tests:** Signed route, approval/role and cross-company isolation, stale read, replay and
  concurrent attempts, exact negative cost and layer, later sales/transfers untouched, failure on one item
  rolls back all, preview vs. committed value, fiscal lock, and restore with no duplicate receipt. Reconcile
  live/as-of Stock in Hand, Stock On The Way, and Net Position; do not count the same goods twice. Verify
  actual charges and postings independently before attempting a live data correction.
