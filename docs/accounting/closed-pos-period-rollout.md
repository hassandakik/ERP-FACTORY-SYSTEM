# ERP management posting lock and historical corrections

## Policy
A management baseline is not a fiscal close. The actual dated Net Position
snapshot is stored with its digest. A report beginning the following day
uses that immutable opening. Never post a balancing journal solely to
normalize the opening. Deployment does not activate any company's lock.

## Supported correction paths
- USD ordinary ERP POS: price, quantity, item substitution, cancellation
  and funding account; signed current-period sale lines and stock movement,
  with original booking preserved and optimistic concurrency checks.
- Standalone posted USD manual journals, receipts and payments: atomic
  reversal and replacement on the current business date.
- Paid USD payroll: corrected base/net salary by employee and funding
  ledger account. Prior advance and worker deductions remain unchanged.
- Standalone active single offload with an exact original USD local charge:
  reviewed remaining quantities by item/location, signed cost difference
  allocated to current stock and sold cost, separate dated evidence,
  immutable original receipt/charge and consistent current display.

## Deliberately refused cases
Never guess the allocation of historical advance deductions, stock lots,
foreign currency amounts or paired-company liabilities. Changes to
deductions, linked Properties/ERP receipts or POs, multiple/suspended
offloads, supplier returns, and other ambiguous source documents require
their own reviewed accounting lifecycle. No fiscal lock bypass is allowed.
Do not activate a management lock if the company's necessary source
workflows are not supported. Corrected source records and correction
vouchers remain immutable even if a management period is reopened.

## Release evidence and gates
Isolated PostgreSQL test exercises lock/reopen without fiscal journal,
price/stock/payment/cancellation corrections, ordinary manual expense
correction, payroll correction including a funding change, exact signed
landed-cost adjustment, historical stock replay and Excel/Net Position
opening parity. Verify all current tests and production build/typecheck on
the exact release revision. Check authenticated UI, every export and
company-specific data before activation. No production journal, inventory
row, or management lock was changed in the validation environment.
