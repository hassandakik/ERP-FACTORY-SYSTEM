# Phase 10 · Sack permissions and regression coverage

## Retail operations

| Action | Required access |
| --- | --- |
| Manage intake, contents and location inventory by sack | Unrestricted Retail Owner, Admin or Developer with import and cost access |
| Confirm a receipt or submit its contents | Intake access, accounting access and voucher creation |
| Offload pieces | Intake access and stock transfer permission |
| Export Location Inventory by Sack | Intake access and Excel export permission |
| Read Sack Profitability | Retail analytics, cost and profit access within the reader’s location scope |
| Export Sack Profitability | Profitability access and Excel export permission |
| Reconcile a linked Factory trip | Intake access in Retail and unrestricted administrative membership with cost and accounting access in both companies |
| Read the company inventory reconciliation | Company-wide, non-POS membership with accounting and cost access. Sack and location controls are available to Owners, Admins and Developers. |
| Settle or reverse a paired payment or correct a linked Factory trip | Unrestricted Owner or Developer membership with cost, accounting and voucher creation rights in both companies |

The existing role permission system supplies the grants in this table. The server also checks the workflow’s activation switches and the state of the receipt before posting. A cashier assigned to one store can sell and return stock there. The location recorded on the sale also applies to retries, returns and cancellations. Operators with several POS location assignments retain access to their assigned stores.

## Regression examples

- Two sacks supply the same barcode at different costs. Moving three pieces to a shop, selling them, refunding one, cancelling the rest, and reversing one receipt preserves the other receipt’s stock and supplier credit.
- In the mixed-cost sale, three pieces cost $5 in total. Returning the $1 piece leaves $4 in cost of goods sold and $6 in gross profit on $10 of net sales. The dashboard, variant sales report and ledger use the original booked amounts.
- Concurrent requests submit one receipt, offload the last piece once and complete one checkout. Repeating the winning request returns its original result. The test starts from a fresh PostgreSQL database and applies the numbered migrations.
- Two spreadsheet uploads accumulate 5,001 distinct rows. Repeating either upload preserves the original contents, piece count and supplier credit.
- When Retail has already booked a Factory invoice ahead of arrival, an ordinary supplier import using the same supplier and invoice is refused even if it omits the sack reference. The physical receipt adopts the original voucher.
- Store assignments also apply to stock counts, adjustments, stock movements and reports. Scans and stock counts use the same time basis so a sale before a count is treated consistently when the database runs in UTC or Africa/Kinshasa.
- Switching companies while a sack photo is being prepared cancels the upload. If the company changes before the upload response arrives, the previous company’s photo is discarded from the current form.
- Existing supplier spreadsheets, ordinary supplier purchase posting and normal Factory dispatch posting remain covered by their existing regression suites.

## Focused verification

The focused runs covered PostgreSQL accounting and stock workflows, the application’s registered HTTP routes and permission declarations, the frontend and Excel downloads, and the Node allocation tests. Database checks included concurrent committed transactions and stock-count and POS regressions under UTC and Africa/Kinshasa. The mixed-cost reports were also exercised with the application set to Asia/Beirut.

## Release status

Phase 11 covers repository-wide CI, final end-to-end verification and release. Phase 10 runs on the draft feature branch.
