# Full source sweep — services

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 1864 source files, 495 marker-bearing files, 1437 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `server/services/accounting/accounting-audit/voucherLedgerExpectation.ts`

- L2 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* What ledger evidence a voucher type owes.`

### `server/services/accounting/accountMigration/legacyPoFreightAdjustment.ts`

- L110 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (input.reason.trim().length < 5 || input.documentEvidence.trim().length < 5)`
- L111 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new AccountMigrationConflict("A reason and document evidence are required.", 400);`
- L118 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const description = \`Freight adjustment ${data.poNumber}: ${data.freightBefore} → ${data.freightAfter} (${input.reason.trim()})\`;`
- L119 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const postingActor = { userId: actor.userId, username: actor.username, reason: input.reason.trim() };`
- L158 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L159 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `documentEvidence: input.documentEvidence.trim(),`

### `server/services/accounting/balances/loadVoucherPreviewBookBalances.ts`

- L43 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const creditSource = type === "Payment" || type === "Credit Note" || type === "Debit Note";`

### `server/services/accounting/balances/unpostedMemoHelpers.ts`

- L24 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!confirmed || rate === null) return null;`
- L215 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fccy === ccy ? containerRate : confirmedRate(fccy, row.freight_fx_rate_to_usd, row.freight_fx_rate_confirmed);`

### `server/services/accounting/cash-bank-reconciliation/cashBankReconciliationService.ts`

- L177 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!input.reason?.trim()) throw new CashBankError("CASH_BANK_REASON_REQUIRED", "Unmatching requires a reason", 400);`
- L190 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `SET voided_at=now(),voided_by=${input.actor.userId},void_reason=${input.reason.trim()}`
- L201 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `changes: { voided: { old: false, new: true }, reason: { new: input.reason.trim() } },`
- L236 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (input.note && input.note.length > 1500)`
- L237 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CashBankError("CASH_BANK_NOTE_TOO_LONG", "Review notes have a 1,500 character limit", 400);`
- L238 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (record.review_category === input.category && (record.review_note ?? null) === (input.note ?? null))`

### `server/services/accounting/convergence/convergenceReconciliation.ts`

- L67 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function requiredIdentityPart(value: unknown, field: string): string {`
- L70 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new ConvergenceReconciliationError("CONVERGENCE_IDENTITY_INVALID", \`${field} is required\`);`
- L177 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// carrying the net contra. They still must contain accounting evidence.`
- L235 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const sourceType = requiredIdentityPart(row.sourceType, "stock.sourceType");`
- L236 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const sourceId = requiredIdentityPart(row.sourceId, "stock.sourceId");`

### `server/services/accounting/currencyAmounts.ts`

- L214 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`Cannot determine transaction currency from: transactionCurrency=${transactionCurrency}, voucherCurrency=${voucherCurrency}\`,`

### `server/services/accounting/currencyAmountsCore.ts`

- L134 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `\`IDENTITY is invalid for ${baseNorm}->${txNorm}; an explicit foreign-currency rate is required.\``
- L169 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* Required for any non-IDENTITY entry; must be a valid positive number.`

### `server/services/accounting/currencyAmountsCoreHelpers.ts`

- L108 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `\`IDENTITY is invalid for ${txNorm}->${baseNorm}; an explicit foreign-currency rate is required.\``

### `server/services/accounting/databaseConvergenceAdapter.ts`

- L42 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* canonical ledger posting evidence. Payment/Receipt vouchers must have exactly one`

### `server/services/accounting/durableFinancialOperation.ts`

- L62 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const requestFingerprint = requiredText(input.requestFingerprint, "requestFingerprint", MAX_FINGERPRINT);`

### `server/services/accounting/erp-net-position-otw/propertiesCutoverOtwProjection.ts`

- L16 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(companyId!==r.sourceCompanyId&&companyId!==r.destinationCompanyId)||r.batchState!=="confirmed"||`
- L18 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(r.cancelDate!==null&&r.receiptDate!==null))throw new Error("Enrolled OTW lifecycle evidence is incomplete or ambiguous");`

### `server/services/accounting/erp-voucher-posting/erpVoucherPostingHelpers.ts`

- L115 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (userId === null || userId === undefined || userId === "") return { reason: reason ?? null };`

### `server/services/accounting/erpNetPositionStockSource.ts`

- L33 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// old edit evidence must not be reversed a second time here.`

### `server/services/accounting/exchange-rate-writes/exchangeRateWrites.ts`

- L88 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `kept.push({ ...shape, reason: row.source === "archived" ? "archived_rate" : "recorded_auto_rate" });`

### `server/services/accounting/exchange-rate-writes/exchangeRateWritesDocumentDatesForCurrency.ts`

- L6 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type KeptFactoryFxRateReason = "used_by_document" | "recorded_auto_rate" | "archived_rate";`

### `server/services/accounting/factoryPosReceipt.ts`

- L63 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"This sale is in a currency with no confirmed exchange rate on or before its date. Enter the factory exchange rate for that currency first.";`
- L129 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new FactoryPosSaleRefusalError(409, FACTORY_POS_RATE_UNCONFIRMED_MESSAGE, FACTORY_POS_RATE_UNCONFIRMED);`

### `server/services/accounting/financialCloseService.ts`

- L59 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(company_id, actor_user_id, event_type, entity_type, entity_id, event_at, reason, payload, previous_hash, event_hash)`
- L91 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!input.reason.trim()) throw new Error("CLOSE_REASON_REQUIRED");`
- L116 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!input.reason.trim()) throw new Error("REOPEN_REASON_REQUIRED");`

### `server/services/accounting/fiscal-review/fiscalReviewActions.ts`

- L44 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (readiness.evidenceHash !== input.evidenceHash)`
- L45 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new FiscalReviewError("FISCAL_STALE_EVIDENCE", "Accounting source changed: refresh preview before signoff");`
- L46 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = input.note.trim();`
- L47 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (note.length < 10 || note.length > 2000)`
- L48 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new FiscalReviewError("FISCAL_NOTE_INVALID", "Review note must be 10–2,000 characters", 400);`
- L96 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = input.reason.trim();`
- L97 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 10 || reason.length > 1000)`
- L98 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new FiscalReviewError("FISCAL_REVOKE_REASON_INVALID", "Give a 10–1,000 character reason", 400);`
- L153 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (readiness.evidenceHash !== input.evidenceHash)`
- L181 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(x) => x.review_kind === "ACCOUNTING" && !x.revoked_at && x.evidence_hash === readiness.evidenceHash`
- L187 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `x.evidence_hash === readiness.evidenceHash &&`
- L248 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = input.reason.trim();`
- L249 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 10 || reason.length > 1000)`
- L250 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new FiscalReviewError("FISCAL_POLICY_REASON_REQUIRED", "A 10–1,000 character reason is required", 400);`

### `server/services/accounting/fiscal-review/fiscalReviewReadiness.ts`

- L5 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { num, hashes, signoffRowsTx, type Row, type EvidenceRow, type FiscalReadiness } from "./fiscalReviewShared";`
- L116 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const valid = signoffs.filter((x) => !x.revoked_at && x.evidence_hash === fingerprint);`
- L158 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `current: !s.revoked_at && s.evidence_hash === fingerprint,`

### `server/services/accounting/fiscal-review/fiscalReviewShared.ts`

- L32 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type EvidenceRow = Row & {`

### `server/services/accounting/fx-revaluation-correction/fxRevaluationCorrection.ts`

- L43 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!input.reason || input.reason.trim().length < 10) {`
- L46 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"FX_CORRECTION_REASON_REQUIRED",`
- L47 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"Provide an audit reason of at least 10 characters."`
- L188 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(input.reason.trim().length < 20 || input.reason.trim() === "FX revaluation posted on the wrong business date")`
- L192 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"FX_CORRECTION_OVERRIDE_REASON_REQUIRED",`

### `server/services/accounting/fxRevaluationPosting.ts`

- L198 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (conflicts.length) return { conflictReason: legacyManualFxConflictReason(conflicts) } as const;`
- L202 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `conflictReason: \`FX Revaluation Gain/Loss account is typed "${status.actualType}" but must be "${status.expectedType}". Review the account before revaluation.\`,`

### `server/services/accounting/golden-coast-accounts/computeGoldenCoastProvisioningPlan.ts`

- L144 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`Role ${definition.role} requires account type ${definition.accountType}\`,`
- L185 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: "Required Golden Coast role was inactive",`
- L193 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: "Required Golden Coast role was soft deleted",`

### `server/services/accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement.ts`

- L123 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const confirmation = requiredText(raw.confirmation, "confirmation", 64);`
- L124 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmation !== GOLDEN_COAST_EQUITY_SALES_CASH_CONFIRMATION) {`
- L126 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`confirmation must be exactly: ${GOLDEN_COAST_EQUITY_SALES_CASH_CONFIRMATION}\``
- L129 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = requiredText(raw.reason, "reason", 500);`
- L130 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 5) {`
- L131 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new GoldenCoastEquitySalesCashError("reason must be at least 5 characters");`

### `server/services/accounting/golden-coast/goldenCoastHassanSavingsWithdrawal.ts`

- L164 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const confirmation = requiredText(raw.confirmation, "confirmation", 64);`
- L165 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmation !== GOLDEN_COAST_PHASE9_CONFIRMATION) {`
- L166 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new GoldenCoastPhase9WithdrawalError(\`confirmation must be exactly: ${GOLDEN_COAST_PHASE9_CONFIRMATION}\`);`
- L168 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = requiredText(raw.reason, "reason", 500);`
- L169 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 5) {`
- L170 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new GoldenCoastPhase9WithdrawalError("reason must be at least 5 characters");`

### `server/services/accounting/group-consolidation/buildConsolidationEliminations.ts`

- L52 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason = "Unpaired or multi-company account relationships cannot be safely journal-matched";`
- L54 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason = pair.status === "matched" ? null : "No opposite-side receivable/payable amount to eliminate";`
- L108 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (remaining.gt("0.01")) reason = "Cannot fully map paired elimination into distinct company ledger lines";`

### `server/services/accounting/historical-financial-workpaper/historicalFinancialWorkpaper.ts`

- L29 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type { HistoricalEvidenceStatus, HistoricalFinancialWorkpaper } from "./historicalFinancialWorkpaperHelpers";`

### `server/services/accounting/historical-financial-workpaper/historicalFinancialWorkpaperHelpers.ts`

- L8 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type PostEvidence = Record<string, unknown> & {`
- L44 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type HistoricalEvidenceStatus =`

### `server/services/accounting/historicalReconciliationCorruptionAudit.ts`

- L114 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* This wrapper adds historical evidence that must be supplied by the caller`

### `server/services/accounting/integrity/retailLedgerChecks.ts`

- L56 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `SELECT m.id, m.shift_id, m.movement_type, m.amount::text AS amount, m.reason, m.created_at::text AS created_at`

### `server/services/accounting/inventoryControlAccount.ts`

- L11 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type InventoryControlAccountConflictReason = "not_asset" | "deleted" | "name_taken";`

### `server/services/accounting/managementPeriodLock.ts`

- L90 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = input.reason?.trim();`
- L91 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || !actor.userId) throw new HttpError(400, "An authenticated actor and reason are required");`

### `server/services/accounting/managementSourceRevisions.ts`

- L54 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const validReason = Boolean(reason?.trim()) && reason.length <= 1000;`
- L56 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `sourceRefuse("A valid source, reviewed revision and reason are required.");`

### `server/services/accounting/manualJournalPosting.ts`

- L231 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const notes = input.notes?.trim() || null;`

### `server/services/accounting/monetary-fx-report-overlay/monetaryFxBalanceSheetOverlay.ts`

- L85 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `skipped.push({ key: val.accountKey, reason: matches.length ? "duplicate_report_row" : "missing_in_report" });`

### `server/services/accounting/monetary-fx-report-overlay/monetaryFxReportOverlay.ts`

- L95 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `skipped.push({ key: val.accountKey, reason: matches.length ? "duplicate_report_row" : "missing_in_report" });`

### `server/services/accounting/monetary-fx-report-overlay/monetaryFxReportOverlayHelpers.ts`

- L90 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "unresolved" | "missing_in_report" | "duplicate_report_row" | "historical_usd_mismatch";`

### `server/services/accounting/monetary-fx/monetaryFxValuationCore.ts`

- L95 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* missing/invalid rates or unproven original-currency evidence.`
- L142 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const provisional = evidenceUnresolved || unresolvedCurrencies.length > 0 || historicalBaseUsd === null ||`

### `server/services/accounting/net-position-fx-activity/netPositionFxActivity.ts`

- L13 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { fxVoucherSourceKey, loadNetPositionFxAccounts, type FxAccountEvidence } from "./netPositionFxAccounts";`

### `server/services/accounting/party-open-item/partyOpenItemServiceHelpers.ts`

- L53 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!input.reason.trim()) throw new OpenItemError("OPEN_ITEM_REASON_REQUIRED", "Reason is required", 400);`

### `server/services/accounting/payment-receipt/paymentReceiptPosting.ts`

- L169 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const notes = input.notes?.trim() || null;`
- L178 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const paymentNarration = input.paymentAccountNarration?.trim() || notes;`
- L184 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const contraNarration = line.narration?.trim() || notes;`

### `server/services/accounting/payment-receipt/paymentReceiptVoucherEdit.ts`

- L112 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error(blockedVoucherReason);`
- L268 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${voucherType} voucher update\`,`

### `server/services/accounting/periodLockService.ts`

- L137 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = requiredText(override.actor?.reason, "override.actor.reason");`
- L195 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = requiredText(request.actor?.reason, "actor.reason");`

### `server/services/accounting/perpetualInventory/erpInventoryAccountingAudit.ts`

- L154 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(CASE WHEN v.voucher_type='Credit Note' THEN 1 ELSE -1 END*`
- L166 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `AND v.voucher_type IN ('Credit Note','Debit Note')`
- L218 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `truncated: [sales, orders, offloads, movements, notes, transfers].some((rows) => rows.length === limit),`

### `server/services/accounting/perpetualInventory/erpInventoryAccountingAuditHelpers.ts`

- L80 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note = "Periodic inventory: no linked perpetual journal required before cutover";`
- L91 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note = "No measurable cost from stored source; inspect source before assuming a journal is required";`
- L94 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `note = "Expected linked journal is missing";`

### `server/services/accounting/perpetualInventory/factoryInvoiceRateRefusal.ts`

- L6 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"This invoice is in a currency with no confirmed exchange rate on or before its date. Enter the factory exchange rate for that currency first.";`
- L8 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** A factory invoice the ledger cannot carry (no confirmed rate): refused before anything is posted. */`

### `server/services/accounting/perpetualInventory/factoryProductionAccountingAuditTypes.ts`

- L222 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (native !== "USD" && !r.rate_confirmed && (r.receipt_count > 0 || value(r.raw_received_kg).gt(0)))`
- L224 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (r.raw_missing_rate > 0) issues.push("Received raw stock lacks a confirmed USD cost");`
- L239 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rateConfirmed: native === "USD" || Boolean(r.rate_confirmed),`

### `server/services/accounting/realized-fx/realizedFxService.ts`

- L174 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!input.reason?.trim())`
- L175 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new MonetaryFxError("FX_REASON_REQUIRED", "State why this realized FX adjustment is being recognized", 400);`
- L219 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: input.actor.userId, username: input.actor.username, reason: input.reason.trim() },`
- L251 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: { new: input.reason.trim() },`

### `server/services/accounting/reconciliationRepairService.ts`

- L167 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason = requiredText(classification.reason, "repair classification reason");`
- L209 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `requiredText(request.actor.reason, "actor.reason");`

### `server/services/accounting/stock-adjustment-backfill-reversal/deriveBackfillReversalPlanBody.ts`

- L23 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `REASON_REQUIRED: "A reason of at least 10 characters is required to reverse the backfill of this company.",`
- L92 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof options.reason === "string" && options.reason.trim() ? options.reason.trim() : null;`
- L213 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!supplierPartner && allowNonSupplierPartner && (reason?.length ?? 0) < BACKFILL_REVERSAL_MIN_REASON) {`
- L214 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `blockers.push("REASON_REQUIRED");`

### `server/services/accounting/stock-adjustment-backfill-reversal/stockAdjustmentBackfillReversal.ts`

- L87 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return this.code === "NOTHING_TO_APPLY" || this.code === "REASON_REQUIRED" ? 400 : 409;`

### `server/services/accounting/stock-adjustment-inventory-side/stockAdjustmentInventorySideHelpers.ts`

- L11 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type StockAdjustmentInventorySkipReason = "PERIOD_CLOSED" | "PERPETUAL_ACTIVE" | "NON_USD_VOUCHER";`
- L87 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `existing.name.trim().toLowerCase() !== "credit note - customer return";`

### `server/services/accounting/unified-rollout/unifiedReleaseReadinessTx.ts`

- L65 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new ReleaseError("RELEASE_REASON_INVALID", "A reason of 10–1,000 characters is required", 400);`
- L174 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"Source code, CI and accounting evidence references must be independently reviewed by Claude and the accounting team; entering a link here does not verify its content.",`

### `server/services/accounting/unified-rollout/unifiedRolloutService.ts`

- L115 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const ref = input.evidenceReference.trim(),`
- L116 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes = input.notes.trim();`
- L117 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (ref.length < 12 || ref.length > 500 || notes.length < 10 || notes.length > 2000)`
- L119 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"RELEASE_EVIDENCE_INVALID",`
- L120 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"Provide a verifiable evidence reference and a review explanation",`
- L218 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"Current technical, security and finance evidence is required; Owner must be distinct from technical reviewer"`

### `server/services/accounting/voucher-lifecycle/voucherLifecycleService.ts`

- L138 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `required(request.reason, "reason");`

### `server/services/accounting/voucher-pathto6-boundary/voucherPathto6Boundary.ts`

- L205 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `message: "A stable request identity is required for this accounting operation.",`

### `server/services/accounting/voucher/voucherPostingService.ts`

- L10 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* this low-level primitive now requires a validated source identity at its API`
- L53 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function requireSourceIdentity(source: PostingSourceIdentity): void {`
- L131 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireSourceIdentity(source);`
- L161 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireSourceIdentity(source);`

### `server/services/accounting/voucherCorrection.ts`

- L106 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(input.reason ?? "").trim();`
- L110 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"VOUCHER_REVERSAL_REASON_REQUIRED",`
- L111 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `VOUCHER_CORRECTION_MESSAGES.reasonRequired`

### `server/services/accounting/voucherCorrectionHelpers.ts`

- L33 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reasonRequired: "A reason is required to reverse a voucher.",`

### `server/services/accounting/zambia-sales-net-position-reconciliation/salesNetPositionBridge.ts`

- L21 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `missingCostEvidenceCount: number;`
- L71 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (input.missingCostEvidenceCount > 0 || input.actualInventoryReliefUsd === null) {`

### `server/services/accounting/zambia-sales-net-position-reconciliation/zambiaSalesNetPositionReconciliation.ts`

- L149 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `missingCostEvidenceCount: aggregate.missing,`

### `server/services/admin/migrationVoucherPlan.ts`

- L68 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `moveIntact: plan.isExclusive && mutationReason !== READONLY_MIGRATED_VOUCHER_MESSAGE,`

### `server/services/ais/aisEtaEstimator.ts`

- L51 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (lat === null || lon === null) return { eta: null, confidence: null, source: null, reason: "No current AIS position", speedKnots: speed, distanceNm: null };`
- L52 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (destLat === null || destLon === null) return { eta: null, confidence: null, source: null, reason: "Destination coordinates are unavailable", speedKnots: speed, distanceNm: null };`
- L54 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (speed === null || speed < MIN_SPEED_KNOTS || speed > MAX_SPEED_KNOTS) return { eta: null, confidence: null, source: null, reason: "Vessel speed is not suitable for an ETA estimate", speedKnots: speed, distanceNm: null };`

### `server/services/ais/aisMessageParser.ts`

- L30 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return root?.MessageType === "SubscriptionConfirmation" || root?.messageType === "SubscriptionConfirmation";`

### `server/services/audit/auditService.ts`

- L170 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(event.reason ?? getAuditActorContext()?.reason ?? "").trim() || null;`

### `server/services/container-tracking/parcels-app-helpers.ts`

- L7 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { logAndConfirmEta, logEtaResolution, resolveEtaFromProvider } from "./eta";`

### `server/services/container-tracking/parcels-app.ts`

- L8 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { logAndConfirmEta, logEtaResolution, resolveEtaFromProvider, resolveEtaFromShipment } from "./eta";`

### `server/services/container-tracking/track-one.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { logAndConfirmEta, logEtaResolution, resolveEtaFromProvider } from "./eta";`
- L140 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `await saveTrackingCheck(containerId, result.provider, checkStatus, result.error ?? reason, null);`
- L142 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `logger.info(\`[ContainerTracking] ${containerNumber}: ${result.provider} failed (${reason}) — trying next provider\`);`

### `server/services/container-tracking/trackViaCmaProviders.ts`

- L15 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { logAndConfirmEta, logEtaResolution, resolveEtaFromProvider } from "./eta";`

### `server/services/container-tracking/trackViaMaerskProviders.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { logAndConfirmEta, logEtaResolution, resolveEtaFromProvider } from "./eta";`

### `server/services/containers/closedContainerLineCorrection.ts`

- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ReviewedAllocationEvidence,`

### `server/services/containers/offload-lifecycle/assertOffloadCurrencyValuedTx.ts`

- L20 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"This container's purchase orders are in a currency other than USD with no confirmed exchange rate: under perpetual inventory the stock cannot be valued, so the offload is refused. Record the purchase orders in USD first.";`

### `server/services/containers/offload-lifecycle/assertPropertiesLocalReceivingTx.ts`

- L18 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.reason !== null) throw new ContainerOffloadLifecycleError(row.reason, 409, "PROPERTIES_RECEIPT_HELD");`

### `server/services/containers/offload-lifecycle/reverseUnrecordedOffloadTx.ts`

- L54 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Verified Factory offload evidence is missing; reconcile before reversal",`

### `server/services/containers/offload-lifecycle/verifiedLocalOffloadChargeIdentity.ts`

- L1 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Exact, company-local identity for verified Factory receiving charges. */`
- L2 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function verifiedLocalOffloadChargeIdentity(companyId:number, containerId:number, containerNumber:string) {`
- L6 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new Error("Invalid verified local offload identity");`

### `server/services/containers/offload-lifecycle/verifiedLocalOffloadChargeVoucherIdsTx.ts`

- L5 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifiedLocalOffloadChargeIdentity,reconcileVerifiedLocalOffloadChargeIds } from "./verifiedLocalOffloadChargeIdentity";`
- L13 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `let identity:ReturnType<typeof verifiedLocalOffloadChargeIdentity>;`
- L14 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `try { identity=verifiedLocalOffloadChargeIdentity(companyId,containerId,containerNumber); }`

### `server/services/containers/reviewedStockRevaluation.ts`

- L9 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ReviewedAllocationEvidence = ReviewedAllocation & { valueDelta: string };`
- L151 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!p.items.length) return { stockDelta: toMoney(0), evidence: [] as ReviewedAllocationEvidence[] };`

### `server/services/emailService.ts`

- L86 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `error: \`Gmail authentication failed: ${getErrorMessage(verifyErr)}. Check your Gmail address and App Password in settings.\`,`
- L101 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Note: If you did not receive the attachment, it may have been filtered by your email provider or caught by a spam filter — please check your spam/junk folder.`

### `server/services/export-excel/workbook.ts`

- L143 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`SELECT fa.advance_date, fa.amount, fa.remaining_balance, fa.notes, fa.fully_paid, fa.repayment_type, fw.full_name AS worker_name, fw.employee_code, fw.department, fw.position FROM factory_worker_advances fa INNER JOIN factory_workers fw O`
- L147 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`SELECT fp.period_start, fp.period_end, fp.status, fp.base_salary, fp.bale_earnings, fp.kg_earnings, fp.overtime_pay, fp.bonuses, fp.deductions, fp.advances, fp.net_salary, fp.bales_count, fp.kg_processed, fp.overtime_hours, fp.total_worki`
- L159 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`SELECT fr.offloaded_at, fr.material_type, fr.quantity_kg, fr.received_kg, fr.used_kg, fr.rate_per_kg, fr.cost_per_kg, fr.cost_per_kg_usd, fr.notes, fc.container_number, fs.name AS supplier_name FROM factory_raw_stock fr LEFT JOIN factory_`
- L163 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`SELECT fmb.batch_number, fmb.batch_code, fmb.batch_date, fmb.total_weight_kg, fmb.cost_per_kg, fmb.total_cost, fmb.status, fmb.notes, fms.source_type, fms.weight_kg, fms.cost_per_kg AS source_cost_per_kg, fms.total_cost AS source_total_co`
- L167 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`SELECT fps.sale_number, fps.tx_date AS sale_date, fps.customer_name, fps.notes AS sale_notes, fps.total_amount AS sale_total, fps.currency_code, fps.payment_type, fps.status, fpsi.product_name, fpsi.article_code, fpsi.quantity, fpsi.unit_`
- L201 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`SELECT v.voucher_number, v.voucher_type, v.voucher_date, v.description AS narration, c.legal_name AS customer_name, si.code AS item_code, si.name AS item_name, l.name AS location_name, cni.quantity, cni.rate, cni.total_value, cni.inventor`

### `server/services/factory-arabic-translation-workbook/factoryArabicTranslationWorkbook.ts`

- L38 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (value.length > MAX_TRANSLATION_LENGTH) reasons.push(\`${label} exceeds ${MAX_TRANSLATION_LENGTH} characters\`);`
- L150 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!row.articleCode) reasons.push("Missing article code");`
- L152 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.articleCode && matches.length === 0) reasons.push("Unknown article code");`
- L153 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (matches.length > 1) reasons.push("Article code matches multiple products in this company");`
- L181 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `else if (reasons.length > 0) status = "invalid";`

### `server/services/factory-container-tracking/parcels-app-fallback.ts`

- L92 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confidence: identity.mmsi || identity.imo ? "verified" : "probable",`

### `server/services/factory-container-tracking/track-one.ts`

- L90 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confidence: identity.mmsi || identity.imo ? "verified" : "probable",`
- L117 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `lastDirectFallbackReason = result.provider + "_failed";`

### `server/services/factory/assertHardenedFinancialSchemaTx.ts`

- L116 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `erp_charge_type AS "erpChargeType", notes, locked_at AS "lockedAt"`
- L230 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(company_id,order_id,dispatch_id,financial_id,event_type,details,reason,actor_user_id,actor_username)`

### `server/services/factory/bale-recost/baleRecost.ts`

- L108 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `params.confirmVerifiedSoldBales !== true`
- L111 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"VERIFIED_SOLD_CONFIRM_REQUIRED",`

### `server/services/factory/bale-recost/baleRecostTypes.ts`

- L70 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `readonly code: "PLAN_CHANGED" | "NOTHING_TO_APPLY" | "VERIFIED_SOLD_CONFIRM_REQUIRED",`

### `server/services/factory/containerCommissionJournal.ts`

- L40 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `*     table has no "confirmed" flag, so a non-USD rate must be positive and`
- L109 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmed !== true || rate === null) return null;`
- L127 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(currency === containerCcy ? confirmedRate(containerCcy, row.fx_rate_to_usd, row.fx_rate_confirmed) : null);`

### `server/services/factory/costing-engine/containerLandedCost.ts`

- L216 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `const confirmed = commissionRecord.fxRateConfirmed === true;`
- L225 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `const snapshotConfirmed = container.commissionFxRateConfirmed === true;`
- L241 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `const snapshotConfirmed = container.commissionFxRateConfirmed === true;`
- L251 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `container.dutyStatus === "CONFIRMED"`

### `server/services/factory/currencyConversion.ts`

- L56 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const looksSet = confirmed !== undefined ? confirmed && rate.gt(0) : rate.gt(0) && !rate.eq(1);`

### `server/services/factory/customer-orders/bale-scanning/finalized-reference-eligibility.ts`

- L18 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ReturnBlocked(reason);`

### `server/services/factory/customer-orders/bale-scanning/finalized-reference-pricing.ts`

- L135 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function confirmedRate(correction: Inputs["correction"], line: Article["line"], rate: ReturnType<typeof toMoney>) {`
- L141 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!rate.gt(0)) refuse("Enter the confirmed price per kg.");`

### `server/services/factory/dispatch-invoice-integrity/dispatchInvoiceIntegrity.ts`

- L212 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `num(orderChargeEvidence?.missingChargeVouchers)===0,`
- L213 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"0 missing charge vouchers",str(orderChargeEvidence?.missingChargeVouchers));`

### `server/services/factory/dispatchTripFinancialPosting.ts`

- L240 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return refuse("TRIP_POSTING_INCOMPLETE", "The original financial posting evidence is missing; accounting review required");`

### `server/services/factory/dispatchTripFinancialPostingReversal.ts`

- L125 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return refuse("TRIP_POSTING_INCOMPLETE", "Original immutable posting evidence is missing");`
- L175 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: \`Reverse Factory dispatch trip ${scope.dispatchId}: ${args.reason.trim()}\`,`
- L183 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: scope.userId, username: scope.username, reason: args.reason.trim() },`
- L201 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `${JSON.stringify(reversedVoucherIds)}::jsonb,${numberId(original.id)},${args.reason.trim()},${scope.userId})`
- L217 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `args.reason.trim()`
- L235 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (args.reason.trim().length < 10 || args.reason.trim().length > 1000) {`
- L236 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `refuse("TRIP_REVERSAL_REASON_REQUIRED", "Enter an explanation between 10 and 1,000 characters");`

### `server/services/factory/dispatchTripFinancialSource.ts`

- L275 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Dispatch #27 amendment evidence is missing or inconsistent");`

### `server/services/factory/factory-fx-legacy-repair/factoryFxLegacyRepair.ts`

- L74 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type LegacySkipReason,`

### `server/services/factory/factory-fx-legacy-repair/factoryFxLegacyRepairHelpers.ts`

- L38 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type LegacySkipReason =`

### `server/services/factory/factory-fx-wallet-revaluation-plan/factoryFxWalletRevaluationMessages.ts`

- L11 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const FACTORY_FX_CONFIRMED_RATE_REQUIRED = "Save a confirmed EUR rate before changing a revalued wallet";`

### `server/services/factory/factoryDocumentFxRate.ts`

- L27 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"This factory document is in a currency with no confirmed exchange rate on or before its date. Enter the dated factory exchange rate for that currency first.";`
- L67 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (ccy === "USD") return { rate: "1", source: "identity", confirmedRateDate: documentDate };`
- L69 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!confirmed) throw new FactoryFxRateRequiredError(ccy, documentDate);`
- L75 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `source: confirmed.source === "manual" ? "manual" : "auto",`

### `server/services/factory/factoryFxRateOnDate.ts`

- L6 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `*   - "manual" rows, entered by a user (the confirmed company rates);`

### `server/services/factory/factoryFxWalletRevaluationPosting.ts`

- L20 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `FACTORY_FX_CONFIRMED_RATE_REQUIRED,`
- L92 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (active.length) throw new Error(FACTORY_FX_CONFIRMED_RATE_REQUIRED);`

### `server/services/factory/factoryLostBales.ts`

- L9 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type FactoryLostBaleConfirm,`
- L106 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const notes = input.notes || "Missing physical bale — retained in book inventory";`

### `server/services/factory/factoryRefStockTransfer.ts`

- L4 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type FactoryTransferConfirm, type FactoryTransferReceipt } from "@shared/factoryRefStockTransfer";`

### `server/services/factory/factoryRefStockTransferRecord.ts`

- L5 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type FactoryTransferConfirm,`
- L59 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `previous.notes !== (input.notes ?? "") ||`

### `server/services/factory/fxResolutionRepair.ts`

- L48 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `super(\`MANUAL_REVIEW_REQUIRED: ${reason} Historical costing on this container was not modified.\`);`
- L176 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `manualReviewReason: manualReviewRequired`
- L241 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new ManualReviewRequiredError(defined(plan.manualReviewReason, "manual review reason"));`
- L244 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new AlreadyConfirmedError(source, id, plan.oldFxRateToUsd, newFxRateToUsd);`

### `server/services/factory/historical-mix-batch-reconciliation/historicalMixBatchEvidence.ts`

- L10 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Confirmed historical repairs must use the separate reviewed replay system`
- L23 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type HistoricalMixSourceEvidence,`
- L34 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type HistoricalMixSourceEvidence,`

### `server/services/factory/historical-mix-batch-reconciliation/historicalMixBatchReconciliation.ts`

- L54 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidenceReviewBatches: active.filter((b) => b.classification === "EVIDENCE_REVIEW").length,`

### `server/services/factory/historical-replay/closureFinal.ts`

- L46 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasonByBatch.set(source.batchId, "UPSTREAM_BATCH_MISSING");`
- L121 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasonByBatch.set(batchId, "UPSTREAM_BATCH_MISSING");`
- L145 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasonByBatch.set(batchId, "MISSING_SUPPLIER_RATE");`
- L153 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasonByBatch.set(batchId, "DIRECT_CONTAINER_MISSING");`

### `server/services/factory/historical-replay/downstreamGate.ts`

- L9 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* cannot be bypassed with a previously issued signed scope/confirmation token.`

### `server/services/factory/historical-replay/exactScopeV7Final.ts`

- L134 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw safetyError("Historical Replay found suppliers with raw-material evidence but no replay timeline.", {`
- L187 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw safetyError("Historical Replay has blocked batches. Resolve every reason before preparing a token.", {`

### `server/services/factory/historical-replay/lockExactHistoricalCostReplayV6Scope.ts`

- L103 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new StaleTokenError("This confirmation token has already been used. Re-run Prepare Historical Replay.");`

### `server/services/factory/historical-replay/read-model/corrections.ts`

- L63 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasonByBatch.set(source.batchId, "UPSTREAM_BATCH_MISSING");`
- L112 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasonByBatch.set(batchId, "MISSING_SUPPLIER_RATE");`
- L180 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasons: [reasonByBatch.get(batchId) ?? "UPSTREAM_BATCH_MISSING"],`

### `server/services/factory/historical-replay/read-model/timeline.ts`

- L138 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (missingDates > 0) reasons.push("MISSING_EVENT_DATES");`
- L152 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `safeToRepair: reasons.length === 0,`

### `server/services/factory/historical-replay/read-model/universe-costs.ts`

- L11 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ScanReason,`

### `server/services/factory/historical-replay/securePreviewHelpers.ts`

- L156 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `addBlockedReason(blockedByBatchId, row.batch_id, row.batch_code, "UPSTREAM_BATCH_MISSING");`

### `server/services/factory/historical-replay/types.ts`

- L36 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ScanReason =`

### `server/services/factory/historical-replay/typesTypes.ts`

- L3 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ReplayBlockReason =`

### `server/services/factory/historicalBaleCostAudit.ts`

- L38 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `-- strongest invoice evidence, so a later clean VERIFIED link cannot`

### `server/services/factory/jnahDispatch27PriceAmendment.ts`

- L30 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Dispatch #27 original signed evidence changed; no amendment applied");`

### `server/services/factory/jnahDispatch27Repair.ts`

- L28 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!ok) throw new Error("JNAH27_AMENDMENT_REFUSED: " + reason);`
- L222 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ledger_account_id,offset_ledger_account_id,erp_charge_type,notes)`
- L224 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ledger_account_id,offset_ledger_account_id,erp_charge_type,notes`
- L243 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(await preservedFactoryEvidence(tx)) === evidenceBefore,`
- L270 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `!apply || options.confirmation === JNAH27_REPAIR_CONFIRMATION,`

### `server/services/factory/jnahDispatch27RepairStartup.ts`

- L20 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (mode === "apply" && confirmation !== JNAH27_REPAIR_CONFIRMATION) {`
- L21 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("JNAH27_REPAIR_CONFIRMATION_REQUIRED");`
- L23 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const result = await runJnahDispatch27Repair({ apply: mode === "apply", confirmation });`

### `server/services/factory/manual-production-bonus-payment/manualProductionBonusPaymentService.ts`

- L33 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!id(companyId) || !actor.userId) bad(401, "Signed-in factory approver required");`
- L194 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!isRealBonusDate(date) || !reason.trim()) bad(400, "Reversal date and reason required");`
- L211 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const narration = \`Reversal of manual production bonus #${paymentId}: ${reason.trim().slice(0, 400)}\`;`
- L230 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reversal_reason=${reason.trim().slice(0, 400)},reversed_by=${actor.userId},reversed_at=now()`

### `server/services/factory/manual-production-bonus-payment/manualProductionBonusPaymentServiceHelpers.ts`

- L38 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (value.confirm !== true) bad(400, "Confirm the manually entered amounts before posting");`

### `server/services/factory/masterBaleManagement.ts`

- L197 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (before.businessDate !== after.businessDate || before.notes !== after.notes) {`

### `server/services/factory/mix-batch-edit-review/mixBatchEditReview.ts`

- L84 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.trim().length < 10 || reason.trim().length > 500) {`
- L85 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `warnings.push("An audit reason between 10 and 500 characters is required for a source edit.");`
- L271 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`

### `server/services/factory/mix-integrity-monitor/buildMixMonitorSnapshot.ts`

- L96 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Factory monitoring company mismatch: cross-tenant evidence rejected");`
- L213 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Supplier ADD #" + adj.adjustmentId + " — missing valuation evidence",`

### `server/services/factory/mix-lifecycle-audit/mixLifecycleAudit.ts`

- L183 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidenceReviewBatches: active.filter((b) => b.classification === "REQUIRES_REVIEW").length,`

### `server/services/factory/mix-provenance-audit/mixProvenanceAudit.ts`

- L21 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type AdjustmentEvidenceException,`
- L30 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type AdjustmentEvidenceException,`
- L183 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(a.currency_code ?? "USD").toUpperCase() === "USD" ? "BASIS_EVIDENCE_REQUIRED" : "FX_AND_BASIS_EVIDENCE_REQUIRED",`
- L185 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const nonUsd = adjustmentEvidence.filter((a) => a.classification === "FX_AND_BASIS_EVIDENCE_REQUIRED");`
- L201 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `unclassifiedValuedAdds: adjustmentEvidence.length,`
- L258 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"a.date::text,a.type,a.kg::text,a.cost_per_kg::text,a.currency_code,a.valuation_basis,a.reference,a.notes " +`

### `server/services/factory/mix-provenance-audit/mixProvenanceAuditHelpers.ts`

- L120 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `classification: "FX_AND_BASIS_EVIDENCE_REQUIRED" | "BASIS_EVIDENCE_REQUIRED";`

### `server/services/factory/mixLifecycle.ts`

- L118 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (item.notes != null && typeof item.notes !== "string") {`
- L119 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new MixLifecycleRefusal("Usage notes must be text.", 400);`
- L124 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notes: typeof item.notes === "string" ? item.notes.slice(0, 2000) : null,`
- L144 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (values.confirmRemainderAsWaste !== true) {`
- L150 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof values.wasteReason === "string" ? values.wasteReason.trim() : "";`
- L151 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 10 || reason.length > 1000) {`
- L152 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new MixLifecycleRefusal("Waste finalization needs a 10–1000 character reason.", 400);`

### `server/services/factory/netPositionFxWalletCoverage.ts`

- L11 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { HistoryEvidenceGap } from "./netPositionHistoryCoverage";`

### `server/services/factory/netPositionHistoryCoverage.ts`

- L14 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type HistoryEvidenceSeverity = "review" | "blocked";`
- L55 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type EvidenceCounters = {`
- L83 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"A dated receipt lacks a confirmed original USD unit cost. The supplier's current rate cannot prove its earlier value.",`
- L163 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// must never masquerade as historical evidence coverage.`

### `server/services/factory/netPositionRowHistoryCoverage.ts`

- L4 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* An installed trigger is not sufficient evidence on its own: it must have`

### `server/services/factory/post-offload-historical-replay/postOffloadHistoricalReplay.ts`

- L136 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `status: blockedReasons.length > 0 ? "blocked" : "no_changes",`
- L141 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `blockedReasons.length > 0`
- L144 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `blockedReasons: blockedReasons.length > 0 ? [...new Set(blockedReasons)] : undefined,`

### `server/services/factory/post-offload-reconciliation/postOffloadReconciliation.ts`

- L150 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `\`historical supplier-cost replay ${historicalReplay.status}: ${historicalReplay.reason || "repair required"}\``

### `server/services/factory/post-offload-safety/postOffloadSafetyImplParseReplayScope.ts`

- L162 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.reasons.some((reason) => typeof reason !== "string")`

### `server/services/factory/productionBonusCategoryEvidenceService.ts`

- L6 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CategoryEvidenceResult,`
- L7 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CategoryEvidenceWorker,`
- L8 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CategoryEvidenceLink,`
- L9 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CategoryEvidenceBale,`
- L79 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(baleRows.length>50000)throw new Error("Production bonus category evidence too large");`

### `server/services/factory/productionTargetBonusReportAdapter.ts`

- L121 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Posted bonus lacks matching voucher/account evidence");`

### `server/services/factory/raw-stock-recalc/cost-math.ts`

- L68 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Detailed per-line other-charges — required for correct fingerprinting. */`

### `server/services/factory/raw-stock-recalc/getMixBatchSourceCostMismatchPreview.ts`

- L214 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "Container FX rate is unresolved — cannot determine authoritative USD cost.",`

### `server/services/factory/raw-stock-recalc/source-mismatches.ts`

- L200 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `skippedReason: "Direct-from-supplier source — requires a manually entered cost/kg.",`

### `server/services/factory/rawStockOffload/offloadPlan.ts`

- L23 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* The offload's exchange rate. A container with a confirmed operator-entered`
- L32 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `container.fxRateConfirmed === true &&`
- L69 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `dutyVal: body.dutyStatus === "CONFIRMED" ? requestNumber(body.dutyAmount || "0") : 0,`

### `server/services/factory/reassignPostedDispatchesTx.ts`

- L54 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"The posted dispatch does not match its signed source. Accounting review is required."`
- L97 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ledger_account_id,offset_ledger_account_id,erp_charge_type,notes)`
- L99 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ledger_account_id,offset_ledger_account_id,erp_charge_type,notes`

### `server/services/factory/ref-sac-report/refSacSalesReport.ts`

- L5 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { classifyRefSacSaleEvidence, summarizeRefSacSales, type RefSacReportFilters, type RefSacSaleRow, type RefSacSaleEvidence } from "@shared/factoryRefSacReports";`

### `server/services/factory/repairToken.ts`

- L2 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Generic signed, expiring confirmation-token helper for admin repair flows`
- L31 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `super(\`Invalid confirmation token: ${reason}\`);`
- L91 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Verifies signature + expiry and returns the embedded payload. Throws`

### `server/services/factory/shared/refSacLabelCollision.ts`

- L7 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* A dedicated REF SAC reference must not also denote an existing ordinary`

### `server/services/factory/target-bonus-payment/targetBonusPaymentService.ts`

- L77 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!actor.userId) throw new HttpError(401, "A signed-in approver is required");`

### `server/services/factory/target-bonus-payment/targetBonusPaymentServiceHelpers.ts`

- L126 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (typeof reason !== "string" || !reason.trim()) throw new HttpError(400, "A reversal explanation is required");`
- L145 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const narration = \`Reversal of Production Targets bonus payment #${paymentId}: ${reason.trim().slice(0, 400)}\`;`
- L165 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reversed_at=now(), reversed_by=${actor.userId}, reversal_reason=${reason.trim().slice(0, 400)}`

### `server/services/factory/targetBonusPaymentPolicy.ts`

- L39 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (value.confirm !== true) throw new TargetBonusPaymentPolicyError(400, "Review and confirm the payment before posting");`

### `server/services/factory/weeklyBonusPaymentPolicy.ts`

- L21 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (raw.confirm !== true) return bad("Confirm the reviewed weekly payment before posting");`

### `server/services/factory/weeklyBonusPaymentService.ts`

- L40 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// The review is immutable. Verify its signed frozen snapshot has not drifted,`
- L121 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!actor.userId) throw new HttpError(401, "Signed-in approver required");`
- L217 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 400)`
- L218 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new HttpError(400, "Reversal reason is required (up to 400 characters)");`
- L219 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!actor.userId) throw new HttpError(401, "Signed-in approver required");`
- L237 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const narration = \`Reversal of Production Targets weekly bonus #${paymentId}: ${reason.trim()}\`;`
- L255 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reversed_at=now(), reversed_by=${actor.userId}, reversal_reason=${reason.trim()}`

### `server/services/immutable-stock-transfer-revision-lifecycle/createImmutableStockTransferRevision.ts`

- L33 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = input.note?.trim() || null;`

### `server/services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle.ts`

- L41 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = reasonInput?.trim() || null;`

### `server/services/intercompany/accessiblePaymentPair.ts`

- L22 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { requirePairedCashAuthorization } from "./pairedPaymentAuthorization";`
- L69 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.confirmationEvidence.trim().length < 8 ||`
- L70 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.confirmationEvidence.length > 2000 ||`
- L71 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.reason?.trim() ||`
- L72 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 3 ||`
- L73 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.length > 1000 ||`
- L160 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function accessiblePaymentPair(relationshipId: number, actor: EditIdentity, requireEnabled = true) {`
- L177 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await requirePairedCashAuthorization(pair, actor);`

### `server/services/intercompany/cancel.ts`

- L62 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason = input.reason.trim();`
- L167 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `cancellationEvidence: input.cancellationEvidence.trim(),`
- L196 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: input.cancellationEvidence.trim(),`

### `server/services/intercompany/capture-cutover-baseline/analyzeCutoverEvidence.ts`

- L5 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { supplierEvidenceRow, type CutoverIssue } from "./cutoverSupplierEvidence";`
- L132 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"External document and supplier identity verification, payment allocation, duplicate disposition and clearing account approval",`
- L133 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"Legacy parent journals lacking durable identity; confirm original owners before any cutover",`

### `server/services/intercompany/capture-cutover-baseline/capturePropertiesCutoverBaseline.ts`

- L26 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hasRolePermission(input.role, "system.developer")) throw new TradingImportError(403, "Full historical audit requires Developer access across all companies");`
- L123 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new TradingImportError(409, "Accounting evidence changed since the audit. Capture a new baseline.");`
- L148 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase2FreezeInput=AuditInput&{baselineDigest:string;mappings:SupplierMapping[];parentReviews:Array<{poId:number;action:"retain-proof"|"hold";voucherId:number|null;receivableAccountId:number|null;evidence:string}>;creditReviews:A`
- L155 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(baseline.digest!==input.baselineDigest||baseline.data.erpCompanyId!==input.erpCompanyId||baseline.data.propertiesCompanyId!==input.propertiesCompanyId||baseline.data.asOf!==input.asOf)throw new TradingImportError(409,"Accounting evidence`
- L166 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(!original||!r.evidence.trim())throw new Error("Missing original parent review or evidence");`
- L167 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(r.action==="retain-proof"&&(original.status==="held"||r.voucherId!==original.parentVoucherId||r.receivableAccountId!==original.parentReceivableAccountId))throw new Error("Parent proof does not match unique immutable journal evidence");`
- L172 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(!original||!r.evidence.trim())throw new Error("Missing original credit review or evidence");`
- L173 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(r.action==="retain-pair"&&(original.heldReasons.length||r.receivableAccountId!==original.originalParentReceivableAccountId||r.receivableAccountId===null))throw new Error("Credit disposition does not match the original account evidence");`

### `server/services/intercompany/capture-cutover-baseline/collectCutoverDocuments.ts`

- L63 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (supplierIds.length > 4000) throw new Error("Supplier audit requires partitioned evidence; no partial manifest returned");`
- L158 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (parentVoucherIds.length > 20000) throw new Error("Parent voucher audit requires partitioned evidence");`
- L170 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (creditAccountIds.size > 10000) throw new Error("Credit account audit requires partitioned evidence");`

### `server/services/intercompany/capture-cutover-baseline/cutoverSupplierEvidence.ts`

- L22 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type SupplierEvidenceContext = {`
- L172 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `.filter((row) => row.companyId === supplier.companyId || row.evidenceLineIds.length || row.canonical !== "0.00");`

### `server/services/intercompany/capture-cutover-baseline/historicalOtwGroupPreflight.ts`

- L6 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type PreflightEvidence = {`
- L66 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Voucher = PreflightEvidence["voucherRows"][number];`
- L67 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Po = PreflightEvidence["pos"][number];`
- L68 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Entry = PreflightEvidence["entries"][number];`
- L69 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Container = PreflightEvidence["physical"][number];`
- L102 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!evidence.validPurchase) return "invalid-original-purchase";`
- L103 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (directGit && linkedGitVoucherIds.length) return "conflicting-git-evidence";`
- L106 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (linkedGitVoucherIds.length > 1) return "conflicting-git-evidence";`
- L223 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `legacyPeriodicPos: pos.filter((p) => p.capitalizationEvidence === "legacy-periodic-review").length,`
- L224 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `missingOrConflictingGitPos: pos.filter((p) => MISSING_OR_CONFLICTING_GIT.includes(p.capitalizationEvidence)).length,`

### `server/services/intercompany/confirmMirroredPayment.ts`

- L63 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmationEvidence: input.confirmationEvidence.trim(),`
- L64 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L80 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function confirmMirroredPayment(input: MirroredPaymentInput, actor: EditIdentity) {`
- L137 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `duplicate.status !== "confirmed" ||`
- L187 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: "Actual confirmed receipt " + input.transferReference.trim(),`
- L189 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L206 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: "Actual confirmed payment " + input.transferReference.trim(),`
- L208 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L229 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmationEvidence: input.confirmationEvidence.trim(),`
- L265 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eventType: "intercompany-confirmed-paired-cash",`

### `server/services/intercompany/confirmSharedCharge.ts`

- L31 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ConfirmSharedChargeInput,`
- L34 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function confirmSharedCharge(input: ConfirmSharedChargeInput, identity: EditIdentity) {`
- L91 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidenceReference: input.evidenceReference.trim(),`
- L173 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eventType: "shared-invoice-confirmed",`

### `server/services/intercompany/container-trading-workbook/containerImportPlan.ts`

- L157 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// included. A UI confirmation checkbox cannot silently discard PO charges.`
- L159 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const chosenEvidence = selection.chargeEvidenceReference?.trim() || null;`
- L161 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (chosenEvidence && chosenEvidence.length > 250) {`
- L162 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error(name + ": charge evidence reference is too long");`
- L210 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error(name + ": confirmed landed cost does not reconcile");`

### `server/services/intercompany/container-trading-workbook/containerTradingWorkbook.ts`

- L25 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `chargeEvidenceReference: z.string().trim().max(250).optional(),`

### `server/services/intercompany/correctLinkedReceipt.ts`

- L15 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireReceivingPairPermission } from "./receivingAccess";`
- L136 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(!input.confirmedLocalChargeCorrection || (input.localChargeEvidence?.trim().length ?? 0) < 8)`
- L138 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `rejectEdit("Confirm the actual local charge correction and provide its accounting evidence");`
- L184 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L206 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L209 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `localChargeEvidence: input.localChargeEvidence?.trim() ?? "",`
- L237 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L238 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `localChargeEvidence: input.localChargeEvidence?.trim() ?? "",`
- L250 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `await requireReceivingPairPermission(trade, actor);`

### `server/services/intercompany/daybook-legacy-import-consolidation/daybookLegacyImportConsolidation.ts`

- L35 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WHERE a.event_type = 'container-import-confirmed'`

### `server/services/intercompany/destinationStockMapping.ts`

- L1 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { type StockAliasIdentity, type IncomingStockLine, verifiedStockRowKey } from "./stockRowIdentity";`
- L2 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export { type StockAliasIdentity, type IncomingStockLine, verifiedStockRowKey } from "./stockRowIdentity";`

### `server/services/intercompany/editLinkedTransport.ts`

- L38 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Evidence = ReturnType<typeof linkedReceiptStockEvidence>;`
- L93 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `refuse("Missing original receipt evidence.");`
- L112 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (images.size !== receivedLines.length || images.size !== r.stockEvidence.length)`

### `server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEdit.ts`

- L116 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `documentEvidence = input.documentEvidence.trim();`
- L140 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L155 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`

### `server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEditRequest.ts`

- L46 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.reason?.trim() ||`
- L47 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.length > 1000 ||`
- L54 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function invalidAdjustmentEvidence(input: HistoricalLineAdjustmentInput) {`
- L56 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `input.confirmedNewSupplierAdjustment !== true ||`
- L60 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof input.documentEvidence !== "string" ||`
- L61 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.documentEvidence.trim().length < 8 ||`
- L62 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.documentEvidence.length > 2000`
- L71 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (invalidTradeIdentity(input, identity, trade) || invalidRequestShape(input) || invalidAdjustmentEvidence(input))`
- L72 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `rejectEdit("Verified company pair and new supplier adjustment evidence required");`
- L78 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (change.confirmedUnpaidFreight !== true)`
- L92 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`

### `server/services/intercompany/historical-linked-trade-edit/historicalPoCostAdjustment.ts`

- L7 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { cents, fullPoCost, signedPair, requireCostEqual } from "../payment-core/tradeRevisionMath";`
- L102 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("Historical single-PO cost evidence required");`
- L161 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedUnpaidFreight: split.changed && payerChange?.confirmedUnpaidFreight === true,`

### `server/services/intercompany/historical-linked-trade-edit/historicalPoCostAdjustmentPosting.ts`

- L55 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `source: { type: "ic-historical-cost-v" + prepared.evidence.version + "-" + key, id: input.revisionId },`
- L74 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (prepared.evidence.version === 3) {`

### `server/services/intercompany/historical-otw-conversion/historicalOtwConversionService.ts`

- L31 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new TradingImportError(409, "Accounting evidence changed; capture a new baseline");`
- L70 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new TradingImportError(409, "Accounting evidence changed");`
- L182 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const evidence = input.reviewEvidence.trim();`
- L183 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (evidence.length < 8 || evidence.length > 1000)`
- L195 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence: p.status === "held" ? p.heldReasons.join("; ") : evidence + " | Baseline " + baseline.digest,`
- L199 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `action: p.heldReasons.length ? "hold" : "retain-pair",`
- L200 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `receivableAccountId: p.heldReasons.length ? null : p.originalParentReceivableAccountId,`
- L201 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: p.heldReasons.length ? p.heldReasons.join("; ") : evidence + " | Baseline " + baseline.digest,`
- L223 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const reasons = row.heldReasons.filter((r) => r !== "trading-account-mapping-unavailable");`
- L224 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return reasons.length ? [{ containerId: row.containerId, containerNumber: row.containerNumber, reasons }] : [];`

### `server/services/intercompany/historical-receipt/committedHistoricalLifecycleAuthority.ts`

- L34 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const pair = verifyLifecycleAccess(tx, trade, identity, operation);`
- L35 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { database, eventType, committedEvidence } = await conversionEvidence(tx, trade, operation);`
- L72 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("No verified committed conversion evidence for this historical trade on the current database");`
- L82 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function verifyLifecycleAccess(tx: DbTransaction, trade: Trade, identity: EditIdentity, operation: Operation) {`
- L102 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// Verify the primary database identity recorded by the original cutover.`
- L135 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { database, eventType, committedEvidence };`

### `server/services/intercompany/historical-receipt/historicalReceiptAccounting.ts`

- L19 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Historical destination posting evidence missing");`

### `server/services/intercompany/historicalFreightAccount.ts`

- L48 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Original historical freight evidence is invalid");`
- L95 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!event) throw new Error("Original converted PO evidence missing");`
- L124 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.version !== 1 && evidence.version !== 2) ||`
- L125 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.formerParentId !== identity.originalOwnerId ||`
- L126 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.propertiesId !== input.propertiesId ||`
- L127 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.originalAccountId !== identity.originalAccountId ||`
- L156 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (valid.rows[0]?.ok !== true) throw new Error("Migrated freight account handover evidence does not reconcile");`

### `server/services/intercompany/historicalFreightReallocation.ts`

- L9 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type HistoricalFreightPayerChange = { creditor: FreightCreditor; confirmedUnpaidFreight: true };`
- L45 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(requested?.confirmedUnpaidFreight!==true)throw new Error("Confirm the full freight amount is still unpaid and supported by the reviewed document");`

### `server/services/intercompany/holdLinkedReceiptState.ts`

- L36 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!actor.userId?.trim() || actor.reason.trim().length < 3 || actor.reason.length > 1000) {`
- L37 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("A reason is required");`

### `server/services/intercompany/import-verified-factory-purchase/importVerifiedFactoryPurchaseSteps.ts`

- L278 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `source: { type: "properties-verified-factory-import", id: identity.containerNumber },`

### `server/services/intercompany/import-verified-factory-purchase/verifiedFactoryPurchasingOrigin.ts`

- L15 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { hasVerifiedFactoryImportAuthorization } from "../../../routes/import/verifiedFactoryImportAuthorization";`
- L39 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!await hasVerifiedFactoryImportAuthorization(input.userId, input.erpCompanyId, identity.factoryCompanyId)) return fail();`
- L48 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if(!canAuthorizeVerifiedFactoryImport(roles,input.erpCompanyId,identity.factoryCompanyId))return fail();`

