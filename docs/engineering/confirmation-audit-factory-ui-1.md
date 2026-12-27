# Full source sweep — factory-ui

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 1455 source files, 229 marker-bearing files, 463 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `client/src/pages/factory/bale-stock-entry/ContinuousPressingScanner.tsx`

- L120 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(last?.outcome === "confirmed"`
- L237 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: last.outcome === "confirmed"`

### `client/src/pages/factory/bale-stock-entry/PressingHistoryReport.tsx`

- L215 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `allConfirmed: ReturnType<typeof usePressingHistoryReportState>["allConfirmed"];`

### `client/src/pages/factory/bale-stock-entry/PressingMachineManagement.tsx`

- L117 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (outcome.kind === "confirmed") {`

### `client/src/pages/factory/bale-stock-entry/PressingMachineScanControls.tsx`

- L161 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(last.outcome.kind === "confirmed"`
- L169 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{last.outcome.kind === "confirmed" ? (`

### `client/src/pages/factory/bale-stock-entry/PressingOfflineQueueStatus.tsx`

- L92 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.state === "confirmed" ? "text-success-soft-foreground" :`
- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{row.state === "confirmed" ? <CheckCircle2 className="me-1 inline h-4 w-4" /> :`

### `client/src/pages/factory/bale-stock-entry/StockEntryDialogs.tsx`

- L120 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button onClick={onConfirm} disabled={isPending} data-testid="button-dialog-confirm-entry">`

### `client/src/pages/factory/bale-stock-entry/StockEntryTab.tsx`

- L147 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<OfflineReviewDraftControls {...reviewDraft} disabled={stockEntryMutation.isPending || confirmDialogOpen} />`

### `client/src/pages/factory/bale-stock-entry/useContinuousPressingScannerCameraState.ts`

- L118 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const frequency = kind === "confirmed" ? 880 : kind === "duplicate" || kind === "rejected" ? 240 : 530;`

### `client/src/pages/factory/bale-stock-entry/useContinuousPressingScannerState.ts`

- L13 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return last?.outcome === "confirmed"`

### `client/src/pages/factory/BaleProductImages.tsx`

- L258 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Delete",`

### `client/src/pages/factory/bales-hub/MasterBaleEditor.tsx`

- L113 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/bales-hub/RefSacRows.tsx`

- L88 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{action.mode === "price" ? "New selling price (" + action.row.currencyCode + ")" : "Reason for voiding"}`
- L90 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L113 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{action.mode === "price" ? "Save price" : "Confirm void and restore kg"}`

### `client/src/pages/factory/baleshistory/BalesHistory.tsx`

- L211 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Supervisor Authorization Required`
- L214 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Removing {selectedInStockIds.length} IN STOCK bale(s) requires supervisor credentials. This action will be`

### `client/src/pages/factory/baleshistory/BalesHistorySection.tsx`

- Phase 2 R+S: Review standard reason; retain real supervisor password and selection/stock safeguards.
- L266 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/baleshistory/components/BalesHistoryDialog1.tsx`

- L14 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Dialog open={deleteConfirm !== null} onOpenChange={() => setDeleteConfirm(null)}>`

### `client/src/pages/factory/baleshistory/components/BalesHistoryDialog2.tsx`

- L15 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Dialog open={repackConfirm !== null} onOpenChange={() => setRepackConfirm(null)}>`

### `client/src/pages/factory/baleshistory/useBalesHistoryBulkMutations.ts`

- Phase 2 R+S: Review standard reason; retain real supervisor password and selection/stock safeguards.
- L39 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L68 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L98 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/baleshistory/useBalesHistoryDataModel.ts`

- L40 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L59 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L74 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L91 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/baleshistory/useBalesHistoryRowActions.ts`

- L69 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/broker-visual-statement/FactoryBrokerPaymentsCard.tsx`

- L41 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `["date", "type", "supplier", "currency", "notes"] as const,`
- L42 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ date: "Date", type: "Type", supplier: "Supplier / Details", currency: "Currency", notes: "Notes" },`
- L43 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ date: "date", type: "text", supplier: "text", currency: "text", notes: "text" },`
- L237 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<FilteredPaymentsNote shown={headers.filteredRows.length} total={payments.length} clear={headers.clear} />`

### `client/src/pages/factory/contacts/FactoryContacts.tsx`

- L158 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L202 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`

### `client/src/pages/factory/contacts/FactoryContactsSection.tsx`

- L153 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<DropdownMenuRadioItem value="missing-notes">Without notes</DropdownMenuRadioItem>`

### `client/src/pages/factory/contacts/useFactoryContactsState.tsx`

- L113 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `value: contacts.filter((c) => Boolean(c.notes?.trim())).length,`
- L149 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (editingContact && !recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L171 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L280 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const hasNotes = Boolean(c.notes?.trim());`
- L284 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(contactFilter === "has-notes" && hasNotes) ||`
- L286 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(contactFilter === "missing-notes" && !hasNotes);`

### `client/src/pages/factory/contacts/useFactoryContactsStateModel.ts`

- L35 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ContactFilter = "all" | "has-phone" | "has-notes" | "missing-phone" | "missing-notes";`

### `client/src/pages/factory/container-create/FactoryContainerCreate.tsx`

- L77 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/container-create/FactoryContainerCreateCard.tsx`

- L155 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/dailyproductionreport/FactoryOtwTrackingTabModel.ts`

- L112 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/dailyproductionreport/useFactoryShippingContainersData.ts`

- L24 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** One server page of completed rows: the fallback when the complete list cannot be confirmed. */`

### `client/src/pages/factory/dailyproductionreport/useFactoryStatusBuilderSheetEditing.ts`

- L66 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L102 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/daybook/daybookUtils.ts`

- L105 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: typeof meta.reason === "string" ? meta.reason : "",`

### `client/src/pages/factory/daybook/EditEntryDialog.tsx`

- Phase 2 R+D: Retain changed values and date plus admin verification; generic audit note can be generated if no exception evidence required.
- L30 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<DialogDescription>Modify the entry details. A reason is required for the audit trail.</DialogDescription>`
- L87 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L99 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!model.editReason.trim() || model.editMutation.isPending}`

### `client/src/pages/factory/daybook/entry-views/containerImportAmounts.ts`

- L23 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `return rate !== null && rate > 0 && c.fxRateConfirmed === true ? native * rate : null;`
- L26 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Read-only historical evidence. Do not mix denominations or substitute 1 for a missing FX rate. */`

### `client/src/pages/factory/daybook/FactoryDaybookDialogs.tsx`

- Phase 2 R+D: Retain changed values and date plus admin verification; generic audit note can be generated if no exception evidence required.
- L86 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L102 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!model.costEditReason.trim() || !model.costEditAmount || model.costEditMutation.isPending}`
- L108 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: model.costEditReason.trim(),`
- L182 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Void Voucher"`
- L184 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={!voidEntry}`
- L216 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={deleteEntry?.txType.startsWith("PRODUCTION_TARGET_") ? "Reverse & Remove" : "Delete Entry"}`
- L218 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={!deleteEntry}`

### `client/src/pages/factory/daybook/factoryDaybookExports.ts`

- L140 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* lines (one sheet per transaction type). Incomplete voucher evidence fails`

### `client/src/pages/factory/daybook/useFactoryDaybookModel.ts`

- Phase 2 R+D: Retain changed values and date plus admin verification; generic audit note can be generated if no exception evidence required.
- L95 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!fd.editEntry || !fd.editReason.trim()) return;`
- L103 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: fd.editReason.trim(),`

### `client/src/pages/factory/daybook/voucherViewMoney.ts`

- L49 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* historical base evidence must not manufacture a current-rate conversion. */`

### `client/src/pages/factory/employee-detail/FactoryEmployeeDetail.tsx`

- L189 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/employee-detail/FactoryEmployeeWithdrawDialog.tsx`

- L88 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/employee-detail/useFactoryEmployeeDetailData.ts`

- L183 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/employee-detail/useFactoryEmployeeDetailState.ts`

- L64 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L84 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L113 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/employees/FactoryEmployeesDialogSection.tsx`

- L119 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `}: Pick<ReturnType<typeof useFactoryEmployeesState>, "recalcConfirmOpen" | "recalcMutation" | "setRecalcConfirmOpen">) {`
- L138 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button variant="outline" onClick={() => setRecalcConfirmOpen(false)} disabled={recalcMutation.isPending}>`

### `client/src/pages/factory/employees/useFactoryEmployeesState.ts`

- L140 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L156 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L171 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L247 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factory-containers/ContainerDialogs.tsx`

- L261 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `["Column", "Required", "Example", "Notes"],`

### `client/src/pages/factory/factory-containers/ContainerFormDialogEnsureDatedAutoFxRate.ts`

- L78 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmResponse.status === 403) {`
- L79 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("An Admin or Owner must confirm the dated factory auto exchange rate.");`
- L84 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`Unable to confirm the dated ${currencyCode} auto exchange rate. An Admin or Owner must record it first.\``

### `client/src/pages/factory/factory-containers/ContainerFormPricing.tsx`

- L159 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `before saving. Admin or Owner permission is required.`

### `client/src/pages/factory/factory-location-inventory/dialogs/RemoveBalesDialog.tsx`

- L101 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factory-location-inventory/dialogs/RenameLocationDialog.tsx`

- Phase 2 P: Verify correct Factory dialog; show location and consequences in Confirm; keep empty-location validation.
- L49 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L103 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Type <strong>DELETE</strong> to confirm.`
- L105 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L147 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={deleteConfirm !== "DELETE" || deleteLocationMutation.isPending}`

### `client/src/pages/factory/factory-suppliers/SupplierBrokerLinkDialog.tsx`

- L48 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (destination === "standalone") onConfirm(null);`
- L54 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `submitLabel={destination === "standalone" ? "Confirm Unlink" : "Confirm Move"}`

### `client/src/pages/factory/factory-suppliers/SupplierFormDialog.tsx`

- L162 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} />`

### `client/src/pages/factory/factory-suppliers/SupplierFxConversionDialog.tsx`

- L196 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factory-suppliers/SupplierOtherDialogs.tsx`

- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factory-suppliers/SupplierPaymentFxDialogs.tsx`

- L179 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factory-suppliers/useFactorySupplierContainerMutations.ts`

- L29 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L48 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L83 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factory-suppliers/useFactorySuppliersDataModel.ts`

- L122 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L137 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factory-suppliers/useFactorySuppliersMutations.ts`

- L119 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L126 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L133 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L151 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L165 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L177 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L185 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L193 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L200 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L210 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryadvancestab/advances/useAdvancesDataModel.ts`

- L94 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L129 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L165 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryadvancestab/advances/useAdvancesMutations.ts`

- L57 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L109 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L130 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L164 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L186 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L206 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L243 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryadvancestab/components/DeductionFormFields.tsx`

- L88 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factoryadvancestab/components/useDeductionsViewState.ts`

- L64 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L88 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryadvancestab/dialogs/BulkAdvanceDialog.tsx`

- L127 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factoryadvancestab/dialogs/PostAccountingPreviewDialog.tsx`

- L198 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`Confirm — Post ${fmt(unvouchered?.reduce((sum, advance) => sum + parseFloat(advance.amount || "0"), 0) ?? 0)} (${unvouchered?.length ?? 0} entries)\``

### `client/src/pages/factory/factoryadvancestab/dialogs/ReconcileBalancesDialog.tsx`

- L138 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`Confirm — Update ${reconcilePreview?.changes.filter((c) => c.changed).length ?? "…"} Record(s)\``

### `client/src/pages/factory/factoryadvancestab/useWorkerAdvanceRepayment.ts`

- L23 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/FactoryAlerts.tsx`

- L59 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryattendance/components/AttendanceAdminApprovalDialog.tsx`

- L12 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `adminPassword: z.string().min(1, FORM_MESSAGES.required),`

### `client/src/pages/factory/factoryattendance/components/usePerWorkerViewState.ts`

- L98 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryattendance/utilsBuildRangeSheet.tsx`

- L173 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const notes = type === "results" ? (notesMap[w.id] ?? "") : "";`

### `client/src/pages/factory/factorycontainerloadingscan/LoadingSetupCard.tsx`

- L131 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L147 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={model.saveNoteMutation.isPending}`
- L156 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/factorycontainerloadingscan/useFactoryContainerLoadingScanMutations.ts`

- L111 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorycontainerloadingscan/useFactoryContainerLoadingScanStartActions.ts`

- L96 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `containerNotes: loadingNote.trim() || undefined,`
- L120 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `containerNotes: loadingNote.trim() || undefined,`

### `client/src/pages/factory/factorycontainerloadingscan/useLoadingOrderMutations.ts`

- L44 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorycustomers/FactoryCustomers.tsx`

- L257 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={deleteMutation.isPending ? "Deleting..." : "Delete"}`

### `client/src/pages/factory/factorycustomerstatement/FactoryCustomerStatementTab.tsx`

- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L109 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={props.saveNoteMutation.isPending}`

### `client/src/pages/factory/factorycustomerstatement/FactoryCustomerStatementTransactionsTable.tsx`

- L14 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type StatementNoteProps = Pick<`
- L29 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L33 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof entry.id === "number" && setRowNotes((prev) => ({ ...prev, [entry.id]: e.target.value }))`
- L36 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `placeholder={typeof entry.id === "string" ? "—" : "Add note…"}`
- L37 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!recordChanges.allowed || savingRowNote === entry.id || typeof entry.id === "string"}`

### `client/src/pages/factory/factorycustomerstatement/useFactoryCustomerStatementData.ts`

- L142 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Discard",`
- L164 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (statement?.customer && draftNote === null) {`
- L182 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L196 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L219 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorycustomerstatement/useFactoryCustomerStatementState.ts`

- L176 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const original = statement?.balanceHistory.find((e) => e.id === entryId)?.rowNote ?? "";`
- L177 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (note === original) return;`

### `client/src/pages/factory/factorydispatchbatchdetail/FactoryDispatchBatchDetailStateAndAddRideDialog.tsx`

- L261 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/factorydispatchbatchdetail/FactoryDispatchReopenRideDialog.tsx`

- Phase 2 R: Confirm with auto reopen note; keep admin authorization.
- L12 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reopenSchema = z.object({ reason: z.string().refine((value) => value.trim() !== "", FORM_MESSAGES.required) });`
- L32 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description="Admin action. Provide a reason to reopen this dispatched ride."`

### `client/src/pages/factory/factoryfinancialsnapshot/useFactoryFinancialSnapshotData.ts`

- L86 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L102 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryimport/components/OpeningStockImport.tsx`

- L215 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: String(row.notes || row.Notes || "").trim(),`

### `client/src/pages/factory/factoryinsurance/components/InsuranceClearDialog.tsx`

- Phase 2 P+S: Retain bulk destructive safeguard and role restriction.
- L30 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L61 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `submitDisabled={confirmation !== CONFIRMATION}`
- L83 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Type <span className="font-mono font-semibold">{CONFIRMATION}</span> to continue`

### `client/src/pages/factory/factoryinsurance/components/InsuranceImportDialog.tsx`

- L66 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryinsurance/components/MemberFormDialog.tsx`

- L70 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryinsurance/useInsuranceExtraCharges.ts`

- L156 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryinvoicedetail/useFactoryInvoiceDetailState.ts`

- L28 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryinvoiceloadingscan/components/SessionDialogs.tsx`

- L60 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<AlertDialogAction onClick={onConfirm} disabled={isPending} data-testid="button-confirm-complete">`

### `client/src/pages/factory/factoryinvoiceloadingscan/FactoryInvoiceLoadingStartSessionCard.tsx`

- L158 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/factoryinvoices/InvoiceOrderRowParts.tsx`

- L6 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type EditableShippingField = "containerNumber" | "bookingInfo" | "agentName" | "destination" | "containerNotes";`

### `client/src/pages/factory/factoryinvoices/InvoiceOrderRowTableCell.tsx`

- L62 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Pick<ReturnType<typeof useInvoiceOrderRowState>, "recordChangeReason" | "recordChanges">) {`

### `client/src/pages/factory/factory-location-inventory/useFactoryLocationInventoryProformaMutations.ts`

- L76 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L111 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L135 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorynetposition/components/FactoryFxAgentConversionHistory.tsx`

- Phase 2 R: Confirm conversion and value; preserve currency balances and posting checks.
- L64 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L65 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `placeholder="Reason for reversal (required)"`
- L75 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={write.isPending || !reversalReason.trim()}`
- L86 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Reverse",`
- L94 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reversalReason.trim(),`

### `client/src/pages/factory/factorynetposition/components/FactoryFxAgentWalletCardView.tsx`

- Phase 2 E: Retain basis/rebaseline evidence and source attestation; do not synthesize justification.
- L159 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L160 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `placeholder="Reason for resetting the unused USD baseline (required)"`
- L169 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={write.isPending || !rebaselineReason.trim() || Number(active.ledgerBookUsd) <= 0}`
- L177 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Reset wallet",`
- L187 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: rebaselineReason.trim(),`
- L232 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factorynetposition/components/FactoryFxAgentWalletForms.tsx`

- L166 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Pay and post",`

### `client/src/pages/factory/factorynetposition/components/useFactoryFxAgentWalletCardState.tsx`

- L129 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L234 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Activate",`

### `client/src/pages/factory/factorypayroll/ProductionBonusDecisionPanel.tsx`

- L98 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorypayrolltab/components/PayrollRunDialogs.tsx`

- L129 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factorypayrolltab/useFactoryPayroll.tsx`

- L19 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`
- L39 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`

### `client/src/pages/factory/factorypayrolltab/useFactoryPayrollDataModel.ts`

- L168 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorypayrolltab/useFactoryPayrollMutations.ts`

- L13 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`
- L41 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`
- L71 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`
- L116 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`
- L145 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`

### `client/src/pages/factory/factorypendinginvoiceverify/FactoryPendingInvoiceContainerForm.tsx`

- L89 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/factorypos/FactoryPosProductBrowser.tsx`

- L22 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<label htmlFor="factory-pos-desktop-notes" className="mb-2 flex items-center gap-2 text-sm font-semibold">`
- L26 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/factorypos/FactoryPosToolbar.tsx`

- L161 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/factorysheetsandsacks/components/ItemFormDialog.tsx`

- L81 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorysheetsandsacks/components/StockMovementDialog.tsx`

- L77 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factorysheetsandsacks/useFactorySheetsAndSacksState.tsx`

- L103 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// new items are not a verified Create Only signature. The server refuses them too.`

### `client/src/pages/factory/factoryshippingcontainers/components/ScheduledContainersTable.tsx`

- L129 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factoryshippingcontainers/components/ScheduledContainersTableTableRow.tsx`

- L54 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factoryshippingcontainers/components/ShippingAvailabilityTableContent.tsx`

- L86 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L208 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factoryshippingcontainers/components/useScheduledContainersTableState.ts`

- L56 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: row.note.trim() || null,`
- L144 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: newRow.note.trim() || null,`

### `client/src/pages/factory/factoryshippingcontainers/components/useShippingAvailabilityTableState.ts`

- L30 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: row.note.trim() || null,`

### `client/src/pages/factory/factory-worker-detail/FactoryWorkerRepaymentFields.tsx`

- L90 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factory-worker-detail/useFactoryWorkerDetailMutations.ts`

- L71 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L107 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L133 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L153 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L199 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L225 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L249 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factory-worker-detail/WorkerAdvanceInputFields.tsx`

- L44 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/factoryworkers/FactoryWorkerFormFields.tsx`

- L260 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/factoryworkers/useFactoryWorkersCategoryMutations.ts`

- L25 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L41 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryworkers/useFactoryWorkersImportAndReactivate.ts`

- L17 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/factoryworkers/useFactoryWorkersModel.tsx`

- L108 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Missing due-today evidence stays blank; never invent a zero payable.`

### `client/src/pages/factory/factoryworkers/useFactoryWorkersRosterModel.ts`

- L60 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/invoice-detail-bilingual/FactoryInvoiceChargeRow.tsx`

- L133 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Delete charge",`

### `client/src/pages/factory/invoice-detail-bilingual/FinalizedContainerReferenceDialog.tsx`

- Phase 2 E+C: Keep real reference and physical verification; combine affirmative checkbox only if confirmation wording captures the fact.
- L21 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(5, "Give a reason of at least 5 characters."),`
- L22 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmed: z.boolean().refine(Boolean, "Confirm the physical REF first."),`

### `client/src/pages/factory/label-banners-settings/LabelBannerColorCard.tsx`

- L39 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Delete",`
- L227 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Remove image",`

### `client/src/pages/factory/loading-dispatch-compare/FactoryDispatchCombinedInvoicePanel.tsx`

- Phase 2 R+C: Confirm displayed trip charges and no duplicate receivable in one deliberate click; keep signed fingerprint and duplicate-posting protections.
- L70 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length<10 || reason.trim().length>1000) {`
- L71 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Review and confirm the exact final invoice first");`
- L74 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `expectedFingerprint:signedFingerprint,reason:reason.trim(),confirm:true,`
- L179 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{Boolean(value.blockingReasons?.length)&&(`
- L214 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea id="combined-factory-invoice-reason" rows={3}`
- L231 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length<10||reason.trim().length>1000}`

### `client/src/pages/factory/loading-dispatch-compare/FactoryDispatchOrderFinancialReview.tsx`

- Phase 7 DONE: Verified existing version 3.24.12/3.24.13 behavior; retain as baseline.
- L95 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `expectedFingerprint:value.fingerprint,reason:"Order-wide reconciliation confirmed by supervisor.",confirm:true,`
- L177 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ERP PO: {t.erpPoFileStatus==="GENERATED_NOT_CONFIRMED_IMPORTED"`
- L183 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{value.blockingReasons.length>0 && (`

### `client/src/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchCompare.tsx`

- Phase 7 DONE: Verified existing version 3.24.12/3.24.13 behavior; retain as baseline.
- L93 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<DialogTitle>Confirm missing-bale removal</DialogTitle>`
- L108 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `data-testid="button-confirm-remove-missing-bales"`

### `client/src/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchCompareContent.tsx`

- L288 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Scans are verification-only. Only a separately confirmed missing-bale removal changes Pending Loading.`

### `client/src/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchCompareParts.tsx`

- L103 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ASSIGNED_TO_ANOTHER_TRIP: "Verified here, allocated to a different trip",`
- L105 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `NOT_IN_TRIP_PLAN: "Verified here, but not assigned to this trip\u0027s article or bale plan",`
- L106 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `NOT_IN_EXACT_TRIP_PLAN: "Verified here, but not assigned in this trip's exact-bale plan",`
- L107 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `PLANNED_HERE_SCANNED_ELSEWHERE: "Assigned to this trip, verified on a different one",`

### `client/src/pages/factory/loading-dispatch/DispatchDashboardTripRows.tsx`

- L39 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/loading-dispatch/FactoryDispatchOrderDashboardTypes.ts`

- L152 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("The dispatch reporting API did not return JSON. Confirm the correct backend is deployed.");`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchFinance.tsx`

- L179 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Remove",`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchFinanceDispatchTripChargeForm.tsx`

- L114 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchLifecycle.tsx`

- Phase 2 R: Confirm reopen; keep supervisor and posted-trip restrictions.
- L134 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L142 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<p className="text-xs text-muted-foreground">Supervisor reason required (10–1,000 characters).</p>`
- L151 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reopenReason.trim().length < 10 ||`
- L152 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reopenReason.trim().length > 1000`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchLifecycleDialog.tsx`

- Phase 2 E: Retain actual discrepancy explanation and supervisor decision; no fabricated physical verification.
- L118 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L127 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Required: 10–1,000 characters. The reason and approval will be saved in permanent history.`
- L161 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox`
- L164 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `onCheckedChange={(v) => setCloseConfirmed(v === true)}`
- L179 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!canConfirmEnd || endMutation.isPending || preview.isFetching}`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchPageHeaderSection.tsx`

- Phase 2 R: Confirm deletion with standard audit reason; preserve allowed status and scan checks.
- L139 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L143 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `placeholder="Required reason for deleting this dispatch"`
- L153 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={deleteMutation.isPending || deleteReason.trim().length < 3}`
- L154 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `onClick={() => deleteMutation.mutate(deleteReason.trim())}`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchPostingPanel.tsx`

- Phase 2 R+C: One Confirm after exact financial preview; automatic reversal audit reason; keep posting and reversal permission, idempotency and fingerprint.
- L224 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L230 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `placeholder="Explain why this posted trip must be corrected…"`
- L238 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />`
- L247 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{mode === "post" ? "Confirm Financial Finalization" : "Confirm Reversal"}`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchScanner.tsx`

- Phase 2 R: Confirm selected references; automatic audit note; retain permission, pending scans and history.
- L226 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L230 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `placeholder="Required reason for deleting these scans"`
- L240 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={bulkBusy || bulkReason.trim().length < 3 || pendingCount > 0}`
- L265 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L269 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `placeholder="Required reason for correction"`
- L279 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={correcting || correctionReason.trim().length < 3}`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchScannerCardSectionContent.tsx`

- L165 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `title="Remove verification (audit reason required)"`

### `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor.tsx`

- L200 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchFinanceState.ts`

- L173 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: payload.notes.trim() || null,`

### `client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchLifecycleState.ts`

- Phase 2 R: Confirm reopen; keep supervisor and posted-trip restrictions.
- Phase 2 E: Retain actual discrepancy explanation and supervisor decision; no fabricated physical verification.
- L90 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `missingBales: Array<{ baleReference: string; articleCode: string; reason: string }>;`
- L204 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `...(preview.data.needsApproval ? { discrepancyReason: discrepancyReason.trim() } : {}),`
- L229 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const response = await apiRequest("POST", base + "/reopen", { reason: reopenReason.trim() });`
- L252 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(!hasApproval || (supervisory && discrepancyReason.trim().length >= 10 && discrepancyReason.trim().length <= 1000))`

### `client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchPosting.ts`

- Phase 2 R+C: One Confirm after exact financial preview; automatic reversal audit reason; keep posting and reversal permission, idempotency and fingerprint.
- L52 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `events: Array<{ eventType: string; actorUsername: string; createdAt: string; reason?: string | null }>;`
- L111 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!mode || !confirmed) throw new Error("Explicit confirmation required");`
- L123 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!canReverse || reason.trim().length < 10) throw new Error("An approved reversal reason is required");`
- L124 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const response = await apiRequest("POST", base + "/financial-reverse", { confirm: true, reason: reason.trim() });`
- L149 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(mode === "post" ? !canPost : !canReverse || reason.trim().length < 10 || reason.trim().length > 1000);`

### `client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchScannerState.ts`

- Phase 2 R: Confirm selected references; automatic audit note; retain permission, pending scans and history.
- L106 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = bulkReason.trim();`
- L107 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 3 || reason.length > 500) return;`
- L212 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = correctionReason.trim();`
- L213 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 3 || reason.length > 500) return;`

### `client/src/pages/factory/merge-bale-products/MergeBaleProducts.tsx`

- L61 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `) : step === "confirm" ? (`
- L259 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button disabled={!canProceed} onClick={() => setStep("confirm")} data-testid="button-merge-next">`

### `client/src/pages/factory/merge-bale-products/useMergeBaleProductsState.ts`

- L23 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Step = "select" | "confirm" | "done";`

### `client/src/pages/factory/opening-balance-edit/FactoryOpeningBalanceEdit.tsx`

- L204 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/others/FactoryFinalizedSaleReturns.tsx`

- Phase 2 R+C: Confirm selected return and preview; keep eligibility, valuation, credit and stock transactions.
- L70 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox`
- L72 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!!detail.blockedReason || available.length === 0}`
- L91 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox`
- L93 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!!detail.blockedReason || !["SOLD", "IN_STOCK"].includes(bale.status)}`
- L113 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L121 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox checked={model.confirmed} onCheckedChange={(v) => model.setConfirmed(v === true)} />`
- L129 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `model.reason.trim().length < 5 ||`

### `client/src/pages/factory/others/FinalizedSaleReturnImport.tsx`

- Phase 2 R+C: Confirm exact reviewed selection; keep customer, preview, quantity and return validation.
- L171 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L181 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox`
- L184 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `onCheckedChange={(checked) => setConfirmed(checked === true)}`

### `client/src/pages/factory/others/useFinalizedSaleReturnImportState.ts`

- Phase 2 R+C: Confirm exact reviewed selection; keep customer, preview, quantity and return validation.
- L89 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length >= 5 &&`
- L90 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length <= 500 &&`
- L188 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`

### `client/src/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab.tsx`

- L184 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L215 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{deleteConfirm?.firstName} {deleteConfirm?.lastName} along with all repayments. This cannot be undone.`

### `client/src/pages/factory/payroll-hub/FactoryEmployeeAttendanceTabCard.tsx`

- L118 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L162 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/payroll-hub/FactoryEmployeeBonusesTab.tsx`

- L124 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/payroll-hub/FactoryEmployeeBonusesTabSection.tsx`

- L118 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `onCheckedChange={(value) => props.setVisibleColumns((c) => ({ ...c, notes: value === true }))}`

### `client/src/pages/factory/payroll-hub/FactoryEmployeePayrollTabDialog.tsx`

- L130 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab.tsx`

- L217 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTabDialog.tsx`

- L117 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/payroll-hub/FactoryInsuranceDialogSection.tsx`

- L181 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/payroll-hub/useFactoryEmployeeAdvancesTabState.ts`

- L125 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L160 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/payroll-hub/useFactoryEmployeeAttendanceTabState.tsx`

- L152 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/payroll-hub/useFactoryEmployeeBonusesTabState.ts`

- L191 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/payroll-hub/useFactoryEmployeePayrollTabState.ts`

- L132 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/payroll-hub/useFactoryEmployeeWithdrawalsTabState.ts`

- L91 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L112 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/payroll-hub/useFactoryInsuranceState.tsx`

- L90 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L104 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L119 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/payroll-hub/usePerEmployeeViewState.ts`

- L86 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/pending-invoices/FactoryPendingInvoices.tsx`

- L218 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`

### `client/src/pages/factory/pendingloadings/PriorityScanLoadingControl.tsx`

- L212 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: tr("removePriority"),`

### `client/src/pages/factory/pendingloadings/useFactoryPendingLoadingCardRenderer.tsx`

- L142 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{recordChanges.allowed && editingNoteId === load.id ? (`
- L144 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L159 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={saveNoteMutation.isPending}`
- L264 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const editing = recordChanges.allowed && editingNoteId === load.id;`

### `client/src/pages/factory/pendingloadings/usePriorityScanLoadingControlState.ts`

- L95 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L128 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L146 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/pressing-scanner/pressingConfirmClient.ts`

- L30 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return code === "PRESSING_ALREADY_CONFIRMED";`
- L39 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof item.confirmedAt === "string" &&`

### `client/src/pages/factory/pressing-scanner/pressingOfflineQueue.ts`

- L6 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type PressingQueueState = "pending" | "syncing" | "confirmed" | "rejected";`
- L193 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.state === "confirmed" || row.state === "rejected") {`

### `client/src/pages/factory/pressing-scanner/pressingReportClient.ts`

- L145 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Even older confirmations recorded as UTC must display in Beirut.`
- L186 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return (detailed ? row.voidedAt !== null : row.voided) ? "Voided" : "Confirmed";`

### `client/src/pages/factory/pressing-scanner/readPressingColumnHistory.ts`

- L56 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (rows.length !== first.total) throw new Error("Complete pressing history could not be confirmed.");`

### `client/src/pages/factory/pressing-scanner/usePressingOfflineSync.ts`

- L9 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { isPressingDuplicate, sendQueuedPressingScan, type PressingTransportResult } from "./pressingConfirmClient";`
- L29 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmed: items.filter((x) => x.state === "confirmed").length,`
- L80 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (changed.state === "confirmed" || changed.state === "rejected") return changed;`
- L86 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(outcome.kind === "confirmed" || (outcome.kind === "rejected" && isPressingDuplicate(outcome.code)))`
- L92 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (outcome.kind === "confirmed") {`

### `client/src/pages/factory/pressing-scanner/usePressingOfflineSyncOutcomeFromRow.ts`

- L26 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.state === "confirmed" && row.receipt) {`
- L42 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `kind: row.errorCode === "PRESSING_ALREADY_CONFIRMED" ? "duplicate" : "rejected",`

### `client/src/pages/factory/price-list/useFactoryPriceListData.ts`

- L93 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/production-intel-hub/FactoryMixOptimizer.tsx`

- L44 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/production-raw-stock/DeductStockDialog.tsx`

- L97 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/production-raw-stock/getRawStockErrorMessage.ts`

- L36 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `replayConfirmText,`
- L37 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText,`
- L100 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Stage 1 (Prepare) — dry-run call that issues a signed confirmation token.`
- L135 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText("");`
- L176 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `replayConfirmText,`
- L197 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText,`

### `client/src/pages/factory/production-raw-stock/MixIntegrityAuditResults.tsx`

- L214 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(b) => !b.deleted && (b.classification === "ARITHMETIC_ERROR" || b.classification === "EVIDENCE_REVIEW")`
- L221 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `!b.deleted && (b.classification === "ARITHMETIC_ERROR" || b.classification === "EVIDENCE_REVIEW")`

### `client/src/pages/factory/production-raw-stock/plannerMixBatchSources.ts`

- L15 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| { ok: false; reason: "shortage"; category: string; missingKg: number };`
- L90 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (remaining > 0) return { ok: false, reason: "shortage", category: row.name, missingKg: remaining / 1000 };`

### `client/src/pages/factory/production-raw-stock/PlannerMixCostPreview.tsx`

- L40 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{draft.reason === "allocation"`

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockOperationsPanelSection.tsx`

- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{fxUnresolvedRows.length} container(s) have an unresolved/unconfirmed exchange rate and were skipped.`

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPanel.tsx`

- Phase 2 P+S: Retain explicit high-risk replay authorization and prepared token; review UI wording in Phase 7.
- L41 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `m.setReplayConfirmText("");`
- L90 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Type <span className="font-mono font-bold text-destructive">{HISTORICAL_REPLAY_CONFIRM_PHRASE}</span> to`
- L93 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L95 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `value={m.replayConfirmText}`
- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `onChange={(e) => m.setReplayConfirmText(e.target.value)}`
- L111 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `m.setReplayConfirmText("");`
- L120 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `!isHistoricalReplayConfirmed(m.replayConfirmText) ||`
- L140 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `m.setReplayConfirmText("");`

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPanelModel.ts`

- L11 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `replayConfirmText,`
- L12 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText,`
- L38 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `replayConfirmText,`
- L39 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText,`

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPrepareControls.tsx`

- L45 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `s.reasons.length === 1 &&`
- L46 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH" &&`
- L72 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `s.reasons.length === 1 &&`
- L73 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"`

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayTab.tsx`

- L133 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"`
- L167 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH";`
- L239 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(s) => !s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"`
- L250 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(s) => !s.safeToRepair && s.reasons.length === 1 && s.reasons[0] === "TIMELINE_QUANTITY_MISMATCH"`

### `client/src/pages/factory/production-raw-stock/rawstockrecalculate/replayConfirmation.ts`

- L4 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return value === HISTORICAL_REPLAY_CONFIRM_PHRASE;`

### `client/src/pages/factory/production-raw-stock/StockAdjustmentDialog.tsx`

- L170 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/production-raw-stock/useFixedProductionPlannerData.ts`

- L157 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L182 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/production-raw-stock/useFixedProductionPlannerDialogState.ts`

- L111 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/production-raw-stock/useOffloadFormState.ts`

- L267 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `const storedCommFxConfirmed = container.commissionFxRateConfirmed === true;`

### `client/src/pages/factory/production-raw-stock/useRawStockRecalculate.ts`

- L42 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `replayConfirmText,`
- L63 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText,`
- L164 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `replayConfirmText,`
- L165 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText,`

### `client/src/pages/factory/production-raw-stock/useRawStockRecalculateApply.ts`

- L227 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \` (${skipped.length} skipped: ${[...new Set(skipped.map((r) => r.skippedReason).filter(Boolean))].join("; ")})\``

### `client/src/pages/factory/production-raw-stock/useRawStockRecalculateState.ts`

- L28 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const [replayConfirmText, setReplayConfirmText] = useState("");`
- L86 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `replayConfirmText,`
- L87 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReplayConfirmText,`

### `client/src/pages/factory/production-raw-stock/useSupplierCategoriesData.ts`

- L57 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L77 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/productiontargets/ProductionBonusCategoryRateEditor.tsx`

- L71 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/productiontargets/productionBonusHistoryExcel.ts`

- L20 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// caller-supplied summary. Inconsistent/missing payment evidence is an error.`

### `client/src/pages/factory/productiontargets/ProductionBonusManualPaymentPanel.tsx`

- Phase 2 R+D: Keep reversal date and original payment; generate reason.
- L95 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button disabled={!canReview || hasExisting || post.isPending} onClick={() => setConfirmOpen(true)}>`
- L204 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L217 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!reverseReason.trim() ||`

### `client/src/pages/factory/productiontargets/ProductionBonusReverseDialog.tsx`

- Phase 2 R: Confirm reversal; retain exact posting and permissions.
- L14 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reverseSchema = z.object({ reason: requiredText() });`

### `client/src/pages/factory/productiontargets/ProductionBonusWeeklyMethodPanel.tsx`

- L84 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L269 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/productiontargets/ProductionBonusWeeklyPreviewPanel.tsx`

- L59 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/productiontargets/ProductionBonusWeeklyPreviewTable.tsx`

- L192 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{worker.reasons.length > 0 && (`
- L227 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Confirm weekly bonus {decision?.status === "approved" ? "approval" : "rejection"}`
- L237 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsForm.tsx`

- L187 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button type="button" disabled={!canPay || payment.isPending} onClick={() => setConfirmOpen(true)}>`

### `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsPanel.tsx`

- Phase 2 R+D: Keep reversal date and journal validation; generate reason.
- L206 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Reason (required)`
- L207 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L221 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={reversal.isPending || !reason.trim() || !reversalDate}`

### `client/src/pages/factory/productiontargets/useProductionBonusCheckoutPanelState.ts`

- L150 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L187 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L203 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/productiontargets/useProductionBonusManualPaymentPanelState.ts`

- Phase 2 R+D: Keep reversal date and original payment; generate reason.
- L100 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L130 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L134 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reverseReason.trim(),`

### `client/src/pages/factory/productiontargets/useProductionTargetWeeklyBonusPaymentsPanelState.tsx`

- Phase 2 R+D: Keep reversal date and journal validation; generate reason.
- L113 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L143 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L147 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`

### `client/src/pages/factory/ref-stock-transfer/FactoryRefStockTransfer.tsx`

- L80 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!preview || invalidCount || busy || !(await confirmAction({ title: requests.confirmTitle(preview) }))) return;`

### `client/src/pages/factory/ref-stock-transfer/RefTransferLocationFields.tsx`

- L55 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input maxLength={500} value={notes} onChange={(e) => onNotes(e.target.value)} />`

### `client/src/pages/factory/ref-stock-transfer/RefTransferPreviewTable.tsx`

- L38 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button disabled={busy || invalidCount > 0 || !preview.rows.length} onClick={onConfirm}>`

### `client/src/pages/factory/ref-stock-transfer/refTransferRequests.ts`

- L26 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const common = { expectedCompanyId: form.companyId, references: form.references, notes: form.notes.trim() };`
- L46 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const path = preview.kind === "lost" ? "/lost/confirm" : "/confirm";`

### `client/src/pages/factory/scanner/scannerFeedback.ts`

- L2 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type FactoryScanUiState = "confirmed" | "duplicate" | "rejected" | "queued" | "syncing" | "pending";`
- L13 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Only server receipts count as confirmed; retries must not produce new counts. */`
- L15 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return state === "confirmed";`

### `client/src/pages/factory/supplier-returns/FactorySupplierReturns.tsx`

- L138 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L139 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`
- L147 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button disabled={!ready || !confirm || busy || !!receipt} onClick={() => void post()}>`

### `client/src/pages/factory/supplier-returns/FactorySupplierReturnsEntryForm.tsx`

- L167 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/transporters/FactoryTransporters.tsx`

- L94 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/transporters/FactoryTransportersTransporterStatement.tsx`

- L46 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/waste/FactoryWaste.tsx`

- L72 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (formReason.trim()) payload.reason = formReason.trim();`
- L175 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/waste/useFactoryWasteState.ts`

- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/wastedispatch/components/WasteDispatchDialogs.tsx`

- L79 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button variant="outline" onClick={() => props.setConfirming(false)} disabled={props.submitPending}>`

### `client/src/pages/factory/wastedispatch/OptimizedDialogs.tsx`

- L120 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (dispatchId !== null) onConfirm(dispatchId);`

### `client/src/pages/factory/wastedispatch/optimizedTypes.ts`

- L56 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type PrintDispatch = Pick<HistoryItem, "dispatchNumber" | "dispatchDate" | "notes">;`

### `client/src/pages/factory/wastedispatch/useWasteDispatchSelection.ts`

- L192 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim() || undefined,`

### `client/src/pages/factory/wastedispatch/useWasteDispatchState.ts`

- L134 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim() || undefined,`

### `client/src/pages/factory/wastedispatch/WasteDispatch.tsx`

- L96 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/WasteDispatchOptimized.tsx`

- L83 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/factory/wipersreentry/printUtils.ts`

- L28 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* after a toast explained why printing must not go ahead.`

### `client/src/pages/factory/wipersreentry/WipersReEntryCleanupCard.tsx`

- L60 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `credentials are required.`
- L136 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `authorization required`

### `client/src/pages/factory/workers-hub/FactoryAttendanceCardSectionContent.tsx`

- L99 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L158 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/factory/workers-hub/FactoryWorkerBonusesTab.tsx`

- L182 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{deleteConfirm?.status === "paid"`

### `client/src/pages/factory/workers-hub/useFactoryWorkerAttendanceReportData.ts`

- L103 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/factory/workers-hub/useFactoryWorkerBonusesTabState.tsx`

- L148 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L173 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L275 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
