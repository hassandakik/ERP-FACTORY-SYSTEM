# Full source sweep — other-pages

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 2012 source files, 310 marker-bearing files, 752 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `client/src/pages/account-groups/AccountGroups.tsx`

- L222 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `open={dissolveConfirmId !== null}`
- L229 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Dissolve Group"`
- L233 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (dissolveConfirmId === null) return;`

### `client/src/pages/accounting-open-items/AccountingOpenItemsMatchingPanel.tsx`

- Phase 4 R: Confirm exact allocation; preserve posting and matching integrity.
- L134 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!voidReason.trim() || unmatch.isPending}`
- L168 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input value={reason} onChange={(e) => setReason(e.target.value)} />`
- L181 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/accountingcreate/AccountingCreate.tsx`

- L18 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { isCreateOnlyVerifiedSignature } from "@shared/createOnlyRolePolicy";`
- L22 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return isCreateOnlyVerifiedSignature("POST", entityConfig[entity].endpoint);`

### `client/src/pages/accounts/DisplayAccountGroups.tsx`

- L291 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Remove group"`

### `client/src/pages/accounts/FxAgentEurStatement.tsx`

- L24 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `["date", "particulars", "type", "notes"] as const,`
- L25 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ date: "Date", particulars: "Particulars", type: "Type", notes: "Notes" },`
- L26 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ date: "date", particulars: "text", type: "text", notes: "text" },`

### `client/src/pages/accounts/FxAgentEurStatementTableHeader.tsx`

- L22 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `renderHeader: (field: "date" | "particulars" | "type" | "notes", surface: "desktop" | "mobile") => React.ReactNode;`

### `client/src/pages/accounts/fxEurStatementUrl.tsx`

- Phase 4 R: Confirm specific exchange and preserve posting checks.
- L117 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L144 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L215 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L227 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={reverseMutation.isPending || !reverseReason.trim() || reverseId == null}`
- L229 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reverseId != null) reverseMutation.mutate({ conversionId: reverseId, reason: reverseReason.trim() });`

### `client/src/pages/accounts/useDisplayAccountGroupsState.ts`

- L114 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!canEditLayout) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/accounts/ZambiaCashCurrencyTransfer.tsx`

- L139 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: note.trim() || null,`
- L243 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/accountslegacy/useAccountsLegacyDialogsModel.ts`

- L83 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L115 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L131 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L154 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/accountslegacy/useAccountsLegacyDialogsState.ts`

- L130 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/accountslegacy/useAccountsLegacyStatementSharing.ts`

- L104 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");`
- L133 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");`
- L144 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("WhatsApp did not confirm queue acceptance");`

### `client/src/pages/agents/AgentListPanel.tsx`

- L140 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Remove"`

### `client/src/pages/agents/agentStatementExcel.ts`

- L36 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `["Ledger", "Type", "Debit", "Credit", "Running Balance", "Date", "Notes", ...(fxNote ? ["FX Rate"] : [])],`
- L44 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = v.voucherDescription?.trim() || v.narration?.trim() || "";`

### `client/src/pages/agents/AgentStatementVoucherRow.tsx`

- L27 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = v.narration?.trim() || v.voucherDescription?.trim() || "";`

### `client/src/pages/agents/GlobalLedgerGroupDialog.tsx`

- L122 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Remove group"`

### `client/src/pages/agents/GlobalLedgerListParts.tsx`

- L169 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Remove"`
- L230 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Share accounts"`

### `client/src/pages/agents/useGlobalLedger.ts`

- L126 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!result?.success) throw new Error("The shared selection was not confirmed by the server.");`

### `client/src/pages/analyticslegacy/components/AnalyticsNetPositionReconciliationNotes.tsx`

- L4 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type NotesProps = {`

### `client/src/pages/analyticslegacy/components/ExpenseSectionsPanel.tsx`

- L133 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `" Some mixing documents are missing; posted accounting evidence is used instead."}`

### `client/src/pages/analyticslegacy/components/PosCustomerSalesDialog.tsx`

- L200 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{expandedPosSale?.id === sale.id && expandedPosSale.notes && (`

### `client/src/pages/analyticslegacy/locationSalesDisplay.ts`

- L18 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// The independently read rollup and its evidence must reconcile to the cent.`

### `client/src/pages/analyticslegacy/useAnalyticsLegacyWithExpenseParents.ts`

- L17 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return name === "credit note - customer return" || name === "stock adjustment (production/consumption)";`

### `client/src/pages/baleproducts/useBaleProductsMutations.ts`

- L44 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L135 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L172 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L194 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L212 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/baleproducts/useBaleProductsState.ts`

- L197 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L215 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/barcodelookup/BarcodeAdminDialogs.tsx`

- Phase 2 R+E: Keep reconstruction evidence, existing-stock confirmation and identity; simplify generic reason only after review.
- L142 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L143 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`
- L157 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L177 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!model.restoreReason.trim() ||`
- L183 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (baleId && model.restoreReason.trim() && reconstructionReady) {`
- L186 P2 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: model.restoreReason.trim(),`

### `client/src/pages/barcodelookup/BarcodeBaleStockActions.tsx`

- L57 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim(),`
- L99 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input maxLength={500} value={notes} disabled={busy} onChange={event => {`
- L100 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setNotes(event.target.value); requestId.current = null; setError("");`

### `client/src/pages/barcodelookup/useBarcodeLookupBaleCorrections.ts`

- L41 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L68 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `mutationFn: async ({ baleId, reason, recoverRecordOnly, legacyReconstruction }: { baleId: number; reason: string; recoverRecordOnly?: boolean; legacyReconstruction?: LegacyMissingBaleReconstruction }) => {`
- L69 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/barcodelookup/useBarcodeLookupModel.tsx`

- L112 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L153 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/barcodelookup/useBarcodeLookupScanActions.ts`

- L78 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L128 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/batch-detail/BatchDetailEditDialog.tsx`

- L36 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description="Update the name or notes for this batch. Sources and weights cannot be changed after creation."`

### `client/src/pages/bulk-stock-correction/BulkStockCorrection.tsx`

- Phase 3 R+C: Confirm exact correction preview, preserve selected company, duplicates and stock cost validation.
- L118 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length >= 3 &&`
- L128 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L261 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Correction reason (required)`
- L263 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L274 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L275 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`

### `client/src/pages/cash-bank-reconciliation/CashBankReconciliation.tsx`

- Phase 4 R: Confirm selected match; preserve original entries, period and balances.
- L114 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `currencies. Reconciliation cannot be certified from mixed or missing currency evidence.`
- L172 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!voidReason.trim() || unmatchMutation.isPending}`
- L204 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Label>Reason for cancelling a match (required)</Label>`
- L205 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L279 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input value={reason} onChange={(e) => setReason(e.target.value)} />`

### `client/src/pages/cash-bank-reconciliation/useCashBankReconciliationState.tsx`

- L246 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/company-data-reset/CompanyDataReset.tsx`

- L199 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Yes, Reset Data"`
- L224 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Yes, Restore Vouchers"`
- L226 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description="This will restore all previously deleted vouchers for this company. Note: Opening balances that were cleared cannot be restored automatically."`

### `client/src/pages/container-detail-page/SpContainerDetailViewDialogSection.tsx`

- L175 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input {...field} data-testid="input-edit-notes" />`

### `client/src/pages/container-detail-page/useSpContainerDetailViewState.ts`

- L35 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L75 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/containerdetail/components/ContainerDetailErpView.tsx`

- L22 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// but TS can't infer that across the two branches — this re-confirms it for display only.`

### `client/src/pages/containerdetail/useContainerDetailDataModel.ts`

- L92 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/containerdetail/useContainerDetailDataState.ts`

- L190 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/containerdetail/useContainerDetailModel.tsx`

- L89 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");`

### `client/src/pages/containerdetail/useContainerDetailMutations.ts`

- L40 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");`
- L105 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");`
- L129 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");`
- L153 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");`

### `client/src/pages/containerdetail/useUploadDocMutation.ts`

- L26 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/containers/ContainerSpView.tsx`

- Phase 3 R: Confirm specific container; retain cancellation contract, idempotency and stock liabilities.
- L210 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Required reason`
- L212 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<textarea`
- L229 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={reason.trim().length < 5 || cancelContainer.isPending}`

### `client/src/pages/containers/spContainerCancelRequest.ts`

- Phase 3 R: Confirm specific container; retain cancellation contract, idempotency and stock liabilities.
- L14 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`

### `client/src/pages/containers/useContainerFilters.ts`

- L91 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (otwNotesFilter !== "ALL") {`
- L92 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const hasNotes = !!(c.trackingDescription || "").trim();`
- L93 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (otwNotesFilter === "WITH" && !hasNotes) return false;`
- L94 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (otwNotesFilter === "WITHOUT" && hasNotes) return false;`

### `client/src/pages/containers/useContainerNumberEdit.ts`

- L16 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/containers/useContainerSpViewState.ts`

- L5 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type OperationalExcelSheet,`

### `client/src/pages/containers/useContainerSyncAll.ts`

- L18 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/ConvergenceReconciliation.tsx`

- L46 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* The endpoint fails closed on evidence it cannot trust — a duplicated Daybook`
- L49 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* below, because "we could not trust the evidence" and "everything agrees" must`
- L200 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const code = typeof candidate.code === "string" ? candidate.code : "CONVERGENCE_EVIDENCE_REJECTED";`

### `client/src/pages/cost-centers/CostCenters.tsx`

- L66 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Archive",`

### `client/src/pages/daybook/Daybook.tsx`

- L279 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`
- L281 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={!m.voucherToDelete}`

### `client/src/pages/daybook/DaybookModel.ts`

- L84 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!f.recordChanges.allowed) throw new Error(f.recordChanges.reason ?? "");`

### `client/src/pages/daybook/FxRevaluationCorrectionDialog.tsx`

- Phase 4 E+D: Existing standard reason may remain for normal date correction; keep meaningful reason for manually overridden amounts.
- L107 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L163 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (reason === DEFAULT_AUDIT_REASON || reason === DEFAULT_AMOUNT_REASON) {`
- L164 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setReason(nextDate === originalDate ? DEFAULT_AMOUNT_REASON : DEFAULT_AUDIT_REASON);`
- L175 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L253 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const invalidManualReason = () =>`
- L254 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `hasManualAmounts && (reason.trim() === DEFAULT_AUDIT_REASON || reason.trim().length < 20);`
- L268 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length < 10 ||`
- L270 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `invalidManualReason()`

### `client/src/pages/daybook/FxRevaluationCorrectionParts.tsx`

- Phase 4 E+D: Existing standard reason may remain for normal date correction; keep meaningful reason for manually overridden amounts.
- L152 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{hasManualAmounts && reason.trim() === DEFAULT_AUDIT_REASON && (`
- L154 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Update Audit reason to explain why your manually entered USD amounts are correct.`

### `client/src/pages/daybook/RetailTransferVoucherDialog.tsx`

- L76 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/daybook/useDaybookIntercompany.ts`

- L104 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/daybook/voucherBalanceSelection.ts`

- L21 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (vt === "Payment" || vt === "Credit Note" || vt === "Debit Note") {`

### `client/src/pages/daybook/VoucherDetailsDialog.tsx`

- L78 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const localNote = !props.crossCompanyPreview && showVoucherNoteItems(company?.code, selectedVoucher.voucherType);`
- L80 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const showNoteItems = localNote || ownerNoteItems !== undefined;`
- L84 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `selectedVoucher.voucherType === "Debit Note" &&`
- L85 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `selectedVoucher.description === "Debit Note for customer return"`
- L213 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{props.open && localNote && company && gcChargeIdFromView(selectedVoucher.id) === null && (`
- L221 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<VoucherNoteItems voucherType={selectedVoucher.voucherType} items={ownerNoteItems} />`

### `client/src/pages/daybook/voucherdetailsdialog/types.ts`

- L6 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { VoucherNoteItem } from "@shared/voucherNoteItems";`

### `client/src/pages/daybook/voucherdetailsdialog/VoucherNoteItems.tsx`

- L2 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { VoucherNoteItem } from "@shared/voucherNoteItems";`
- L56 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return <VoucherNoteItems voucherType={voucherType} items={data.items} />;`
- L59 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function VoucherNoteItems({ voucherType, items }: { voucherType: string; items: VoucherNoteItem[] }) {`
- L61 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const incoming = voucherType === "Credit Note";`

### `client/src/pages/deleted-items/DeletedItems.tsx`

- L133 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{confirmDialog.action === "delete" && <AlertTriangle className="h-5 w-5 text-destructive" />}`
- L134 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{confirmDialog.action === "restore" ? "Restore Item?" : "Permanently Delete Item?"}`
- L137 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{confirmDialog.action === "restore" ? (`
- L161 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDialog.action === "delete"`
- L170 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{confirmDialog.action === "restore" ? "Restore" : "Delete Forever"}`

### `client/src/pages/deleted-items/useDeletedItemsState.ts`

- L221 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmDialog.action === "restore") {`
- L223 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type: confirmDialog.item.type,`
- L228 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type: confirmDialog.item.type,`

### `client/src/pages/erp-inventory-accounting/ErpInventoryAccountingHelpers.ts`

- L3 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Kind = "sale" | "purchase_order" | "offload" | "inventory_movement" | "credit_debit_note" | "transfer";`

### `client/src/pages/fiscal-close-review/FiscalCloseReview.tsx`

- Phase 6 E+P+S: Retain independent review, policy meaning and security authorization.
- L22 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText,`
- L38 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText,`
- L106 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText={setConfirmText}`
- L211 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={confirmText}`
- L212 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText={setConfirmText}`

### `client/src/pages/fiscal-close-review/FiscalCloseReviewAuthorizationCard.tsx`

- Phase 6 E+P+S: Retain independent review, policy meaning and security authorization.
- L30 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText,`
- L31 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText,`
- L54 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: string;`
- L55 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText: Dispatch<SetStateAction<string>>;`
- L66 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `different user with the Owner role. Changing the posted evidence invalidates the prior fingerprint. A valid`
- L84 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L94 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note.trim().length < 10 ||`
- L113 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L122 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={archiveReason.trim().length < 10 || revoke.isPending}`
- L139 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L146 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Label>Type CLOSE {data.periodEndDate} to confirm</Label>`
- L147 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L148 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `value={confirmText}`
- L149 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `onChange={(e) => setConfirmText(e.target.value)}`
- L161 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText !== "CLOSE " + data.periodEndDate ||`

### `client/src/pages/fiscal-close-review/FiscalCloseReviewCardSectionContent.tsx`

- L34 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const [confirmText, setConfirmText] = useState("");`
- L153 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`
- L168 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText,`
- L184 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText,`
- L204 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText,`
- L218 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| "setConfirmText"`
- L224 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"accounts" | "end" | "retainedId" | "setConfirmText" | "setEnd" | "setRetainedId" | "setStart" | "start"`
- L235 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`
- L246 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`
- L256 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`

### `client/src/pages/fiscal-close-review/FiscalCloseReviewEnforcementCard.tsx`

- Phase 6 E+P+S: Retain independent review, policy meaning and security authorization.
- L36 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `a separate, reason-required Admin action.`
- L41 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L48 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Label>Type POLICY CHANGE to confirm</Label>`
- L49 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L59 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={policyReason.trim().length < 10 || policyConfirm !== "POLICY CHANGE" || changePolicy.isPending}`

### `client/src/pages/fiscal-close-review/useFiscalCloseReviewState.tsx`

- L15 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText,`
- L28 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| "setConfirmText"`
- L44 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText={setConfirmText}`

### `client/src/pages/git-containers/ContainerDrawerForm.tsx`

- L248 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L261 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/git-containers/FilterBarParts.tsx`

- L108 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notesFilter !== "ALL" ? 1 : 0,`

### `client/src/pages/git-containers/GITContainersFilterChips.tsx`

- L105 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notesFilter !== "ALL")`

### `client/src/pages/git-containers/usePaginatedGITContainers.ts`

- L80 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notes: filters.notesFilter !== "ALL" ? filters.notesFilter : undefined,`

### `client/src/pages/git-mockup/AgentCardSection.tsx`

- L204 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `}: Pick<ReturnType<typeof useAgentCardState>, "agentName" | "cancelNote" | "draftNote" | "saveNote" | "setDraftNote">) {`
- L207 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<textarea`
- L216 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (e.key === "Escape") cancelNote();`

### `client/src/pages/git-mockup/useAgentCardNotesAndAdjustments.ts`

- L161 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `}: Pick<ReturnType<typeof useAgentCardUiState>, "draftNote" | "setEditingNote" | "setDraftNote">,`
- L171 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `onSuccess: () => queryClient.invalidateQueries({ queryKey: noteQKey }),`
- L174 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `noteMutation.mutate(draftNote.trim());`

### `client/src/pages/git-mockup/WorkbookBlock.tsx`

- L138 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<th className="py-1 px-2 font-semibold text-center">NOTES</th>`

### `client/src/pages/group-consolidation/GroupConsolidationAccounting.tsx`

- L120 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rows={report.data.pairs.filter((p) => !onlyIssues || p.status !== "matched" || p.reason)}`
- L165 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{report.data.pairs.filter((pair) => !onlyIssues || pair.status !== "matched" || pair.reason)`

### `client/src/pages/group-consolidation/GroupConsolidationAccountingHeader.tsx`

- L38 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rows={report.data.pairs.filter((p) => !onlyIssues || p.status !== "matched" || p.reason)}`

### `client/src/pages/help-training-workspaces/HelpTraining.tsx`

- L250 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Guides describe current navigation; verify your permissions and actual screen before entering data.`

### `client/src/pages/historical/HistoricalAccounting.tsx`

- L204 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{section === "matching" && <HistoricalReconciliationEvidenceCard selected={selected} />}`

### `client/src/pages/historical/HistoricalAccountingHeader.tsx`

- L27 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `subtitle="Retrospective company ledger at the selected business date. Distinguishes posted ledger evidence from changes recorded afterward and source data whose former state cannot be reconstructed."`

### `client/src/pages/intercompany-requests/IntercompanyRequestDismissDialog.tsx`

- L24 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `dismissMutation: UseMutationResult<Response, ClientErrorLike, { id: number; note: string }, unknown>;`

### `client/src/pages/intercompany/IntercompanyLifecycle.tsx`

- Phase 3 E+C: Keep actual arrival/cancellation evidence and shared-charge decision; simplify redundant generic reason only.
- L118 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input id="ic-phase5-reason" value={reason} onChange={(e) => setReason(e.target.value)} />`
- L122 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input id="ic-phase5-evidence" value={evidence} onChange={(e) => setEvidence(e.target.value)} />`
- L177 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox checked={costVerified} onCheckedChange={(v) => setCostVerified(v === true)} />I verified`
- L194 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox`
- L196 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `onCheckedChange={(v) => setProfitNettingConfirmed(v === true)}`
- L222 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox`
- L224 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `onCheckedChange={(value) => setDeleteBothConfirmed(value === true)}`
- L243 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Requires Owner/Developer permission. Cancels the internal sale and GIT/payable with balancing`
- L260 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox checked={goodsNotReceived} onCheckedChange={(v) => setGoodsNotReceived(v === true)} />I`

### `client/src/pages/intercompany/LinkedTradesEditorContentCardSection.tsx`

- L198 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input id="ic-edit-reason" value={reason} onChange={(e) => setReason(e.target.value)} />`

### `client/src/pages/intercompany/RedistributeInvoiceCard.tsx`

- L128 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input id="ic-allocation-reason" value={chargeReason} onChange={(e) => setChargeReason(e.target.value)} />`

### `client/src/pages/intercompany/SharedInvoiceConfirmationCard.tsx`

- L134 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input id="ic-evidence" value={invoiceEvidence} onChange={(e) => setInvoiceEvidence(e.target.value)} />`
- L193 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{proposedTotal !== toCents(face) ? " The invoice must balance before confirmation." : ""}`
- L196 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={confirmMutation.isPending || proposedTotal !== toCents(face) || !invoiceKey || !invoiceEvidence}`

### `client/src/pages/intercompany/useIntercompanyLifecycleContentState.ts`

- Phase 3 E+C: Keep actual arrival/cancellation evidence and shared-charge decision; simplify redundant generic reason only.
- L114 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `arrivalEvidence: evidence.trim(),`
- L115 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L143 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `cancellationEvidence: evidence.trim(),`
- L144 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L172 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!trade || !profitNettingConfirmed) throw new Error("Confirm the accounting normalization");`
- L197 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!trade || !deleteBothConfirmed) throw new Error("Confirm deletion of both company POs");`
- L232 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.trim().length >= 8 &&`
- L233 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length >= 3 &&`
- L246 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.trim().length >= 8 &&`
- L247 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length >= 3 &&`

### `client/src/pages/intercompany/useLinkedTradesEditorContentState.ts`

- Phase 3 E: Keep reviewed allocation, invoice/evidence and version checks; ordinary reason may be generated when no evidence duty.
- L120 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L168 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidenceReference: invoiceEvidence.trim(),`
- L197 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: chargeReason.trim(),`

### `client/src/pages/LegacyFreightAdjustmentCard.tsx`

- Phase 3 E: Keep source document evidence, original PO and balancing checks.
- L128 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />`
- L129 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L136 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={reason.trim().length < 5 || documentEvidence.trim().length < 5 || executeMutation.isPending}`

### `client/src/pages/LinkedReceiptCorrectionControls.tsx`

- Phase 3 R+D: Keep corrected date; auto note after confirmation and preserve original entry reconciliation.
- L18 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `type Submit = (intent: Action, auditReason: string, postingDate?: string) => void;`
- L22 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3, "Enter at least 3 characters."),`
- L52 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...(intent === "reverse" ? { confirmedErroneousCharges: true } : {}),`
- L125 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Reverse Offload",`
- L220 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `onSubmit={(values) => submit("correct-date", values.reason.trim(), values.date)}`

### `client/src/pages/location-inventory/LocationConfirmDialogs.tsx`

- L13 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { ConfirmDialogProps } from "./useLocationConfirmDialogs";`

### `client/src/pages/location-inventory/LocationInventoryHeader.tsx`

- L149 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: "Requires cost-price and total-value permission"}`

### `client/src/pages/location-inventory/LocationWhatsappDeliveryHistoryDialog.tsx`

- L159 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? "Cost-price and total-value permission is required to retry this report"`

### `client/src/pages/location-inventory/LocationWhatsappReportTypeField.tsx`

- L30 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WITH COST{canSendWithCost ? "" : " — permission required"}`
- L36 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WITH COST requires both Cost Price / Avg Rate and Total Inventory Value permission. Existing WITH COST`

### `client/src/pages/location-inventory/mhd/MhdCoverage.tsx`

- L42 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{missing.map((reason, i) => (`

### `client/src/pages/location-inventory/mhd/MhdReview.tsx`

- L132 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{!access.pending && !access.allowed && <span>Excel export permission required</span>}`

### `client/src/pages/location-inventory/RenameLocationDialog.tsx`

- Phase 2 P: Verify correct Factory dialog; show location and consequences in Confirm; keep empty-location validation.
- L50 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L143 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button onClick={onSave} disabled={isPending || !name.trim()} data-testid="button-confirm-rename">`

### `client/src/pages/location-inventory/useLocationWhatsappDeliveryHistoryDialogState.ts`

- L46 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L80 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: releaseDebtEnglish("Cost-price and total-value permission is required to retry this report."),`

### `client/src/pages/location-inventory/useLocationWhatsappScheduleState.ts`

- L94 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/location-inventory/useWhatsappGroupDialog.ts`

- L94 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L112 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/location-inventory/WhatsappGroupDialog.tsx`

- L189 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button onClick={onSave} disabled={savePending || testPending} data-testid="button-confirm-wa-group">`

### `client/src/pages/location-monthly-summary/LocationMonthlySummaryTransactionsDialog.tsx`

- L82 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (type === "Credit Note")`

### `client/src/pages/location-vouchers/getTransactionEditUrl.ts`

- L15 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (vchType === "credit note" || vchType === "debit note")`

### `client/src/pages/location-vouchers/useLocationVouchersState.ts`

- L252 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (t === "credit note" || t === "debit note")`

### `client/src/pages/monetary-fx/MonetaryFxAccountingCard.tsx`

- Phase 4 R+D: Confirm adjustment with contextual audit note; retain certified posting, amounts and cutoff.
- L72 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L140 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length < 3 ||`

### `client/src/pages/MySettings.tsx`

- L21 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const [confirmPassword, setConfirmPassword] = useState("");`
- L29 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPassword,`
- L40 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setConfirmPassword("");`
- L55 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setClientError("Current password is required.");`
- L59 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setClientError("New password is required.");`
- L66 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (newPassword !== confirmPassword) {`
- L67 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setClientError("New password and confirmation do not match.");`
- L90 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Update your login password. You must enter your current password to confirm.`
- L120 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `<Label htmlFor="input-confirm-password">Confirm New Password</Label>`
- L121 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L122 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `id="input-confirm-password"`
- L124 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `value={confirmPassword}`
- L125 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `onChange={(e) => setConfirmPassword(e.target.value)}`
- L127 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `data-testid="input-confirm-password"`

### `client/src/pages/netprofitdetails/ErpInventoryReconciliation.tsx`

- L79 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{result?.status === "too-large" && <p>Too many records to calculate this day from the available evidence.</p>}`
- L110 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{assets(side === "asset" ? note : undefined)}`
- L111 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{liabilities(side === "liability" ? note : undefined)}`
- L112 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{side === "neutral" && <div className="xl:col-span-2">{note}</div>}`

### `client/src/pages/netprofitdetails/ErpOperatingReconciliationNotes.tsx`

- L4 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ErpOperatingReconciliationNotesProps = {`
- L19 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `mixing vouchers use posted accounting evidence because stock lines are missing.`

### `client/src/pages/offload-detail/ClosedOffloadCostCorrection.tsx`

- Phase 3 E: Keep allocation evidence and exact costs; generic audit text cannot replace evidence.
- L38 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<FormTextareaField control={form.control} name="reason" label="Reason and allocation evidence" required />`

### `client/src/pages/offload-detail/GoldenCoastReverseOffload.tsx`

- Phase 3 R+P: One Confirm summarizing original receipt and charges; pass existing fixed protocol phrase and automatic reason only after confirmed.
- L6 P3 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `import { confirmAction, promptText } from "@/components/ConfirmHost";`
- L43 P3 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `const reason = await promptText({ title: "Reason for reversal", label: "Reason", minLength: 5,`
- L44 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: "Explain which offload details need correcting.", confirmText: "Continue" });`
- L49 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `tone: "destructive", confirmText: "Reverse Offload",`
- L50 P3 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `requirePhrase: "REVERSE SP OFFLOAD", details: [{ label: "Container", value: offload.containerNumber }],`
- L52 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (confirmed) await mutation.mutateAsync(reason.trim()).catch(() => undefined);`

### `client/src/pages/offload-detail/useClosedOffloadCostCorrection.ts`

- Phase 3 E: Keep allocation evidence and exact costs; generic audit text cannot replace evidence.
- L13 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3, "Enter at least 3 characters."),`
- L15 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reviewed: z.boolean().refine((v) => v, "Confirm the verified quantities."),`

### `client/src/pages/optional-vouchers/OptionalVouchers.tsx`

- L182 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={finalizeMutation.isPending ? "Finalizing..." : "Finalize"}`
- L195 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={deleteMutation.isPending ? "Deleting..." : "Delete"}`

### `client/src/pages/parties-hub/useCompanyCustomersData.ts`

- L23 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `legalName: z.string().min(1, "Legal name is required"),`

### `client/src/pages/payroll/AdvanceReassignDialog.tsx`

- L36 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/payroll/AdvancesTabDialogSection.tsx`

- L174 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea {...field} data-testid="textarea-advance-notes" />`

### `client/src/pages/payroll/BonusDialog.tsx`

- L136 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/payroll/BulkBonusDialog.tsx`

- L77 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/payroll/BulkDialogs.tsx`

- L71 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/payroll/BulkDialogsContent.tsx`

- L103 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/payroll/BulkPaymentDialog.tsx`

- L124 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea placeholder="Additional notes..." {...field} data-testid="input-bulk-notes" />`

### `client/src/pages/payroll/EmployeesTabContent.tsx`

- L181 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`

### `client/src/pages/payroll/PayrollDialogs.tsx`

- L64 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/payroll/payrollSchemas.ts`

- L8 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L18 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L27 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L41 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `client/src/pages/payroll/useAdvancesTabState.tsx`

- L67 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L88 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L109 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L196 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/payroll/useEmployeeRecords.ts`

- L196 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `deleteEmployee: (employee) => void confirmAndDeleteEmployee(env, employee, () => void invalidateEmployees()),`

### `client/src/pages/payroll/usePayrollActionEnv.ts`

- L21 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/payroll/WithdrawalDialog.tsx`

- L125 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea placeholder="Additional notes..." {...field} data-testid="input-withdrawal-notes" />`

### `client/src/pages/payroll/WorkerRowActions.tsx`

- L117 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`

### `client/src/pages/payroll/WorkersTabGroupSection.tsx`

- L78 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`

### `client/src/pages/poimport/HistoricalOtwPreviewControls.tsx`

- L50 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L61 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={run.isPending || !form.chosen.length || commonEvidence.trim().length < 8}`
- L70 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L133 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<textarea`
- L239 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{data.groupHeldReasons.length > 0 && (`

### `client/src/pages/poimport/HistoricalOtwPreviewPanel.tsx`

- L57 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L153 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{row.periodicEvidence.needsExplicitParentProof ? " — review required" : ""}`
- L154 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{row.periodicEvidence.localCorrectionVoucherIds?.length`
- L175 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{row.heldReasons.length ? row.heldReasons.join("; ") : "Eligible for isolated rehearsal only"}`

### `client/src/pages/poimport/HistoricalOtwPreviewTypes.ts`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L125 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return key === "evidence"`
- L148 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `proof.evidence.trim().length < 8)`
- L150 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Complete the reviewed parent journal/account evidence or leave all three fields blank");`
- L173 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: proof.evidence.trim(),`
- L219 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `...(form.parentReview.trim() ? { matchedParentEvidenceReview: form.parentReview.trim() } : {}),`

### `client/src/pages/poimport/PropertiesCreditHandoverPanel.tsx`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L148 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{row.heldReasons.length ? " — " + row.heldReasons.join("; ") : ""}`
- L200 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Type {phrase}`
- L201 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L216 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation !== phrase`

### `client/src/pages/poimport/PropertiesCutoverAuditPanel.tsx`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L160 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L188 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const verifyDisabled = busy || !Object.keys(draft).length || Object.values(draft).some((m) => !m.evidence.trim());`

### `client/src/pages/poimport/PropertiesCutoverPhase2Sections.tsx`

- L116 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{r.localCorrectionReviewRequired ? "(correction chain review required)" : ""} {r.heldReasons.join("; ")}`
- L157 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L158 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`
- L166 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Button type="button" disabled={busy || !reviewAttested} onClick={() => audit.freeze.mutate()}>`

### `client/src/pages/poimport/propertiesDestinationSelections.ts`

- L103 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const chargeEvidenceReference = selected.chargeEvidenceReference.trim();`

### `client/src/pages/poimport/PropertiesParentCutoverPreviewPanel.tsx`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L11 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Decision = {action:"keep"|"reparent"|"";evidence:string;receivableId:string;creditEvidence:string};`
- L20 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `tradingSetup:{digest:string;data:{counts:{ledgers:number;suppliers:number;relationships:number};heldReasons:string[];ledgers:Array<{companyId:number;code:string;name:string;accountType:string;openingBalance:string}>;pairs:Array<{companyId:n`
- L40 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return d?.action&&d.evidence.trim().length>=8&&(d.action!=="reparent"||oldCredit(c.id)===null||(Number(d.receivableId)>0&&d.creditEvidence.trim().length>=8));`
- L78 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input className="block w-full rounded border bg-background p-2" value={d.evidence} maxLength={2000} disabled={preview.isPending} onChange={e=>change(c.id,{evidence:e.target.value})}/>`
- L89 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input className="block w-full rounded border bg-background p-2" value={d.creditEvidence} maxLength={2000} disabled={preview.isPending} onChange={e=>change(c.id,{creditEvidence:e.target.value})}/>`
- L108 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{plan.data.tradingSetup.data.heldReasons.length>0&&<p className="text-sm text-destructive">Dedicated setup holds (existing configured pairs must be reviewed instead): {plan.data.tradingSetup.data.heldReasons.join("; ")}</p>}`
- L111 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{plan.data.heldReasons.length>0?<p className="text-sm text-destructive">Held: {plan.data.heldReasons.join("; ")}</p>:<p className="text-sm">No parent-plan holds. Full Phase 4 rehearsal and independent accounting certification still required`

### `client/src/pages/poimport/PropertiesProductionCutoverPanel.tsx`

- L53 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Commit not confirmed. Check permanent status.");`
- L100 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `provisioningEvidence: provisioningEvidence.trim(),`

### `client/src/pages/poimport/PropertiesQuickCutoverControls.tsx`

- L229 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L239 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L249 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L250 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`

### `client/src/pages/poimport/propertiesQuickCutoverModel.ts`

- L29 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ParentEvidence = {`
- L165 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* digests, backup assertions, passwords, posting confirmation or approval. */`
- L179 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(field) => typeof value[field] !== "string" || value[field].length > (field === "evidence" ? 2000 : 40)`

### `client/src/pages/poimport/propertiesQuickCutoverPreview.ts`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L37 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (evidence.length < 8 || reason.length < 10)`
- L38 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Document the reviewed original purchase and journal evidence");`
- L76 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence: purchasing.some((x) => x.id === c.id)`
- L90 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `match.heldReasons.length ||`
- L126 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!raw || !proofFields.some((f) => raw[f].trim())) return { containerId: c.containerId, cost: c.cost, evidence };`
- L134 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (raw.evidence.trim().length < 8) throw new Error(\`Review evidence required for ${c.containerNumber}\`);`
- L142 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: raw.evidence.trim(),`
- L161 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (!baseline || !data || !attested) throw new Error("Capture and explicitly review a fresh baseline first");`
- L162 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const evidence = draft.reviewEvidence.trim(),`
- L163 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason = draft.reason.trim();`

### `client/src/pages/poimport/PropertiesQuickCutoverReview.tsx`

- L110 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `" Your entered notes and exceptions are still in the draft. Capture fresh evidence and re-attest before verifying again."`

### `client/src/pages/poimport/propertiesQuickCutoverReviewData.ts`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L147 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `draft.reviewEvidence.trim().length < 8 ||`
- L148 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `draft.reason.trim().length < 10 ||`

### `client/src/pages/poimport/PropertiesQuickCutoverSections.tsx`

- L38 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{s.proposedAction === "create" ? "Create separately" : "Hold"} {s.identityReviewReasons.join("; ")}{" "}`
- L223 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<label className={"text-xs " + (f === "evidence" ? "sm:col-span-2" : "")} key={f}>`
- L225 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L229 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `maxLength={f === "evidence" ? 2000 : f === "previousNumber" ? 11 : 40}`

### `client/src/pages/poimport/propertiesTestCutoverRules.ts`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L146 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `input.confirmation === testCutoverPhrase &&`
- L148 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.provisioningEvidence.trim().length >= 8`
- L165 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Commit not confirmed. Check test transfer status before retrying.");`
- L187 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `provisioningEvidence: input.provisioningEvidence.trim(),`

### `client/src/pages/poimport/PropertiesTestCutoverSections.tsx`

- L73 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Capture and verify the complete review above, and resolve any accounting or identity holds. The transfer stays`
- L125 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Enter a real recovery reference; a credit-pair note or accounting baseline JSON is not a database backup.`
- L129 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L148 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Type {testCutoverPhrase}`
- L149 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`

### `client/src/pages/poimport/SupplierTransferPreviewPanel.tsx`

- Phase 4 E+C+S: Retain independent evidence, baseline, backup and attestations for cutover and migration.
- L85 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Transfer preview does not match the reviewed company and evidence");`
- L110 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L122 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Button type="button" disabled={run.isPending || reason.trim().length < 10} onClick={() => run.mutate()}>`
- L134 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{plan.data.rows.filter((r) => r.heldReasons.length).length} · Unreviewed:{" "}`
- L203 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{row.heldReasons.length ? row.heldReasons.join(", ") : "Eligible for isolated rehearsal"}`
- L222 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Enter the documented cutover reason and click Preview supplier transfer journals above to unlock Phase 4.`

### `client/src/pages/poimport/useHistoricalOtwPreview.ts`

- L103 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(id) => !rows.find((c) => c.containerId === id)?.cost || (evidence[id] ?? "").trim().length < 8`
- L116 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `setEvidence((old) => ({ ...old, ...Object.fromEntries(chosen.map((id) => [id, commonEvidence.trim()])) }));`

### `client/src/pages/poimport/usePropertiesCutoverAudit.ts`

- L29 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `action: p.heldReasons.length ? "hold" : "retain-pair",`
- L30 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `receivableAccountId: p.heldReasons.length ? null : p.originalParentReceivableAccountId,`
- L31 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: p.heldReasons.length`
- L108 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (!baseline || !reviewAttested || !preview || preview.data.unresolvedSourceSupplierIds.length)`

### `client/src/pages/poimport/usePropertiesIntercompanyPOImportState.ts`

- L68 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { currentStockReview, stockSignature, verifyStockMutation, setStockReview } = usePropertiesStockReview({`

### `client/src/pages/poimport/usePropertiesStockReview.ts`

- L77 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `onSuccess: ({ file: verifiedFile, signature, requestedCompanyId, result }) => {`
- L86 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setStockReview({ file: verifiedFile, signature, data: result });`
- L99 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return { currentStockReview, stockSignature, verifyStockMutation, setStockReview };`

### `client/src/pages/pos/hooks/goldenCoastPos.ts`

- L69 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `customerName: (saleData.notes || "").trim() || "Walk-in Customer",`
- L136 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `name: (saleData.notes || "").trim() || "Walk-in Customer",`

### `client/src/pages/pos/hooks/posDraftFingerprint.ts`

- L29 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!started.length && !state.notes.trim()) return false;`

### `client/src/pages/pos/hooks/submitPosSale.ts`

- L86 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `customer: { id: null, code: null, name: (saleData.notes || "").trim() || "Walk-in Customer" },`
- L182 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `customerName: (saleData.notes || "").trim() || "Walk-in Customer",`
- L210 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `customerName: (saleData.notes || "").trim() || "Walk-in Customer",`

### `client/src/pages/pos/hooks/usePosSaleExports.ts`

- L4 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type OperationalExcelExportInput,`

### `client/src/pages/pos/pos-components/InventoryPicker.tsx`

- L62 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// the cashier clicks it or confirms it with Enter/Tab.`

### `client/src/pages/pos/pos-components/PosMobileNotes.tsx`

- L15 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/pos/POSDaybook.tsx`

- L203 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Make POS Optional"`
- L205 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={!optionalVoucher}`

### `client/src/pages/pos/POSDaybookDialogSection.tsx`

- L182 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{posUser && permission.reason === "outside-window"`

### `client/src/pages/pos/pospricelist/PriceListImportDialog.tsx`

- L121 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{importing ? "Uploading…" : \`Confirm Upload (${importPreview.length} items)\`}`

### `client/src/pages/pos/pospricelist/usePosPriceListDerived.ts`

- L199 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!canEditPrices) throw new Error(recordChanges.reason ?? "Price editing is disabled.");`

### `client/src/pages/pos/postransferorders/components/CreateTransferDialog.tsx`

- L105 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim() || undefined,`
- L222 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/pos/postransferorders/components/EditableTransferDetail.tsx`

- L92 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/pos/retailApi.ts`

- L21 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type WriteAccess = Pick<ExistingRecordChangeAccess, "allowed" | "reason">;`
- L24 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (access && !access.allowed) throw new Error(access.reason ?? "");`
- L243 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `patch: { countedQuantity?: number; recountRequired?: boolean; notes?: string | null },`

### `client/src/pages/pos/RetailApprovalDialog.tsx`

- L50 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{reasons.length`

### `client/src/pages/pos/RetailExchangeDialog.tsx`

- Phase 5 E+D: Keep reason for physical damage/non-sellable goods and actual refund/stock classification.
- L186 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (returnItems.some((line) => !line.restock) && !reason.trim()) {`
- L212 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: reason.trim() || undefined,`

### `client/src/pages/pos/RetailExchangeDialogContent.tsx`

- L222 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/pos/RetailLineAdjustDialog.tsx`

- Phase 5 E+D: Keep business justification where price exception policy requires it and amounts/approval; review standard reason only for ordinary discounts.
- L70 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const needsReason = mode !== "none";`
- L75 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(needsReason && !reason.trim());`
- L125 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Label htmlFor="retail-line-adjust-reason">{t("pos.retailLineAdjustDialog.reasonRequired")}</Label>`
- L126 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L147 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `discountReason: mode === "none" ? null : reason.trim(),`

### `client/src/pages/pos/retailOrderDiscount.ts`

- Phase 5 E+D: Keep business justification where price exception policy requires it and amounts/approval; review standard reason only for ordinary discounts.
- L9 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const EMPTY_RETAIL_ORDER_DISCOUNT: RetailOrderDiscountDraft = { type: "none", value: 0, reason: "" };`
- L14 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return { type: draft.type, value: draft.value, reason: draft.reason.trim() || null };`
- L23 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `draft.reason.trim().length > 0 &&`
- L24 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `draft.reason.trim().length <= 500`

### `client/src/pages/pos/RetailOrderDiscountControl.tsx`

- Phase 5 E+D: Keep business justification where price exception policy requires it and amounts/approval; review standard reason only for ordinary discounts.
- L104 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L106 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `placeholder={t("pos.retailOrderDiscountControl.reasonRequired")}`

### `client/src/pages/pos/RetailPOS.tsx`

- L21 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `useUnsavedEdits(sale.cart.length > 0 || Boolean(sale.notes?.trim()), sale.saleMutation.isPending);`

### `client/src/pages/pos/RetailReturnDialog.tsx`

- Phase 5 E+D: Keep reason for physical damage/non-sellable goods and actual refund/stock classification.
- L142 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (returned.some((line) => !line.restock) && !reason.trim()) {`
- L153 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L170 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: reason.trim() || undefined,`

### `client/src/pages/pos/RetailReturnDialogContent.tsx`

- L222 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/pos/retailTypes.ts`

- L210 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (reason === "price_override") return "Manual price override";`
- L211 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (reason === "discount_above_limit") return "Discount above the company limit";`

### `client/src/pages/pos/usePOSCustomersState.ts`

- L40 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `legalName: z.string().min(1, "Customer name is required"),`

### `client/src/pages/pos/usePOSDaybookState.tsx`

- L183 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/pos/usePOSDaybookViewState.ts`

- L215 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/pos/useRetailPOSSaleMutations.ts`

- L73 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!orderDiscount.ready) throw new Error("Enter a valid whole-sale discount and reason");`
- L83 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim(),`
- L93 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim() || undefined,`

### `client/src/pages/professional-financial-statements/ProfessionalFinancialStatements.tsx`

- L245 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{tab === "notes" && <FinancialStatementsControlsCard pkg={pkg} now={now} prior={prior} />}`

### `client/src/pages/properties/config/rentalCurrencyBasis.ts`

- L7 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type RentalCurrencyEvidence = "USD" | "NON_USD" | "UNKNOWN";`
- L16 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return rows.every((row) => rentalCurrencyEvidence(row.currency) === "USD");`

### `client/src/pages/properties/property-rental/components/BulkPaymentDialog.tsx`

- L113 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmed.length + failed.length !== data.results.length || data.processed !== data.results.length;`
- L128 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `title: \`${confirmed.length} processed; some payments need attention\`,`
- L141 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`${confirmed.length} tenant(s) scheduled for ${paymentDate}\``
- L142 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: \`${confirmed.length} tenant(s) paid\`,`
- L186 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/properties/property-rental/components/EndContractForm.tsx`

- L107 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L175 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L197 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`
- L211 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!confirm || end.isPending}`

### `client/src/pages/properties/property-rental/components/GuaranteeApplyAsRent.tsx`

- L103 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/properties/property-rental/components/GuaranteeMoveToCash.tsx`

- L80 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/properties/property-rental/components/GuaranteePostToStatement.tsx`

- L92 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/properties/property-rental/components/LedgerView.tsx`

- L254 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L266 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!noteChanged || saveNote.isPending}`
- L274 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{readOnly && draftNote.trim() && (`
- L277 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<p className="text-sm whitespace-pre-wrap">{draftNote.trim()}</p>`

### `client/src/pages/properties/property-rental/components/NoteCell.tsx`

- L25 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// View Only and Create Only roles see the note but cannot change it.`

### `client/src/pages/properties/property-rental/components/PaymentForm.tsx`

- L367 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/properties/property-rental/components/RentalPaymentDeleteDialog.tsx`

- L9 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Shared confirmation for all rental modules. Authorization and retirement`
- L31 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Yes, Delete Payment"`

### `client/src/pages/properties/property-rental/components/RentalUnitCards.tsx`

- L224 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!!deleteDisabledReason}`

### `client/src/pages/properties/property-rental/components/RentalUnitDocumentParts.tsx`

- L119 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Delete",`
- L155 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button variant="outline" size="sm" disabled={busy} onClick={() => void confirmDelete(doc, actions.onDelete)}>`

### `client/src/pages/properties/property-rental/components/StartContractForm.tsx`

- L193 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/properties/property-rental/components/useLedgerViewState.tsx`

- L46 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const noteChanged = draftNote !== (contract.statementNote ?? "");`
- L190 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `draftNote.trim()`
- L193 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<div style="white-space:pre-wrap;color:#111">${draftNote.trim().replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>`

### `client/src/pages/properties/PropertyRentalPage.tsx`

- L287 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete Unit"`
- L289 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={!!confirmDeleteUnit.contract}`

### `client/src/pages/properties/usePropertyRentalPageState.tsx`

- L176 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const confirmDeleteUnit = confirmDeleteUnitId ? (units.find((u) => u.id === confirmDeleteUnitId) ?? null) : null;`

### `client/src/pages/properties/useRentalPaymentsLogState.tsx`

- L189 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/purchaseorderedit/PurchaseOrderEdit.tsx`

- Phase 3 R+E+C: Generate audit note for ordinary edits if proven; retain historical adjustment reference, evidence and creditor choices.
- L185 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L186 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`
- L210 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L218 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L219 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`
- L255 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `model.adjustmentReason.trim().length < (historical ? 8 : 3) ||`
- L256 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(historical && (!model.adjustmentConfirmed || model.adjustmentReference.trim().length < 5))))`

### `client/src/pages/purchaseorderedit/purchaseOrderLinkedEdit.ts`

- Phase 3 R+E+C: Generate audit note for ordinary edits if proven; retain historical adjustment reference, evidence and creditor choices.
- L163 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `form.adjustmentReason.trim().length < 8`
- L165 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Confirm the real supplier adjustment document and evidence before saving");`
- L180 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (linked.originKind === "historical-po") assertAdjustmentEvidence(form);`
- L185 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: adjustmentReason.trim(),`
- L191 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `documentEvidence: adjustmentReason.trim(),`

### `client/src/pages/purchaseorderedit/usePurchaseOrderEditData.ts`

- Phase 3 R+E+C: Generate audit note for ordinary edits if proven; retain historical adjustment reference, evidence and creditor choices.
- L135 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!linked.editable || !po || !adjustmentReason.trim())`
- L136 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("Verified open linked PO and adjustment evidence required");`

### `client/src/pages/retail/FactorySackIntakeLookup.tsx`

- L220 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Reserve bale",`

### `client/src/pages/retail/RetailCatalogList.tsx`

- L110 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** When set, the role cannot edit or archive existing products; those buttons are disabled with this reason. */`
- L114 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type StyleCardProps = Omit<RetailCatalogListProps, "products" | "showBrandHeadings" | "changeDisabledReason"> & {`
- L163 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!!changeDisabledReason}`
- L173 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!!changeDisabledReason}`

### `client/src/pages/retail/RetailCatalogVariantRow.tsx`

- L53 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!!changeDisabledReason}`
- L144 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={!!deleteDisabledReason}`

### `client/src/pages/retail/RetailFinancialPanel.tsx`

- L167 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/retail/RetailHistoryActions.tsx`

- L23 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// The server requires the same Excel/CSV export permission (exp_excel) as other list exports.`

### `client/src/pages/retail/retailInventoryActions.tsx`

- L50 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Delete item",`

### `client/src/pages/retail/RetailInventoryLedger.tsx`

- L156 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!canApply) throw new Error("Opening voucher permission is required.");`

### `client/src/pages/retail/RetailLedgerPanel.tsx`

- L89 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setDraft((current) => ({ ...current, [reason.reasonCode]: v === "__none__" ? "" : v }))`
- L98 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button disabled={saveReasons.isPending || !reasonsQuery.data} onClick={() => saveReasons.mutate()}>`
- L119 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L131 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `await queryClient.invalidateQueries({ queryKey: ["retail-cash-reasons"] });`

### `client/src/pages/retail/RetailLocationManageDialog.tsx`

- Phase 5 P: Confirm exact location and preserve empty-location guard.
- L57 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `submitDisabled: confirmation !== "DELETE",`

