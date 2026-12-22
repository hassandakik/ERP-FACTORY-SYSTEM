# HMD connector Phase 6 — bounded ordinary purchase import

The development-only HMD adapter in `server/services/hmdConnector/purchaseImportBindings.ts` binds the connector's purchase preview and approved post to a caller-owned ERP transaction. It does not call the legacy `/api/po-import/import` route because that route opens separate transactions for the voucher, purchase order, lines, charges and log.

The qualified slice is deliberately narrow:

- one ordinary active ERP company whose base currency is USD;
- one company-owned active supplier and one PO/container per workbook;
- active stock items matched by exact company code or exact company alias;
- rates stored to two decimals, quantities to three decimals and exact cent totals;
- an existing active leaf `PURCHASES` account;
- no supplier-partner, linked/intercompany, Properties, verified Factory-dispatch, return, backfill or repair workflow.

The workbook decoder accepts one visible literal XLSX worksheet and enforces the connector's file, expanded archive, entry, row, column and cell limits. Formula, hyperlink, date, active-content, external-link and extra/hidden-sheet input is rejected before business planning.

Planning rechecks active membership, `mod_inventory`, `act_import_data`, company/supplier/item ownership, natural file/container/PO uniqueness, the fiscal close and the exact Purchases account. Approved execution obtains the import advisory lock, reruns the planner, locks current records and then creates the container and purchase document. The supplier liability is posted through `postErpVoucherTx`; `syncPurchaseOrderGitTx` applies the existing perpetual-inventory basis. Lines, charges, import log and an explicit business audit are in the same transaction, followed by voucher readback.

Qualification used a dedicated disposable localhost PostgreSQL database after all 84 registered migrations plus the isolated connector security schema. The test command was run serially (`--no-file-parallelism --maxWorkers=1`) to avoid the known shared-fixture collision. Synthetic data only was used. The public connector registry test proves altered approval denial, current permission revocation, foreign-company supplier denial, identical replay, distinct-key concurrent one-winner execution, forced audit-write rollback, supplier and GIT balance, import log and audit evidence.

This is development evidence, not production approval. No production connection, migration, deployment, app publication or external delivery is configured.
