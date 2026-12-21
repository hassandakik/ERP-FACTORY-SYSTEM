# Full source sweep — services

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 1864 source files, 495 marker-bearing files, 1437 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `server/services/inventory/historical-sales-cost-repair/reverseHistoricalInventoryMovement.ts`

- L63 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L74 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L90 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L100 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L108 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L124 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: candidates.length === 0 ? "MOVEMENT_INVERSE_INVALID" : "MOVEMENT_INVERSE_NOT_UNIQUE",`
- L130 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L141 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L193 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: candidates.length === 0 ? "MOVEMENT_INVERSE_INVALID" : "MOVEMENT_INVERSE_NOT_UNIQUE",`

### `server/services/inventory/historical-sales-cost-repair/rewindMovementState.ts`

- L84 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence === "legacy" &&`
- L112 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const branchable = movement.evidence === "canonical" && isLiveRateIssueWithUnpinnedRate(movement);`
- L134 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `else if (alternateReversed.reason === "COST_MEMORY_IRREVERSIBLE") finished.push(alternate);`
- L150 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `} else if (!reversed.reversible && reversed.reason === "MOVEMENT_INVERSE_INVALID" && surviving.length > 0) {`

### `server/services/inventory/historical-sales-cost-repair/splitRecoveredMergeOpenings.ts`

- L33 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { buildPriorCanonicalCostMemoryRateHints } from "./historicalSalesCostRepairEvidence";`
- L91 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (movement.evidence === "canonical") befores.push(...historicalIssueInverseCandidates(stateAfter, movement));`
- L106 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`Cannot rewind kept item movement ${movement.movementId}: ${lastReason}\``
- L228 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `detail: \`Cannot rewind source movement ${movement.movementId}: ${reversed.reason}\`,`

### `server/services/inventory/historical-sales-cost-repair/verifyDryRunCompanyCheckpoint.ts`

- L35 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Awaited<ReturnType<typeof collectDryRunCompanyEvidence>>,`

### `server/services/inventory/historicalSalesCostRepairStartup.ts`

- L137 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: String(process.env.HISTORICAL_SALES_COST_REPAIR_ROLLBACK_CONFIRMATION ?? "").trim(),`
- L175 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: String(process.env.HISTORICAL_SALES_COST_REPAIR_PARTIAL_CONFIRMATION ?? "").trim(),`

### `server/services/inventory/inventoryValuationRepairPlan.ts`

- L60 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* 6 must re-check the snapshot and exact historical evidence before any write.`
- L68 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `expectedRate !== null && evidence.currentQuantity > 0 ? roundMoney(evidence.currentQuantity * expectedRate) : null;`
- L70 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `expectedValueEstimate === null ? null : roundMoney(expectedValueEstimate - evidence.currentValue);`
- L80 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `} else if (evidence.firstPostSaleRate === null) {`

### `server/services/inventory/loadVoucherNoteItems.ts`

- L3 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { VoucherNoteItem } from "@shared/voucherNoteItems";`

### `server/services/inventory/shared/creditNoteEntries.ts`

- L20 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { NoteType } from "../creditNoteInventory";`
- L24 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type NoteEntry = Omit<typeof voucherEntries.$inferInsert, "voucherId">;`
- L28 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: string | null;`
- L35 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { noteType, totalRefundAmount } = params;`
- L38 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType === "Debit Note" ? totalRefundAmount : zero,`
- L39 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType === "Credit Note" ? totalRefundAmount : zero,`
- L42 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const narration = \`${noteType} - cash ${noteType === "Credit Note" ? "refund" : "receipt"}\`;`
- L49 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function noteInventoryEntry(noteType: string, inventoryAccountId: number, valueMoved: Decimal): NoteEntry {`
- L52 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...normEntryAmounts(noteType === "Credit Note" ? valueMoved : 0, noteType === "Debit Note" ? valueMoved : 0),`
- L53 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `narration: \`Inventory ${noteType === "Credit Note" ? "restored" : "reduced"} - ${noteType}\`,`
- L68 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: NoteType;`
- L74 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { noteType, variance } = params;`
- L79 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const code = noteType === "Credit Note" ? "COGS" : "INVENTORY_REVALUATION";`
- L86 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const debitSide = noteType === "Credit Note" ? difference.isPositive() : difference.isNegative();`
- L90 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `narration: \`Stock value difference - ${noteType}\`,`
- L97 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const debitSide = noteType === "Credit Note" ? variance.isPositive() : variance.isNegative();`
- L102 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType === "Credit Note"`

### `server/services/inventory/stockTransferImportOfflineCapture.ts`

- L36 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const notes = typeof input.notes === "string" && input.notes.trim() ? input.notes : null;`

### `server/services/inventory/stockTransferJournal.ts`

- L67 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// permit negative inventory, and evidence must not impose a rule the`

### `server/services/inventory/stockTransferNarration.ts`

- L96 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = leg.notes?.trim();`

### `server/services/inventory/stockTransferWorkflowCapture.ts`

- L139 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: decision === "approve" ? null : reason,`

### `server/services/inventory/transferCanonicalAlreadyPostedGuard.ts`

- L62 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"STOCK_TRANSFER_CANONICAL_EVIDENCE_UNVERIFIED: cannot verify whether this transfer already moved stock"`

### `server/services/inventory/voucher-stock-reversal/voucherStockReversal.ts`

- L55 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `if ((voucher.voucherType === "Credit Note" || voucher.voucherType === "Debit Note") && !voucher.optional) {`
- L59 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const credit = voucher.voucherType === "Credit Note";`
- L62 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: voucher.voucherType,`
- L79 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (lines.length > 0) await tx.delete(creditNoteItems).where(eq(creditNoteItems.voucherId, voucher.id));`
- L151 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const note = voucher.voucherType === "Credit Note" || voucher.voucherType === "Debit Note";`

### `server/services/payroll/advanceDeductionReview.ts`

- L89 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ReviewContext = { tx: DbTransaction; companyId: number; actor: ReviewActor; reason: string };`
- L93 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = rawReason?.trim();`
- L97 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || reason.length > 1000) throw new PayrollServiceError(400, "A review reason is required.");`

### `server/services/payroll/closedAdvanceDeductionCorrection.ts`

- L19 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type AdvanceDeductionEvidence = {`

### `server/services/payroll/closedPayrollCorrection.ts`

- L22 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type AdvanceDeductionEvidence,`
- L36 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type WorkerDeductionEvidence,`

### `server/services/payroll/closedWorkerDeductionRefund.ts`

- L16 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `sourceRefuse("Exact USD deduction evidence is required.");`

### `server/services/payroll/erpPayrollRunUpdate.ts`

- L157 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!lockedRun || lockedRun.status !== "DRAFT" || lockedRun.date !== run.date || lockedRun.notes !== run.notes)`
- L229 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: run.notes || \`Payroll run #${runId} — ${runItems.length} workers\`,`
- L274 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined) updates.notes = notes;`

### `server/services/payroll/factoryPayrollAmounts.ts`

- L140 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined) updateData.notes = notes;`

### `server/services/payroll/factoryPayrollUpdate.ts`

- L177 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...(notes !== undefined ? { notes: { old: current.notes ?? null, new: notes } } : {}),`

### `server/services/payroll/lockReassignableDeductionTx.ts`

- L19 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = input.reason?.trim();`
- L22 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || reason.length > 1000) sourceRefuse("A reason is required.");`

### `server/services/payroll/periodPayrollReconciliation.ts`

- L78 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const missingPaymentEvidence = cashPaid.filter((row) => !row.hasDaybookPayment);`
- L102 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `missingPaymentEvidenceCount: missingPaymentEvidence.length,`
- L104 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `requiresAccountingReview: overlappingPaid.length > 0 || drafts.length > 0 || missingPaymentEvidence.length > 0,`

### `server/services/payroll/postPayrollCorrectionVoucherTx.ts`

- L9 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type AdvanceDeductionEvidence } from "./closedAdvanceDeductionCorrection";`
- L13 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type WorkerDeductionEvidence = { employeeId: number; sourceIds: number[]; before: string; after: string };`
- L30 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `advanceDeductionEvidence.some((e) => e.allocations.length > 0) ||`

### `server/services/pos/createSaleService.ts`

- L145 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notes: typeof notes === "string" && notes ? notes : null,`

### `server/services/pos/edit/closedPosPriceCorrectionState.ts`

- L76 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Evidence = ClosedSaleDelta & {`
- L140 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ClosedPosPriceError("Incomplete closed-sale correction evidence");`
- L153 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CorrectionStep = { row: Evidence; net: ReturnType<typeof toMoney>; kind: "post" | "reverse" | "replace" };`

### `server/services/pos/edit/closedPosSalePosting.ts`

- L143 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (l.valueMoved === null) throw new ClosedPosPriceError("Full rebooking requires exact historical cost evidence");`

### `server/services/pos/edit/posDaybookEditGuard.ts`

- L70 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: eligibility.reason === "disabled" ? posDaybookEditMessages.disabled : posDaybookEditMessages.date,`

### `server/services/pos/financialSalesLocationNativeTotals.ts`

- L76 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type LocationSaleEvidence = Parameters<typeof resolveNativeSaleAmount>[0] & {`

### `server/services/pos/readPosContainerItems.ts`

- L8 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Project only the POS-safe columns after the route has verified the assigned location. */`

### `server/services/remote-control-command/remoteControlCommandService.ts`

- L4 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `PASSWORD_CONFIRMATION_MAX_AGE_MS,`
- L56 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt: number | null | undefined;`
- L61 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const confirmedAt = input.passwordConfirmedAt;`
- L66 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `now - confirmedAt > PASSWORD_CONFIRMATION_MAX_AGE_MS`
- L69 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"PASSWORD_CONFIRMATION_REQUIRED",`
- L71 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"Confirm your password before enabling mouse control."`
- L79 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `expiresAt: Math.min(session.expiresAt, confirmedAt + PASSWORD_CONFIRMATION_MAX_AGE_MS),`

### `server/services/remote-control-command/remoteControlCommandServiceHelpers.ts`

- L88 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"MOUSE_AUTHORIZATION_REQUIRED",`
- L90 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"Confirm your password before enabling mouse control."`

### `server/services/remote-control-command/sanitizeRemoteMouseFrameViewport.ts`

- L44 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export const PASSWORD_CONFIRMATION_MAX_AGE_MS = 5 * 60 * 1000;`

### `server/services/remote-control-web-socket-transport/remoteControlWebSocketTransport.ts`

- L50 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"KEYBOARD_AUTHORIZATION_REQUIRED",`

### `server/services/remote-control-web-socket-transport/remoteControlWebSocketTransportControllerSession.ts`

- L139 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new RemoteMouseControlError("MOUSE_AUTHORIZATION_REQUIRED", 428, "Mouse control is not authorized.");`
- L142 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new RemoteKeyboardControlError("KEYBOARD_AUTHORIZATION_REQUIRED", 428, "Keyboard control is not authorized.");`

### `server/services/remote-keyboard-command/activeSessionForController.ts`

- L79 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export const PASSWORD_CONFIRMATION_MAX_AGE_MS = 5 * 60 * 1000;`

### `server/services/remote-keyboard-command/remoteKeyboardCommandServiceHelpers.ts`

- L4 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `PASSWORD_CONFIRMATION_MAX_AGE_MS,`
- L65 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"KEYBOARD_AUTHORIZATION_REQUIRED",`
- L67 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"Confirm your password before enabling keyboard control."`
- L76 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt: number | null | undefined;`
- L81 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const confirmedAt = input.passwordConfirmedAt;`
- L86 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `now - confirmedAt > PASSWORD_CONFIRMATION_MAX_AGE_MS`
- L89 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"PASSWORD_CONFIRMATION_REQUIRED",`
- L91 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"Confirm your password before enabling keyboard control."`
- L99 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `expiresAt: Math.min(session.expiresAt, confirmedAt + PASSWORD_CONFIRMATION_MAX_AGE_MS),`

### `server/services/rental/allocateRentalPaymentGroup.ts`

- L192 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: allocations.length > 1 ? \`${notes ? notes + " | " : ""}Split from ${amount} payment\` : (notes ?? null),`

### `server/services/rental/hadiRentalUnlinkPreview.ts`

- L10 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type PaymentEvidence = {`
- L34 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `guaranteePaymentIds: rows.filter((p) => p.ledgerRowId === null || (p.notes ?? "").includes("[Guarantee release]") || (p.notes ?? "").includes("[Guarantee applied]")).map((p) => p.id),`
- L123 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: "Independent payment allocation and original-voucher reconciliation must be verified before unlinking.",`

### `server/services/rental/hadiRentalUnlinkService.ts`

- L95 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function verifyRentalEvidence(evidence: Awaited<ReturnType<typeof loadRentalEvidenceTx>>) {`

### `server/services/rental/maliBookedRent.ts`

- L149 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const partial = row.notes !== marker(s);`
- L151 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const previous = Number(String(row.notes).slice((marker(s) + "/partial/").length));`

### `server/services/rental/rentalExpenseAttributionService.ts`

- L110 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if ((input.note ?? "").length > 1000)`
- L111 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new RentalAccountingError("RENTAL_NOTE_TOO_LONG", "Note maximum is 1,000 characters", 400);`
- L147 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(previous.note ?? null) !== (input.note ?? null)`

### `server/services/rental/rentalExpenseAttributionServiceHelpers.ts`

- L127 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = input.reason.trim();`
- L128 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || reason.length > 1000)`
- L129 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new RentalAccountingError("RENTAL_VOID_REASON", "Enter a reason (1 to 1,000 characters)", 400);`

### `server/services/rental/rentalPaymentAllocationService.ts`

- L28 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Explicit identity + full original evidence keep the normal missing-voucher`

### `server/services/rental/rentalPaymentPostingServicePostGroupCore.ts`

- L142 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (evidence.length !== 1) {`
- L154 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence[0].accrual_voucher_id === null &&`

### `server/services/rental/rentRecognitionHold.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return typeof notes === "string" && notes.startsWith(RENT_RECOGNITION_HOLD_PREFIX);`

### `server/services/rental/unifiedRentalAccountingService.ts`

- L9 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* voucher family and new expense-link metadata provide supporting evidence.`

### `server/services/reportBuilder/automation-runtime/deliveryStatus.ts`

- L152 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `metadata: { evidence: "matching-provider-document-receipt" },`

### `server/services/reportBuilder/report-generation/datasetReconciliation.ts`

- L46 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidenceText !== "string" ||`
- L124 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function verifyStatementRowIdentity(row: ReportSourceRow, first: ReportSourceRow, index: number) {`
- L175 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyStatementRowIdentity(row, first, i);`

### `server/services/reportBuilder/report-generation/dutyAllocation.ts`

- L60 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.dutyFee === null) return fail("Mapped container is missing duty fee evidence");`

### `server/services/reportBuilder/report-generation/layoutSnapshot.ts`

- L55 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Internal trusted capture only; digest verification is integrity, not authorization. */`

### `server/services/reportBuilder/report-generation/qualityReconciliation.ts`

- L7 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { failReconciliation as fail, type AddQualityIssue } from "./reconciliationEvidence";`

### `server/services/reportBuilder/report-generation/reconciliationEvidence.ts`

- L17 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Invalid numeric evidence");`

### `server/services/reportBuilder/report-generation/reportGenerationSteps.ts`

- L9 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { QualityEvidence } from "@shared/reportBuilder/quality";`

### `server/services/reportBuilder/report-generation/reportQualityGate.ts`

- L5 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { REPORT_QUALITY_VERSION, qualityEvidenceSchema, type QualityEvidence } from "@shared/reportBuilder/quality";`
- L62 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (issues.some((i) => i.severity === "error")) return { ok: false, evidence: null, issues };`

### `server/services/reportBuilder/report-generation/runRepository.ts`

- L12 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { qualityMatches, type QualityEvidence } from "@shared/reportBuilder/quality";`
- L104 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new TemplateError("NOT_READY", "Mandatory report quality evidence unavailable");`

### `server/services/reportBuilder/source-engine/fxClosingMath.ts`

- L50 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return fail("Invalid native monetary evidence");`

### `server/services/reportBuilder/source-engine/fxClosingSource.ts`

- L37 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `{ key: "rateEvidence", type: "text", nullable: false },`
- L78 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fail("Invalid native monetary evidence");`
- L106 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (config.mode === "native") return { closing: native[config.currency] ?? "0.000000", evidence };`

### `server/services/reports/itemMarketAnalysisService.ts`

- L108 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `AND v.voucher_type = 'Credit Note'`

### `server/services/reports/itemMarketAnalysisServiceHelpers.ts`

- L79 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `AND v.voucher_type = 'Credit Note'`

### `server/services/reports/itemMarketBulkSalePrices.ts`

- L57 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `AND v.voucher_type = 'Credit Note'`

### `server/services/reports/mhdIdentityQuery.ts`

- L13 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WHERE v.company_id=ANY($1::int[]) AND v.voucher_type IN ('Sales','Credit Note','Debit Note')`
- L31 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sum(CASE WHEN v.voucher_type='Credit Note' THEN -n.quantity ELSE n.quantity END) AS delta`
- L34 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WHERE v.voucher_type IN ('Credit Note','Debit Note')`

### `server/services/reports/stockInSalesComparisonService.ts`

- L89 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const sign = sql<number>\`CASE WHEN ${vouchers.voucherType} = 'Credit Note' THEN -1 ELSE 1 END\`;`
- L94 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `inArray(vouchers.voucherType, ["Credit Note", "Debit Note"]),`

### `server/services/reports/stockInSalesDetailService.ts`

- L45 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `inArray(vouchers.voucherType, ["Credit Note", "Debit Note"]),`
- L56 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `filters.locationIds.length > 0 ? inArray(creditNoteItems.locationId, filters.locationIds) : undefined,`
- L165 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const sourceType = row.sourceType === "Credit Note" ? "Credit Note" : "Debit Note";`
- L166 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const sign = sourceType === "Credit Note" ? -1 : 1;`

### `server/services/reports/stockInSalesDetailServiceLoadStockInTypes.ts`

- L38 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sourceType: "Sale" | "Credit Note" | "Debit Note";`

### `server/services/reports/stockInSalesOutboundBreakdown.ts`

- L97 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const sign = sql<number>\`CASE WHEN ${vouchers.voucherType} = 'Credit Note' THEN -1 ELSE 1 END\`;`
- L100 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `inArray(vouchers.voucherType, ["Credit Note", "Debit Note"]),`
- L110 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `filters.locationIds.length > 0 ? inArray(creditNoteItems.locationId, filters.locationIds) : undefined,`

### `server/services/reports/stockInSalesReportService.ts`

- L124 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const sign = sql<number>\`CASE WHEN ${vouchers.voucherType} = 'Credit Note' THEN -1 ELSE 1 END\`;`
- L129 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `inArray(vouchers.voucherType, ["Credit Note", "Debit Note"]),`
- L140 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `filters.locationIds.length > 0 ? inArray(creditNoteItems.locationId, filters.locationIds) : undefined,`

### `server/services/retail/confirm-sack-intake/assertReceiptDate.ts`

- L4 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type SackIntakeForConfirmation } from "./receiptConfirmationChecks";`

### `server/services/retail/confirm-sack-intake/confirmSackIntake.ts`

- L29 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type SackIntakeForConfirmation,`
- L37 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export { type SackIntakeForConfirmation } from "./receiptConfirmationChecks";`
- L42 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `z.strictObject({ expectedVersion, confirmNewPayable: z.literal(true) }),`
- L43 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `z.strictObject({ expectedVersion, bookSourcePayable: z.literal(true) }),`
- L44 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `z.strictObject({ expectedVersion, adoptPayableVoucherId: id, confirmExistingPayable: z.literal(true) }),`
- L46 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const sackConfirmationEnabled = () => process.env.RETAIL_SACK_CONFIRMATION_ENABLED === "true";`
- L219 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ total, currency, rateString, baseTotal, voucherId, pendingAccountId }: Awaited<ReturnType<typeof confirmPayable>>`
- L279 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const mode = book ? "book" : adopt !== null ? "adopt" : "confirm";`

### `server/services/retail/confirm-sack-intake/receiptConfirmationChecks.ts`

- L38 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Confirmation = {`
- L48 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type SackIntakeForConfirmation = Confirmation & { row: IntakeRow; meta: IntakeMetadata };`
- L71 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.metadata.confirmedVersion === expectedVersion &&`
- L72 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(row.metadata.confirmationMode ?? "confirm") === mode &&`
- L92 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.operationType !== "sack_intake_draft") throw new Error("Sack already confirmed; reload the current receipt");`
- L94 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (meta.version !== expectedVersion) throw new Error("Sack intake changed; reload before confirming");`

### `server/services/retail/confirm-sack-intake/verifiedFactoryInvoiceReference.ts`

- L12 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { SackIntakeForConfirmation as Intake } from "./confirmSackIntake";`
- L59 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Supplier opening balance requires source reconciliation before Factory sack confirmation");`
- L154 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Factory charge allocation differs from the reviewed reservation; reconcile before confirmation");`

### `server/services/retail/factorySackIntakeLink.ts`

- L18 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmCounterparty: z.literal(true),`

### `server/services/retail/factorySackPaymentContracts.ts`

- L26 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export const confirmFactorySackPaymentSchema = z.strictObject({`
- L31 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmationEvidence: z.string().trim().min(8).max(1000),`
- L39 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmFactoryReceipt: z.literal(true),`
- L40 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmRetailPayment: z.literal(true),`
- L45 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(10).max(1000),`
- L46 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmFactoryReversal: z.literal(true),`
- L47 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmRetailReversal: z.literal(true),`
- L71 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `...confirmFactorySackPaymentSchema.shape,`
- L86 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (a[k] !== b[k]) throw Error("Payment evidence belongs to another posted dispatch");`

### `server/services/retail/factorySackSettlement.ts`

- L14 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmFactorySackPaymentSchema,`
- L25 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export { sackPaymentEnabled, confirmFactorySackPaymentSchema, reverseFactorySackPaymentSchema };`
- L37 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `type PaymentInput = typeof confirmFactorySackPaymentSchema._output;`
- L65 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const receipt = review.lines.find((l) => l.receiptId === a.receiptId && l.status === "confirmed");`
- L67 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Payment cannot precede its confirmed receipt");`
- L142 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function confirmFactorySackPayment(companyId: number, sackId: number, raw: unknown) {`
- L143 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const input = confirmFactorySackPaymentSchema.parse(raw);`
- L153 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Payment request key conflicts with existing evidence");`
- L225 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Reversal request key conflicts with existing evidence");`

### `server/services/retail/onlineOrders.ts`

- L15 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(1000).optional(),`

### `server/services/retail/planSackSubmission.ts`

- L13 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmPhysicalCount: z.literal(true),`

### `server/services/retail/read-sack-profitability/readSackProfitability.ts`

- L21 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new SackProfitEvidenceError("Original POS or movement evidence is incomplete");`
- L27 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (error instanceof SackProfitEvidenceError) throw error;`
- L28 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new SackProfitEvidenceError("Original sack items, movement history or booked costs do not reconcile");`

### `server/services/retail/read-sack-profitability/sackProfitabilityEvidence.ts`

- L83 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(itemsByRow.get(key)?.quantity === l.quantity, "Original item quantity changed");`
- L115 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(qty === r.quantity, "Stock shortage refers to missing pieces");`
- L125 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(booked === moneyCents(loss.bookedCost), "Booked stock shortage differs from original stock");`

### `server/services/retail/read-sack-profitability/sackProfitabilityFilters.ts`

- L29 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `.union([z.literal(true), z.literal("true")])`
- L65 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!condition) throw new SackProfitEvidenceError(message);`

### `server/services/retail/read-sack-profitability/sackProfitabilityPieces.ts`

- L88 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(value === moneyMicros(m.value), "Offload range value changed");`
- L178 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `} else requireEvidence(covered === batch.quantity, "A stock range is missing its original offload");`

### `server/services/retail/read-sack-profitability/sackProfitabilitySales.ts`

- L107 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(covered === r.quantity, "Sale references an unknown physical range");`
- L117 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(legacyBooked === moneyCents(tracking.legacyCost), "Original untracked sale cost changed");`
- L138 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(sale.status === "canceled" && already + n === quantity, "Unexpected cancellation movement");`

### `server/services/retail/read-sack-profitability/sackProfitabilitySnapshot.ts`

- L5 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type ProfitFilters, requireEvidence } from "./sackProfitabilityFilters";`
- L100 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireEvidence(String(loss.sackId) === row.reference_id, "Stock shortage source changed");`
- L193 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `requireEvidence(company, "Active Retail company required");`

### `server/services/retail/readFactorySackTripReconciliation.ts`

- L224 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `status: meta.status === "awaiting_receipt" ? ("awaiting_receipt" as const) : ("confirmed" as const),`
- L247 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (expected.lt(booked)) throw Error("Confirmed Retail payables exceed posted Factory receivable");`
- L285 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `allReceiptsReconciled: confirmedCount === allocations.length && unreceived.isZero(),`

### `server/services/retail/recordTrackedMovementTx.ts`

- L53 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: p.kind === "transfer" ? "Transfer traced stock" : "Record physical shortage",`

### `server/services/retail/retail-cash-journal/retailCashJournal.ts`

- L51 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RetailCashReasonTarget,`
- L52 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RetailCashReasonPatch,`
- L64 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RetailBuiltInCashReason,`
- L65 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RetailCashReasonTarget,`
- L66 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RetailCashReasonPatch,`
- L151 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new HttpError(400, "A cash movement reason maps to one account: a ledger account or a bank account.");`
- L204 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** The reason code a movement is checked against, before anything is written (400/409 when it cannot post). */`
- L213 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new HttpError(400, RETAIL_CASH_REASON_DIRECTION_MESSAGE);`
- L215 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (target.source === "none") throw new RetailCashReasonUnmappedError(reasonCode);`
- L225 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement: { id: number; movementType: RetailCashDirection; amount: Decimal.Value; reason: string };`
- L239 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: \`Retail shift #${input.shift.id} ${input.movement.movementType} · ${input.target.reasonCode}\`,`

### `server/services/retail/retail-cash-journal/retailCashJournalHelpers.ts`

- L22 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type RetailBuiltInCashReason = keyof typeof RETAIL_CASH_REASONS;`
- L33 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const RETAIL_CASH_REASON_DIRECTION_MESSAGE = "This reason cannot be used for this cash movement direction.";`
- L48 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return Object.prototype.hasOwnProperty.call(RETAIL_CASH_REASONS, reasonCode)`

### `server/services/retail/retail-pricing/retailPricing.ts`

- L170 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `discountReason: line.input.discountReason?.trim() ? line.input.discountReason.trim() : null,`

### `server/services/retail/retail-sack-custody/allocateFactorySackTrip.mjs`

- L45 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Frozen trip charge evidence does not reconcile");`
- L57 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireValidBales(bales, "Invalid frozen trip bale identity");`

### `server/services/retail/retail-sack-custody/assertPriorSackOffloadsTx.ts`

- L136 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function verifyEventIdentity(`
- L282 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyEventIdentity(e, record.id, sackId, sack.locationId, state);`

### `server/services/retail/retail-sack-custody/assertSackPendingAssetTx.ts`

- L17 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type OriginalReceiptEvidence = {`
- L66 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Zero-cost sack has unexpected accounting evidence");`
- L169 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence === null) return;`

### `server/services/retail/retail-sack-custody/assertSubmittedSackAssetTx.ts`

- L27 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Evidence = z.infer<typeof submissionEvidence>;`
- L72 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Zero-cost sack has unexpected reclassification evidence");`

### `server/services/retail/retail-sack-custody/factoryRetailSackPair.ts`

- L84 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!(await hasSackCompanyPermissionsTx(tx, companyId, member.role, required))) {`
- L85 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new SackCompanyAccessError("The required sack permissions must be granted in both companies");`

### `server/services/retail/retail-sack-custody/factorySackCommercialCreditEvidence.ts`

- L38 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function verifiedCommercialCreditsTx(tx: DbTransaction, trip: TripIdentity) {`

### `server/services/retail/retail-sack-custody/factorySackPaymentJournals.ts`

- L73 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type JournalEvidence = { voucherId: number; date: string; reversalOf: number | null; expectedReversal: number | null };`

### `server/services/retail/retail-sack-custody/factorySackPaymentModel.mjs`

- L33 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Allocate the exact transfer amount to confirmed receipts");`

### `server/services/retail/retail-sack-custody/factorySackSettlementEvidence.ts`

- L20 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Payment = z.infer<typeof paymentEvidence>;`
- L63 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Reversal = z.infer<typeof reversalEvidence>;`
- L115 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? sql\`evidence.operation_type='sack_cash_factory_witness' AND evidence.metadata->>'paymentId'=p.source_id`
- L117 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: sql\`evidence.operation_type='sack_cash_payment' AND evidence.id::text=p.source_id AND evidence.metadata->>'retailVoucherId'=v.id::text`
- L171 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Reciprocal settlement evidence does not reconcile");`
- L180 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Duplicate or invalid paired cash reversal evidence");`
- L277 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (line.receiptId !== null && line.status === "confirmed") opening[line.receiptId] = line.payableCost;`

### `server/services/retail/retail-sack-custody/readFactorySackOrderChargesTx.ts`

- L29 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ChargeEvidence = Awaited<ReturnType<typeof readOrderChargeEvidence>>;`
- L55 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function verifySignedChargeAmounts({ signed, total }: ChargeEvidence) {`
- L136 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (t && t.total !== b.tripTotal) throw Error("Order charge allocation trip evidence changed");`
- L239 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// Even a now-empty charge table must agree with finalized evidence.`
- L245 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { details, customer } = verifySignedChargeAmounts(evidence);`

### `server/services/retail/retail-sack-custody/readFactorySackSourceTx.ts`

- L2 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* Read immutable Factory dispatch evidence for a retail sack. The caller must`
- L152 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Frozen physical bale evidence is missing or ambiguous");`

### `server/services/retail/retail-sack-custody/reserveFactorySackSourceTx.ts`

- L111 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Order charge evidence changed; review the finalized order charges before reserving");`

### `server/services/retail/retail-sack-custody/retailPendingSackService.ts`

- L42 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* multi-sack invoices require a dedicated partial-delivery identity.`

### `server/services/retail/retail-sack-custody/retailSackBookValue.mjs`

- L77 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function verifyIdentity(e, sackId, sack, summary, lastId) {`
- L115 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyIdentity(e, sackId, sack, summary, lastId);`

### `server/services/retail/retail-sack-custody/retailSackCustody.ts`

- L79 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Custody = z.infer<typeof evidence>;`
- L94 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Missing transfer evidence for sack location");`

### `server/services/retail/retail-sack-custody/retailSackPosAllocation.mjs`

- L267 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (full !== micros(moved.value)) throw Error("Offload cost evidence changed");`
- L275 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Offload evidence does not cover the sold pieces");`

### `server/services/retail/retail-sack-custody/retailSackSourceIdentity.mjs`

- L43 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Factory bale already linked to different receipt evidence");`

### `server/services/retail/retail-sack-custody/verifiedPriorSackCorrectionsTx.ts`

- L46 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (missing.length) throw Error("Prior Retail invoice reversal evidence is inconsistent");`
- L133 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function verifiedPriorSackCorrectionsTx(tx: DbTransaction, trip: TripIdentity) {`

### `server/services/retail/retail-sale/createRetailSaleInTx.ts`

- L166 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `orderDiscountReason: input.orderDiscount?.reason?.trim() ? input.orderDiscount.reason.trim() : null,`

### `server/services/retail/retail-stock-count/recordRetailStockCountEntry.ts`

- L126 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `...(input.note?.trim() ? { notes: input.note.trim() } : {}),`
- L177 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `...(input.notes === undefined ? {} : { notes: input.notes?.trim() ?? null }),`
- L192 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `} else if (input.notes !== undefined) {`
- L197 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eventType: "note",`

### `server/services/retail/retail-stock-count/retailStockCount.ts`

- L106 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (varianceLines.length > 0 && !input.confirmVariance) {`
- L108 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`${varianceLines.length} line(s) differ from the snapshot. Confirm the variance to finalize.\`,`

### `server/services/retail/retail-stock-count/startRetailStockCountSession.ts`

- L89 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: input.note?.trim() ? input.note.trim() : null,`
- L188 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: input.notes?.trim() ? input.notes.trim() : null,`

### `server/services/retail/retail-supplier-purchase-cost-correction/retailSupplierPurchaseLegacyJournals.ts`

- L17 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { ReceiptCosts } from "./retailSupplierPurchaseOriginalEvidence";`

### `server/services/retail/retail-supplier-purchase-cost-correction/retailZeroValuePurchasePosting.ts`

- L32 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"zero-value receipt accounting evidence is invalid");`
- L97 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `nativeTotal.gt(0), "invalid zero-value receipt repricing evidence");`

### `server/services/retail/retail-transfer-documents/moveRetailTransferDeltasTx.ts`

- L53 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type MovementEvidence = {`

### `server/services/retail/retail-transfer-documents/retailTransferDocuments.ts`

- L46 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: input.notes?.trim() ?? "",`
- L170 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Dispatched transfers cannot change items after dispatch; only notes may be edited"`
- L172 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const notes = input.notes.trim();`
- L173 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!deltas.length && notes === before.notes) return before;`

### `server/services/retail/retail-transfer-documents/retailTransferJournalRetirement.ts`

- L35 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `check((reversal?.voucher.id ?? null) === input.reversalVoucherId, "Transfer reversal posting identity could not be verified");`

### `server/services/retail/retail-transfer-documents/retailTransferLines.ts`

- L33 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Transfer location evidence is invalid"`
- L146 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notes: typeof op.metadata.notes === "string" ? op.metadata.notes : "",`

### `server/services/retail/retailDiscountApproval.ts`

- L16 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type RetailDiscountPolicyReason = "price_override" | "discount_above_limit";`
- L50 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return { requiresApproval: reasons.length > 0, reasons, discountLimitPercent, isManager };`
- L60 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `super(\`Invalid retail discount approval: ${reason}\`);`

### `server/services/retail/retailSackPosReturnTx.ts`

- L23 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { savedSackSaleAllocationSchema, type SackSaleAllocation } from "./retail-sack-custody/retailSackPosEvidence";`
- L126 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Duplicate or orphaned tracked sale evidence");`

### `server/services/retail/retailSackPosStockTx.ts`

- L91 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!source || !source.sack.offloadState) throw Error("Original offload evidence is missing");`

### `server/services/retail/retailSackRangeTransitions.mjs`

- L19 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new Error("Sale item identity is required");`

### `server/services/retail/retailSupplierItemDeletion.ts`

- L130 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `check(plan.confirmationHash === confirmationHash, "Item or supplier credit changed; reopen the deletion preview");`

### `server/services/retail/reverse-external-pending-sack/removeSubmittedSackStockTx.ts`

- L15 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ReversalTerms = { today: string; actor: RetailJournalActor; reason: string };`
- L57 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!account) throw Error("Missing location asset evidence for offloaded pieces");`

### `server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack.ts`

- L86 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("Factory receipt does not match verified trip evidence");`
- L96 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (submitted && input.confirmStockRemoval !== true) throw Error("Confirm removal of all submitted sack stock");`
- L206 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!new MoneyDecimal(meta.baseTotal).isZero()) throw new Error("Pending sack payable evidence is missing");`
- L261 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `operation.metadata.reversalReason === input.reason &&`
- L262 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `(operation.metadata.reversedFromStatus !== "submitted" || input.confirmStockRemoval === true)`

### `server/services/retail/reverse-external-pending-sack/reverseSubmittedSackTx.ts`

- L18 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(10).max(1000),`
- L19 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmSupplierCredit: z.literal(true),`
- L20 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmStockRemoval: z.literal(true).optional(),`
- L51 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence.reclassificationVoucherId !== null) {`

### `server/services/retail/reverse-sack-trip/creditConsolidatedSackTripTx.ts`

- L42 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `type TripIdentity = Awaited<ReturnType<typeof verifyRetailCorrection>>;`
- L47 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CreditEvidence = { source: PostedSource; identity: TripIdentity; invoice: Invoice; plan: ChargePlan };`
- L91 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function requireSignedSource(source: PostedSource, identity: TripIdentity) {`
- L262 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const identity = await verifyRetailCorrection(credit);`
- L267 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireSignedSource(source, identity);`
- L272 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (verified.customerId !== identity.customerId || !money(plan.expectedReceivable).eq(terms.expectedReceivable))`

### `server/services/retail/reverse-sack-trip/reverseFactorySackTrip.ts`

- L39 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(10).max(1000),`
- L40 P5 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmAllReceipts: z.literal(true),`
- L41 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmFactoryReversal: z.literal(true),`
- L45 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `async function requireFinance(tx: DbTransaction, identity: z.infer<typeof source>, companyId: number) {`
- L46 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const request = await requireAuthorizedSackPairTx(tx, identity);`
- L53 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Unrestricted Owner or Developer access and voucher permissions are required in both companies"`
- L177 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const request = await requireFinance(tx, identity, companyId);`
- L234 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await requireFinance(tx, source.parse(prior.metadata.identity), companyId);`

### `server/services/retail/reverse-sack-trip/sackTripCreditEvidence.ts`

- L49 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `prior.metadata.reason !== terms.reason ||`
- L88 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `terms.reason.trim().length < 10`
- L90 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Error("The Factory credit requires an open current accounting date and return reason");`

### `server/services/retail/sackCompanyPermissions.ts`

- L29 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `inArray(roleFeaturePermissions.featureKey, [...required])`
- L34 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return required.every((key) => canAccess(role, key, permissions));`

### `server/services/retail/sackPaymentAuthorization.ts`

- L21 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Unrestricted Owner or Developer membership and voucher permissions in both companies are required to post cash"`

### `server/services/retail/submitPendingSack.ts`

- L93 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Missing confirmed supplier payable evidence");`

### `server/services/retail/verifyReversedRetailSaleMovements.ts`

- L64 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"original POS posting identity cannot be verified");`

### `server/services/scheduler/maintenance.ts`

- L239 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const skippedNote = skipped.length > 0 ? \` (${skipped.length} skipped)\` : "";`
- L284 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { message: \`Daily ZIP sent to WhatsApp — ${names.length} companies${rangeLabel}${skippedNote}.\` };`

### `server/services/scheduler/monthEndPayrollScheduler.ts`

- L241 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `heldReasons: { INVALID_COMPANY_TIMEZONE: 1 },`

### `server/services/scheduler/schedulerTickGuard.ts`

- L84 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!options.quiet || outcome.reason !== "held_elsewhere") {`

### `server/services/scheduler/ticketNotifications.ts`

- L177 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `SET delivery_status='uncertain',error='Worker restarted before provider confirmation'`

### `server/services/scheduler/ticketNotificationsExternal.ts`

- L46 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `[d.id, "Provider did not confirm acceptance; manual review required"]`

### `server/services/screenFeedService.ts`

- L67 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (typeof stage !== "string" || !ALLOWED_FAILURE_STAGES.has(stage as ScreenFeedFailureStage) || !reason) {`

### `server/services/security/accessControlV2Enforcement.ts`

- L33 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* Apply AFTER requireAuth and existing resource-specific authorization guards.`

### `server/services/security/accessControlV2Store.ts`

- L229 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(company_id,revision,actor_id,subject_type,subject_key,before_rules,after_rules,reason)`

### `server/services/security/authorizationPolicy.ts`

- L32 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermissions?: readonly string[];`
- L43 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| "PERMISSION_REQUIRED"`
- L94 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const permissions = request.requiredPermissions ?? [];`
- L107 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { effect: "deny", code: "PERMISSION_REQUIRED" };`

### `server/services/security/companyIsolationPolicy.ts`

- L42 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermissions?: readonly string[];`
- L101 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermissions: request.requiredPermissions,`

### `server/services/security/createOnlyActivation.ts`

- L9 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* server/services/security/permissions-v2-release-readiness.json are verified.`

### `server/services/security/createOnlyVerifiedCreates.ts`

- L6 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* come from CREATE_ONLY_VERIFIED_CREATE_SIGNATURES, which the global Create Only`
- L24 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { CREATE_ONLY_VERIFIED_CREATE_SIGNATURES, type CreateOnlyVerifiedCreateName } from "./createOnlyWritePolicy";`
- L117 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Exact "METHOD /path" signatures of one verified create, for route registration checks. */`
- L118 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function createOnlyVerifiedSignatures(name: CreateOnlyVerifiedCreateName): readonly string[] {`
- L119 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return CREATE_ONLY_VERIFIED_CREATE_SIGNATURES[name];`

### `server/services/security/createOnlyWritePolicy.ts`

- L9 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { isCreateOnlyVerifiedSignature } from "@shared/createOnlyRolePolicy";`
- L13 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `CREATE_ONLY_VERIFIED_CREATE_SIGNATURES,`
- L17 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Exact handler-verified create signature (shared catalog, see shared/createOnlyRolePolicy.ts). */`
- L19 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return isCreateOnlyVerifiedSignature(methodInput, path);`
- L29 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// verified signature below can pass.`
- L35 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return !isCreateOnlyVerifiedSignature(method, path);`

### `server/services/security/databaseScopeRuntimeContext.ts`

- L48 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const normalizedReason = reason.trim();`
- L50 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("database_maintenance_scope_requires_reason");`

### `server/services/security/effectivePermissionStore.ts`

- L226 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(company_id,revision,actor_id,subject_type,subject_key,before_rules,after_rules,reason)`

### `server/services/security/filterReportReadAccess.ts`

- L29 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export async function requireErpFinancialReportAccess(req: Request, res: Response, kind: "stock" | "sales", wholeCompany = false): Promise<ActiveCompanyPermissionContext | null> {`

### `server/services/security/filterReportReadPolicy.ts`

- L26 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RevisionEvidence = {`

### `server/services/security/legacyPrivilegedWriteGuard.ts`

- L18 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: string;`
- L37 P6 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `return enforcement === "always" || body.confirm === true;`
- L98 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: options.requiredPermission,`
- L103 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt: req.session.passwordConfirmedAt,`

### `server/services/security/permissionMonitor.ts`

- L18 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { recordOperationalEvent, type OperationalEventSeverity } from "../../lib/operationalEvents";`

### `server/services/security/permissions-v2-release-readiness.json`

- L12 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"evidence": "Create Only writes are denied by default at four server layers (global guard, canonical tenant-boundary check, per-route createOnlyVerifiedCreate guard, offline sync apply handlers). All 24 Phase 1 create candidates were review`
- L22 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"verification": "npx tsx scripts/permissions/audit-frontend-page-catalog.ts: 0 failures over 94 pages / 216 routes. 9 pages verified read-only and 24 pages verified gated_graph by import-graph scan (every business write in the page graph re`
- L24 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"progress": "Shared page catalog (shared/permissionPageCatalog.ts) covers ERP, Factory, POS/Retail, Properties and Supplier Partner. Pages that change existing records are closed to View Only and Create Only with an explanation; voucher and`
- L34 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"verification": "npm run verify:permissions-shadow-migration (both migrations, throwaway PostgreSQL 16 cluster): pass. scripts/permissions/staging-certification.sh rehearsal on a local throwaway copy (CERT_MODE=rehearsal): every step pass. `
- L47 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"verification": "Local only: role matrix, Create Only and effective-permission HTTP suites assert unchanged business fingerprints for every refused write and exactly the expected tables for a verified create; the certification rehearsal sna`
- L53 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"required": "Compare staging voucher/stock/container/payroll before-after snapshots and confirm zero unexpected differences"`
- L59 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"verification": "tests/access-control-v2-role-matrix-http.test.ts (all nine roles: direct API, cross-company body/query/switch, forged headers, stale sessions, user administration), tests/access-control-v2-effective-permissions-http.test.ts`
- L71 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"verification": "Local only: tests/access-control-v2-effective-permissions-http.test.ts activates a company, enforces a deny, rolls back and confirms access returns with no deploy; the certification rehearsal ran the database rollback and r`
- L77 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"required": "Admin-led rollback simulation confirmed with audit history preserved and access restored"`
- L94 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"verification": "tests/access-control-v2-permission-monitoring.test.ts (redaction, repeated-attempt detection, escalation, classification) and the monitoring case in tests/access-control-v2-role-matrix-http.test.ts: pass.",`
- L99 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"An alert destination (LOG_ALERTS_ENABLED and LOG_ALERT_WEBHOOK_URL) must be configured and a test alert confirmed received.",`
- L102 P6 T — Translation or manifest; trace label to owning UI; no removal solely from text. `"required": "Admin instructions reviewed, support ownership named, deny-rate alerts verified, post-release monitoring assigned"`

### `server/services/security/permissionsV2Activation.ts`

- L5 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* release gates in server/services/security/permissions-v2-release-readiness.json are verified`

### `server/services/security/privilegedMaintenanceRoutePolicy.ts`

- L25 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| "PRIVILEGED_MAINTENANCE_PERMISSION_REQUIRED";`
- L83 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code: "PRIVILEGED_MAINTENANCE_PERMISSION_REQUIRED",`

### `server/services/security/privilegedOperationEnforcementAdapter.ts`

- L18 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: string;`
- L102 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: options.requiredPermission,`
- L109 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt: req.session.passwordConfirmedAt,`

### `server/services/security/privilegedOperationPolicy.ts`

- L27 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: string;`
- L34 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt?: number | null;`
- L36 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmationMaxAgeMs?: number;`
- L49 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `| "PRIVILEGED_REASON_REQUIRED"`
- L52 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| "PRIVILEGED_CONFIRMATION_REQUIRED"`
- L53 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `| "PRIVILEGED_PASSWORD_CONFIRMATION_REQUIRED";`
- L85 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = required(request.reason);`
- L86 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason) throw new PrivilegedOperationError("PRIVILEGED_REASON_REQUIRED");`
- L110 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const requiredPermission = required(request.requiredPermission);`
- L111 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!requiredPermission) {`
- L124 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// but privileged operations intentionally require the exact named permission.`
- L126 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!grantedPermissions.has(requiredPermission)) {`
- L127 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new AuthorizationDeniedError({ effect: "deny", code: "PERMISSION_REQUIRED" });`
- L130 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const expectedToken = required(request.expectedConfirmationToken);`
- L132 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const suppliedToken = required(request.confirmationToken);`
- L134 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new PrivilegedOperationError("PRIVILEGED_CONFIRMATION_REQUIRED");`
- L138 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const maxAge = request.passwordConfirmationMaxAgeMs ?? 5 * 60 * 1000;`
- L141 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `request.passwordConfirmedAt == null ||`
- L142 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `!Number.isFinite(request.passwordConfirmedAt) ||`
- L143 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `request.passwordConfirmedAt > now ||`
- L144 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `now - request.passwordConfirmedAt > maxAge`
- L147 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"PRIVILEGED_PASSWORD_CONFIRMATION_REQUIRED"`

### `server/services/security/protectedAssetAccessPolicy.ts`

- L35 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: string;`
- L127 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new AuthorizationDeniedError({ effect: "deny", code: "AUTHENTICATION_REQUIRED" });`
- L148 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const permissionAllowed = actor.permissions?.includes(request.requiredPermission) === true;`
- L151 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new AuthorizationDeniedError({ effect: "deny", code: "PERMISSION_REQUIRED" });`
- L160 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermissions: ownerAllowed || roleAllowed ? [] : [request.requiredPermission],`

### `server/services/security/protectedAssetDownloadAdapter.ts`

- L51 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: "factory.documents.download",`

### `server/services/security/sessionEnforcementAdapter.ts`

- L15 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireRecentPasswordConfirmation?: boolean;`
- L72 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireRecentPasswordConfirmation: options.requireRecentPasswordConfirmation,`
- L99 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"SESSION_PASSWORD_CONFIRMATION_REQUIRED",`

### `server/services/security/sessionSecurityPolicy.ts`

- L8 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt?: number | null;`
- L18 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireRecentPasswordConfirmation?: boolean;`
- L19 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmationMaxAgeMs?: number;`
- L29 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `| "SESSION_PASSWORD_CONFIRMATION_REQUIRED"`
- L49 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const DEFAULT_PASSWORD_CONFIRMATION_MAX_AGE_MS = 5 * 60 * 1000;`
- L101 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (input.requireRecentPasswordConfirmation) {`
- L102 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const confirmedAt = session.passwordConfirmedAt;`
- L103 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const maxAge = input.passwordConfirmationMaxAgeMs ?? DEFAULT_PASSWORD_CONFIRMATION_MAX_AGE_MS;`
- L111 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return { valid: false, code: "SESSION_PASSWORD_CONFIRMATION_REQUIRED" };`

### `server/services/security/storedFileAccessAdapter.ts`

- L107 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: STORED_FILE_PERMISSION,`

### `server/services/security/unsafeOperationValidation.ts`

- L202 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `}): Readonly<{ reason: string; idempotencyKey: string; sourceType: string; sourceId: string }> {`
- L204 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: typeof input.reason === "string" ? input.reason.trim() : "",`

### `server/services/security/userPasswordChangeService.ts`

- L11 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt?: number;`
- L32 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Keep the session that performed a verified self-service password change. */`
- L42 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `securitySession.passwordConfirmedAt = now;`

### `server/services/security/viewOnlyWritePolicy.ts`

- L14 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"POST /api/auth/confirm-password",`

### `server/services/shared/remoteSupportAuditRow.ts`

- L64 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (key === "reason" || key === "stopReason") {`

### `server/services/sp/spLifecyclePolicy.ts`

- L4 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `| "SP_LIFECYCLE_REASON_REQUIRED"`
- L23 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(value ?? "").trim();`
- L24 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 5) {`
- L26 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `\`A reason of at least 5 characters is required to ${action}.\`,`
- L27 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"SP_LIFECYCLE_REASON_REQUIRED",`
- L31 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length > 500) {`
- L33 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `\`The ${action} reason must be 500 characters or fewer.\`,`
- L34 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"SP_LIFECYCLE_REASON_REQUIRED",`
- L130 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const existing = String(params.existingNotes ?? "").trim();`

### `server/services/stats/inventoryReconciliationReceipts.ts`

- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const evidence = row.evidence as ReturnType<typeof linkedReceiptStockEvidence> | undefined;`
- L25 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.companyId !== company ||`
- L26 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.receiptId !== Number(row.receipt_id) ||`
- L27 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.locationId !== row.location_id ||`
- L28 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.stockItemId !== row.item_id ||`
- L29 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.movementId !== Number(row.movement_id) ||`
- L30 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.receivedQuantity !== row.quantity ||`
- L31 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.settlement.grossValue !== row.gross`
- L36 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (verified.digest !== evidence.digest) return null;`

### `server/services/stats/stockAdjustmentNetPosition.ts`

- L45 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!row) throw new Error("Stock adjustment movement evidence unavailable");`

### `server/services/stock-transfer-analysis/buildStockTransferSuggestionContext.ts`

- L272 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`Analyzed ${items.length} active item(s) over ${dateFrom} to ${dateTo} (${days} day(s), ${aggressiveness} mode). Found ${suggestions.length} item(s) worth transferring from ${sourceLoc[0].name} to ${destLoc[0].name}. ${oldTransferSummary`
- L273 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: \`Analyzed ${items.length} active item(s) over ${dateFrom} to ${dateTo} (${days} day(s), ${aggressiveness} mode). No items currently qualify for transfer from ${sourceLoc[0].name} to ${destLoc[0].name} (no surplus, or destination demand d`

### `server/services/stock-transfer-deletion/stockTransferDeletion.ts`

- L94 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new StockTransferDeletionError("MIGRATED_VOUCHER_READONLY", blockedVoucherReason, 403);`

### `server/services/stock-transfer-lifecycle/saveStockTransferLifecycleTx.ts`

- L218 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.notes.trim() ||`

### `server/services/stock-transfer-order-wa-delivery-reconciliation/stockTransferOrderWaReconciliationPolicy.ts`

- L39 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof value.reason === "string" ? value.reason.trim() : "";`
- L42 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length < 20 || reason.length > 500 || hasAsciiControlCharacter(reason)) {`
- L48 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if ((action === "verify_delivered" && value.confirmedNotDelivered === true) ||`
- L49 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `(action === "authorize_retry" && value.confirmedDelivered === true)) {`
- L52 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (action === "verify_delivered" && value.confirmedDelivered !== true) {`
- L56 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `(value.confirmedNotDelivered !== true || value.acknowledgeDuplicateRisk !== true)) {`
- L65 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedDelivered: value.confirmedDelivered === true,`
- L66 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedNotDelivered: value.confirmedNotDelivered === true,`
- L67 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `acknowledgeDuplicateRisk: value.acknowledgeDuplicateRisk === true,`

### `server/services/stock-transfer-order-whats-app-approval-worker/stockTransferOrderWhatsAppBatchExecution.ts`

- L73 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!header) return { outcome: "skipped", batchId, reason: "missing_batch" };`
- L89 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (rows.length !== 1) return { outcome: "waiting", batchId, reason: "verified_decision_not_unique" };`
- L260 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { outcome: "skipped", batchId, reason: "invalid_batch_id" };`

### `server/services/stock-transfer-order-whats-app-approval-worker/stockTransferOrderWhatsAppBatchExecutionHelpers.ts`

- L60 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: decision === "reject" ? "Declined via WhatsApp batch " + batchKey : null,`

### `server/services/stockAdjustmentDeletion.ts`

- L85 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new StockAdjustmentDeletionError("MIGRATED_VOUCHER_READONLY", blockedReason, 403);`

### `server/services/stockItems/stockItemBulkMerge.ts`

- L257 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `results.push({ oldCode: oldCode ?? "", keepCode: keepCode ?? "", status: "skipped", reason: "Missing code" });`

### `server/services/stockTransferOrderWhatsAppInbound.ts`

- L98 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (prior.rows.length) return { outcome: "duplicate", reason: "decision_already_received" };`
- L143 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!saved.rows.length) return { outcome: "duplicate", reason: "decision_already_received" };`

### `server/services/vouchers/buildPaymentReceiptEditRequest.ts`

- L38 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${body.voucherType} voucher update\`,`

