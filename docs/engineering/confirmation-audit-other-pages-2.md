# Full source sweep — other-pages

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 2012 source files, 310 marker-bearing files, 752 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `client/src/pages/retail/RetailOnlineOrderCard.tsx`

- Phase 5 R: Confirm decision, generate action-specific note; keep stock reservation lifecycle.
- L48 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!action || busy || (action !== "approved" && !reason.trim())) return;`
- L51 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `await onDecision(order.id, { decision: action, reason: reason.trim() || undefined });`
- L55 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setError("Could not confirm the decision. Refresh the inbox before retrying.");`
- L251 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `{t("retail.order.reason")} {action === "approved" ? "(optional)" : "(required)"}`
- L252 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<textarea`
- L262 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Button size="sm" disabled={busy || (action !== "approved" && !reason.trim())} onClick={() => void confirm()}>`

### `client/src/pages/retail/RetailOnlineOrderFulfillment.tsx`

- L70 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setError("Sale could not be confirmed. Refresh the inbox before changing payment or retrying.");`

### `client/src/pages/retail/RetailSackContentsPreview.tsx`

- L209 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Remove item",`

### `client/src/pages/retail/RetailSackOffloadDialog.tsx`

- L149 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Offload stock",`

### `client/src/pages/retail/RetailSackPayments.tsx`

- Phase 5 R+D: Retain reversal date and refresh review; one Confirm, automatic note.
- L3 P5 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `import { confirmAction, promptText } from "@/components/ConfirmHost";`
- L89 P5 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `const reversalDate = await promptText({`
- L95 P5 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `const reason = await promptText({`
- L101 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || reason.trim().length < 10 || !reviewIsCurrent()) return;`
- L106 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Reverse both vouchers",`
- L113 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `body: { requestKey: attempt, reversalDate, reason, confirmRetailReversal: true, confirmFactoryReversal: true },`
- L164 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `locked || !valid || !date || !factory || !retail || reference.trim().length < 5 || evidence.trim().length < 8`
- L185 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Post paired payment",`
- L202 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmFactoryReceipt: true,`
- L265 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/retail/RetailSackProfitFilters.tsx`

- L60 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (reason) return setError(reason);`

### `client/src/pages/retail/RetailSackSubmissionReview.tsx`

- L232 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Submit sack",`

### `client/src/pages/retail/RetailSackTripCorrection.tsx`

- Phase 5 R+P: Confirm with dispatch ID and displayed financial effects; preserve fresh review and atomic posting.
- L5 P5 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `import { confirmAction, promptText } from "@/components/ConfirmHost";`
- L97 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmFactoryReversal: true,`
- L168 P5 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `const reason = await promptText({ title: "Reverse this whole dispatch", label: "Reason", minLength: 10 });`
- L175 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Reverse whole dispatch",`
- L177 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requirePhrase: String(review.identity.dispatchId),`

### `client/src/pages/retail/RetailStockCount.tsx`

- L162 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L163 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`
- L175 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/retail/RetailStockCountLineColumns.tsx`

- L22 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `{ line: RetailStockCountSessionLine; countedQuantity?: number; recountRequired?: boolean; notes?: string },`

### `client/src/pages/retail/RetailStockCountSessionCard.tsx`

- L90 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `{ line: RetailStockCountSessionLine; countedQuantity?: number; recountRequired?: boolean; notes?: string },`

### `client/src/pages/retail/retailSupplierImportDraft.ts`

- L128 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!barcode) warnings.push("A barcode will be assigned when the supplier purchase is confirmed");`

### `client/src/pages/retail/SackReceiptConfirmation.tsx`

- L14 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Receive against voucher",`
- L20 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Book supplier invoice",`
- L26 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Confirm receipt",`
- L40 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const disabled = model.disabled || !record.confirmationAvailable;`
- L83 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Discard draft",`

### `client/src/pages/retail/SackReceiptReversal.tsx`

- Phase 5 R: Single Confirm after review; automatic note, preserve stock and payable constraints.
- L4 P5 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `import { confirmAction, promptText } from "@/components/ConfirmHost";`
- L23 P5 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `const reason = await promptText({`
- L27 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Review reversal",`
- L29 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || reason.trim().length > 1000) return;`
- L34 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Reverse receipt",`
- L39 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reverse.mutate({ record, reason: reason.trim() });`
- L58 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Confirm the supplier accepted the reversal and no payment or advance needs allocation. All pieces must be on hand. The system removes them from their current locations and reverses the related journals. Return and restock sold pieces first`

### `client/src/pages/retail/useRetailStockCountMutations.ts`

- L98 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `input.action === "cancel" ? { reason: "Canceled from stock count screen" } : {},`
- L126 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: finalizeNotes.trim() || undefined,`

### `client/src/pages/retail/useRetailSupplierImportSave.ts`

- L156 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Resolve all import validation errors before confirming");`
- L167 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Receive and post",`
- L171 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Purchase confirmation cancelled");`
- L232 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (error.message !== "Purchase confirmation cancelled") {`

### `client/src/pages/retail/useSackIntakePosting.ts`

- L31 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function useConfirmIntake({ companyId, selected, canPostReceipt, setError }: Context) {`
- L68 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...(record.status === "submitted" ? { confirmStockRemoval: true } : {}),`

### `client/src/pages/sales-tools-hub/StockTransfers.tsx`

- L114 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.filter((field) => !(state.hideVoucherNotes && (field === "voucher" || field === "notes")))`

### `client/src/pages/sales-tools-hub/StockTransfersContent.tsx`

- L179 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{((t.stockItemNames ?? []).length > 0 || (!hideVoucherNotes && t.notes)) && (`
- L209 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{(t.stockItemNames ?? []).length === 0 && (hideVoucherNotes || !t.notes) && (`

### `client/src/pages/sales-tools-hub/useStockTransfersState.tsx`

- L110 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (permittedHeaders.sort?.field === "voucher" || permittedHeaders.sort?.field === "notes")`
- L255 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L271 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={updateNotesMutation.isPending}`

### `client/src/pages/settings/AccountingIntegrityPanel.tsx`

- L5 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { CompanyDiagnosticCheckPanel, type DiagnosticCheckEvidence } from "./CompanyDiagnosticCheckPanel";`

### `client/src/pages/settings/ConvergenceIntegrityPanel.tsx`

- L5 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { CompanyDiagnosticCheckPanel, type DiagnosticCheckEvidence } from "./CompanyDiagnosticCheckPanel";`

### `client/src/pages/settings/datatoolstab/components/MergeHistoryCard.tsx`

- L71 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<AlertDialogAction onClick={voidAsync(onConfirm)} disabled={isUnmerging} data-testid="button-unmerge-confirm">`

### `client/src/pages/settings/datatoolstab/components/MergeStockItemsCard.tsx`

- L34 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const [confirmText, setConfirmText] = useState("");`
- L50 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`
- L67 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!keptItem || !dupItem || confirmText !== "MERGE") return;`
- L86 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`
- L117 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`
- L132 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `setConfirmText("");`
- L219 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `This action cannot be undone. Type <strong>MERGE</strong> to confirm.`
- L222 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L223 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `value={confirmText}`
- L224 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `onChange={(e) => setConfirmText(e.target.value)}`
- L231 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={confirmText !== "MERGE" || isMerging}`

### `client/src/pages/settings/datatoolstab/components/OffloadChargeRepairCard.tsx`

- L72 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Re-price",`

### `client/src/pages/settings/datatoolstab/types.ts`

- L107 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type SilentTransferWarnItem = SilentTransferItem & { warnReason: string };`
- L109 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type SilentTransferErrorLine = { rowNum: number; barcode: string; reason: string };`

### `client/src/pages/settings/ExportCenter.tsx`

- L73 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// The settings read also verifies permission for the all-company export`

### `client/src/pages/settings/FileStorageFileDialogs.tsx`

- L203 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Called with the trimmed name (Enter or the confirm button, when the name is not blank). */`

### `client/src/pages/settings/FloatingWidgetsSettingsCard.tsx`

- L8 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type FloatingWidgetPrefs = { showChatWidget: boolean; showNotesPanel: boolean };`
- L33 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `showNotesPanel: prefs?.showNotesPanel !== false,`

### `client/src/pages/settings/FxRatesCard.tsx`

- L165 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Remove",`

### `client/src/pages/settings/groupConsecutiveActivity.ts`

- L90 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `failureReason: typeof record.failureReason === "string" ? record.failureReason : undefined,`

### `client/src/pages/settings/PermissionChangeAudit.tsx`

- L154 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `[record.actorId, record.subjectKey, record.subjectType, record.reason, String(record.revision)].some((value) =>`

### `client/src/pages/settings/RolePermissionMatrix.tsx`

- Phase 6 E+S: Retain privileged reason, revision and audit authorization; no automatic security rationale.
- L197 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Reason for permission change (required)`
- L199 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L256 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `mutation.mutate({ changes, reason: reason.trim(), expectedRevision: roles.data.revision });`

### `client/src/pages/settings/ScheduledWhatsAppMessagesTab.tsx`

- L249 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Delete",`

### `client/src/pages/settings/SystemDiagnosticsPanel.tsx`

- L34 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type EvidenceProps = { report: OperationalDiagnosticReport; copy: SystemDiagnosticsCopy };`

### `client/src/pages/settings/useCompaniesTabState.tsx`

- L184 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Type company code <strong>{companyToDelete?.code}</strong> to confirm permanent deletion of its`
- L187 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L206 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(forceDeleteWithHistory && deleteConfirmationCode !== companyToDelete?.code)`

### `client/src/pages/settings/useExcelAppearanceSettingsTabState.ts`

- L149 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: reason instanceof Error ? reason.message : copy.invalidAppearance,`

### `client/src/pages/settings/useRolePermissionMatrixSave.ts`

- Phase 6 E+S: Retain privileged reason, revision and audit authorization; no automatic security rationale.
- L49 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length >= 10 &&`
- L50 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length <= 500 &&`

### `client/src/pages/settings/users/AddUserDialog.tsx`

- L7 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";`
- L37 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();`
- L73 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `onSubmit={(values) => requestPasswordConfirmation(() => createMutation.mutate(values), "Create User")}`
- L128 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `{PasswordConfirmationDialog}`

### `client/src/pages/settings/users/IndividualAccessCard.tsx`

- L66 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/settings/users/InlineRoleEditorSections.tsx`

- L1 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";`
- L4 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export { ConfirmPasswordDialog, PermissionSummaryCard };`

### `client/src/pages/settings/users/InlineRoleEditorView.tsx`

- L9 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { ConfirmPasswordDialog, PermissionSummaryCard } from "./InlineRoleEditorSections";`
- L39 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordOpen,`
- L40 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setConfirmPasswordOpen,`
- L228 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `<ConfirmPasswordDialog`
- L229 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `open={confirmPasswordOpen}`
- L230 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `onClose={() => setConfirmPasswordOpen(false)}`
- L232 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setConfirmPasswordOpen(false);`

### `client/src/pages/settings/users/useIndividualAccessState.ts`

- Phase 6 O: Reason optional already; no change.
- L126 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const body = reason.trim() ? { overrides, reason: reason.trim() } : { overrides };`

### `client/src/pages/settings/users/useInlineRoleEditorState.ts`

- L31 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const [confirmPasswordOpen, setConfirmPasswordOpen] = useState(false);`
- L55 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordOpen,`
- L56 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setConfirmPasswordOpen,`
- L206 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `form.setConfirmPasswordOpen(true);`

### `client/src/pages/settings/users/UserManagementDrawer.tsx`

- L20 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requestPasswordConfirmation,`
- L21 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `PasswordConfirmationDialog,`
- L172 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requestPasswordConfirmation(() => deleteMutation.mutate(), "Remove User");`
- L183 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `{PasswordConfirmationDialog}`

### `client/src/pages/settings/users/useUserManagementDrawerState.ts`

- L7 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";`
- L59 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { setNewPassword, setShowPasswordReset, setConfirmDelete } = form;`
- L176 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();`
- L203 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requestPasswordConfirmation(`
- L222 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requestPasswordConfirmation,`
- L223 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `PasswordConfirmationDialog,`

### `client/src/pages/settings/useScreenFeedDialogState.ts`

- L133 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (failureRecord && typeof failureRecord.reason === "string") {`

### `client/src/pages/sp/golden-coast/QuickMonthlyClose.tsx`

- Phase 6 P+S: Review protected close phrase; keep amount, period, role, server confirmation and ledger basis.
- L79 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L86 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: confirmation.trim(),`
- L201 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"This posts the protected ledger-derived 50/50 monthly close. Type the exact confirmation phrase to continue."`
- L209 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L218 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{releaseDebtEnglish("Type exactly")}: <span className="font-mono">{MONTHLY_CLOSE_CONFIRMATION}</span>`
- L222 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button variant="outline" onClick={() => setConfirmationOpen(false)} disabled={closeMutation.isPending}>`
- L228 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={confirmation.trim() !== MONTHLY_CLOSE_CONFIRMATION || closeMutation.isPending}`

### `client/src/pages/sp/SpReports.tsx`

- Phase 6 P+E+S: Retain reason for protected setup/profit decisions, typed phrase reviewed separately under security and accounting policy.
- L127 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L140 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L187 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `correctionReason.trim().length < 5 ||`
- L188 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `correctionConfirmation !== "ADJUST SP PROFIT" ||`

### `client/src/pages/sp/SpSetupPanel.tsx`

- L216 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"HADI-side readiness needs parent-company authorization. Re-run Golden Coast setup to verify and repair it."`

### `client/src/pages/sp/SpSetupPanelParts.tsx`

- Phase 6 P+E+S: Retain reason for protected setup/profit decisions, typed phrase reviewed separately under security and accounting policy.
- L2 P6 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `import { confirmAction, promptText } from "@/components/ConfirmHost";`
- L87 P6 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `requirePhrase: "CHANGE SP SETUP",`
- L92 P6 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `const reason = await promptText({`
- L94 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `label: "Enter a meaningful reason for this setup change (at least 5 characters):",`
- L97 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason == null || reason.length < 5) return null;`

### `client/src/pages/sp/useSpReportsState.ts`

- L154 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/sp/useSpSetupPanelState.ts`

- L7 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type GoldenCoastSetupStatus, type SpSetupStatus, type SetupConfirmationPayload } from "./SpSetupPanelParts";`

### `client/src/pages/spreadsheet-editor/SpreadsheetEditor.tsx`

- L119 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (e.key === "Enter") confirmRename();`

### `client/src/pages/stock-in-sales-report/StockInSalesReportDetailTypes.ts`

- L36 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sourceType: "Sale" | "Credit Note" | "Debit Note";`

### `client/src/pages/stock-transfer-order/dialogs/DetailDialog.tsx`

- L182 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (type === "Credit Note") return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300";`

### `client/src/pages/stock-transfer-order/dialogs/RevisionDialog.tsx`

- L98 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/stock-transfer-order/stockTransferOrderSubmit.ts`

- L36 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `transfer.notes?.trim() ||`
- L63 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: \`Stock Transfer Order - ${data.orderItems.length} items\`,`

### `client/src/pages/stock-transfer-order/StockTransferOrderWaDeliveryReconciliation.tsx`

- L209 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{result.events.length > 0 && <DeliveryEvidenceHistory events={result.events} />}`

### `client/src/pages/stock-transfer-order/StockTransferOrderWaDeliveryReview.tsx`

- Phase 3 E+C: Keep externally observed delivery evidence and retry decision; generic confirmation cannot attest delivery automatically.
- L84 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: form.reason.trim(),`
- L87 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmedDelivered: action === "verify_delivered" && form.checkedResult,`
- L88 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmedNotDelivered: action === "authorize_retry" && form.checkedResult,`
- L89 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `acknowledgeDuplicateRisk: action === "authorize_retry" && form.acknowledged,`
- L164 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `form.reason.trim().length < 20 ||`
- L165 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `form.reason.trim().length > 500 ||`
- L166 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `(form.action === "authorize_retry" && (!form.acknowledged || !canRetry))`
- L208 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/stock-transfer-order/useStockTransferOrderProcessing.ts`

- L145 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: stockTransferChargeText("reverseConfirm"),`

### `client/src/pages/stock-transfer-order/useStockTransferOrderWorkflows.ts`

- L167 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `existingTransfer.notes?.trim() ||`
- L198 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: revisionNote.trim() || null,`

### `client/src/pages/stockitems/StockItemFormDialogs.tsx`

- L207 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button onClick={submit} disabled={saving} data-testid="button-adjust-confirm">`

### `client/src/pages/supplier-proformas/SupplierProformasDialogSection.tsx`

- L70 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/supplierprofitcheck/SupplierProfitCheckDialogs.tsx`

- L219 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L229 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button variant="outline" onClick={() => model.setShowConfirmModal(false)} disabled={model.isSaving}>`

### `client/src/pages/supplierprofitcheck/useSupplierProfitCheckInputs.ts`

- L136 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/supplierprofitcheck/useSupplierProfitCheckState.ts`

- L149 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/pages/suppliers/Suppliers.tsx`

- L227 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{/* Centralized destructive confirmation, with the existing permission checks. */}`
- L238 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`
- L240 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={!mayDeleteSupplier.allowed || !recordChanges.allowed}`

### `client/src/pages/suppliers/useSuppliersState.tsx`

- L75 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!mayDeleteSupplier.allowed) throw new Error(canDenialMessage(mayDeleteSupplier.reason));`

### `client/src/pages/ticket-management/TicketManagementTicketForm.tsx`

- L216 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L228 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button type="button" size="sm" variant="outline" onClick={() => setInitialEvidence(null)}>`

### `client/src/pages/tickets/TicketConversation.tsx`

- Phase 6 E: Retain substantive issue/reopening or resolution note; review optional routine reopen reason where ticket policy allows.
- L55 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const data = kind === "finalize" ? { resolutionNote: note } : kind === "reopen" ? { reason: note } : {};`
- L69 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const response = await apiRequest("POST", \`/api/tickets/${ticketId}/comments\`, { body: body.trim() });`
- L106 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (body.trim()) comment.mutate();`
- L177 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Button disabled={action.isPending || !resolutionNote.trim()} type="submit">`
- L193 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L201 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Button disabled={action.isPending || !reopenReason.trim()} variant="outline" type="submit">`
- L276 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L284 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Button disabled={comment.isPending || !body.trim()} type="submit">`

### `client/src/pages/tickets/TicketConversationApi.ts`

- L17 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Comment = { id: number; authorId: string; body: string; createdAt: string };`
- L26 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type TicketEvent = { id: number; actorId: string; eventType: string; reason: string | null; createdAt: string };`
- L27 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Conversation = { comments: Comment[]; attachments: Attachment[]; events: TicketEvent[] };`

### `client/src/pages/tickets/TicketConversationPanels.tsx`

- L2 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { Attachment, Comment, TicketEvent } from "./TicketConversationApi";`
- L95 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{comments?.length === 0 && (`

### `client/src/pages/transactionjournal/components/CrossCompanyVoucherPreview.tsx`

- L2 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { VoucherNoteItem } from "@shared/voucherNoteItems";`

### `client/src/pages/unified-accounting-rollout/UnifiedAccountingReadinessCard.tsx`

- L43 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `Structural checks passed. Independent CI, financial and security evidence must still be reviewed before`

### `client/src/pages/unified-accounting-rollout/UnifiedAccountingRollout.tsx`

- Phase 6 E+P+S: Keep separate reviewer and evidence, protected policy transition.
- L174 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Admin/Owner access. An Owner cannot promote a pilot using their own technical signoff. Evidence`
- L189 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidenceReference.trim().length < 12 ||`
- L190 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reviewNotes.trim().length < 10 ||`
- L199 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L221 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={revokeReason.trim().length < 10 || revoke.isPending}`

### `client/src/pages/unified-accounting-rollout/UnifiedAccountingRolloutCardSection.tsx`

- Phase 6 E+P+S: Keep separate reviewer and evidence, protected policy transition.
- L46 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L54 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L65 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation !== "APPROVE PILOT" ||`
- L66 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `policyReason.trim().length < 10 ||`
- L77 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation !== "RETURN READ ONLY" ||`
- L78 P6 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `policyReason.trim().length < 10 ||`

### `client/src/pages/unified-accounting-rollout/useUnifiedAccountingRolloutState.tsx`

- L192 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L200 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/unified-rental/UnifiedRentalAccounting.tsx`

- Phase 4 R: Confirm exact link removal; preserve payment and historic as-of constraints.
- L206 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Label>Required reason for removing a linked allocation</Label>`
- L207 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/unified-rental/UnifiedRentalExpenseRow.tsx`

- Phase 4 R: Confirm exact link removal; preserve payment and historic as-of constraints.
- L36 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!voidReason.trim() || voidLink.isPending || !!asOf}`

### `client/src/pages/unified-rental/useUnifiedRentalAccountingState.tsx`

- L76 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: note.trim() || null,`
- L200 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/vouchers/intercompanyVoucherFields.tsx`

- L64 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L73 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/pages/vouchers/IntercompanyVoucherHistory.tsx`

- Phase 4 E+C+D: Retain independent real cash reversal attestations and date, no automatic factual claims.
- L81 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reversingId == null || !sourceReversed || !destReversed || reason.trim().length < 3) {`
- L82 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Confirm both real cash reversals and document the reason.");`
- L87 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L163 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{entry.status === "confirmed" && (`
- L201 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L220 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={reverse.isPending || !sourceReversed || !destReversed || reason.trim().length < 3}`

### `client/src/pages/vouchers/journalform/JournalEntriesEditor.tsx`

- L148 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea {...field} placeholder="Additional notes..." rows={3} data-testid="input-journal-notes" />`

### `client/src/pages/vouchers/journalform/useJournalFormSubmit.ts`

- L80 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// template only when the user confirms it (OK); Cancel posts it as entered.`
- L81 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if ((error as { code?: unknown } | null)?.code !== "GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM") throw error;`
- L85 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Use template",`

### `client/src/pages/vouchers/journalform/utils.ts`

- L23 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `client/src/pages/vouchers/stock-adjustment-form/StockAdjustmentFormView.tsx`

- L180 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/vouchers/stock-transfer-form/dialogs/ImportTransferExcelDialog.tsx`

- L139 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/vouchers/stock-transfer-form/dialogs/SaveAsRevisionDialog.tsx`

- L97 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/vouchers/stock-transfer-form/RetailTransferLinesCard.tsx`

- L135 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<textarea`

### `client/src/pages/vouchers/stock-transfer-form/RetailVoucherTransferForm.tsx`

- L215 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim() || undefined,`

### `client/src/pages/vouchers/stock-transfer-form/StockTransferFooterAndDialogs.tsx`

- L105 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/pages/vouchers/stock-transfer-form/useStockTransferFormMutations.ts`

- L192 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: data.notes?.trim() || \`Stock transfer to ${destLoc?.name || ""}\`,`
- L232 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: data.notes?.trim() || \`Stock transfer to ${destLoc?.name || ""}\`,`

### `client/src/pages/vouchers/stock-transfer-form/useStockTransferFormSubmit.ts`

- L101 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: transferRevisionNote.trim() || null,`

### `client/src/pages/vouchers/stockadjustmentform/utils.ts`

- L21 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `client/src/pages/vouchers/stocktransferform/utils.ts`

- L22 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `client/src/pages/vouchers/useNormalIntercompanyVoucher.tsx`

- Phase 4 E+C: Preserve actual transfer evidence, both sides, date and cash accounts.
- L130 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Preserve the server's actual reason (for example missing finance access).`
- L141 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!selectedCash || !reference.trim() || !evidence.trim() || !confirmed) {`
- L146 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reference.trim().length < 5 || evidence.trim().length < 8) {`
- L149 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.trim().length < 3) throw new Error("Enter a short transfer reason.");`
- L153 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmationEvidence: evidence.trim(),`
- L154 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L233 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Checkbox checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)} />`

### `client/src/pages/vouchers/useVoucherFxWalletPayment.ts`

- L213 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Asks the user to confirm the wallet payment; false when it must not be posted. */`
- L264 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Post Payment",`

### `client/src/pages/vouchers/useVoucherSaveMutation.ts`

- L121 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const autoDesc = formData.notes?.trim()`
- L122 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `? formData.notes.trim()`

### `client/src/pages/vouchers/voucherTypes.ts`

- L85 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L108 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L126 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L143 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `client/src/pages/vouchersPageSupport.ts`

- L11 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type VoucherTab = "payment" | "receipt" | "journal" | "transfer" | "transferorder" | "adjustment" | "creditnote";`

### `client/src/pages/VouchersWorkspace.tsx`

- L67 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{!shell.isPOS && shell.canShowVoucherTab("creditnote") && shell.activeTab === "creditnote" && (`
- L71 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `editVoucherId={shell.activeTab === "creditnote" ? editor.editVoucherId : null}`

