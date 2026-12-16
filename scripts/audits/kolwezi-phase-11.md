# Kolwezi transfer verification · 16 December 2026

Phase 11 used synthetic records in disposable PostgreSQL 18 databases migrated through 0085. Each database suite ran in its own fresh copy. No production balance or mapping is certified by these results.

| Suite | Node test results passed, including parent tests |
| --- | ---: |
| Accounting and report characterization | 11 |
| Order history and access | 11 |
| Drafts and whole-location selection | 7 |
| Posting, resale, receipts and concurrency | 16 |
| Reversal and replacement | 3 |
| Total | 48 |

## Reconciliation evidence

- Source issued $86.67 from two locations with different rates. The supplier debit and Sold Stock credit balanced. The monthly and total profit workbook showed zero transfer profit.
- A separate order carried $100.00 goods plus $12.25 source freight into Properties. Another $7.75 raised the destination PO to $120.00. Receiving added $2.55 transport. Two bales entered destination inventory at $122.55 total. Properties had no local stock. The original revisions stayed unchanged. No voucher in the fixture was out of balance.
- A forced failure at receipt audit insertion left vouchers, history and stock unchanged. A successful retry posted once. Repeating the request returned the receipt. A new request and an attempted full reversal after receipt were refused.
- A single order issued 9,003 bales from 3,001 source locations. Cent splitting produced 6,002 lines on each PO at $30,010.00 per PO. A one-cent local charge resulted in $30,010.01 received. Both source quantity and value cleared. The test exercises repeated items across locations, not 3,001 distinct destination products.
- Two concurrent approvals against one remaining bale produced one PO and a single $11.00 supplier debit.
- Zero and negative balances were excluded from positive whole-location selection. Unsupported perpetual posting remains blocked. Reconcile negative exceptions before any cutover.

## Repeat the checks

Run `node --import tsx --test scripts/audits/kolwezi-sales-transfer.node.test.mjs`. For each of orders, drafts, corrections and posting, prepare a separate empty migrated PostgreSQL database named `sales_transfer_test_<suite>`. Point both `SALES_TRANSFER_TEST_URL` and `DATABASE_URL` at that same disposable database. Run `node --import tsx --test tests/db/sales-transfer-<suite>.node.test.mjs`. The posting suite uses the ERP pool for linked receipts and the test client for source posting. The posting and corrections suites commit synthetic data. Discard the databases afterward.

## Phase 12 boundary

Verify live item mappings, company permissions, creditor accounts, current quantities, negative exceptions and valuation at the agreed cutoff before posting. Reconcile stock, transit, statements, and Net Position against that snapshot. Skip cash and account migration. Received stock remains subject to the linked correction workflow. These checks do not authorize a release or live migration.
