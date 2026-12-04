# Online Retail sack lifecycle — Phase 8 accounting

Phase 8 connects each linked Retail sack to the Factory dispatch that priced it. Sack Management shows the Factory receivable, Retail invoices booked, value physically received, receipts outstanding and paired cash payments. Both the individual bale and its original vouchers remain traceable through submission, transfer, sale, return and correction.

## Receipt and payable

- A Factory customer must be explicitly mapped to a supplier in the receiving Retail company. The posted dispatch identifies the physical bale, frozen revision and original customer journal. The receipt retains that identity on both sides.
- Each bale receives its original goods cost, its share of billable charges and its discount. If the loading has additional order charges, the signed combined invoice and original order journals establish their values. Integer-cent allocation across the original bales preserves the total. Factory internal expenses remain with the Factory.
- Retail can book the source invoice before the bale arrives. Receiving it later adopts the original supplier credit after checking the actual posting request, voucher, supplier, pending asset, amount and source reservation. This moves the sack from **awaiting receipt** to **pending** while preserving the voucher. A supplier name, a matching amount or an unallocated opening balance cannot establish that a historical credit belongs to this bale.
- Confirmation debits the pending sack asset and credits the supplier. Submission reclassifies that asset to receiving stock at its booked value. Offload, movement, count and sale preserve each tracked piece's original cost. Positive-cost receipts post an inventory journal. Zero-cost receipts retain the source evidence.

## Cash and corrections

- An unrestricted Owner or Developer in both companies can confirm a real USD transfer. The operator selects both cash or bank accounts, supplies a transfer reference and confirmation evidence, and allocates the full amount among confirmed receipts on the trip.
- One transaction credits the Factory customer receivable, debits Factory cash, debits the Retail supplier and credits Retail cash. Reciprocal evidence joins both voucher IDs to the allocations. A retry returns the original posting. Unexplained customer credits, supplier debits and opening balances require reconciliation before another transfer.
- A payment reversal requires confirmation of both actual cash reversals. It mirrors both original vouchers at the original amounts, records both reversal IDs and restores each receipt's available balance. Ordinary cash forms protect parties with paired settlement history.
- Before correcting an external or Factory sack, return sold pieces through POS and receive any transfer still in transit. Stock already written off requires separate loss correction. The stock reversal removes only the receipt's remaining pieces and reverses the corresponding stock and supplier journals. Factory receipts use a whole-trip review covering claims, stock, paid amounts and journals. Reverse any outstanding paired payment first.
- An unconsolidated trip can reverse its original Factory financial posting. For a finalized combined invoice, a linked commercial credit reverses the affected truck's commercial amounts, including its allocated order charges. Neighboring trucks retain their charges and original invoice history. Earlier corrections have to reconcile to both companies' evidence before another revision can be booked or corrected.

## Stock value and ledger reconciliation

Live Retail Net Position and inventory reconciliation use the same stock value. Submitted sack pieces retain their exact allocation and booked cents. The remaining ordinary stock keeps its own cost basis. Pending receipts stay in a separate asset control. Location detail identifies each configured inventory account and avoids counting a shared account's ledger balance once per location. Historical Net Position continues to use dated ledger balances.

## Verification and release

Focused local checks use an isolated PostgreSQL cluster migrated with the repository schema. Factory fixtures exercise the real dispatch and accounting services. The test app registers the relevant route groups. Checks cover ordinary and charged dispatches, invoice-before-arrival adoption, signed order charges, mixed stock valuation, receipt and submission reversals, protected vouchers, supplier history filters, paired postings and settlement replay. For atomicity, a database test rejects the second cash leg and asserts that the first journal and payment record both roll back.

The 124 focused local tests included 56 Node domain tests, 32 tests across the eight receipt, inventory, accounting and voucher suites, 11 tests in the offload and POS suites, and 17 Retail/ERP Net Position regression tests. Three Factory source fixtures cover charged and uncharged dispatches, signed order-level charges, an adjacent truck and the original statement entries. Both whole-trip correction database cases passed, including a fresh correction after reposting and a commercial credit against a signed combined invoice. Three focused UI interaction tests also passed. TypeScript passed for the changed client, server and shared application files and their dependencies.

A separate disposable-cluster run used independent database connections for two transfers competing for the last available receipt balance, eight identical retries and three concurrent reversal requests. Exactly one transfer and one reversal pair were posted in each of the charged and uncharged scenarios. The committed Node tests exercise allocation, original cost, source replay and range invariants.

CI, the repository-wide build and browser acceptance are reserved for the final verification across all phases. Runtime switches for confirmation, submission, offload, reversals and paired cash posting default to disabled.
