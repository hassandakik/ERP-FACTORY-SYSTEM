# ERP management posting lock and historical corrections

## Policy
A management baseline is not a fiscal close. The actual dated Net Position
snapshot is stored with its digest. A report beginning the following day
uses that immutable opening. Never post a balancing journal solely to
normalize the opening. Deployment does not activate any company's lock.

The lock is enforced in the database. Every lock check runs with the
company-scope maintenance setting, so a writer scoped to another company
(or using the runtime `erp_app` role under RLS) still sees the lock. The
fiscal `app.closed_period_override` never bypasses a management lock.

## What the lock covers (migrations 0076–0078)
Vouchers and entries, opening balances, POS sales and credit notes, POs and
PO lines, containers, container charges, offloads and offload items, stock
adjustments and transfers, inventory value movements, supplier return
batches and lines, payroll runs and items, salary advances and their
deductions, employee advances and repayments, bonuses, factory worker
deductions (amount and date; the applied flag may still be settled),
intercompany transfers, trades, receipts, receipt items, receipt charge
mappings, container payments and cancellations, exchange rates (a global
rate is locked when any ERP company is locked), FX realizations, freight
payments, container sales, fixed assets and inventory cut-overs. Lock
events are append-only.

## Supported correction paths
All corrections post on the company's current open business date with the
user, reason, timestamp, source reference and an expected revision. The
original documents and vouchers are never changed and become immutable.

- USD ordinary ERP POS: price, quantity, item substitution, cancellation
  and funding account; signed current-period sale lines and stock movement.
- Standalone posted manual journals, receipts and payments: atomic reversal
  and replacement. Foreign-currency (e.g. ZMW) journals keep their original
  currency and stored historical rate; any other rate is refused, so FX
  revaluation stays a separate realization.
- Paid USD payroll: corrected base salary, worker deduction refund, funding
  account, and salary-advance deduction increase, decrease or reallocation
  between advances. A changed advance deduction needs an explicit
  allocation unless exactly one advance qualifies. Net-zero reallocations
  are recorded without a voucher.
- Salary-advance deductions are permanently linked to their source
  (`salary_advance_deduction_sources`: payroll run item, manual, or
  correction). Undoing or deleting a payroll run restores only its own
  linked deductions. Legacy month-only rows are linked by migration 0078
  only when unambiguous; the rest appear in the review queue
  (`GET/POST /api/payroll/advance-deduction-review`) for an administrator to
  attribute, mark manual, or record a missing withheld deduction. A
  deduction recorded against the wrong advance is reassigned by a dated
  pair (`POST /api/salary-advances/deductions/:id/reassign`).
- Landed charge of an offloaded container (single active offload, or a
  single periodic linked receipt): reviewed remaining quantities by
  item/location, signed difference split between stock, sold cost and the
  share already returned to the supplier (supplier return cost variance).
- PO line purchase price of an offloaded container
  (`POST /api/purchase-order-lines/:id/management-correction`): the supplier
  payable moves by the share not returned, reviewed on-hand stock is
  revalued and the rest is expensed (Purchases if periodic, COGS if
  perpetual).

## Deliberately refused cases (need a reviewed adjustment)
Never guess historical allocations. These are refused with a clear message
and nothing is posted: subsidiary POs with a paired parent voucher, native
currency PO lines, linked-company containers (corrected through the
intercompany cost revision), PO lines sharing a product, ordered vs
received quantity differences, quantity changes and product replacement on
a received PO line, multiple or suspended offloads, freight creditor
changes on paid charges, non-USD payroll, and GIT/perpetual linked
receipts. Do not activate a management lock if a company still needs one of
these workflows for its open items.

## Net Position reconciliation
The bridge explains, from source records with the report's own cutoff:
operating result, capitalized receipt charges, dated container cost
corrections (charges and PO lines, including returned shares), salary
advances recovered through deductions, stock mixing, other income, exact
sales cost and receipt valuation differences. A date range is the closing
position minus the preceding day's opening. Anything else stays visible as
"Unexplained"; it is never balanced by a journal.

## Release evidence and gates
Isolated PostgreSQL tests: lock/reopen, POS corrections, manual and FX
journal corrections, payroll corrections with advance deductions,
deduction source linkage/review/reassignment, container charge and PO line
corrections with supplier returns, database immutability, cross-company
lock visibility, stale revisions and unauthorized users. Before activation:
run the read-only verification on a restored copy of production, review the
advance-deduction queue for each company, check the authenticated UI and
exports, then lock one company at a time. No production journal, inventory
row or management lock is changed by deployment or testing.
