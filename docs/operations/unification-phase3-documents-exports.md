# Unification Phase 3 — Documents, exports, printing and receipts

Date: 2026-11-23  
Branch: `feature/unification-phase1-security-parity-20261123`  
Status: **Partially implemented; not certified.** Do not represent CI, browser testing or PDF styling parity as complete until executed against the final SHA.

## Source findings

1. Shared export standards already exist: `client/src/components/export/ReportExportMenu`, `client/src/lib/exportFile`, `client/src/lib/operationalExcelExport` and `shared/universal-excel/engine.ts`.
2. The Factory Stock Allocation V5 workbook already calls `fetchAllV5AllocationData` and uses the universal Excel builder. It explicitly colors available balances green/red/neutral. The 2026-11-18 UI closeout's **styling parity** exception must be verified against an actual workbook, not assumed from source.
3. `client/src/pages/pos/hooks/usePosInvoiceActions.ts` already opens the authenticated `/api/pos/invoice/:voucherId/pdf` generator for new-sale printing. `server/routes/pos/posPrintRoutes.ts` uses `generateInvoicePdf`. POS Daybook still has a distinct browser `useReactToPrint` receipt path in `client/src/pages/pos/usePOSDaybookStatePart1.ts`. Confirm receipt parity before migrating it.
4. `client/src/pages/stockitems/stockItemsExport.ts` already fetches complete filtered pages and checks counts, page size and unique IDs. Reuse its fail-closed pattern for other server-paginated reports rather than exporting the visible page silently.
5. The UI closeout leaves Credit Note/other voucher print coverage and several server-paginated report exports open; see `docs/ui-unification/closeout.md`.

## Code changes on this branch

- Factory V5 workbook now applies the active category selection and local text filter, matching the visible grid, after loading the complete server-filtered dataset.
- The workbook includes category and negative-only selection in its metadata for auditability.
- Added a source-contract regression test covering category/search/status filter parity and complete-page loading.

## Follow-up: unified POS receipt print paths

- New-sale printing, POS Daybook row printing and POS Daybook detail printing now all open the existing authenticated server PDF endpoint through `client/src/pages/pos/utils/openPosReceiptPdf.ts`.
- Removed Daybook's duplicate offscreen browser-print HTML, query, print timer and obsolete hook state. WhatsApp already uses the server invoice renderer through `sendInvoicePdfWithRetry`; the payload and status semantics are unchanged.
- Updated the assigned-location Daybook test and added dedicated PDF opener tests. The endpoint's financial visibility and tenant guards are not modified by this UI refactor.
- **Important:** matching paths in source does not establish pixel-for-pixel parity, full permission certification or successful print on real devices. Those remain release gates.

## Follow-up: Retail sales history export

- Added authenticated `GET /api/pos/retail/sales/export.csv` registered with existing Retail POS routes. This filters sales by tenant, submitted receipt, customer, barcode/item, date range and location. The barcode/item match uses a correlated EXISTS filter, avoiding the existing search endpoint's 500-sale candidate cap.
- Export scans matching sale IDs in 250-record batches and refuses results above 10,000 with HTTP 413, rather than quietly producing a partial CSV. It exports the saved sale totals (no recomputation or cost fields) via the shared CSV formatter that guards spreadsheet formulas.
- Retail Sales History now has a CSV export action that uses the shared download/filename helpers and the submitted search filters; customer-only history never exports unsubmitted filter edits.
- The export hook was extracted into `client/src/pages/retail/useRetailSalesHistoryExport.ts` to keep the page below the 300-line warning limit.
- Added a source-contract test; live database count/matching correctness under concurrent writes has **not** yet been verified.

## Mandatory release evidence still outstanding

- Workbook round-trip render comparison, formatted cell style and totals, large row counts, formula/safe-cell behavior and all current filters.
- POS new-sale, POS Daybook and WhatsApp receipt PDF visual/currency parity, including historical rates and authorized cost-column visibility.
- A complete list of server-paged reports still missing export, with full filtered dataset semantics, access controls, and bounded resource use.
- Voucher/Credit Note print/export coverage, exact source identity and company/role access.
- End-to-end download filenames, PDF MIME headers, offline behavior, graceful errors, and pop-up behavior.
- Full TypeScript, lint, Vitest, build, E2E and security CI passing on the exact final branch SHA.

## Data-safety boundaries

Do not change posting, currency conversion, invoice arithmetic, stock, permissions or historical records. Do not merge to main, deploy Render or run production mutations to complete this phase.
