# Full source sweep — shared-ui

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 1135 source files, 175 marker-bearing files, 576 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `client/src/app/offlineWorkspaceAvailability.ts`

- L1 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Saved data is not an authenticated session and must never replace a confirmed sign-out. */`

### `client/src/AppHelpers.tsx`

- L56 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (prefs && prefs.showNotesPanel === false) return null;`

### `client/src/components/AdminAuthDialog.tsx`

- L41 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `title="Admin Authorization Required"`
- L45 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Authorize"`
- L46 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={!canSubmit}`

### `client/src/components/AdminOverrideDialog.tsx`

- L20 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* AdminOverrideDialog — verifies admin credentials against`
- L41 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L74 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `title="Admin Authorization Required"`
- L77 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `? \`"${actionLabel}" requires admin access. Please enter admin credentials to proceed.\``
- L78 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `: "This action requires admin access. Please enter admin credentials to proceed."`
- L82 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={verifyMutation.isPending ? "Verifying..." : "Confirm"}`
- L83 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmDisabled={!recordChanges.allowed || !username.trim() || !password}`

### `client/src/components/BaleWeightEditDialog.tsx`

- L37 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/components/chat-widget/chatResponseDrafts.ts`

- L5 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { ChatActionsState } from "./useChatSendAndConfirmActions";`
- L124 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Action logging is analytics only; the confirmed voucher must still be reported to the chat.`
- L138 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// destination locations are required" 400 the assistant couldn't explain.`

### `client/src/components/chat-widget/POImportDraftCard.tsx`

- L49 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// A USD-base / ZMW-display company must confirm the invoice currency; the`
- L51 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const requiresCurrencyConfirmation = selectedCompany?.displayCurrency?.toUpperCase() === "ZMW";`

### `client/src/components/chat-widget/StockAdjustmentConfirmCard.tsx`

- L215 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button size="sm" onClick={handleConfirm} disabled={isSubmitting} data-testid="button-confirm-stock-adj">`

### `client/src/components/chat-widget/TransferContainerCards.tsx`

- L44 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// matching locations — that state must never reach the confirm API. Guard`
- L120 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L259 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? "This draft is missing a valid source and/or destination location and can't be confirmed."`

### `client/src/components/chat-widget/useChatActions.ts`

- L4 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { useChatSendAndConfirmActions, type ChatActionsState } from "./useChatSendAndConfirmActions";`
- L33 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: resolved.notes || \`${adjType} voucher\`,`

### `client/src/components/ConfirmationDialog.tsx`

- L13 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText?: string;`
- L20 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText?: string;`
- L28 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText,`
- L39 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={confirmText}`
- L69 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText="Delete"`

### `client/src/components/ConfirmDialog.tsx`

- Phase 7 P+R: Keep shared APIs for true input/security cases; migrate specific routine callers, never globally disable confirmation requirements.
- L19 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ConfirmDialogTone = "default" | "destructive" | "warning";`
- L27 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText?: string;`
- L33 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `requirePhrase?: string;`
- L34 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `doubleConfirm?: { title: string; description?: React.ReactNode; confirmText?: string };`
- L56 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText = "Confirm",`
- L62 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `requirePhrase,`
- L78 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `restoreCancelFocusRef.current = !value && returnFocusOnCancel && reason === "cancel";`
- L112 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `const phraseMatches = !requirePhrase || phrase.trim() === requirePhrase.trim();`
- L117 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (doubleConfirm && stage === 1) {`
- L145 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const second = stage === 2 ? doubleConfirm : undefined;`
- L149 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const primaryLabel = second ? (second.confirmText ?? confirmText) : confirmText;`
- L216 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `{!showSecond && requirePhrase && (`
- L219 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `Type <span className="font-mono font-semibold">{requirePhrase}</span> to confirm`
- L221 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L244 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={isLoading || !phraseMatches || !!confirmDisabled}`

### `client/src/components/ConfirmHost.tsx`

- Phase 7 P+R: Keep shared APIs for true input/security cases; migrate specific routine callers, never globally disable confirmation requirements.
- L7 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `*   const reason = await promptText({ title: "Reason", minLength: 5 });`
- L12 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `* false and promptText resolves null, the same as cancelling.`
- L15 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { ConfirmDialog, type ConfirmDialogTone } from "@/components/ConfirmDialog";`
- L23 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText?: string;`
- L26 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** The user must type this phrase exactly before confirming. */`
- L27 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `requirePhrase?: string;`
- L40 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText?: string;`
- L48 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `| { id: number; kind: "prompt"; options: PromptTextOptions; resolve: (value: string | null) => void };`
- L70 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* The title and description are fixed, translated sentences; \`confirmText\``
- L74 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function confirmDestructive(confirmText: string, details?: ConfirmActionOptions["details"]): Promise<boolean> {`
- L78 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText,`
- L84 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `export function promptText(options: PromptTextOptions): Promise<string | null> {`
- L112 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (request.kind === "confirm") request.resolve(false);`
- L138 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (current.kind === "confirm") current.resolve(confirmed);`
- L139 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `else current.resolve(confirmed ? answer.trim() : null);`
- L143 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (current.kind === "confirm") {`
- L152 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={options.confirmText}`
- L155 P7 P? — Trace typed text/phrase to owning action; use Confirm-only for approved routine operations; preserve actual data/security. `requirePhrase={options.requirePhrase}`
- L185 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText={options.confirmText}`
- L187 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDisabled={tooShort}`

### `client/src/components/ConfirmPasswordDialog.tsx`

- L12 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `interface ConfirmPasswordDialogProps {`
- L20 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function ConfirmPasswordDialog({ open, onClose, onConfirmed, action, description }: ConfirmPasswordDialogProps) {`
- L43 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await apiRequest("POST", "/api/auth/confirm-password", { password });`
- L60 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Confirm your password`
- L89 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `data-testid="input-confirm-password"`
- L98 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `data-testid="button-cancel-confirm-password"`
- L102 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `<Button type="submit" disabled={loading || !password} data-testid="button-submit-confirm-password">`

### `client/src/components/CreateMixBatchDialog.tsx`

- L243 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/components/DateJumpDialog.tsx`

- L103 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (e.key === "Enter") handleConfirm();`
- L134 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button size="sm" disabled={!isoDate} onClick={handleConfirm} data-testid="button-date-jump-go">`

### `client/src/components/EditMixBatchDialog.tsx`

- L189 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/components/EditMixBatchDialogSection.tsx`

- L184 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/components/erprunpayroll/ClosedPayrollCorrection.tsx`

- Phase 4 E: Keep payment evidence and posting amounts.
- L66 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<FormTextareaField control={form.control} name="reason" label="Reason and payment evidence" required />`

### `client/src/components/erprunpayroll/ERPRunPayrollViewSection.tsx`

- L165 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/components/erprunpayroll/useClosedPayrollCorrection.ts`

- L11 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3, "Enter at least 3 characters."),`

### `client/src/components/erprunpayroll/useERPRunPayrollMutations.ts`

- L33 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`
- L60 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`
- L77 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hs.recordChanges.allowed) throw new Error(hs.recordChanges.reason ?? "");`

### `client/src/components/FactoryEdgeOperatorConfirmDialog.tsx`

- Phase 6 E+S: Retain real password and privileged incident rationale.
- L27 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* Reason + password confirmation for the Phase 10 operator buttons. The`
- L45 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `onConfirm: (input: { reason: string; password: string }) => void;`
- L51 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const ready = reason.trim().length >= OPERATOR_REASON_MIN && password.length > 0 && !pending;`
- L69 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L103 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `onConfirm({ reason: reason.trim(), password });`

### `client/src/components/FactoryEdgeOperatorPanel.tsx`

- Phase 6 E+S: Retain real password and privileged incident rationale.
- L80 P6 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const control = loadControl(setBusy, setError, action, setConfirming, reload);`

### `client/src/components/financial/CostCenterAutomationRuleDialog.tsx`

- L40 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "Update automatic cost center mapping",`
- L212 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Label htmlFor="cost-center-rule-reason">Change Reason</Label>`
- L213 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L214 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `id="cost-center-rule-reason"`

### `client/src/components/financial/CostCenterAutomationRuleRow.tsx`

- L70 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: "Disable",`

### `client/src/components/financial/CostCenterAutomationRules.tsx`

- Phase 4 R+D: Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.
- L113 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `form.reason.trim().length >= 3;`
- L122 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "Update automatic cost center mapping",`
- L146 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: form.reason.trim(),`

### `client/src/components/financial/CostCenterEntryEditorDialog.tsx`

- L252 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/components/financial/CostCenterHistorical.tsx`

- Phase 4 R+P: Confirm exact preview and preserve preview token, scope and batch limit; assess fixed phrase under privileged policy.
- L168 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L169 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `aria-label="Type APPLY to confirm"`
- L175 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button disabled={!samePreview || confirmation !== "APPLY"} onClick={() => applyWrite.mutate()}>`

### `client/src/components/financial/CostCenterHistoricalPanels.tsx`

- L189 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Label htmlFor="historical-cc-reason">Required Audit Reason</Label>`
- L190 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/components/financial/CostCenterReportsControls.tsx`

- Phase 4 R+D: Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.
- L100 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L112 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L121 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!budgetCenter || !strictMoney.test(budgetAmount) || budgetReason.trim().length < 3 || budgetSave.isPending`

### `client/src/components/financial/useCostCenterHistoricalState.ts`

- Phase 4 R+P: Confirm exact preview and preserve preview token, scope and batch limit; assess fixed phrase under privileged policy.
- L36 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const [reason, setReason] = useState("Historical expense cost center assignment");`
- L96 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length >= 5 &&`
- L97 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length <= 500;`
- L115 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`

### `client/src/components/financial/useCostCenterReportsState.tsx`

- Phase 4 R+D: Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.
- L59 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const [budgetReason, setBudgetReason] = useState("Monthly cost center budget");`
- L133 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: budgetNotes.trim() || null,`
- L134 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: budgetReason.trim(),`

### `client/src/components/financial/useCostCenterReportsStateHelpers.ts`

- L70 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `export type BudgetRow = { id: number; costCenterId: number; month: string; amountUsd: string; notes: string | null };`

### `client/src/components/financial/VoucherCostCenters.tsx`

- Phase 4 R+D: Preserve amount/date/account rules; automatic note for routine changes where no exception evidence.
- L52 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const [reason, setReason] = useState("Allocate cost center");`
- L102 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length >= 3 &&`
- L103 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length <= 500;`
- L123 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return { reason: reason.trim(), splits };`

### `client/src/components/fiscalCloseSchema.ts`

- L9 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `client/src/components/FiscalPeriodTab.tsx`

- Phase 4 E+S: Keep authorization and reopening justification.
- L198 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `books for this period. Enter a reason; it is recorded in the audit log.`
- L201 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L214 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!reopenReason.trim() || reopenPeriodMutation.isPending}`

### `client/src/components/form-dialog/FormDialog.tsx`

- L63 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Extra reason to keep the submit button disabled (a value equal to the current one, a missing lookup). */`

### `client/src/components/form-dialog/useFormDialogController.ts`

- L93 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmText: FORM_DIALOG_TEXT.discardConfirm,`

### `client/src/components/getKeyboardErrorForReason.ts`

- L27 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return map[reason] ?? t("That field is protected and cannot be edited remotely.");`

### `client/src/components/HistoricalReplaySafetyPanel.tsx`

- L206 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(basisEvidenceByAdjustment[row.adjustmentId] ?? "").trim().length < 20`
- L219 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `basisEvidence: (basisEvidenceByAdjustment[row.adjustmentId] ?? "").trim(),`

### `client/src/components/ManagementPeriodLockCardParts.tsx`

- Phase 4 E+S: Retain period scope and authenticated authority; keep genuine reopening justification, review routine lock reason separately.
- L33 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L74 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `<Button disabled={!preview || !reason.trim() || mutation.isPending} onClick={() => void confirmLock(lock)}>`
- L80 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!reason.trim() || mutation.isPending}`

### `client/src/components/MobileWorkspaceControls.tsx`

- L133 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `document.documentElement.dataset.userNotes === "available";`

### `client/src/components/NegativeStockFlagsCard.tsx`

- L63 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `await apiRequest("POST", \`${FLAGS_URL}/${flag.id}/resolve\`, { note: note.trim() });`
- L88 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L100 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `disabled={!note.trim() || resolve.isPending}`

### `client/src/components/netposition/FxHistoryDialog.tsx`

- L13 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { buildFxReportAccounts, hasVisibleFxResult, type FxAccountEvidence, type FxTotalRow } from "./fxReportAccounts";`

### `client/src/components/NotificationsCenter.tsx`

- L210 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/components/OfflineBanner.tsx`

- L98 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `const acknowledged = snapshot.operations.filter((item) => item.state === "acknowledged").length;`
- L266 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Old browser queues lack verified user/company identity and atomic replay evidence. They are preserved on`

### `client/src/components/OfflineColdStartGate.tsx`

- L77 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L90 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button type="submit" className="w-full" disabled={!passphrase || busy} data-testid="button-cold-start-unlock">`

### `client/src/components/OfflinePrepPanelContent.tsx`

- L103 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L130 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `disabled={vaultPassphrase.length < 12}`

### `client/src/components/OfflineSavedWorkspace.tsx`

- L66 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button disabled={busy || !selected || !passphrase} type="submit">`

### `client/src/components/OfflineTransactionDetails.tsx`

- L267 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const note = kind === "pos.sale.v1" || kind === "stock.transfer.v1" || list === "entries";`
- L291 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<textarea`

### `client/src/components/OfflineWriteStatusPanel.tsx`

- L45 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (operation.state === "acknowledged") {`

### `client/src/components/OffloadCorrectionFields.tsx`

- Phase 3 E+C: Keep local-charge evidence where required and explicit correction decision.
- L29 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input value={m.correctionReason} onChange={(e) => m.setCorrectionReason(e.target.value)} maxLength={1000} />`
- L33 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`
- L41 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<input`
- L42 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `type="checkbox"`

### `client/src/components/offloadDialogSubmit.ts`

- Phase 3 E+C: Keep local-charge evidence where required and explicit correction decision.
- L78 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.correctionReason.trim(),`
- L80 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `localChargeEvidence: input.localChargeEvidence.trim(),`
- L86 P3 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!input.canSubmitLinkedReceipt) throw new Error("Confirm the receipt or correction evidence");`

### `client/src/components/ReadOnlyRoleRouteGate.tsx`

- L40 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `decision.reason === "unverified_create" ? READ_ONLY_ROUTE_CREATE_MESSAGE : READ_ONLY_ROUTE_CHANGE_MESSAGE;`

### `client/src/components/RemoteKeyboardCaptureField.tsx`

- L3 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { ALLOWED_SPECIAL_KEYS, type KeyboardPayload } from "./getKeyboardErrorForReason";`

### `client/src/components/RemoteKeyboardControllerOverlayView.tsx`

- L46 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndEnable,`
- L182 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndEnable={confirmPasswordAndEnable}`

### `client/src/components/RemoteKeyboardPasswordForm.tsx`

- L10 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndEnable,`
- L17 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndEnable: () => Promise<void>;`
- L29 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `void confirmPasswordAndEnable();`
- L33 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `{t("Confirm your password to enable keyboard control for up to 5 minutes.")}`

### `client/src/components/remoteMouseCommandErrors.ts`

- L59 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (requestError.status === 428 || requestError.code === "MOUSE_AUTHORIZATION_REQUIRED") {`

### `client/src/components/RemoteMouseControllerOverlay.tsx`

- L17 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndAuthorize,`
- L18 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndAuthorizeCombined,`
- L82 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndAuthorize,`
- L83 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndAuthorizeCombined,`
- L106 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndAuthorize,`
- L107 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndAuthorizeCombined,`
- L164 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `void confirmPasswordAndAuthorizeCombined();`
- L168 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `{t("Confirm your password to enable mouse control for up to 5 minutes.")}`
- L249 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `void confirmPasswordAndAuthorize();`
- L253 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `{t("Confirm your password to enable mouse control for up to 5 minutes.")}`

### `client/src/components/report-builder/ImportedMappingReview.tsx`

- L108 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `/** Every edit to the sample invalidates the reviewer's acknowledgement. */`

### `client/src/components/report-builder/OriginalComparisonPanel.tsx`

- L177 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<input type="checkbox" checked={c.confirmed} onChange={(e) => c.setConfirmed(e.target.checked)} /> I confirm`
- L181 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button type="button" disabled={!c.file || !c.checks.length || !c.confirmed} onClick={() => void c.submit()}>`

### `client/src/components/report-builder/ReportDeliveryPanel.tsx`

- L207 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Only approved recipients can receive the exact validated workbook. Provider acceptance is not confirmation of`

### `client/src/components/report-builder/ReportLayoutSheetControls.tsx`

- L37 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button type="button" variant="outline" onClick={() => setConfirm(true)}>`
- L51 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Button type="button" variant="ghost" onClick={() => setConfirm(false)}>`
- L74 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Only typed source selections are accepted. Server authorization is still required; this editor does not fetch`

### `client/src/components/report-builder/ReportPreviewPanel.tsx`

- L57 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<input type="checkbox" checked={acknowledgeWarnings} onChange={(e) => onAcknowledge(e.target.checked)} /> I`
- L61 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<Button type="button" disabled={warningCount > 0 && !acknowledgeWarnings} onClick={onPublish}>`

### `client/src/components/report-builder/sourceBindingModel.ts`

- L90 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordIds && !input.allRecords) throw Error("Select explicit record IDs or confirm the complete company cohort");`

### `client/src/components/report-builder/SourceMappingSections.tsx`

- L94 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `<input type="checkbox" checked={allRecords} onChange={(e) => setAllRecords(e.target.checked)} /> Confirm`

### `client/src/components/report-builder/useEditorSession.ts`

- L81 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (!isNewVersionAck(result, version)) throw new Error("Invalid save acknowledgement");`

### `client/src/components/report-builder/useReportPreviewActions.ts`

- L50 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `/** Publication requires a quality-checked preview, permission, an unpublished draft and acknowledged warnings. */`

### `client/src/components/useChatWidgetConfirmHandlers.ts`

- L86 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// as separate cards; confirming/dismissing one only removes that one entry.`

### `client/src/components/useCreateMixBatchDialogState.tsx`

- L156 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/components/useEditMixBatchMutations.ts`

- L105 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`
- L115 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: notes.trim(),`

### `client/src/components/useFactoryArabicTranslationActionsState.ts`

- L121 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/components/useFiscalPeriodTabState.tsx`

- L260 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`

### `client/src/components/useLinkedOffloadCorrection.ts`

- Phase 3 E+C: Keep local-charge evidence where required and explicit correction decision.
- L79 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `? correctionReason.trim().length >= 3 &&`
- L81 P3 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `localChargeEvidence.trim().length >= 8 &&`

### `client/src/components/useNotificationsCenterState.ts`

- L217 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `note: "Bulk dismissed from notification center",`

### `client/src/components/useOfflinePrepPanelState.tsx`

- L93 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (vaultPassphrase.length < 12) {`
- L95 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `title: t("offlineVault.passphraseRequiredTitle"),`
- L96 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: t("offlineVault.passphraseRequiredDetail"),`

### `client/src/components/useOfflineWorkspaceSession.ts`

- L4 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { openColdStartTicket, parseVerifiedIdentityResponses } from "@/lib/offline/saveVerifiedOfflineReadBatchHelpers";`
- L41 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const facts = parseVerifiedIdentityResponses(`

### `client/src/components/useOffloadSubmission.ts`

- L39 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!form.recordChanges.allowed) throw new Error(form.recordChanges.reason ?? "");`
- L214 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");`

### `client/src/components/useRemoteKeyboardCommands.ts`

- L15 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { MAX_TRANSIENT_RETRIES, type KeyboardPayload } from "./getKeyboardErrorForReason";`
- L80 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (requestError.status === 428 || requestError.code === "KEYBOARD_AUTHORIZATION_REQUIRED") {`
- L172 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** A server request for password confirmation opens the prompt; any other failure is shown. */`
- L181 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `(requestError.status === 428 || requestError.code === "PASSWORD_CONFIRMATION_REQUIRED")`
- L191 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Enable keyboard control (after mouse control, with password confirmation when asked). */`
- L231 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const confirmPasswordAndEnable = useCallback(async () => {`
- L236 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await remoteControllerRequestJson("/api/auth/confirm-password", {`
- L245 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `: translateRemoteSupportPhase5Text("Password confirmation failed.", language)`
- L252 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return { enableKeyboard, confirmPasswordAndEnable };`

### `client/src/components/useRemoteKeyboardControlSession.ts`

- L8 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { authorizationIsFresh, type KeyboardResultView } from "./getKeyboardErrorForReason";`
- L85 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { enableKeyboard, confirmPasswordAndEnable } = useRemoteKeyboardAuthorization(options);`
- L110 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPasswordAndEnable,`

### `client/src/components/useRemoteMouseAuthorization.ts`

- L15 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** A server request for password confirmation opens the prompt; any other failure is shown. */`
- L24 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `(requestError.status === 428 || requestError.code === "PASSWORD_CONFIRMATION_REQUIRED")`
- L77 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Enable (with password confirmation when the server asks) and revoke mouse control. */`
- L111 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const confirmPasswordAndAuthorize = useCallback(async () => {`
- L116 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await remoteControllerRequestJson("/api/auth/confirm-password", {`
- L122 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setError(requestError instanceof Error ? t(requestError.message) : t("Password confirmation failed."));`
- L143 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return { authorizeMouse, confirmPasswordAndAuthorize, stopMouse };`
- L189 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const confirmPasswordAndAuthorizeCombined = useCallback(async () => {`
- L194 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await remoteControllerRequestJson("/api/auth/confirm-password", {`
- L198 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// Authorization is deliberately a separate action after password confirmation.`
- L204 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `setError(requestError instanceof Error ? t(requestError.message) : t("Password confirmation failed."));`
- L222 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return { authorizeCombined, confirmPasswordAndAuthorizeCombined };`

### `client/src/components/useRemoteMouseResultSubscription.ts`

- L57 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `}, [controlEnabled, getMouseErrorForReason, sessionId, t, setError, setLastResult]);`

### `client/src/components/UserMenu.tsx`

- L47 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const notesInMenu = appMode === "factory" && open && document.documentElement.dataset.userNotes === "available";`

### `client/src/components/UserNotesPanel.tsx`

- L124 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `void queryClient.invalidateQueries({ queryKey: [NOTES_KEY] });`

### `client/src/components/vouchers/CreditNoteItemRow.tsx`

- L7 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { CreditNoteItem } from "./CreditNoteTabTypes";`

### `client/src/components/vouchers/CreditNoteTab.tsx`

- L10 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { CreditNoteTabProps } from "./CreditNoteTabTypes";`
- L33 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`
- L71 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType={noteType}`

### `client/src/components/vouchers/CreditNoteTabCardSection.tsx`

- L26 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`
- L34 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ReturnType<typeof useCreditNoteTabState>,`
- L44 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| "noteType"`
- L52 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const creditNoteSummary = \`${items.length} items · Refund ${formatNumber(totalRefund)}\`;`
- L61 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Edit {noteType}`
- L66 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{noteType === "Credit Note" ? "Credit Note (Customer Return)" : "Debit Note"}`
- L78 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `name="noteType"`
- L84 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<SelectTrigger data-testid="select-note-type">`
- L118 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<FormLabel>{noteType === "Credit Note" ? "Refund From (Cash/Bank)" : "Receive Into"}</FormLabel>`
- L183 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea`
- L185 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `placeholder="Enter notes..."`
- L199 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{noteCurrency === "ZMW" ? "K" : "$"} {formatNumber(totalRefund, 2)}`

### `client/src/components/vouchers/CreditNoteTabTypes.ts`

- L70 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: z.enum(["Credit Note", "Debit Note"]),`
- L78 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CreditNoteFormData = z.infer<typeof creditNoteSchema>;`

### `client/src/components/vouchers/PaymentReceiptTabFields.tsx`

- L220 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Textarea {...field} placeholder="Additional notes..." rows={3} data-testid="input-notes" />`

### `client/src/components/vouchers/PaymentReceiptTabModel.ts`

- L84 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return typeof existingNotes === "string" && existingNotes.trim().length > 0;`

### `client/src/components/vouchers/useCreditNoteCartActions.ts`

- L10 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { useCreditNoteFormState } from "./useCreditNoteFormState";`
- L37 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ReturnType<typeof useCreditNoteFormState>,`
- L107 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: string;`
- L165 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `void queryClient.invalidateQueries({ queryKey: [\`/api/credit-notes/${editingVoucherId}\`] });`
- L179 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: "Credit Note",`
- L202 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `parseFloat(refundRate) || (noteCurrency === "ZMW" && noteRate ? item.avgRate * noteRate : item.avgRate);`

### `client/src/components/vouchers/useCreditNoteFormState.ts`

- L13 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CreditNoteData,`
- L14 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CreditNoteFormData,`
- L15 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CreditNoteItem,`
- L16 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CreditNoteTabProps,`
- L76 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (previousNoteCurrency.current !== noteCurrency) {`
- L100 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `enabled: !!selectedCompany?.id && noteCurrency === "ZMW" && !isEditMode && !!noteDate,`
- L106 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteCurrency === "ZMW"`
- L122 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: editData.voucher.voucherType as "Credit Note" | "Debit Note",`
- L184 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: "Credit Note",`

### `client/src/components/vouchers/useCreditNoteTabState.ts`

- L2 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type CreditNoteFormData, type CreditNoteTabProps } from "./CreditNoteTabTypes";`
- L76 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const totalRefundUsd = noteCurrency === "ZMW" ? (noteRate ? totalRefund / noteRate : 0) : totalRefund;`
- L79 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (noteCurrency === "ZMW" && (!noteRate || !Number.isFinite(noteRate) || noteRate <= 0)) {`
- L97 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `exchangeRate: noteCurrency === "ZMW" && noteRate ? String(noteRate) : undefined,`
- L103 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteCurrency === "ZMW" && noteRate ? (Number(item.refundRate) / noteRate).toFixed(6) : item.refundRate,`
- L104 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `originalCurrencyRate: noteCurrency === "ZMW" ? item.refundRate : undefined,`
- L109 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `else createCreditNoteMutation.mutate({ ...payload, noteType: values.noteType });`
- L112 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const noteType = form.watch("noteType");`
- L134 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`

### `client/src/components/vouchers/VoucherEntryInputCells.tsx`

- L61 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `<Input`

### `client/src/erp-core/ErpRecordAction.tsx`

- L17 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ permitted = true, deniedReason, disabled, title, type = "button", variant = "ghost", ...props },`

### `client/src/erp-core/erpReportExports.ts`

- L77 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* user-provided name or note as a spreadsheet formula.`

### `client/src/erp-core/index.ts`

- L45 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type { ConfirmDialogProps as ErpConfirmDialogProps } from "@/components/ConfirmDialog";`

### `client/src/hooks/getRemoteMouseFrameContentBox.ts`

- L53 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"\\b(save|submit|create|add|delete|remove|archive|restore|approve|reject|post|reverse|offload|cancel|pay|payment|receipt|transfer|send|print|whatsapp|logout|confirm|finalize|complete|import|upload|export|adjust|edit|password|permission)\\b"`

### `client/src/hooks/remote-keyboard-control-policy.ts`

- L142 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { status: "ignored", reason: "invalid-text" };`
- L155 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!key) return { status: "ignored", reason: "invalid-key" };`

### `client/src/hooks/remote-mouse-control-policy.ts`

- L257 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const reason = isUsableRemoteMouseViewport(view) ? "invalid-coordinates" : "invalid-viewport";`

### `client/src/hooks/screen-feed-capture-engine-helpers.ts`

- L81 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason = "encode-invalid-or-oversized";`

### `client/src/hooks/use-admin-override.tsx`

- L13 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* Module-level cache — when a non-admin successfully verifies admin credentials,`
- L33 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* - If a non-admin recently verified admin credentials (within 5 min), fires immediately.`

### `client/src/hooks/use-escape-back.ts`

- L13 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RegisteredHandler = { callback: EscapeHandler; confirm: EscapeHandler; priority: EscapePriority; order: number };`

### `client/src/hooks/use-password-confirmed-action.tsx`

- L2 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";`
- L9 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function usePasswordConfirmedAction() {`
- L12 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const requestPasswordConfirmation = useCallback((callback: () => void, action: string) => {`
- L16 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const PasswordConfirmationDialog = (`
- L17 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `<ConfirmPasswordDialog`
- L29 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return { requestPasswordConfirmation, PasswordConfirmationDialog };`

### `client/src/hooks/useCan.ts`

- L22 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CanReason =`
- L91 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { allowed: false, pending: false, reason: "missing_company" };`
- L185 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return "Permissions could not be verified. Refresh or contact an administrator.";`

### `client/src/hooks/useExistingRecordChangeAccess.ts`

- L13 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `isCreateOnlyVerifiedSignature,`
- L44 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `canCreate: (method, path) => !readOnly || (isCreateOnly && isCreateOnlyVerifiedSignature(method, path)),`

### `client/src/i18n/applicationTranslations.ar.ts`

- L219 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"sharedUi.confirmFallbackDescription": "راجع التفاصيل ثم أكّد هذا الإجراء أو ألغِه.",`
- L315 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"offlineVault.passphraseRequiredTitle": "عبارة مرور التشفير مطلوبة",`
- L316 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"offlineVault.passphraseRequiredDetail": "استخدم عبارة مرور فريدة من 12 حرفًا على الأقل قبل تجهيز هذا الجهاز.",`

### `client/src/i18n/applicationTranslations.fr.ts`

- L225 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"sharedUi.confirmFallbackDescription": "Vérifiez les détails, puis confirmez ou annulez cette action.",`
- L326 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"offlineVault.passphraseRequiredTitle": "Phrase secrète de chiffrement requise",`
- L327 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"offlineVault.passphraseRequiredDetail":`

### `client/src/i18n/applicationTranslations.ts`

- L221 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"sharedUi.confirmFallbackDescription": "Review the details and confirm or cancel this action.",`
- L282 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Enter the offline data passphrase set on this laptop to view the data prepared at your last sign-in. Nothing can be changed until you are connected again.",`
- L317 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"offlineVault.passphraseRequiredTitle": "Encryption passphrase required",`
- L318 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"offlineVault.passphraseRequiredDetail":`
- L323 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Required to encrypt each new preparation and unlock saved data. The passphrase is never saved. Losing it requires preparing again online. This does not enable offline sign-in.",`

### `client/src/i18n/automaticPriorityPrintingTranslations.ts`

- L289 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Removed ${removed.length} bale(s) from factory stock. Supervisor: ${actorName}. Reason: ${reason}": {`
- L290 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Removed ${removed.length} bale(s) from factory stock. Supervisor: ${actorName}. Reason: ${reason}",`
- L291 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ar: "تمت إزالة ${removed.length} بالة من مخزون المصنع. المشرف: ${actorName}. السبب: ${reason}",`
- L292 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fr: "${removed.length} balle(s) retirée(s) du stock de l’usine. Superviseur : ${actorName}. Motif : ${reason}",`

### `client/src/i18n/catalog/pos.ar.json`

- L186 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailLineAdjustDialog.reasonRequired": "السبب (مطلوب)",`
- L188 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailOrderDiscountControl.enterAValidDiscountAmountAnd": "أدخل discount amount and reason to complete the sale. صالحًا",`
- L195 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailOrderDiscountControl.reasonRequired": "السبب (مطلوب)",`

### `client/src/i18n/catalog/pos.en.json`

- L504 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailLineAdjustDialog.reasonRequired": "Reason (required)",`
- L506 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailOrderDiscountControl.enterAValidDiscountAmountAnd": "Enter a valid discount amount and reason to complete the sale.",`
- L513 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailOrderDiscountControl.reasonRequired": "Reason (required)",`

### `client/src/i18n/catalog/pos.fr.json`

- L177 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailLineAdjustDialog.reasonRequired": "Motif (obligatoire)",`
- L179 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailOrderDiscountControl.enterAValidDiscountAmountAnd": "Saisissez un(e) discount amount and reason to complete the sale. valide",`
- L186 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"pos.retailOrderDiscountControl.reasonRequired": "Motif (obligatoire)",`

### `client/src/i18n/catalog/retail.en.json`

- L38 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"retail.intake.catalogueCostNote": "* Factory catalogue price used where a bale cost is missing. A dash means no unique verified cost.",`
- L39 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"retail.intake.invoicePermission": "Voucher posting permission is required to save this supplier invoice.",`
- L55 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"retail.locationDialog.typeDeleteToConfirm": "Type DELETE to confirm",`
- L280 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"retail.retailLedgerPanel.reviewRequiredReceiptsWithMissingOr": "Review required · {invalidReceipts} receipts with missing or inconsistent posting evidence.",`
- L649 P5 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"retail.retailSupplierImportPreview.catalogCheckFailedSupplierImportCannot": "Catalog check failed; supplier import cannot be confirmed without reconciling existing items.",`

### `client/src/i18n/data/backendMessagesPhase7Translations.json`

- L408 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Permission denied. Ensure your token has the required repository write scope.",`
- L628 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Job must be validated before confirming",`
- L633 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Cannot confirm: ${job.errorRows} row(s) still have errors",`
- L893 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Username and password are required",`
- L918 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "All password fields are required.",`
- L928 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "New password and confirmation do not match.",`
- L943 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Password is required",`
- L1313 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Invalid note type. Must be 'Credit Note' or 'Debit Note'",`
- L1315 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"fr": "Type de note non valide. Il doit être « Note de crédit » ou « Note de débit »"`
- L1353 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "${noteType} created successfully",`
- L1358 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Invalid credit note ID",`
- L1373 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "${noteType} updated successfully",`
- L1958 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Gmail authentication failed: ${getErrorMessage(verifyErr)}. Check your Gmail address and App Password in settings.",`
- L1993 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Daily ZIP sent to WhatsApp — ${names.length} companies${rangeLabel}${skippedNote}.",`
- L2244 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Confirm your password before enabling remote support rollout.",`

### `client/src/i18n/data/mainCatchUpTranslations.json`

- L2478 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Correction reason (required)",`
- L2578 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "${confirmed.length} processed; some payments need attention",`
- L4393 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Review evidence required for ${c.containerNumber}",`
- L4433 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Capture and verify the complete review above, and resolve any accounting or identity holds. The transfer stays locked until both full-group previews are valid.",`
- L4548 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Enter the documented cutover reason and click Preview supplier transfer journals above to unlock Phase 4.",`
- L5623 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Missing original parent review or evidence",`
- L5638 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Missing original credit review or evidence",`
- L5673 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Stock movement evidence must be partitioned",`
- L5753 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Conflicting supplier tax IDs require separate identity review",`
- L5808 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Historical conversion accounting policy evidence missing",`
- L5918 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Historical conversion evidence missing",`
- L5958 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Missing current account evidence: ${companyId}:${id}",`
- L6528 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Verified open linked PO and adjustment evidence required",`
- L6763 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Historical single-PO cost evidence required",`
- L6808 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Original historical freight evidence is invalid",`
- L6818 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Original converted PO evidence missing",`
- L6878 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "A reason is required",`
- L7068 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Complete historical-periodic receipt evidence is required",`
- L7273 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Missing or unsupported linked receipt stock evidence",`
- L7278 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Invalid linked receipt stock evidence",`
- L7283 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Invalid or duplicated linked receipt stock evidence",`
- L7383 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Receipt stock evidence is missing or duplicated",`
- L10243 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Excel export permission required",`
- L10533 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Voucher posting permission is required for invoice sack imports",`

### `client/src/i18n/data/phase3RemainingTranslations.json`

- L719 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "${result.saved} price${result.saved !== 1 ? \"s\" : \"\"} saved.${backfillNote}",`
- L1099 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "A stable request identity is required for this accounting operation.",`
- L1109 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "A V8 apply authorization token is required. Re-run Prepare.",`
- L1110 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"ar": "A V8 apply authorization token is required. استعدوا",`
- L2364 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Admin action. Provide a reason to reopen this dispatched ride.",`
- L2369 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Admin authorization required",`
- L2374 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Admin Authorization Required",`
- L2379 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Admin authorization required for this action.",`
- L2384 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Admin authorization required to create products",`
- L4814 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Bale ${bale.referenceNumber} is already assigned to v3 load \"${otherV3.loadName}\". Scan again to confirm.",`
- L6554 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Cannot resolve commission FX for ${effCommCcy}: container FX rate is not confirmed.",`
- L7574 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "CLOSE_REASON_REQUIRED",`
- L7575 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"ar": "CLOSE REASON REQUIRED",`
- L7939 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Company name confirmation must match exactly: \"${sourceComp.name}\"",`
- L8144 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Confirm New Password",`
- L8179 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Confirmation is required before applying the snapshot backfill",`
- L8209 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "confirmationToken is required for confirm=true",`
- L8214 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "confirmationToken required",`
- L9634 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Current password and new password are required",`
- L11414 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Dry run: ${changes.length} bale(s) across ${allBatches.length} batch(es) would change. Re-submit with { confirm: true } to apply.",`
- L11419 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Dry run: ${changes.length} of ${allRawStock.length} raw stock record(s) would change. Re-submit with { confirm: true } to apply.",`
- L12304 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Edit reason is required",`
- L12539 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Employee or linked account has a non-zero balance. Admin confirmation required.",`
- L12894 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Enter notes...",`
- L13179 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Confirm the worker's credited production, assigned target, extra bales and USD amount.",`
- L17509 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Historical Replay verification record does not match the current algorithm and stored fingerprint.",`
- L18469 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Invalid confirmation token: ${getErrorMessage(error)}",`
- L19584 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Job must be confirmed before posting",`
- L21969 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Modify the entry details. A reason is required for the audit trail.",`
- L22589 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "New password and confirmation must be identical.",`
- L22594 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "New password is required",`
- L27154 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Order verified for customer: ${loadingCustomer?.legalName || \"Customer\"}",`
- L27159 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Order verified for customer: ${verifyCustomer?.legalName || \"Customer\"}${notes ?",`
- L27160 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"ar": "Order verified for customer: ${verifyCustomer?.legalName || \"Customer\"}${notes ?",`
- L27161 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"fr": "Order verified for customer: ${verifyCustomer?.legalName || \"Customer\"}${notes ?"`
- L27839 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Password changes require a connection",`
- L29064 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "POS role requires an assigned location",`
- L29069 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "POS roles require an assigned location",`
- L30814 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "reason is required to reopen a dispatched ride",`
- L31539 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Removed ${result.removed.length} bale(s) from stock. Supervisor: ${supervisorUsername}. Reason: ${reason || \"N/A\"}",`
- L31659 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "REOPEN_REASON_REQUIRED",`
- L31660 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"ar": "REOPEN -REASON -REQUIRED",`
- L32024 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Required reason",`
- L32694 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "rowNote must be a string",`
- L35144 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "statementNote must be a string",`
- L35934 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Supervisor credentials are required",`
- L38804 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Type \"MERGE\" to confirm",`
- L38806 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"fr": "Type \"MERGE\" à confirmer"`
- L39799 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Username and password are required.",`
- L40544 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Waste disposal ${dispatchNumber}: ${result.bales.length} bale(s), ${result.totalWeightKg.toFixed(1)} kg written off.${notes ? \" \" + notes : \"\"}",`
- L42546 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Reopening removes the closing journal, restores the income and expense opening balances, and unlocks the books for this period. Enter a reason; it is recorded in the audit log.",`
- L42551 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "A reason is required to reopen a fiscal period",`
- L42626 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Enter a meaningful reason for this setup change (at least 5 characters):",`
- L43256 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Missing confirmed USD exchange rate for ${cc}",`
- L43936 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "A restoration reason of up to 500 characters is required",`
- L43986 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Reason for reversal (required)",`
- L44006 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Select a conversion and provide a reversal reason (max 500 characters)",`
- L44746 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Required Audit Reason",`
- L44816 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Type APPLY to confirm",`
- L46366 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Reason for cancelling a match (required)",`
- L46521 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Required reason for removing a linked allocation",`
- L46791 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Type POLICY CHANGE to confirm",`
- L47346 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Retail system journals, adjustment/credit-note and Transfer Order vouchers cannot be created manually.",`
- L48006 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Reason for permission change (required)",`
- L48806 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Permissions could not be verified. Try again shortly.",`

### `client/src/i18n/data/reportsExportsPhase6Translations.json`

- L1898 P4 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "STOCK_TRANSFER_CANONICAL_EVIDENCE_UNVERIFIED: cannot verify whether this transfer already moved stock",`

### `client/src/i18n/data/sharedUiPhase3Translations.json`

- L3698 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Update Audit reason to explain why your manually entered USD amounts are correct.",`

### `client/src/i18n/data/supplierPartnerPhase4Translations.json`

- L653 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Type the source company name exactly to confirm:",`
- L938 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Company name confirmation must match exactly: \"${sourceCompany.name}\"",`
- L958 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Invalid rollback confirmation",`

### `client/src/i18n/data/wave8ReleaseTranslations.json`

- L748 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Admin or Owner authorization required to end a worker contract.",`
- L1553 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Confirmation is required",`
- L1798 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "This container's purchase orders are in a currency other than USD with no confirmed exchange rate: under perpetual inventory the stock cannot be valued, so the offload is refused. Record the purchase orders in USD first.",`
- L1803 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "This sale is in a currency with no confirmed exchange rate on or before its date. Enter the factory exchange rate for that currency first.",`
- L2113 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "This invoice is in a currency with no confirmed exchange rate on or before its date. Enter the factory exchange rate for that currency first.",`
- L2198 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "This factory document is in a currency with no confirmed exchange rate on or before its date. Enter the dated factory exchange rate for that currency first.",`
- L2208 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "This reason cannot be used for this cash movement direction.",`
- L2303 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "A reason is required to reverse a voucher.",`
- L2513 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "Retail shift #${input.shift.id} ${input.movement.movementType} · ${input.target.reasonCode}",`
- L2838 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"en": "A reason of at least 10 characters is required to reverse the backfill of this company.",`

### `client/src/i18n/factoryInsuranceTranslations.ts`

- L81 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Type ${CLEAR_CONFIRMATION} to confirm": {`
- L82 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Type ${CLEAR_CONFIRMATION} to confirm",`

### `client/src/i18n/finalCloseoutTranslations.ts`

- L87 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Cost-price and total-value permission is required to retry this report.": {`

### `client/src/i18n/glossary/terminology.json`

- L2 P7 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"description": "One Arabic and one French term per English source. Every catalog entry under client/src/i18n with this English text must use these words; scripts/audit-i18n-terminology.mjs enforces it and --write applies it. Seeded 2026-12-`

### `client/src/i18n/intercompanyContainerTradingTranslations.backend.ts`

- L14 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Financial edit permission required",`
- L137 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Manual allocation exceeds confirmed payment; overage must remain credit",`
- L205 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `en: "A destination PO line lacks verified stock identity or exact USD value",`
- L215 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Confirmed landed cost and goods must be positive",`
- L235 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Confirmed charge must be a non-negative USD amount in cents",`

### `client/src/i18n/intercompanyContainerTradingTranslations.ts`

- L4 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phrase = { en: string; ar: string; fr: string };`
- L161 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Cannot access the verified partner accounts. Check company permissions.",`
- L403 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `en: "Enter confirmed charge evidence for",`
- L559 P4 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `en: "Enter a short transfer reason.",`

### `client/src/i18n/intercompanyVoucherTranslations.ts`

- L6 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Normal supplier payments stay in this company. A confirmed Properties-to-ERP cash or bank transfer must use the separate Intercompany Transfer voucher type.",`
- L13 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Only confirm money that actually moved on both sides. The same transfer reference cannot be posted twice for a company pair. A remaining amount not assigned to a purchase order stays as unapplied credit, not another cash movement.",`
- L48 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Les paiements normaux aux fournisseurs restent dans cette société. Un transfert bancaire ou en espèces confirmé entre Propriétés et ERP doit utiliser le type Virement intersociétés.",`

### `client/src/i18n/propertiesContainerIntercompanyTranslations.ts`

- L9 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `unauthorized: "Intercompany financial actions require Owner, Admin or Developer permissions.",`

### `client/src/i18n/propertiesPoImportTranslations.ts`

- L11 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `missingChargeEvidence: "Confirmed container charges require an evidence reference for",`
- L40 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidencePlaceholder: "Reference required when confirming charges",`
- L79 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Missing ERP items will be created from verified Properties stock with zero opening quantity and value when you confirm the import.",`

### `client/src/i18n/remoteSupportPhase5Translations.ts`

- L19 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `en: "Confirm your password to enable mouse control for up to 5 minutes.",`
- L51 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `en: "Password confirmation failed.",`
- L197 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `en: "Confirm your password before enabling mouse control.",`

### `client/src/i18n/remoteSupportPhase6Translations.ts`

- L10 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `en: "Confirm your password to enable keyboard control for up to 5 minutes.",`
- L71 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `en: "Confirm your password before enabling keyboard control.",`

### `client/src/i18n/reportBuilderTranslations.ts`

- L358 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ en: "Invalid numeric evidence", ar: "دليل رقمي غير صالح", fr: "Preuve numérique non valide" },`
- L372 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `{ en: "Invalid save acknowledgement", ar: "تأكيد الحفظ غير صالح", fr: "Accusé d’enregistrement non valide" },`

### `client/src/i18n/retailFinancialTranslations.ts`

- L57 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{ en: "Enter an amount and reason", ar: "أدخل مبلغًا وسببًا", fr: "Saisissez un montant et un motif" },`

### `client/src/i18n/retailSackFactoryMessages.ts`

- L206 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Frozen physical bale evidence is missing or ambiguous",`

### `client/src/i18n/retailSackMovementMessages.ts`

- L194 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Missing location asset evidence for offloaded pieces",`
- L205 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Missing transfer evidence for sack location",`

### `client/src/i18n/retailSackSalesMessages.ts`

- L80 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Original offload evidence is missing",`

### `client/src/i18n/retailSackSettlementMessages.ts`

- L45 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Payment cannot precede its confirmed receipt",`
- L96 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Duplicate or invalid paired cash reversal evidence",`
- L201 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Pending sack payable evidence is missing",`
- L277 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Missing confirmed supplier payable evidence",`

### `client/src/i18n/retailSackUiMessages.ts`

- L51 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Opening voucher permission is required.",`
- L461 P5 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `en: "Confirm the supplier accepted the reversal and no payment or advance needs allocation. All pieces must be on hand. The system removes them from their current locations and reverses the related journals. Return and restock sold pieces f`

### `client/src/i18n/retailWave2Translations.ts`

- L233 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{ en: "Reason (required)", ar: "السبب (مطلوب)", fr: "Motif (obligatoire)" },`
- L396 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `en: "A reason is required for the whole-sale discount",`
- L460 P5 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `en: "A reason is required for every discount or price override",`

### `client/src/i18n/sharedInterfaceTranslations.ts`

- L607 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `en: "Enter a valid discount amount and reason to complete the sale.",`
- L612 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `en: "Enter a valid whole-sale discount and reason",`

### `client/src/lib/appBootstrap.ts`

- L23 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** A confirmed 401: the visitor is signed out. */`

### `client/src/lib/createOnlyRequestGuard.ts`

- L10 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { isCreateOnlyRole, isCreateOnlyVerifiedSignature } from "@shared/createOnlyRolePolicy";`
- L37 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return !isCreateOnlyVerifiedSignature(verb, path);`

### `client/src/lib/db.ts`

- L39 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// Legacy rows have no verified per-user identity or universal exactly-once`

### `client/src/lib/dbHelpers.ts`

- L211 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (c.conflictReason === undefined) c.conflictReason = c.serverResponse || "";`

### `client/src/lib/deploymentReadRecovery.ts`

- L52 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");`

### `client/src/lib/factoryApi.ts`

- L217 P2 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("An earlier save is unconfirmed. Reconnect and verify it before trying again.");`

### `client/src/lib/fxRevaluationSummary.ts`

- L35 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const unresolvedNote = unresolved.length`

### `client/src/lib/labelHtml.ts`

- L157 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.print-note { text-align: center; font-size: 9pt; color: #666; padding: 4px; background: #fffbe6; border-bottom: 1px solid #eee; }`
- L227 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.print-note { text-align: center; font-size: 9pt; color: #666; padding: 4px; background: #fffbe6; border-bottom: 1px solid #eee; }`
- L295 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.print-note { text-align: center; font-size: 9pt; color: #666; padding: 4px; background: #fffbe6; border-bottom: 1px solid #eee; }`

### `client/src/lib/offline/browserCapture.ts`

- L99 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return verifiedBrowserActor(signedInUser);`

### `client/src/lib/offline/browserSync.ts`

- L92 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { patch: { state: "pending", attempts, lastError: "OFFLINE_SIGN_IN_REQUIRED" }, stop: "signed-out" };`
- L167 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `// A late acknowledgement must never replace a newer lease or decision.`

### `client/src/lib/offline/browserSyncHelpers.ts`

- L201 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `lastError: code === "OFFLINE_BROWSER_SALE_UNCONFIRMED" ? "OFFLINE_DELIVERY_UNCERTAIN" : code,`

### `client/src/lib/offline/browserSyncProtocol.ts`

- L38 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `* An acknowledgement and a discard must prove the same identity. An earlier`

### `client/src/lib/offline/browserTransactionMessages.ts`

- L65 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Posting is unconfirmed. Retry the same entry without entering it again.",`

### `client/src/lib/offline/browserTransactionScope.ts`

- L16 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { unlockedVault, verificationVersion, verifiedTransactionIdentity } from "./saveVerifiedOfflineReadBatch";`
- L29 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function verifiedBrowserActor(signedInUser: unknown): BrowserActor | null {`
- L40 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `!verifiedTransactionIdentity(scope)`
- L61 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const identity = verifiedTransactionIdentity(actor);`
- L97 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// vault. It still requires a fresh live identity, exact till and company,`
- L113 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const identity = verifiedTransactionIdentity(actor);`
- L154 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const identity = verifiedTransactionIdentity(actor);`

### `client/src/lib/offline/durableOutbox.ts`

- L141 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `* Results are never silently deleted. Missing acknowledgements retry with the`
- L162 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (candidate.state === "acknowledged") continue;`
- L174 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `parent.state !== "acknowledged"`
- L226 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (outcome === "acknowledged") {`

### `client/src/lib/offline/edgeOperatorStatus.ts`

- L68 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `pausedReason: typeof control.reason === "string" ? control.reason : null,`

### `client/src/lib/offline/offlineCoverage.ts`

- L191 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "It talks to an outside service that cannot be reached offline.",`
- L197 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: "Users, permissions and settings must change in one place only, so they need the cloud.",`
- L205 P7 R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: "Payroll, rentals and month-end accounting can wait for the connection and must not conflict.",`

### `client/src/lib/offline/offlineReadCacheFindColdStartTicket.ts`

- L52 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// vault key. It holds the identity responses of that verification and expires`

### `client/src/lib/offline/offlineReadPolicy.ts`

- L54 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(reason === "network" || reason === "sw-offline")`

### `client/src/lib/offline/offlineReadScopeChecks.ts`

- L28 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** A ticket may be sealed only when the live scope, unlocked vault and verified identity agree. */`

### `client/src/lib/offline/operationContract.ts`

- L2 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `export type OfflineOutcome = "acknowledged" | "paused" | "retry" | "conflict" | "rejected";`
- L3 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `export type OfflineOperationState = "pending" | "sending" | "acknowledged" | "conflict" | "rejected" | "needs_review";`
- L224 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/^(?:password|passwd|pwd|oldPassword|currentPassword|newPassword|confirmPassword|managerPassword|supervisorPassword|passwordHash|authorization|apiKey|apiToken|accessToken|refreshToken|clientSecret|secret|cvv|cardNumber|pin)$/i;`

### `client/src/lib/offline/saveVerifiedOfflineReadBatch.ts`

- L31 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `parseVerifiedIdentityResponses,`
- L35 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `type VerifiedIdentityFacts,`
- L43 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** The identity responses of the last live verification (memory only; sealed into the ticket). */`
- L44 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `let lastVerifiedIdentity: (OfflineReadActor & { identity: ColdStartIdentity }) | null = null;`
- L47 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function verifiedTransactionIdentity(actor: OfflineReadActor): ColdStartIdentity | null {`
- L49 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `!lastVerifiedIdentity ||`
- L50 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `!isSameOfflineReadActor(lastVerifiedIdentity, actor) ||`
- L56 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return lastVerifiedIdentity.identity;`
- L111 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `lastVerifiedIdentity = null;`
- L129 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `lastVerifiedIdentity = null;`
- L145 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** The live identity responses a verification reads, or null when any request failed. */`
- L169 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `{ userId, userActive, assigned }: VerifiedIdentityFacts,`
- L187 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const facts = parseVerifiedIdentityResponses(user, selected, assignments, companyId);`
- L201 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `lastVerifiedIdentity = {`
- L227 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const lifetime = passphrase !== undefined ? COLD_START_WINDOW_MS : MAX_OFFLINE_READ_AGE;`
- L230 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (passphrase !== undefined) {`
- L274 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const identity = lastVerifiedIdentity;`
- L384 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const facts = parseVerifiedIdentityResponses(user, selected, assignments, actor.companyId);`
- L390 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// location, station or other access-bearing identity changed, require fresh`
- L392 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const previous = lastVerifiedIdentity?.identity;`
- L413 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `lastVerifiedIdentity = { ...actor, identity };`

### `client/src/lib/offline/saveVerifiedOfflineReadBatchHelpers.ts`

- L49 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function parseVerifiedIdentityResponses(`
- L63 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export type VerifiedIdentityFacts = ReturnType<typeof parseVerifiedIdentityResponses>;`
- L111 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (passphrase !== undefined) {`

### `client/src/lib/offline/scopedOfflinePrep.ts`

- L180 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (reason === "OFFLINE_PREP_CANCELLED" || signal?.aborted) {`
- L361 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (signal?.aborted || reason === "OFFLINE_PREP_CANCELLED") throw offlineError("OFFLINE_PREP_CANCELLED");`
- L369 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (reason === "OFFLINE_PREP_HTTP_403" && dataset.packId !== "shared") {`
- L403 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason === "OFFLINE_PREP_HTTP_401" ||`
- L404 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(reason === "OFFLINE_PREP_HTTP_403" &&`

### `client/src/lib/offline/secureSnapshotVault.ts`

- L102 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof passphrase !== "string" ||`
- L103 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `passphrase.length < 12 ||`
- L104 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `passphrase.length > MAX_SECRET_LENGTH ||`
- L105 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `!passphrase.trim()`
- L107 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw offlineError("OFFLINE_VAULT_PASSPHRASE_INVALID");`

### `client/src/lib/offline/syntheticPreviewAutoPreparation.ts`

- L136 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const result = await runScopedOfflinePrep(actor.companyId, () => undefined, companyType, passphrase);`

### `client/src/lib/offline/syntheticPreviewDevice.ts`

- L3 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type SealedDevicePassphrase = { version: 1; iv: string; body: string };`
- L42 P7 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return passphrase.length >= 32 ? passphrase : null;`

### `client/src/lib/offline/voucherCapture.ts`

- L28 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (stored?.state === "acknowledged") {`

### `client/src/lib/offline/voucherSyncStatus.ts`

- L27 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (operation.state !== "acknowledged" || !proof || typeof proof !== "object") return "local-only";`
- L34 P4 U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `VALID_PROOF[candidate.state as Phase9Evidence["state"]] !== candidate.evidence`

