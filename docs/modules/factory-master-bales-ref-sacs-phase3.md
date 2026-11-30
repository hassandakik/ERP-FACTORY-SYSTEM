# Factory Master Bales & REF SACs — Phase 3

Open a master bale from Factory → Bale Explorer → Master Bales & REF SACs.
Generate one or several sacks in one atomic transaction. Each inherits the
master's company, product and location; actual kg and USD selling price are
entered individually. The form previews allocation, remaining kg and selling
value using exact integer units, not floating-point arithmetic. A maximum of
100 sacks per request bounds transaction size; subsequent batches are allowed.

The server scopes every read and write to the active company and assigned
location, locks the master before changing sacks, recomputes capacity, and
uses the Phase 1 database guard as the final over-allocation defense. A
transactional audit receipt stores the canonical request hash and all created
references. A repeated request ID for the same master and payload returns the
original references (including if subsequently voided); reusing it for a
different payload is rejected. The form retains its request ID after a failed
response until retry or explicit discard. There is no automatic resubmission
after closing or reloading the page; inspect existing sacks first.

The available list shows all references including voided history, weight,
individual prices, and aggregate available selling value by currency. A price
edit uses optimistic previous-price checking. A reasoned void releases exactly
that sack's weight without deleting the reference; a repeated void is a no-op.
No raw material, production, ordinary bale, voucher or supplier posting is
introduced. There is no sales state yet: Phase 5 must add sold-state validation
to both price and void operations under the same lock before POS integration.
Phase 4 will supply barcode labels/printing.

Verification includes focused contracts, service-level transaction/replay tests,
and disposable PostgreSQL multi-row allocation tests.

No new migration is required for Phase 3: batch receipts reuse the existing
audit log and the Phase 1 tables. The Phase 1 PostgreSQL 18 schema manifest,
CI, typecheck, frontend build, and disposable database tests remain release
gates. Do not deploy or merge the draft until verified.
