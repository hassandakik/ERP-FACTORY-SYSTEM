# Sales transfer history and transaction links

Migration 0093 adds five tables. There are no routes, startup writes or production backfills. The order UUID identifies the same transfer throughout the workflow. Human-readable numbers are unique within the source company. A route identifies the three companies, currency and optional whole-location constraint. One immutable revision holds the supplier, effective date, accounting basis, actor, reason, request digest and exact merchandise total. Each version has its own complete item and charge snapshot. Document links accumulate across revisions.

## Transaction contract

Call `appendSalesTransferTx` in `server/services/sales-transfer/orderHistory.mjs` with a connected pg client inside the existing transaction. The caller must abort on any error, including commit-time foreign key failures. The adapter requires a trusted authorization callback returning true for the actor, action and route, including on retries. The source must be in the database scope. Resolve any other required company access on the server using the existing company authorization mechanism. Do not pass client-controlled scope, actor or posting callbacks.

Use a stable order UUID, request key and exact command across retries. Replaying the same command returns the original revision without posting. Changed payloads for an existing key and stale versions fail. The posting callback runs after serialization and before sealing. It must use the same connection, perform only transactional work and return newly created links. Deliver files or notifications only after commit. Use `readSalesTransferTx` with the source company, order UUID and optional version to read the saved snapshot and its cumulative links. Amounts, quantities, rates and bigint movement and receipt IDs are returned as strings.

| Action | Result | Required new links |
| --- | --- | --- |
| save | Draft, including subsequent saves | None |
| confirm | Properties OTW | One source voucher and one Properties PO |
| resell | Destination OTW | One destination PO and the active trade connecting both POs |
| receive | Received | The linked trade's destination receipt |
| revise | Same confirmed state | Attach any new correction documents |
| reverse | Reversed, terminal | Reversal evidence |

Persist one row per source location and product. Use exact decimal strings and the actual relieved value. The same product at multiple locations must have a consistent mapping. Carry prior lines and charges forward on resale and receipt, adding only the appropriate new stage charges. Use an explicit revision for a correction. Use stable charge IDs and a separate link row per new voucher, PO, trade, receipt or movement. The original links remain available after reversal.

## Verification

Use an empty, disposable PostgreSQL 18 database named sales_transfer_test or beginning with that prefix. Use a local test owner with permission to create a temporary test role. Apply the full migration chain with the repository runner. Set SALES_TRANSFER_TEST_URL to this database and run `node --test tests/db/sales-transfer-orders.node.test.mjs`. The fixture rolls back its rows and role. It uses real ERP table constraints and synthetic, pre-created documents. The independent Phase 1 checks run with `node --import tsx --test scripts/audits/kolwezi-sales-transfer.node.test.mjs`.

The fixture exercises linkage and persistence. It does not issue inventory, calculate average cost, authorize an ERP session, execute the business posting service, revalue sold stock, or settle balances. Later stages must supply those operations and validate the amount and accounting legs of the linked documents. Keep the Phase 1 monthly and perpetual reporting checks in place until the corresponding implementations are tested. Recheck migration numbering and regenerate the manifest against the eventual release base before opening a main PR.
