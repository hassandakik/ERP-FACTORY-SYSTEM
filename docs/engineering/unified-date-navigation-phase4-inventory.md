# Phase 4 — independent date controls and exceptions

Baseline: Phase 3 commit `9c07c31306c6a9e673e3b7a0b7f787621f33aa19`. Reviewed the original 270-path audit (overlapping inventories); 267 files remain, three legacy keyboard handlers were removed by earlier phases. The following table classifies all 190 native-date candidate paths, including CSS matches, write-sensitive dates and previously migrated controls. This is a source inventory, not a live route acceptance result.

| Source | Disposition |
| --- | --- |
| `client/src/components/CreateMixBatchDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/EditMixBatchDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/ExchangeRateSettings.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/FreshStartOffloadFields.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/ManagementPeriodLockCardParts.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/OfflinePreparationDetailFields.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/OfflinePreparationDirectoryFields.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/OfflinePreparationInventoryReportFields.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/OfflinePreparationPagedFields.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/OfflinePreparationSalesFields.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/OffloadDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/SpOffloadDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/chat-widget/AccountVoucherCards.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/chat-widget/POImportDraftFields.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/chat-widget/TransferContainerCards.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/erprunpayroll/CompactRunPayrollSelection.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/components/erprunpayroll/ERPRunPayrollViewSection.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/components/financial/CostCenterHistoricalContent.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/financial/CostCenterReportsControls.tsx` | Report range migrated; budget month remains an explicit setup field. |
| `client/src/components/netposition/FxActivityHistory.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/components/report-builder/ReportPreviewGrid.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/report-builder/SourcePeriodFields.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/useFiscalPeriodTabState.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/components/vouchers/CreditNoteTabCardSection.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/components/vouchers/PaymentReceiptHero.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/ClosingStockSummary.tsx` | Read filter already migrated; carryforward modal date is the write target and excluded. |
| `client/src/pages/accounting-open-items/AccountingOpenItems.tsx` | Read date/range migrated with draft/saving guard. |
| `client/src/pages/accountingcreate/components/EmployeeForm.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/accounts/ZambiaCashCurrencyTransfer.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/barcodelookup/BarcodeAdminDialogs.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/cash-bank-reconciliation/CashBankReconciliationCardSection.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/container-detail-page/SpContainerDetailViewDialogSection.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/containerdetail/components/ContainerErpSellDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/daybook/FxRevaluationCorrectionDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/daybook/VoucherEditDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/erp-inventory-accounting/ErpInventoryAccounting.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory-production/FactoryProductionAccounting.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/WasteDispatchOptimized.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/bale-stock-entry/DailyScanSection.tsx` | Daily scan operational date controls scan eligibility; retain explicit native date and existing manual arrows only. |
| `client/src/pages/factory/bale-stock-entry/FactoryProductionTargetsContent.tsx` | Weekly/monthly browsing migrated; daily reference date determines End Production write, excluded. |
| `client/src/pages/factory/bale-stock-entry/PressingHistoryReportPressingReportFilters.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/bale-stock-entry/PressingHourlyTargetsHeader.tsx` | Read date/range migrated with draft/saving guard. |
| `client/src/pages/factory/bale-stock-entry/PressingWorkerTotals.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/bale-stock-entry/StockEntrySidebar.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/bale-stock-entry/stockEntryApprovedDesign.css` | CSS-only matches; not an interactive date control. |
| `client/src/pages/factory/bales-hub/MasterBaleEditor.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/bales-hub/balesExplorerModern.css` | CSS-only matches; not an interactive date control. |
| `client/src/pages/factory/baleshistory/BalesHistorySection.tsx` | Phase 2/3 browsing adapter already present; retain existing linkage. |
| `client/src/pages/factory/baleshistory/components/BalesHistoryDialog4.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/baleshistory/components/BalesHistoryOverview.tsx` | Phase 2/3 browsing adapter already present; retain existing linkage. |
| `client/src/pages/factory/broker-visual-statement/useFactoryBrokerVisualStatementState.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/dailyproductionreport/components/ProductionControls.tsx` | Phase 2/3 browsing adapter already present; retain existing linkage. |
| `client/src/pages/factory/dashboard/FactoryDashboard.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/daybook/EditEntryDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/employee-detail/FactoryEmployeeDetail.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/employee-detail/FactoryEmployeeWithdrawDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factory-containers/ContainerFormBody.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factory-containers/PostOffloadDialogDialogSectionContent.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factory-suppliers/SupplierBulkFxDialogForm.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factory-suppliers/SupplierFxConversionDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factory-suppliers/SupplierPaymentFxDialogs.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factory-worker-detail/dialogs/EndContractDialog.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/factory/factoryadvancestab/components/DeductionFormFields.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factoryadvancestab/dialogs/BulkAdvanceDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factoryadvancestab/dialogs/CashAccountAdjustmentDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factoryadvancestab/dialogs/RepayByMonthDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factoryadvancestab/dialogs/RepaymentAuditSummary.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factoryattendance/components/PerWorkerViewCard.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factorycontainerloadingscan/FinalizeLoadingDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factorydispatchbatchdetail/FactoryDispatchInvoicePreviewDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factoryimport/components/RawStockImport.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factorynetposition/FactoryNetPositionDetailsContent.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/factoryotwtrackingtab/components/EtaCell.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/factory/factorypayrolltab/components/PayrollPayWorkerDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factorypayrolltab/components/PayrollPaymentDialogs.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factorypayrolltab/components/PayrollRunDialogs.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog4.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factorypos/FactoryPosToolbar.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/factoryshippingcontainers/components/DateCellInput.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/factory/factoryshippingcontainers/components/ScheduledContainersTable.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/factory/factoryshippingcontainers/components/ScheduledContainersTableTableRow.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/factory/factoryshippingcontainers/components/ShippingAvailabilityTableContent.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/factory/factory-worker-detail/FactoryWorkerAdvancesPanel.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factory-worker-detail/FactoryWorkerRepaymentFields.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factory-worker-detail/WorkerAdvanceInputFields.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/factoryworkers/FactoryWorkerEmploymentFields.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/factory/factoryworkers/FactoryWorkerEndContractDialog.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/factory/factoryworkers/FactoryWorkerFormFields.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/payroll-hub/FactoryEmployeeAttendanceTab.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/payroll-hub/FactoryEmployeeBonusesTab.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/payroll-hub/FactoryEmployeePayrollTabDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTabDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/payroll-hub/FactoryInsuranceDialogSection.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/payroll-hub/PerEmployeeView.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/people/EmployeeFormFields.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/factory/productcomparison/useProductComparisonChartsState.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/production-raw-stock/MixBatchListHeader.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/productioncomparison/ProductionComparison.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/productiontargets/ProductionBonusCategoryRatesPanel.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/factory/productiontargets/ProductionBonusCheckoutPanelDialogSection.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/productiontargets/ProductionBonusCheckoutPanelSection.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/productiontargets/ProductionBonusHistoryPanelParts.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/factory/productiontargets/ProductionBonusManualPaymentPanel.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/productiontargets/ProductionBonusWeeklyMethodPanel.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/factory/productiontargets/ProductionBonusWeeklyPreviewPanel.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsForm.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsPanel.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/productiontargets/productionTargetsTableAndLightTheme.css` | CSS-only matches; not an interactive date control. |
| `client/src/pages/factory/shared/factoryTrackingModern.css` | CSS-only matches; not an interactive date control. |
| `client/src/pages/factory/supplier-returns/FactorySupplierReturnsEntryForm.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/transporters/FactoryTransportersPaymentDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/waste/FactoryWaste.tsx` | Existing browsing controls preserved; waste entry date is a write target. |
| `client/src/pages/factory/wastedispatch/WasteDispatch.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/wipersreentry/WipersReEntryCleanupCard.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/factory/workers-hub/FactoryAttendanceCommandCard.tsx` | Phase 3 range export migrated; daily attendance write date remains explicit. |
| `client/src/pages/factory/workers-hub/FactoryWorkerBonusesTab.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/factory/workers-hub/factoryAttendanceRefresh.css` | CSS-only matches; not an interactive date control. |
| `client/src/pages/factory/workers-hub/useFactoryWorkerBonusesTabState.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/fiscal-close-review/FiscalCloseReviewCardSectionContent.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/git-containers/ContainerDrawerForm.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/git-containers/InlineCells.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/historical/HistoricalAccounting.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/intercompany/IntercompanyLifecycle.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/intercompany/LinkedTradesEditorContentCardSection.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/intercompany/SharedInvoiceConfirmationCard.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/location-inventory/LocationInventoryMovementFilter.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/location-inventory/mhd/MhdToolbar.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/monetary-fx/MonetaryFxAccounting.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/payroll/AdvancesTabDialogSection.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BonusDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BonusDialogBalesTab.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BonusDialogTabsContent.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BulkBonusAutoCalculator.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BulkBonusDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BulkDialogs.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BulkDialogsContent.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/BulkPaymentDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/EditEmployeeDetailsFields.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/payroll/EmployeeCrudDialogsForm.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/payroll/PayrollDialogs.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/payroll/WithdrawalDialog.tsx` | Payroll or attendance write/draft target — preserve explicit selection, posting and existing validation. |
| `client/src/pages/poimport/ErpPOImportCardSection.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/poimport/PropertiesCutoverPhase2Sections.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/poimport/PropertiesIntercompanyPOImportCardSection.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/poimport/PropertiesQuickCutoverControls.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/poimport/SpPOImportUploadForm.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/pos/PosTransferOrders.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/pos/RetailPOSPosCheckoutPanel.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/pos/pos-components/PosCheckoutStrip.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/pos/pos-components/PosMobileCustomerSection.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/pos/posimport/PosImportForm.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/pos/usePOSContainerTrackingState.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/professional-financial-statements/FinancialStatementsPeriodCard.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/properties/property-rental/components/BulkPaymentDialog.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/properties/property-rental/components/EditInfoForm.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/properties/property-rental/components/EndContractForm.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/properties/property-rental/components/GuaranteeApplyAsRent.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/properties/property-rental/components/GuaranteeMoveToCash.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/properties/property-rental/components/GuaranteePostToStatement.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/properties/property-rental/components/PaymentForm.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/properties/property-rental/components/StartContractForm.tsx` | Contract or employee record date — no global navigation. |
| `client/src/pages/retail/ExternalSackReceiptFields.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/retail/RetailDashboard.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/retail/RetailSackPayments.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/retail/RetailSupplierImportDetailsFieldParts.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/retail/RetailVariantReports.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/settings/DailyExportTab.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/settings/ExportAccountsSection.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/settings/GroupNetPositionPage.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/settings/IntercompanyPosTab.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/settings/RecurringJournalsTab.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/settings/RecurringJournalsTabParts.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/settings/ScheduledWhatsAppMessagesTab.tsx` | Configuration or procedural date — preserve explicit setup, locking, reconciliation, or rebuild scope. |
| `client/src/pages/settings/renderAuditLogFilters.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/sp/SpReportsTabsSection.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/stockentryhistory/EditableDateCell.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/stockentryhistory/HistoryFilters.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/supplier-profit-reconciliation/SupplierProfitReconciliation.tsx` | Custom range already navigable in Phase 3; individual day/month/year modes now migrated. |
| `client/src/pages/tickets/TicketAdminDashboardContent.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/transporterstatement/components/DueDateCell.tsx` | Logistics or due date editor — no global navigation. |
| `client/src/pages/unified-rental/useUnifiedRentalAccountingState.tsx` | Standalone read-only date/range now uses shared navigation; existing query/export state retained. |
| `client/src/pages/vouchers/IntercompanyVoucherHistory.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/vouchers/journalform/JournalFormView.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/vouchers/stock-adjustment-form/StockAdjustmentFormView.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/vouchers/stock-transfer-form/StockTransferHeader.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/vouchers/stock-transfer-form/dialogs/ImportTransferExcelDialog.tsx` | Write date — transaction, posting, correction, import, or reversal target. |
| `client/src/pages/vouchers/voucher-premium.css` | CSS-only matches; not an interactive date control. |
| `client/src/styles/rtl-hardening-direction.css` | CSS-only matches; not an interactive date control. |

## Additional specialized controls

- `client/src/pages/factory/monthly-production-matrix/FactoryMonthlyProductionMatrix.tsx`: shift actual selected months together, including nonconsecutive month selections. All Time does not step; F2 selects a month. Add Month staging input and drill-down links retain their original behavior.
- `client/src/pages/factory/workers-hub/FactoryWorkerAttendanceReportSection.tsx`: month mode and daily Today/Yesterday modes use shared controls; edit and pending-save guards remain. Range mode already migrated in Phase 3.
- `client/src/pages/retail/RetailReceiptFilterFields.tsx`: navigate draft report range; explicit Apply still determines report filter application.
- `client/src/pages/factory/bale-stock-entry/ContinuousPressingScanner.tsx` and `client/src/pages/retail/RetailPhotoZoom.tsx`: opt out of date keyboard handling on scanner and image-zoom surfaces.
- ETA discrete multi-select includes undated entries; not a chronological date navigator. Fixed monthly drill-down URLs remain unchanged. Pages with no browsing controls are unchanged.
- POS item replacement quantity draft and supplier-profit-check setup picker remain intentionally excluded as in Phase 3.

## Acceptance boundary

No server endpoints, posting dates, mutation bodies, permission definitions, accounting rules, period lock enforcement, or database state are changed by this phase. Focus within a specific navigation group selects it; otherwise a single visible primary control is preferred. Multiple ambiguous controls fail closed. Native inputs and their explicit setters are preserved. Scanner operational dates retain explicit manual navigation only; entry, payroll, contract, payment and corrections do not register global shortcuts. Full route-by-route acceptance and repository-wide CI remain Phase 5.
