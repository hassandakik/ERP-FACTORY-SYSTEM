# Confirmation simplification — frontend and shared UI candidate register

Pinned baseline: `870c9d635d5772224390b84d315239a2c28071ac`. See [checklist](confirmation-simplification-program.md). This register is a static candidate inventory, including non-mandatory and false-positive screening results. A marker is an excerpt, not a complete validation contract. Do not treat a U/B classification as approved simplification. All existing role, company, permission, identity, evidence and accounting safeguards remain in force.

Reviewed 345 candidate files. 106 matched the follow-up textual detection pattern.

### `client/src/components/AdminOverrideDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/BaleWeightEditDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/chat-widget/AccountVoucherCards.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/chat-widget/chatResponseDrafts.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/chat-widget/ConfirmCards.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/chat-widget/POImportDraftCard.tsx`

P4 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L100 `...(requiresCurrencyConfirmation ? { currencyConfirmed: true } : {}),`

### `client/src/components/chat-widget/POImportDraftFields.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/chat-widget/StockAdjustmentConfirmCard.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/chat-widget/TransferContainerCards.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/chat-widget/TransferContainerCardsParts.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/commandPaletteHubTabs.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/ConfirmationDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/ConfirmDialog.tsx`

P7 P+R — Keep shared APIs for true input/security cases; migrate specific routine callers, never globally disable confirmation requirements.

- L78 `restoreCancelFocusRef.current = !value && returnFocusOnCancel && reason === "cancel";`
- L112 `const phraseMatches = !requirePhrase \|\| phrase.trim() === requirePhrase.trim();`

### `client/src/components/ConfirmHost.tsx`

P7 P+R — Keep shared APIs for true input/security cases; migrate specific routine callers, never globally disable confirmation requirements.

- L26 `/** The user must type this phrase exactly before confirming. */`
- L84 `export function promptText(options: PromptTextOptions): Promise<string \| null> {`

### `client/src/components/DraftRestorePrompt.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/erprunpayroll/ClosedPayrollCorrection.tsx`

P4 E — Keep payment evidence and posting amounts.

- L66 `<FormTextareaField control={form.control} name="reason" label="Reason and payment evidence" required />`

### `client/src/components/erprunpayroll/ERPRunPayrollView.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/FactoryEdgeConflictsPanel.tsx`

P6 E+S — Retain real password and privileged incident rationale.

- No direct marker on pinned source.

### `client/src/components/FactoryEdgeOperatorConfirmDialog.tsx`

P6 E+S — Retain real password and privileged incident rationale.

- L51 `const ready = reason.trim().length >= OPERATOR_REASON_MIN && password.length > 0 && !pending;`
- L103 `onConfirm({ reason: reason.trim(), password });`

### `client/src/components/FactoryEdgeOperatorPanel.tsx`

P6 E+S — Retain real password and privileged incident rationale.

- No direct marker on pinned source.

### `client/src/components/financial/CostCenterAutomationRules.tsx`

P4 R+D — Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.

- L113 `form.reason.trim().length >= 3;`
- L146 `reason: form.reason.trim(),`

### `client/src/components/financial/CostCenterHistorical.tsx`

P4 R+P — Confirm exact preview and preserve preview token, scope and batch limit; assess fixed phrase under privileged policy.

- L169 `aria-label="Type APPLY to confirm"`
- L175 `<Button disabled={!samePreview \|\| confirmation !== "APPLY"} onClick={() => applyWrite.mutate()}>`

### `client/src/components/financial/CostCenterReportsControls.tsx`

P4 R+D — Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.

- L121 `!budgetCenter \|\| !strictMoney.test(budgetAmount) \|\| budgetReason.trim().length < 3 \|\| budgetSave.isPending`

### `client/src/components/financial/useCostCenterHistoricalState.ts`

P4 R+P — Confirm exact preview and preserve preview token, scope and batch limit; assess fixed phrase under privileged policy.

- L96 `reason.trim().length >= 5 &&`
- L97 `reason.trim().length <= 500;`
- L115 `reason: reason.trim(),`

### `client/src/components/financial/useCostCenterReportsState.tsx`

P4 R+D — Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.

- L133 `notes: budgetNotes.trim() \|\| null,`
- L134 `reason: budgetReason.trim(),`

### `client/src/components/financial/VoucherCostCenters.tsx`

P4 R+D — Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.

- L102 `reason.trim().length >= 3 &&`
- L103 `reason.trim().length <= 500;`
- L123 `return { reason: reason.trim(), splits };`

### `client/src/components/FiscalPeriodTab.tsx`

P4 E+S — Keep authorization and reopening justification.

- L214 `disabled={!reopenReason.trim() \|\| reopenPeriodMutation.isPending}`

### `client/src/components/form-dialog/FormDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/form-dialog/useFormDialogController.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/HistoricalReplaySafetyPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/ManagementPeriodLockCardParts.tsx`

P4 E+S — Retain period scope and authenticated authority; keep genuine reopening justification, review routine lock reason separately.

- L74 `<Button disabled={!preview \|\| !reason.trim() \|\| mutation.isPending} onClick={() => void confirmLock(lock)}>`
- L80 `disabled={!reason.trim() \|\| mutation.isPending}`

### `client/src/components/NotificationsCenter.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/OfflineModePanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/OfflineModePanelRecords.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/OffloadCorrectionFields.tsx`

P3 E+C — Keep local-charge evidence where required and explicit correction decision.

- No direct marker on pinned source.

### `client/src/components/OffloadDialogModel.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/offloadDialogSubmit.ts`

P3 E+C — Keep local-charge evidence where required and explicit correction decision.

- L78 `reason: input.correctionReason.trim(),`
- L80 `localChargeEvidence: input.localChargeEvidence.trim(),`

### `client/src/components/RemoteKeyboardControllerOverlayView.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/remoteMouseCommandErrors.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/report-builder/ImportedMappingReview.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/report-builder/OriginalComparisonPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/report-builder/ReportDeliveryPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/report-builder/SourceMappingSections.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/report-builder/usePilotWorkspace.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/stockitemdetailsdialog/StockItemDetailsDialogView.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/useChatWidgetComposerHandlers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/useEditMixBatchMutations.ts`

P4 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L115 `notes: notes.trim(),`

### `client/src/components/useFiscalPeriodTabState.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/useLinkedOffloadCorrection.ts`

P3 E+C — Keep local-charge evidence where required and explicit correction decision.

- L79 `? correctionReason.trim().length >= 3 &&`
- L81 `localChargeEvidence.trim().length >= 8 &&`

### `client/src/components/useOffloadSubmission.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/useRemoteKeyboardCommands.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/useRemoteKeyboardControlSession.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/useRemoteMouseAuthorization.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/components/useRemoteMouseControlSession.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/lib/factoryApi.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/lib/factoryApiHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/lib/historicalReplayPreparedRequest.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/lib/offline/offlineCoverage.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/lib/offlineQueue.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/lib/whatsapp-prompt.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/account-groups/AccountGroups.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/account-groups/LegacyAccountGroupsDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/account-migration/AccountMigration.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accounting-open-items/AccountingOpenItemsMatchingPanel.tsx`

P4 R — Confirm exact allocation; preserve posting and matching integrity.

- L134 `disabled={!voidReason.trim() \|\| unmatch.isPending}`

### `client/src/pages/accounts/AccountDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accounts/AccountsLegacy.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accounts/DisplayAccountGroups.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accounts/FxAgentEurStatement.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accounts/fxEurStatementUrl.tsx`

P4 R — Confirm specific exchange and preserve posting checks.

- L227 `disabled={reverseMutation.isPending \|\| !reverseReason.trim() \|\| reverseId == null}`
- L229 `if (reverseId != null) reverseMutation.mutate({ conversionId: reverseId, reason: reverseReason.trim() });`

### `client/src/pages/accounts/usePropertiesWhatsAppStatementState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accountslegacy/AccountsConfirmDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accountslegacy/intercompanyAccountPresentation.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/accountslegacy/useAccountsLegacyStatementSharing.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/baleproducts/BaleProducts.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/baleproducts/useBaleProductsState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/barcode-manager/BarcodeManager.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/barcodelookup/BarcodeAdminDialogs.tsx`

P2 R+E — Keep reconstruction evidence, existing-stock confirmation and identity; simplify generic reason only after review.

- L177 `!model.restoreReason.trim() \|\|`
- L183 `if (baleId && model.restoreReason.trim() && reconstructionReady) {`
- L186 `reason: model.restoreReason.trim(),`

### `client/src/pages/barcodelookup/BarcodeBaleStockActions.tsx`

P4 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L57 `notes: notes.trim(),`

### `client/src/pages/barcodelookup/SwapBaleDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/batch-detail/BatchDetail.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/bulk-stock-correction/BulkStockCorrection.tsx`

P3 R+C — Confirm exact correction preview, preserve selected company, duplicates and stock cost validation.

- L118 `reason.trim().length >= 3 &&`
- L128 `reason: reason.trim(),`
- L261 `Correction reason (required)`

### `client/src/pages/cash-bank-reconciliation/CashBankReconciliation.tsx`

P4 R — Confirm selected match; preserve original entries, period and balances.

- L172 `disabled={!voidReason.trim() \|\| unmatchMutation.isPending}`
- L204 `<Label>Reason for cancelling a match (required)</Label>`

### `client/src/pages/chat/Chat.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/company-data-reset/CompanyDataReset.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/company-transfer/CompanyTransferSectionCardContent.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/container-detail-page/useSpContainerDetailViewState.ts`

P3 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L35 `notes: z.string().optional(),`

### `client/src/pages/containerdetail/components/ContainerDetailErpView.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/containerdetail/useContainerDetailModel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/containerdetail/useContainerDetailMutations.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/containers/ContainerSpView.tsx`

P3 R — Confirm specific container; retain cancellation contract, idempotency and stock liabilities.

- L229 `disabled={reason.trim().length < 5 \|\| cancelContainer.isPending}`

### `client/src/pages/containers/spContainerCancelRequest.ts`

P3 R — Confirm specific container; retain cancellation contract, idempotency and stock liabilities.

- L14 `reason: reason.trim(),`

### `client/src/pages/containers/useContainerSyncAll.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/cost-centers/CostCenters.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/daybook/FxRevaluationCorrectionDialog.tsx`

P4 E+D — Existing standard reason may remain for normal date correction; keep meaningful reason for manually overridden amounts.

- L107 `reason: reason.trim(),`
- L254 `hasManualAmounts && (reason.trim() === DEFAULT_AUDIT_REASON \|\| reason.trim().length < 20);`
- L268 `reason.trim().length < 10 \|\|`

### `client/src/pages/daybook/FxRevaluationCorrectionParts.tsx`

P4 E+D — Existing standard reason may remain for normal date correction; keep meaningful reason for manually overridden amounts.

- L152 `{hasManualAmounts && reason.trim() === DEFAULT_AUDIT_REASON && (`

### `client/src/pages/daybook/useDaybookIntercompany.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/bale-stock-entry/ContinuousPressingScanner.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/bale-stock-entry/GroundScan.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/bale-stock-entry/PressingCorrectionReview.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/bale-stock-entry/PressingHistoryReportPressingReportFilters.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/bale-stock-entry/StockEntryDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/bales-hub/RefSacRows.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/BalesHistory.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/BalesHistoryBulkActions.tsx`

P2 R+S — Review standard reason; retain real supervisor password and selection/stock safeguards.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/BalesHistoryGroupSummaryRow.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/BalesHistorySection.tsx`

P2 R+S — Review standard reason; retain real supervisor password and selection/stock safeguards.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/BalesHistoryTable.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/BalesHistoryTableBodySection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/components/BalesHistoryDialog5.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/useBalesHistoryBulkMutations.ts`

P2 R+S — Review standard reason; retain real supervisor password and selection/stock safeguards.

- No direct marker on pinned source.

### `client/src/pages/factory/baleshistory/useBalesHistoryUiState.ts`

P2 R+S — Review standard reason; retain real supervisor password and selection/stock safeguards.

- No direct marker on pinned source.

### `client/src/pages/factory/contacts/useFactoryContactsState.tsx`

P2 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L113 `value: contacts.filter((c) => Boolean(c.notes?.trim())).length,`
- L280 `const hasNotes = Boolean(c.notes?.trim());`

### `client/src/pages/factory/CustomerLogosSettings.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/dailyproductionreport/FactoryStatusBuilder.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/daybook/EditEntryDialog.tsx`

P2 R+D — Retain changed values and date plus admin verification; generic audit note can be generated if no exception evidence required.

- L30 `<DialogDescription>Modify the entry details. A reason is required for the audit trail.</DialogDescription>`
- L99 `disabled={!model.editReason.trim() \|\| model.editMutation.isPending}`

### `client/src/pages/factory/daybook/FactoryDaybookDialogs.tsx`

P2 R+D — Retain changed values and date plus admin verification; generic audit note can be generated if no exception evidence required.

- L102 `disabled={!model.costEditReason.trim() \|\| !model.costEditAmount \|\| model.costEditMutation.isPending}`
- L108 `reason: model.costEditReason.trim(),`

### `client/src/pages/factory/daybook/useFactoryDaybookModel.ts`

P2 R+D — Retain changed values and date plus admin verification; generic audit note can be generated if no exception evidence required.

- L95 `if (!fd.editEntry \|\| !fd.editReason.trim()) return;`
- L103 `reason: fd.editReason.trim(),`

### `client/src/pages/factory/employees/FactoryEmployees.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-containers/ContainerDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-containers/ContainerFormDialogEnsureDatedAutoFxRate.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-location-inventory/dialogs/RemoveBalesDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-location-inventory/dialogs/RenameLocationDialog.tsx`

P2 P — Verify correct Factory dialog; show location and consequences in Confirm; keep empty-location validation.

- L103 `Type <strong>DELETE</strong> to confirm.`
- L147 `disabled={deleteConfirm !== "DELETE" \|\| deleteLocationMutation.isPending}`

### `client/src/pages/factory/factory-proformas/dialogs/ImportProformaExcelDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-proformas/FactoryProformas.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-suppliers/FactorySuppliersDialogBundle.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryadvancestab/advances/AdvancesPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryattendance/components/usePerWorkerViewState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorycontainerloadingscan/LoadingScanDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorycontainerloadingscan/useFactoryContainerLoadingScanMutations.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorycontainerloadingscan/useLoadingOrderMutations.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorycustomerstatement/useFactoryCustomerStatementData.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorydispatchbatchdetail/FactoryDispatchReopenRideDialog.tsx`

P2 R — Confirm with auto reopen note; keep admin authorization.

- L12 `const reopenSchema = z.object({ reason: z.string().refine((value) => value.trim() !== "", FORM_MESSAGES.required) });`

### `client/src/pages/factory/factoryimport/components/OpeningStockImport.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryimport/components/RawStockImport.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryimport/components/SupplierImport.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryinsurance/components/InsuranceClearDialog.tsx`

P2 P+S — Retain bulk destructive safeguard and role restriction.

- L14 `const clearSchema = z.object({ confirmation: z.string() });`

### `client/src/pages/factory/factoryinsurance/components/MemberFormDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryinvoicedetail/components/FactoryInvoiceDetailDialog5.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryinvoices/InvoiceOrderRow.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-location-inventory/useFactoryLocationInventoryProformaMutations.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorynetposition/components/FactoryFxAgentConversionHistory.tsx`

P2 R — Confirm conversion and value; preserve currency balances and posting checks.

- L65 `placeholder="Reason for reversal (required)"`
- L75 `disabled={write.isPending \|\| !reversalReason.trim()}`
- L94 `reason: reversalReason.trim(),`

### `client/src/pages/factory/factorynetposition/components/FactoryFxAgentWalletCardView.tsx`

P2 E — Retain basis/rebaseline evidence and source attestation; do not synthesize justification.

- L160 `placeholder="Reason for resetting the unused USD baseline (required)"`
- L169 `disabled={write.isPending \|\| !rebaselineReason.trim() \|\| Number(active.ledgerBookUsd) <= 0}`
- L187 `reason: rebaselineReason.trim(),`

### `client/src/pages/factory/factorynetposition/components/useFactoryFxAgentWalletCardState.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorypayrolltab/components/PayrollPaymentDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog7.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceVerifyCardSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorysettings/FactorySettingsAdminToolsCardSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorysheetsandsacks/components/ItemFormDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorysheetsandsacks/components/StockMovementDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factoryshippingcontainers/components/ShippingConfirmDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorystatusbuilder/components/DeleteConfirmationDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorystockallocationv5/components/FactoryStockAllocationV5Dialog8.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factorystockallocationv5/useFactoryStockAllocationV5Rows.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-worker-detail/FactoryWorkerAdvancesPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/factory-worker-detail/FactoryWorkerDetailView.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/invoice-detail-bilingual/FinalizedContainerReferenceDialog.tsx`

P2 E+C — Keep real reference and physical verification; combine affirmative checkbox only if confirmation wording captures the fact.

- L21 `reason: z.string().trim().min(5, "Give a reason of at least 5 characters."),`
- L22 `confirmed: z.boolean().refine(Boolean, "Confirm the physical REF first."),`

### `client/src/pages/factory/loading-dispatch-compare/FactoryDispatchCombinedInvoicePanel.tsx`

P2 R+C — Confirm displayed trip charges and no duplicate receivable in one deliberate click; keep signed fingerprint and duplicate-posting protections.

- L70 `reason.trim().length<10 \|\| reason.trim().length>1000) {`
- L74 `expectedFingerprint:signedFingerprint,reason:reason.trim(),confirm:true,`
- L231 `reason.trim().length<10\|\|reason.trim().length>1000}`

### `client/src/pages/factory/loading-dispatch-compare/FactoryDispatchOrderFinancialReview.tsx`

P7 DONE — Verified existing version 3.24.12/3.24.13 behavior; retain as baseline.

- No direct marker on pinned source.

### `client/src/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchCompare.tsx`

P7 DONE — Verified existing version 3.24.12/3.24.13 behavior; retain as baseline.

- No direct marker on pinned source.

### `client/src/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePendingLoadingFinalReconciliation.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/loading-dispatch-compare/useFactoryLoadingDispatchCompareState.ts`

P7 DONE — Verified existing version 3.24.12/3.24.13 behavior; retain as baseline.

- No direct marker on pinned source.

### `client/src/pages/factory/loading-dispatch/FactoryDispatchOrderDashboardTypes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchLifecycle.tsx`

P2 R — Confirm reopen; keep supervisor and posted-trip restrictions.

- L142 `<p className="text-xs text-muted-foreground">Supervisor reason required (10–1,000 characters).</p>`
- L151 `reopenReason.trim().length < 10 \|\|`
- L152 `reopenReason.trim().length > 1000`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchLifecycleDialog.tsx`

P2 E — Retain actual discrepancy explanation and supervisor decision; no fabricated physical verification.

- No direct marker on pinned source.

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchPageHeaderSection.tsx`

P2 R — Confirm deletion with standard audit reason; preserve allowed status and scan checks.

- L153 `disabled={deleteMutation.isPending \|\| deleteReason.trim().length < 3}`
- L154 `onClick={() => deleteMutation.mutate(deleteReason.trim())}`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchPostingPanel.tsx`

P2 R+C — One Confirm after exact financial preview; automatic reversal audit reason; keep posting and reversal permission, idempotency and fingerprint.

- L238 `<Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchScanner.tsx`

P2 R — Confirm selected references; automatic audit note; retain permission, pending scans and history.

- L240 `disabled={bulkBusy \|\| bulkReason.trim().length < 3 \|\| pendingCount > 0}`
- L279 `disabled={correcting \|\| correctionReason.trim().length < 3}`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchScannerCardSectionContent.tsx`

P2 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L165 `title="Remove verification (audit reason required)"`

### `client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchLifecycleState.ts`

P2 R, P2 E — Confirm reopen; keep supervisor and posted-trip restrictions. Retain actual discrepancy explanation and supervisor decision; no fabricated physical verification.

- L204 `...(preview.data.needsApproval ? { discrepancyReason: discrepancyReason.trim() } : {}),`
- L229 `const response = await apiRequest("POST", base + "/reopen", { reason: reopenReason.trim() });`
- L252 `(!hasApproval \|\| (supervisory && discrepancyReason.trim().length >= 10 && discrepancyReason.trim().length <= 1000))`

### `client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchPosting.ts`

P2 R+C — One Confirm after exact financial preview; automatic reversal audit reason; keep posting and reversal permission, idempotency and fingerprint.

- L111 `if (!mode \|\| !confirmed) throw new Error("Explicit confirmation required");`
- L123 `if (!canReverse \|\| reason.trim().length < 10) throw new Error("An approved reversal reason is required");`
- L124 `const response = await apiRequest("POST", base + "/financial-reverse", { confirm: true, reason: reason.trim() });`
- L149 `(mode === "post" ? !canPost : !canReverse \|\| reason.trim().length < 10 \|\| reason.trim().length > 1000);`

### `client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchScannerState.ts`

P2 R — Confirm selected references; automatic audit note; retain permission, pending scans and history.

- L106 `const reason = bulkReason.trim();`
- L107 `if (reason.length < 3 \|\| reason.length > 500) return;`
- L212 `const reason = correctionReason.trim();`
- L213 `if (reason.length < 3 \|\| reason.length > 500) return;`

### `client/src/pages/factory/merge-bale-products/MergeBaleProducts.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/merge-bale-products/useMergeBaleProductsState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/others/FactoryFinalizedSaleReturns.tsx`

P2 R+C — Confirm selected return and preview; keep eligibility, valuation, credit and stock transactions.

- L121 `<Checkbox checked={model.confirmed} onCheckedChange={(v) => model.setConfirmed(v === true)} />`
- L129 `model.reason.trim().length < 5 \|\|`

### `client/src/pages/factory/others/FinalizedSaleReturnImport.tsx`

P2 R+C — Confirm exact reviewed selection; keep customer, preview, quantity and return validation.

- No direct marker on pinned source.

### `client/src/pages/factory/others/useFactoryFinalizedSaleReturnsState.ts`

P2 R+C — Confirm selected return and preview; keep eligibility, valuation, credit and stock transactions.

- No direct marker on pinned source.

### `client/src/pages/factory/others/useFinalizedSaleReturnImportState.ts`

P2 R+C — Confirm exact reviewed selection; keep customer, preview, quantity and return validation.

- L89 `reason.trim().length >= 5 &&`
- L90 `reason.trim().length <= 500 &&`
- L188 `reason: reason.trim(),`

### `client/src/pages/factory/payroll-hub/FactoryEmployeeAdvancesTabDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/payroll-hub/FactoryEmployeeBonusesTabSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/payroll-hub/FactoryInsurance.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/payroll-hub/useFactoryEmployeeAttendanceTabState.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/payroll-hub/usePerEmployeeViewState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/pendingloadings/FactoryPendingLoadings.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/pressing-scanner/continuousScanGate.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/pressing-scanner/pressingConfirmClient.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/pressing-scanner/pressingReportClient.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/pressing-scanner/usePressingOfflineSync.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/pressing-scanner/usePressingOfflineSyncOutcomeFromRow.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/getRawStockErrorMessage.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/offloadFormCalculations.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockFullAuditTab.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockHistoryPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockOperationsPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockOperationsPanelSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPanel.tsx`

P2 P+S — Retain explicit high-risk replay authorization and prepared token; review UI wording in Phase 7.

- L34 `{/* Requires the admin to type exactly "APPLY HISTORICAL REPLAY" before the`

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPrepareControls.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/types.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/production-raw-stock/useRawStockRecalculateApply.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/productiontargets/ProductionBonusCategoryRateEditor.tsx`

P2 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L33 `note: z.string(),`

### `client/src/pages/factory/productiontargets/ProductionBonusManualPaymentPanel.tsx`

P2 R+D — Keep reversal date and original payment; generate reason.

- L217 `!reverseReason.trim() \|\|`

### `client/src/pages/factory/productiontargets/ProductionBonusReverseDialog.tsx`

P2 R — Confirm reversal; retain exact posting and permissions.

- L14 `const reverseSchema = z.object({ reason: requiredText() });`

### `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsPanel.tsx`

P2 R+D — Keep reversal date and journal validation; generate reason.

- L206 `Reason (required)`
- L221 `disabled={reversal.isPending \|\| !reason.trim() \|\| !reversalDate}`

### `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsTable.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/productiontargets/useProductionBonusCheckoutPanelState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/productiontargets/useProductionBonusManualPaymentPanelState.ts`

P2 R+D — Keep reversal date and original payment; generate reason.

- L134 `reason: reverseReason.trim(),`

### `client/src/pages/factory/productiontargets/useProductionTargetWeeklyBonusPaymentsPanelState.tsx`

P2 R+D — Keep reversal date and journal validation; generate reason.

- L147 `reason: reason.trim(),`

### `client/src/pages/factory/ref-stock-transfer/refTransferRequests.ts`

P2 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L26 `const common = { expectedCompanyId: form.companyId, references: form.references, notes: form.notes.trim() };`

### `client/src/pages/factory/supplier-returns/FactorySupplierReturns.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/supplier-returns/useFactorySupplierReturnsData.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/transporters/FactoryTransportersTransporterStatement.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/waste/FactoryWaste.tsx`

P2 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L72 `if (formReason.trim()) payload.reason = formReason.trim();`

### `client/src/pages/factory/wastedispatch/useWasteDispatchState.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L134 `notes: notes.trim() \|\| undefined,`

### `client/src/pages/factory/wipersreentry/useWipersReEntryData.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/factory/workers-hub/useFactoryWorkerAttendanceReportData.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/fiscal-close-review/FiscalCloseReview.tsx`

P6 E+P+S — Retain independent review, policy meaning and security authorization.

- No direct marker on pinned source.

### `client/src/pages/fiscal-close-review/FiscalCloseReviewAuthorizationCard.tsx`

P6 E+P+S — Retain independent review, policy meaning and security authorization.

- L94 `note.trim().length < 10 \|\|`
- L122 `disabled={archiveReason.trim().length < 10 \|\| revoke.isPending}`
- L146 `<Label>Type CLOSE {data.periodEndDate} to confirm</Label>`
- L161 `confirmText !== "CLOSE " + data.periodEndDate \|\|`

### `client/src/pages/fiscal-close-review/FiscalCloseReviewEnforcementCard.tsx`

P6 E+P+S — Retain independent review, policy meaning and security authorization.

- L36 `a separate, reason-required Admin action.`
- L48 `<Label>Type POLICY CHANGE to confirm</Label>`
- L59 `disabled={policyReason.trim().length < 10 \|\| policyConfirm !== "POLICY CHANGE" \|\| changePolicy.isPending}`

### `client/src/pages/intercompany-requests/IntercompanyRequestDismissDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/intercompany/IntercompanyLifecycle.tsx`

P3 E+C — Keep actual arrival/cancellation evidence and shared-charge decision; simplify redundant generic reason only.

- No direct marker on pinned source.

### `client/src/pages/intercompany/SharedInvoiceConfirmationCard.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/intercompany/useIntercompanyLifecycleContentState.ts`

P3 E+C — Keep actual arrival/cancellation evidence and shared-charge decision; simplify redundant generic reason only.

- L114 `arrivalEvidence: evidence.trim(),`
- L115 `reason: reason.trim(),`
- L143 `cancellationEvidence: evidence.trim(),`
- L144 `reason: reason.trim(),`
- L232 `evidence.trim().length >= 8 &&`
- L233 `reason.trim().length >= 3 &&`
- L246 `evidence.trim().length >= 8 &&`
- L247 `reason.trim().length >= 3 &&`

### `client/src/pages/intercompany/useLinkedTradesEditorContentState.ts`

P3 E — Keep reviewed allocation, invoice/evidence and version checks; ordinary reason may be generated when no evidence duty.

- L120 `reason: reason.trim(),`
- L168 `evidenceReference: invoiceEvidence.trim(),`
- L197 `reason: chargeReason.trim(),`

### `client/src/pages/LegacyFreightAdjustmentCard.tsx`

P3 E — Keep source document evidence, original PO and balancing checks.

- L136 `disabled={reason.trim().length < 5 \|\| documentEvidence.trim().length < 5 \|\| executeMutation.isPending}`

### `client/src/pages/LinkedReceiptCorrectionControls.tsx`

P3 R+D — Keep corrected date; auto note after confirmation and preserve original entry reconciliation.

- L22 `reason: z.string().trim().min(3, "Enter at least 3 characters."),`
- L220 `onSubmit={(values) => submit("correct-date", values.reason.trim(), values.date)}`

### `client/src/pages/location-inventory/CreateLocationDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/location-inventory/LocationWhatsappScheduleDialogView.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/location-inventory/RenameLocationDialog.tsx`

P2 P — Verify correct Factory dialog; show location and consequences in Confirm; keep empty-location validation.

- No direct marker on pinned source.

### `client/src/pages/location-inventory/useLocationConfirmDialogs.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/location-inventory/useLocationWhatsappDeliveryHistoryDialogState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/LoginUseLoginState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/mixbatches/MixBatches.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/mixbatches/MixBatchesDialogSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/monetary-fx/MonetaryFxAccountingCard.tsx`

P4 R+D — Confirm adjustment with contextual audit note; retain certified posting, amounts and cutoff.

- L140 `reason.trim().length < 3 \|\|`

### `client/src/pages/offload-detail/ClosedOffloadCostCorrection.tsx`

P3 E — Keep allocation evidence and exact costs; generic audit text cannot replace evidence.

- L38 `<FormTextareaField control={form.control} name="reason" label="Reason and allocation evidence" required />`

### `client/src/pages/offload-detail/GoldenCoastReverseOffload.tsx`

P3 R+P — One Confirm summarizing original receipt and charges; pass existing fixed protocol phrase and automatic reason only after confirmed.

- L43 `const reason = await promptText({ title: "Reason for reversal", label: "Reason", minLength: 5,`
- L50 `requirePhrase: "REVERSE SP OFFLOAD", details: [{ label: "Container", value: offload.containerNumber }],`
- L52 `if (confirmed) await mutation.mutateAsync(reason.trim()).catch(() => undefined);`

### `client/src/pages/offload-detail/useClosedOffloadCostCorrection.ts`

P3 E — Keep allocation evidence and exact costs; generic audit text cannot replace evidence.

- L13 `reason: z.string().trim().min(3, "Enter at least 3 characters."),`

### `client/src/pages/payroll/AddWorkerDeductionDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/AdvanceReassignDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/AdvancesTabTabsContentSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/BulkDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/EmployeeCrudDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/EmployeesTabContent.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/payrollUtils.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/useEmployeeRecords.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/useWorkerRecords.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/WorkerDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/WorkerRowActions.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/payroll/WorkersTabGroupSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/poimport/HistoricalOtwPreviewPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/poimport/HistoricalOtwPreviewTypes.ts`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- L148 `proof.evidence.trim().length < 8)`
- L173 `evidence: proof.evidence.trim(),`

### `client/src/pages/poimport/PropertiesCreditHandoverPanel.tsx`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- No direct marker on pinned source.

### `client/src/pages/poimport/PropertiesCutoverAuditPanel.tsx`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- L188 `const verifyDisabled = busy \|\| !Object.keys(draft).length \|\| Object.values(draft).some((m) => !m.evidence.trim());`

### `client/src/pages/poimport/PropertiesCutoverAuditTypes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/poimport/PropertiesCutoverPhase2Sections.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/poimport/PropertiesParentCutoverPreviewPanel.tsx`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- L40 `return d?.action&&d.evidence.trim().length>=8&&(d.action!=="reparent"\|\|oldCredit(c.id)===null\|\|(Number(d.receivableId)>0&&d.creditEvidence.trim().length>=8));`

### `client/src/pages/poimport/propertiesQuickCutoverModel.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/poimport/propertiesQuickCutoverPreview.ts`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- L37 `if (evidence.length < 8 \|\| reason.length < 10)`
- L134 `if (raw.evidence.trim().length < 8) throw new Error('Review evidence required for ${c.containerNumber}');`
- L142 `evidence: raw.evidence.trim(),`
- L162 `const evidence = draft.reviewEvidence.trim(),`
- L163 `reason = draft.reason.trim();`

### `client/src/pages/poimport/propertiesQuickCutoverReviewData.ts`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- L147 `draft.reviewEvidence.trim().length < 8 \|\|`
- L148 `draft.reason.trim().length < 10 \|\|`

### `client/src/pages/poimport/PropertiesTestCutoverPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/poimport/propertiesTestCutoverRules.ts`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- L148 `input.provisioningEvidence.trim().length >= 8`
- L187 `provisioningEvidence: input.provisioningEvidence.trim(),`

### `client/src/pages/poimport/PropertiesTestCutoverSections.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/poimport/SupplierTransferPreviewPanel.tsx`

P4 E+C+S — Retain independent evidence, baseline, backup and attestations for cutover and migration.

- L122 `<Button type="button" disabled={run.isPending \|\| reason.trim().length < 10} onClick={() => run.mutate()}>`

### `client/src/pages/pos/pos-components/LocationStockReportDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/pos/retailApi.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/pos/RetailApprovalDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/pos/RetailExchangeDialog.tsx`

P5 E+D — Keep reason for physical damage/non-sellable goods and actual refund/stock classification.

- L186 `if (returnItems.some((line) => !line.restock) && !reason.trim()) {`
- L212 `notes: reason.trim() \|\| undefined,`

### `client/src/pages/pos/RetailLineAdjustDialog.tsx`

P5 E+D — Keep business justification where price exception policy requires it and amounts/approval; review standard reason only for ordinary discounts.

- L75 `(needsReason && !reason.trim());`
- L125 `<Label htmlFor="retail-line-adjust-reason">{t("pos.retailLineAdjustDialog.reasonRequired")}</Label>`
- L147 `discountReason: mode === "none" ? null : reason.trim(),`

### `client/src/pages/pos/retailOrderDiscount.ts`

P5 E+D — Keep business justification where price exception policy requires it and amounts/approval; review standard reason only for ordinary discounts.

- L14 `return { type: draft.type, value: draft.value, reason: draft.reason.trim() \|\| null };`
- L23 `draft.reason.trim().length > 0 &&`
- L24 `draft.reason.trim().length <= 500`

### `client/src/pages/pos/RetailOrderDiscountControl.tsx`

P5 E+D — Keep business justification where price exception policy requires it and amounts/approval; review standard reason only for ordinary discounts.

- L106 `placeholder={t("pos.retailOrderDiscountControl.reasonRequired")}`

### `client/src/pages/pos/RetailPOS.tsx`

P5 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L21 `useUnsavedEdits(sale.cart.length > 0 \|\| Boolean(sale.notes?.trim()), sale.saleMutation.isPending);`

### `client/src/pages/pos/retailPosTypes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/pos/RetailReturnDialog.tsx`

P5 E+D — Keep reason for physical damage/non-sellable goods and actual refund/stock classification.

- L142 `if (returned.some((line) => !line.restock) && !reason.trim()) {`
- L153 `reason: reason.trim(),`
- L170 `notes: reason.trim() \|\| undefined,`

### `client/src/pages/pos/retailTypes.ts`

P5 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L210 `if (reason === "price_override") return "Manual price override";`
- L211 `if (reason === "discount_above_limit") return "Discount above the company limit";`

### `client/src/pages/pos/useRetailPOSSaleMutations.ts`

P5 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L83 `notes: notes.trim(),`
- L93 `notes: notes.trim() \|\| undefined,`

### `client/src/pages/properties/property-rental/components/EndContractForm.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/properties/property-rental/components/HadiRentalUnlinkButton.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/properties/property-rental/components/RentalPaymentDeleteDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/properties/PropertyRentalUnitsTable.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/purchaseorderedit/PurchaseOrderEdit.tsx`

P3 R+E+C — Generate audit note for ordinary edits if proven; retain historical adjustment reference, evidence and creditor choices.

- L255 `model.adjustmentReason.trim().length < (historical ? 8 : 3) \|\|`

### `client/src/pages/purchaseorderedit/purchaseOrderLinkedEdit.ts`

P3 R+E+C — Generate audit note for ordinary edits if proven; retain historical adjustment reference, evidence and creditor choices.

- L163 `form.adjustmentReason.trim().length < 8`
- L185 `reason: adjustmentReason.trim(),`
- L191 `documentEvidence: adjustmentReason.trim(),`

### `client/src/pages/purchaseorderedit/usePurchaseOrderEditData.ts`

P3 R+E+C — Generate audit note for ordinary edits if proven; retain historical adjustment reference, evidence and creditor choices.

- L135 `if (!linked.editable \|\| !po \|\| !adjustmentReason.trim())`
- L136 `throw new Error("Verified open linked PO and adjustment evidence required");`

### `client/src/pages/purchaseorderedit/usePurchaseOrderEditState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/retail/FactorySackIntakeLookup.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/retail/retailInventoryActions.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/retail/RetailLocationManageDialog.tsx`

P5 P — Confirm exact location and preserve empty-location guard.

- L14 `const manageSchema = z.object({ name: z.string(), confirmation: z.string() });`
- L57 `submitDisabled: confirmation !== "DELETE",`

### `client/src/pages/retail/RetailOnlineOrderCard.tsx`

P5 R — Confirm decision, generate action-specific note; keep stock reservation lifecycle.

- L48 `if (!action \|\| busy \|\| (action !== "approved" && !reason.trim())) return;`
- L51 `await onDecision(order.id, { decision: action, reason: reason.trim() \|\| undefined });`
- L251 `{t("retail.order.reason")} {action === "approved" ? "(optional)" : "(required)"}`
- L262 `<Button size="sm" disabled={busy \|\| (action !== "approved" && !reason.trim())} onClick={() => void confirm()}>`

### `client/src/pages/retail/RetailSackPayments.tsx`

P5 R+D — Retain reversal date and refresh review; one Confirm, automatic note.

- L89 `const reversalDate = await promptText({`
- L95 `const reason = await promptText({`
- L101 `if (!reason \|\| reason.trim().length < 10 \|\| !reviewIsCurrent()) return;`
- L164 `locked \|\| !valid \|\| !date \|\| !factory \|\| !retail \|\| reference.trim().length < 5 \|\| evidence.trim().length < 8`

### `client/src/pages/retail/RetailSackTripCorrection.tsx`

P5 R+P — Confirm with dispatch ID and displayed financial effects; preserve fresh review and atomic posting.

- L168 `const reason = await promptText({ title: "Reverse this whole dispatch", label: "Reason", minLength: 10 });`
- L177 `requirePhrase: String(review.identity.dispatchId),`

### `client/src/pages/retail/RetailStockCount.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/retail/RetailStockCountSessionCard.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/retail/retailSupplierImportSpreadsheet.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/retail/retailSupplierReceiptLabels.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/retail/SackReceiptReversal.tsx`

P5 R — Single Confirm after review; automatic note, preserve stock and payable constraints.

- L23 `const reason = await promptText({`
- L29 `if (!reason \|\| reason.trim().length > 1000) return;`
- L39 `reverse.mutate({ record, reason: reason.trim() });`

### `client/src/pages/retail/useRetailStockCountMutations.ts`

P5 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L126 `notes: finalizeNotes.trim() \|\| undefined,`

### `client/src/pages/retail/useRetailSupplierImportSave.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/BulkRenameTab.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/CompaniesTabCompaniesTab.tsx`

P6 P+S — Retain typed company identity safeguard for destructive deletion.

- No direct marker on pinned source.

### `client/src/pages/settings/datatoolstab/components/MergeHistoryCard.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/FileStorageFileDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/FxRatesCard.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/renderCompanyCards.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/RolePermissionMatrix.tsx`

P6 E+S — Retain privileged reason, revision and audit authorization; no automatic security rationale.

- L197 `Reason for permission change (required)`
- L256 `mutation.mutate({ changes, reason: reason.trim(), expectedRevision: roles.data.revision });`

### `client/src/pages/settings/useCompaniesTabData.ts`

P6 P+S — Retain typed company identity safeguard for destructive deletion.

- No direct marker on pinned source.

### `client/src/pages/settings/useCompaniesTabModel.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/useCompaniesTabState.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/useRolePermissionMatrixSave.ts`

P6 E+S — Retain privileged reason, revision and audit authorization; no automatic security rationale.

- L49 `reason.trim().length >= 10 &&`
- L50 `reason.trim().length <= 500 &&`

### `client/src/pages/settings/users/useIndividualAccessState.ts`

P6 O — Reason optional already; no change.

- L126 `const body = reason.trim() ? { overrides, reason: reason.trim() } : { overrides };`

### `client/src/pages/settings/users/UserManagementDrawer.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/settings/users/useUserManagementDrawerState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/sp/golden-coast/contracts.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/sp/golden-coast/QuickMonthlyClose.tsx`

P6 P+S — Review protected close phrase; keep amount, period, role, server confirmation and ledger basis.

- L86 `confirmation: confirmation.trim(),`
- L218 `{releaseDebtEnglish("Type exactly")}: <span className="font-mono">{MONTHLY_CLOSE_CONFIRMATION}</span>`
- L228 `disabled={confirmation.trim() !== MONTHLY_CLOSE_CONFIRMATION \|\| closeMutation.isPending}`

### `client/src/pages/sp/SpReports.tsx`

P6 P+E+S — Retain reason for protected setup/profit decisions, typed phrase reviewed separately under security and accounting policy.

- L187 `correctionReason.trim().length < 5 \|\|`
- L188 `correctionConfirmation !== "ADJUST SP PROFIT" \|\|`

### `client/src/pages/sp/SpReportsTabsSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/sp/SpReportsTabsSectionTabsContent.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/sp/SpSetupPanelParts.tsx`

P6 P+E+S — Retain reason for protected setup/profit decisions, typed phrase reviewed separately under security and accounting policy.

- L86 `description: "Type exactly: CHANGE SP SETUP",`
- L87 `requirePhrase: "CHANGE SP SETUP",`
- L92 `const reason = await promptText({`
- L97 `if (reason == null \|\| reason.length < 5) return null;`

### `client/src/pages/sp/useSpReportsState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/spreadsheet-editor/useSpreadsheetEditorState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/stock-transfer-order/StockTransferOrderApprovalRequestPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/stock-transfer-order/StockTransferOrderPanel.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/stock-transfer-order/StockTransferOrderWaDeliveryReconciliation.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/stock-transfer-order/StockTransferOrderWaDeliveryReview.tsx`

P3 E+C — Keep externally observed delivery evidence and retry decision; generic confirmation cannot attest delivery automatically.

- L84 `reason: form.reason.trim(),`
- L164 `form.reason.trim().length < 20 \|\|`
- L165 `form.reason.trim().length > 500 \|\|`

### `client/src/pages/stockitems/DeleteStockItemsDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/stockitems/ManageCategoriesDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/stockitems/ManageGradesDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/supplier-proformas/SupplierProformas.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/supplier-proformas/SupplierProformasDialogSection.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/supplierprofitcheck/AddItemDialogForm.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/supplierprofitcheck/SupplierProfitCheckDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/suppliers/Suppliers.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/tickets/TicketConversation.tsx`

P6 E — Retain substantive issue/reopening or resolution note; review optional routine reopen reason where ticket policy allows.

- L177 `<Button disabled={action.isPending \|\| !resolutionNote.trim()} type="submit">`
- L201 `<Button disabled={action.isPending \|\| !reopenReason.trim()} variant="outline" type="submit">`

### `client/src/pages/unified-accounting-rollout/UnifiedAccountingRollout.tsx`

P6 E+P+S — Keep separate reviewer and evidence, protected policy transition.

- L190 `reviewNotes.trim().length < 10 \|\|`
- L221 `disabled={revokeReason.trim().length < 10 \|\| revoke.isPending}`

### `client/src/pages/unified-accounting-rollout/UnifiedAccountingRolloutCardSection.tsx`

P6 E+P+S — Keep separate reviewer and evidence, protected policy transition.

- L65 `confirmation !== "APPROVE PILOT" \|\|`
- L66 `policyReason.trim().length < 10 \|\|`
- L77 `confirmation !== "RETURN READ ONLY" \|\|`
- L78 `policyReason.trim().length < 10 \|\|`

### `client/src/pages/unified-rental/UnifiedRentalAccounting.tsx`

P4 R — Confirm exact link removal; preserve payment and historic as-of constraints.

- No direct marker on pinned source.

### `client/src/pages/unified-rental/UnifiedRentalExpenseRow.tsx`

P4 R — Confirm exact link removal; preserve payment and historic as-of constraints.

- L36 `disabled={!voidReason.trim() \|\| voidLink.isPending \|\| !!asOf}`

### `client/src/pages/useLoginFormState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/vouchers/IntercompanyVoucherHistory.tsx`

P4 E+C+D — Retain independent real cash reversal attestations and date, no automatic factual claims.

- L81 `if (reversingId == null \|\| !sourceReversed \|\| !destReversed \|\| reason.trim().length < 3) {`
- L87 `reason: reason.trim(),`
- L220 `disabled={reverse.isPending \|\| !sourceReversed \|\| !destReversed \|\| reason.trim().length < 3}`

### `client/src/pages/vouchers/journalform/JournalFormDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/vouchers/journalform/useJournalFormSubmit.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/vouchers/stock-transfer-form/StockTransferFooterAndDialogs.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/vouchers/stock-transfer-form/useStockTransferFormImportHandlers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/vouchers/useNormalIntercompanyVoucher.tsx`

P4 E+C — Preserve actual transfer evidence, both sides, date and cash accounts.

- L141 `if (!selectedCash \|\| !reference.trim() \|\| !evidence.trim() \|\| !confirmed) {`
- L146 `if (reference.trim().length < 5 \|\| evidence.trim().length < 8) {`
- L149 `if (reason.trim().length < 3) throw new Error("Enter a short transfer reason.");`
- L153 `confirmationEvidence: evidence.trim(),`
- L154 `reason: reason.trim(),`
- L233 `<Checkbox checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)} />`

### `client/src/pages/vouchers/useVoucherFxWalletPayment.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/vouchers/useVoucherSaveMutation.ts`

P4 U — inspect owning UI and validate mandatory condition; keep existing behavior until classified.

- L121 `const autoDesc = formData.notes?.trim()`
- L122 `? formData.notes.trim()`

### `client/src/pages/vouchers/VoucherWhatsAppPromptDialog.tsx`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `client/src/pages/vouchersPageSupport.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.
