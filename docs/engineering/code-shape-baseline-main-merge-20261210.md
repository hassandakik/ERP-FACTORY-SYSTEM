# Baselines taken in from the main merge (2026-12-10)

Two ratchets record growth that came with `origin/main`: code shape (below) and the raw English literal counts of modules that have no keyed catalog yet (last section). Main's new POS, retail and ticket text was moved to catalog keys, and every new string has Arabic and French in `client/src/i18n/data/mainCatchUpTranslations.json`, so the interface translator covers it.

## Code shape

Merging `origin/main` (c3fb6392, about 180 commits) into the audit branch brought
function growth that main made without the code-shape ratchet. The merge records
it here instead of splitting 148 functions in the merge itself.

- **Totals after the merge:** long functions 3153, complex functions 1026, JSX props 162, hook return bags 303.
- **Drawdowns recorded in the same update:** 33 file/metric pairs fell and were lowered.
- **Rule unchanged:** the ratchet still fails on any new growth. These entries are debt to split, not new allowances.

| Metric | File | Before merge (count / largest) | After merge (count / largest) |
| --- | --- | --- | --- |
| long-functions | `client/src/app/PosShell.tsx` | 1 / 162 | 1 / 163 |
| long-functions | `client/src/components/OffloadDialog.tsx` | 1 / 241 | 1 / 280 |
| long-functions | `client/src/components/OffloadDialogModel.ts` | 1 / 311 | 2 / 344 |
| long-functions | `client/src/components/SpOffloadDialogPostingPreview.tsx` | 1 / 201 | 1 / 207 |
| long-functions | `client/src/components/SpOffloadLandedCharges.tsx` | 2 / 169 | 2 / 172 |
| long-functions | `client/src/components/erprunpayroll/useCompactRunPayrollSelectionState.tsx` | 2 / 184 | 2 / 188 |
| long-functions | `client/src/components/financial/CostCenterReportsControls.tsx` | 0 / 0 | 1 / 130 |
| long-functions | `client/src/components/netposition/FxHistoryDialog.tsx` | 1 / 153 | 1 / 362 |
| long-functions | `client/src/components/ui/tabs.tsx` | 0 / 0 | 1 / 179 |
| long-functions | `client/src/contexts/useCompanySelectionState.ts` | 1 / 176 | 1 / 183 |
| long-functions | `client/src/pages/ClosingStockDetail.tsx` | 0 / 0 | 1 / 145 |
| long-functions | `client/src/pages/accounts/DisplayAccountGroups.tsx` | 1 / 277 | 1 / 280 |
| long-functions | `client/src/pages/analyticslegacy/components/AnalyticsNetPositionReconciliation.tsx` | 1 / 129 | 1 / 158 |
| long-functions | `client/src/pages/analyticslegacy/components/ContainerReportFilters.tsx` | 0 / 0 | 1 / 142 |
| long-functions | `client/src/pages/analyticslegacy/components/ExpenseSectionsPanel.tsx` | 1 / 125 | 1 / 150 |
| long-functions | `client/src/pages/analyticslegacy/components/SalesSectionPanel.tsx` | 1 / 257 | 1 / 258 |
| long-functions | `client/src/pages/analyticslegacy/components/SupplierBalancesPanel.tsx` | 0 / 0 | 1 / 125 |
| long-functions | `client/src/pages/barcodelookup/BarcodeArticleResults.tsx` | 1 / 154 | 1 / 158 |
| long-functions | `client/src/pages/barcodelookup/BarcodeReferenceSummaryCard.tsx` | 1 / 178 | 1 / 185 |
| long-functions | `client/src/pages/bulk-stock-correction/BulkStockCorrection.tsx` | 0 / 0 | 1 / 276 |
| long-functions | `client/src/pages/containerdetail/components/ContainerDetailErpView.tsx` | 1 / 257 | 1 / 286 |
| long-functions | `client/src/pages/containerdetail/components/ContainerErpHeader.tsx` | 1 / 166 | 1 / 171 |
| long-functions | `client/src/pages/containerdetail/useContainerDetailModel.tsx` | 1 / 163 | 1 / 176 |
| long-functions | `client/src/pages/dashboard/components/DashboardFinancePanelSection.tsx` | 1 / 225 | 1 / 246 |
| long-functions | `client/src/pages/dashboard/components/DashboardFinancePanelSectionContent.tsx` | 1 / 211 | 1 / 232 |
| long-functions | `client/src/pages/daybook/appendDaybookOffloadRow.tsx` | 1 / 223 | 1 / 228 |
| long-functions | `client/src/pages/daybook/daybookMobileItems.tsx` | 1 / 251 | 1 / 256 |
| long-functions | `client/src/pages/factory/FactoryInvoicing.tsx` | 1 / 155 | 1 / 157 |
| long-functions | `client/src/pages/factory/bale-stock-entry/ImportBalesTab.tsx` | 1 / 269 | 1 / 277 |
| long-functions | `client/src/pages/factory/bale-stock-entry/PressingHistoryReportPressingReportFilters.tsx` | 1 / 211 | 1 / 229 |
| long-functions | `client/src/pages/factory/bales-hub/CustomerLoading.tsx` | 1 / 243 | 1 / 249 |
| long-functions | `client/src/pages/factory/bales-hub/CustomerLoadingProductToolbar.tsx` | 1 / 174 | 1 / 202 |
| long-functions | `client/src/pages/factory/bales-hub/FactoryMasterBales.tsx` | 1 / 399 | 1 / 415 |
| long-functions | `client/src/pages/factory/dailyproductionreport/FactoryOtwTrackingTable.tsx` | 2 / 212 | 2 / 217 |
| long-functions | `client/src/pages/factory/dailyproductionreport/components/SalaryOverviewSection.tsx` | 2 / 221 | 2 / 224 |
| long-functions | `client/src/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanState.tsx` | 1 / 150 | 1 / 156 |
| long-functions | `client/src/pages/factory/factoryadvancestab/dialogs/BulkAdvanceWorkerAmountsTable.tsx` | 2 / 216 | 2 / 220 |
| long-functions | `client/src/pages/factory/factoryinvoices/FactoryInvoices.tsx` | 1 / 220 | 1 / 222 |
| long-functions | `client/src/pages/factory/factoryinvoices/FactoryInvoicesSection.tsx` | 1 / 172 | 1 / 185 |
| long-functions | `client/src/pages/factory/factoryinvoices/InvoiceOrderRow.tsx` | 1 / 188 | 1 / 193 |
| long-functions | `client/src/pages/factory/factoryinvoices/useFactoryInvoicesGrouping.tsx` | 1 / 244 | 1 / 253 |
| long-functions | `client/src/pages/factory/factoryinvoices/useFactoryInvoicesState.ts` | 1 / 133 | 1 / 135 |
| long-functions | `client/src/pages/factory/factorypayrolltab/components/BatchRow.tsx` | 1 / 228 | 1 / 233 |
| long-functions | `client/src/pages/factory/factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDetailCard.tsx` | 2 / 219 | 2 / 222 |
| long-functions | `client/src/pages/factory/factory-proformas/ProformaLinesTable.tsx` | 1 / 226 | 1 / 229 |
| long-functions | `client/src/pages/factory/factorysheetsandsacks/FactorySheetsAndSacksCardSection.tsx` | 1 / 251 | 1 / 252 |
| long-functions | `client/src/pages/factory/factoryworkers/FactoryWorkersRosterPanel.tsx` | 1 / 201 | 1 / 218 |
| long-functions | `client/src/pages/factory/factoryworkers/useFactoryWorkersModel.tsx` | 1 / 201 | 1 / 211 |
| long-functions | `client/src/pages/factory/factoryworkers/useFactoryWorkersRosterPanelState.ts` | 1 / 207 | 1 / 211 |
| long-functions | `client/src/pages/factory/kpis/FactoryKpis.tsx` | 1 / 231 | 1 / 233 |
| long-functions | `client/src/pages/factory/monthly-production-drilldown/FactoryMonthlyProductionDrilldown.tsx` | 1 / 224 | 1 / 232 |
| long-functions | `client/src/pages/factory/productioncomparison/components/SupplierMixSection.tsx` | 1 / 244 | 1 / 249 |
| long-functions | `client/src/pages/factory/stock-query-workspace/FactoryStockQueryWorkspace.tsx` | 1 / 232 | 1 / 245 |
| long-functions | `client/src/pages/factory/workers-hub/FactoryWorkerAttendanceReport.tsx` | 1 / 192 | 1 / 197 |
| long-functions | `client/src/pages/git-mockup/AgentCardTransit.tsx` | 1 / 146 | 1 / 148 |
| long-functions | `client/src/pages/item-market-analysis/ItemMarketAnalysis.tsx` | 1 / 283 | 1 / 291 |
| long-functions | `client/src/pages/netprofitdetails/CategoryGroup.tsx` | 1 / 130 | 1 / 133 |
| long-functions | `client/src/pages/netprofitdetails/NetPositionSidePanel.tsx` | 1 / 166 | 1 / 184 |
| long-functions | `client/src/pages/netprofitdetails/NetProfitDetails.tsx` | 1 / 292 | 1 / 343 |
| long-functions | `client/src/pages/netprofitdetails/useNetProfitDetailsState.ts` | 0 / 0 | 1 / 122 |
| long-functions | `client/src/pages/offload-detail/OffloadDetail.tsx` | 1 / 134 | 1 / 143 |
| long-functions | `client/src/pages/offload-detail/OffloadDetailItemsAndCharges.tsx` | 1 / 253 | 1 / 254 |
| long-functions | `client/src/pages/opening-stock-detail/OpeningStockDetail.tsx` | 1 / 162 | 1 / 219 |
| long-functions | `client/src/pages/payroll/BulkDialogsContent.tsx` | 1 / 170 | 1 / 171 |
| long-functions | `client/src/pages/poimport/ExistingPoReviewPanel.tsx` | 1 / 137 | 1 / 158 |
| long-functions | `client/src/pages/poimport/SupplierParentCutoverReview.tsx` | 0 / 0 | 1 / 137 |
| long-functions | `client/src/pages/poimport/SupplierTransferPreviewPanel.tsx` | 0 / 0 | 1 / 174 |
| long-functions | `client/src/pages/pos/RetailExchangeDialogContent.tsx` | 1 / 271 | 1 / 272 |
| long-functions | `client/src/pages/pos/RetailReturnDialogContent.tsx` | 1 / 229 | 1 / 230 |
| long-functions | `client/src/pages/properties/RentalPaymentsLog.tsx` | 1 / 226 | 1 / 230 |
| long-functions | `client/src/pages/properties/property-rental/components/BulkPaymentDialog.tsx` | 1 / 245 | 1 / 253 |
| long-functions | `client/src/pages/properties/property-rental/components/LedgerView.tsx` | 1 / 262 | 1 / 270 |
| long-functions | `client/src/pages/properties/property-rental/components/PropertiesPaymentsPremium.tsx` | 1 / 178 | 1 / 182 |
| long-functions | `client/src/pages/purchaseorderedit/PurchaseOrderEdit.tsx` | 1 / 282 | 1 / 297 |
| long-functions | `client/src/pages/purchaseorderedit/PurchaseOrderEditSection.tsx` | 1 / 202 | 1 / 204 |
| long-functions | `client/src/pages/purchaseorderedit/usePurchaseOrderEditData.ts` | 1 / 274 | 1 / 288 |
| long-functions | `client/src/pages/purchaseorderedit/usePurchaseOrderEditState.ts` | 1 / 285 | 1 / 289 |
| long-functions | `client/src/pages/retail/RetailProductEditor.tsx` | 1 / 148 | 1 / 150 |
| long-functions | `client/src/pages/retail/RetailSalesHistory.tsx` | 1 / 272 | 1 / 299 |
| long-functions | `client/src/pages/settings/PermissionChangeAudit.tsx` | 1 / 127 | 1 / 130 |
| long-functions | `client/src/pages/stock-transfer-order/dialogs/StockMovementDialog.tsx` | 1 / 211 | 1 / 215 |
| long-functions | `client/src/pages/stockotw/CombinedInventoryItemsTable.tsx` | 2 / 152 | 2 / 158 |
| long-functions | `client/src/pages/stockotw/StockOTWContentSection.tsx` | 1 / 163 | 1 / 171 |
| long-functions | `client/src/pages/suppliers/CentralizedSupplierHistoryPanel.tsx` | 0 / 0 | 1 / 211 |
| long-functions | `client/src/pages/tickets/TicketAdminDashboardContent.tsx` | 0 / 0 | 1 / 122 |
| long-functions | `server/lib/gitHelpers.ts` | 0 / 0 | 1 / 132 |
| long-functions | `server/routes/containers/containerCrudRoutes.ts` | 1 / 200 | 1 / 219 |
| long-functions | `server/routes/containers/containerListPaginationRoutes.ts` | 1 / 147 | 1 / 149 |
| long-functions | `server/routes/debug/registerOffloadDiagnosticsRoutes.ts` | 2 / 254 | 2 / 282 |
| long-functions | `server/routes/git/_helpersBuildAgentsForCompany.ts` | 2 / 135 | 2 / 139 |
| long-functions | `server/routes/git/loadAgentDutyContainers.ts` | 1 / 198 | 1 / 208 |
| long-functions | `server/routes/import/intercompany-receiving.ts` | 1 / 173 | 1 / 174 |
| long-functions | `server/routes/stats/registerContainerReportRoutes.ts` | 2 / 189 | 2 / 216 |
| long-functions | `server/routes/stats/statsNetProfitResilience.ts` | 1 / 125 | 1 / 146 |
| long-functions | `server/routes/stats/statsNetProfitRoutes.ts` | 2 / 228 | 2 / 234 |
| long-functions | `server/routes/stats/statsNetProfitRoutesStep.ts` | 1 / 188 | 1 / 189 |
| long-functions | `server/services/intercompany/confirmMirroredPayment.ts` | 1 / 138 | 1 / 141 |
| long-functions | `server/services/intercompany/linked-offload-read-model/linkedOffloadReadModel.ts` | 0 / 0 | 1 / 133 |
| long-functions | `server/services/intercompany/linked-offload-read-model/readLinkedOffloadCharges.ts` | 1 / 157 | 1 / 158 |
| long-functions | `server/services/intercompany/loadLinkedReceiptCorrectionJournalsTx.ts` | 0 / 0 | 1 / 143 |
| long-functions | `server/services/intercompany/paymentSync.ts` | 1 / 129 | 1 / 158 |
| long-functions | `server/services/intercompany/planLinkedTradeReceipt.ts` | 1 / 126 | 1 / 132 |
| long-functions | `server/services/intercompany/read-freight-statement/readPropertiesFreightStatement.ts` | 0 / 0 | 1 / 138 |
| long-functions | `server/services/intercompany/resolveIntercompanyImportLines.ts` | 1 / 261 | 1 / 262 |
| complex-functions | `client/src/app/authenticatedAppRouteGuard.ts` | 1 / 78 | 1 / 81 |
| complex-functions | `client/src/components/OffloadDialog.tsx` | 1 / 29 | 1 / 41 |
| complex-functions | `client/src/components/OffloadDialogModel.ts` | 2 / 39 | 2 / 46 |
| complex-functions | `client/src/pages/LinkedReceiptCorrectionControls.tsx` | 0 / 0 | 1 / 26 |
| complex-functions | `client/src/pages/containerdetail/components/ContainerErpHeader.tsx` | 1 / 32 | 1 / 40 |
| complex-functions | `client/src/pages/daybook/daybookMobileItems.tsx` | 1 / 36 | 1 / 37 |
| complex-functions | `client/src/pages/factory/factoryinvoices/InvoiceOrderRow.tsx` | 1 / 41 | 1 / 42 |
| complex-functions | `client/src/pages/netprofitdetails/NetPositionSidePanel.tsx` | 1 / 26 | 1 / 27 |
| complex-functions | `client/src/pages/netprofitdetails/NetProfitDetails.tsx` | 1 / 48 | 1 / 53 |
| complex-functions | `client/src/pages/offload-detail/OffloadDetail.tsx` | 1 / 22 | 1 / 28 |
| complex-functions | `client/src/pages/purchaseorderedit/PurchaseOrderEdit.tsx` | 1 / 30 | 1 / 35 |
| complex-functions | `client/src/pages/purchaseorderedit/usePurchaseOrderEditData.ts` | 1 / 31 | 1 / 43 |
| complex-functions | `server/routes/containers/containerCrudRoutes.ts` | 1 / 26 | 1 / 40 |
| complex-functions | `server/routes/debug/registerOffloadDiagnosticsRoutes.ts` | 1 / 31 | 2 / 31 |
| complex-functions | `server/routes/stats/registerContainerReportRoutes.ts` | 1 / 35 | 1 / 42 |
| complex-functions | `server/routes/stats/statsNetProfitRoutes.ts` | 1 / 28 | 1 / 33 |
| complex-functions | `server/routes/stats/statsNetProfitRoutesStep.ts` | 1 / 32 | 1 / 34 |
| complex-functions | `server/services/intercompany/accessiblePaymentPair.ts` | 1 / 29 | 1 / 30 |
| complex-functions | `server/services/intercompany/applyInitialLinkedReceiptCorrectionTx.ts` | 0 / 0 | 1 / 22 |
| complex-functions | `server/services/intercompany/correctLinkedReceipt.ts` | 0 / 0 | 1 / 27 |
| complex-functions | `server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEdit.ts` | 1 / 51 | 1 / 83 |
| complex-functions | `server/services/intercompany/historical-linked-trade-edit/historicalPoCostAdjustment.ts` | 0 / 0 | 1 / 23 |
| complex-functions | `server/services/intercompany/historical-receipt/committedHistoricalLifecycleAuthority.ts` | 0 / 0 | 1 / 22 |
| complex-functions | `server/services/intercompany/holdLinkedReceiptTx.ts` | 0 / 0 | 1 / 41 |
| complex-functions | `server/services/intercompany/loadLinkedReceiptCorrectionJournalsTx.ts` | 0 / 0 | 1 / 33 |
| complex-functions | `server/services/intercompany/paymentSync.ts` | 1 / 32 | 1 / 49 |
| complex-functions | `server/services/intercompany/planLinkedPeriodicSuspension.ts` | 0 / 0 | 1 / 41 |
| complex-functions | `server/services/intercompany/planLinkedTradeReceipt.ts` | 1 / 21 | 1 / 23 |
| complex-functions | `server/services/intercompany/postLinkedContainerSale.ts` | 0 / 0 | 1 / 21 |
| complex-functions | `server/services/intercompany/read-freight-statement/readPropertiesFreightStatement.ts` | 0 / 0 | 1 / 24 |
| complex-functions | `server/services/intercompany/receipt.ts` | 0 / 0 | 1 / 21 |
| complex-functions | `server/services/intercompany/resolveHistoricalArticleCorrection.ts` | 0 / 0 | 1 / 25 |
| complex-functions | `server/services/intercompany/resolveIntercompanyImportLines.ts` | 1 / 25 | 1 / 26 |
| complex-functions | `server/services/intercompany/restoreLinkedReceiptTx.ts` | 0 / 0 | 1 / 36 |
| complex-functions | `server/services/intercompany/verifyLinkedReceiptCorrectionJournals.ts` | 0 / 0 | 1 / 29 |
| complex-functions | `server/services/intercompany/verifyLinkedReceiptCorrectionStock.ts` | 0 / 0 | 1 / 23 |
| complex-functions | `server/services/intercompany/verifyLinkedReceiptStock.ts` | 0 / 0 | 1 / 27 |
| hook-return-bags | `client/src/components/OffloadDialogModel.ts` | 1 / 44 | 1 / 53 |
| hook-return-bags | `client/src/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanState.tsx` | 0 / 0 | 1 / 26 |
| hook-return-bags | `client/src/pages/factory/factoryinvoices/useFactoryInvoicesState.ts` | 1 / 44 | 1 / 45 |
| hook-return-bags | `client/src/pages/factory/factoryworkers/useFactoryWorkersModel.tsx` | 1 / 98 | 1 / 100 |
| hook-return-bags | `client/src/pages/factory/factoryworkers/useFactoryWorkersRosterPanelState.ts` | 1 / 49 | 1 / 51 |
| hook-return-bags | `client/src/pages/purchaseorderedit/usePurchaseOrderEditData.ts` | 1 / 60 | 1 / 64 |
| hook-return-bags | `client/src/pages/purchaseorderedit/usePurchaseOrderEditState.ts` | 1 / 70 | 1 / 74 |

## i18n raw literals

Modules without a keyed catalog keep main's new literals until their catalog exists. Each one is translated through the catch-up dictionary.

| Module | Before merge | After merge |
| --- | --- | --- |
| `components/(root)` | 932 | 935 |
| `components/financial` | 212 | 213 |
| `components/ui` | 43 | 45 |
| `pages/(root)` | 331 | 340 |
| `pages/analyticslegacy` | 236 | 237 |
| `pages/containerdetail` | 146 | 147 |
| `pages/daybook` | 232 | 234 |
| `pages/historical` | 41 | 55 |
| `pages/netprofitdetails` | 68 | 73 |
| `pages/opening-stock-detail` | 43 | 44 |
| `pages/purchaseorderedit` | 59 | 64 |
| `pages/stockotw` | 72 | 74 |
