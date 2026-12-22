# Confirmation simplification — backend and shared contract candidate register

Pinned baseline: `870c9d635d5772224390b84d315239a2c28071ac`. See [checklist](confirmation-simplification-program.md). This register is a static candidate inventory, including non-mandatory and false-positive screening results. A marker is an excerpt, not a complete validation contract. Do not treat a U/B classification as approved simplification. All existing role, company, permission, identity, evidence and accounting safeguards remain in force.

Reviewed 384 candidate files. 166 matched the follow-up textual detection pattern.

### `server/aiAgentTools.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/auth.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L192 `requireRecentPasswordConfirmation: true,`
- L196 `result.code === "SESSION_PASSWORD_CONFIRMATION_REQUIRED" ? "Password confirmation required" : "Unauthorized";`

### `server/authDenialLog.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/authHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/authWriteGuards.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/chat/buildStockTransferDraftsAnalysis.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/edge/operatorRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/helpers/groupNetPosition.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/lib/logger.ts`

P4 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L135 `if (denied?.reason === "SESSION_REQUIRED" && denied.path === "/api/auth/me") return "debug";`

### `server/lib/loggerHelpers.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L146 `return 'Access to ${String(denied.path \|\| "the requested page")} was denied because ${denied.reason === "SESSION_REQUIRED" ? "an active session was required" : "access was not permitted"}';`

### `server/lib/ticketPolicy.ts`

P6 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L61 `if (action === "finalize" && !details.resolutionNote?.trim()) throw new Error("TICKET_RESOLUTION_REQUIRED");`
- L62 `if (action === "reopen" && !details.reason?.trim()) throw new Error("TICKET_REOPEN_REASON_REQUIRED");`

### `server/lib/ticketService.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/middleware/clientObservability.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/middleware/deletedItemCompanyScope.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/middleware/unifiedAccountingRolloutBoundary.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/offline/browserSync/browserFactoryScanApply.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/offline/browserSync/browserReceivingSnapshot.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L107 `const held = (reason: string) => new Phase9EventConflict("PHASE9_BROWSER_RECEIVING_REVIEW_REQUIRED", { reason });`

### `server/offline/browserSync/browserRentalReceiptApply.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/accounting-integrity/legacyPlugAndBackfillRoutes.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L56 `reason: z.string().nullable().optional(),`
- L80 `reason: typeof reason === "string" ? reason : null,`
- L86 `res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/admin/accountMigrationWriteSchemas.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L94 `reason: z.string().trim().min(5).max(500),`
- L95 `documentEvidence: z.string().trim().min(5).max(500),`

### `server/routes/admin/deleted-items/location-summary.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/deleted-items/orphaned-records.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/permissionControlCenterRoutes.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L54 `reason: z.string().trim().min(10).max(500),`
- L68 `reason: z.string().max(500),`
- L77 `reason: z.string().trim().min(10).max(500),`

### `server/routes/admin/poSupplierReconciliationRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/registerEmployeeMigrationAndPermissionRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/registerLegacyFreightAdjustmentRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/registerPoSupplierReconciliationApplyRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/registerUserFeatureOverrideRoutes.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L129 `const reasonText = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`

### `server/routes/admin/repair/inventory-values.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/repair/misc.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/admin/repair/rebuild-inventoryHelpers.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L22 `reason: z.string().optional(),`

### `server/routes/admin/repair/registerOrphanedPosSalesRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/application-ai-lazy/checkUploadedItemCodes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/auth/coreAuthRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/auth/exchangeRateSaveSteps.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/balance-repair/undo.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/balance-repair/undoScope.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/bale-reprint-and-settings/legacyMissingBaleRecovery.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/containers/registerContainerLineCorrectionRoutes.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L21 `reason: z.string().trim().min(3).max(1000),`

### `server/routes/cost-center-historical/costCenterHistoricalRoutesSourceSql.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L92 `reason: z.string().trim().min(5).max(500),`
- L158 `reason: p.reason.trim(),`

### `server/routes/cost-center/costCenterRoutesSourceInCompany.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L51 `reason: z.string().trim().min(3).max(500),`
- L75 `reason: z.string().trim().min(3).max(500),`

### `server/routes/cost-center/recordCostCenterAllocationReplacement.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/debug/offloadToggleCorrectionHandlers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/debug/orphanedChargeVoucherRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/debug/registerOffloadOptionalToggle.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L45 `reason: z.string().trim().min(3).max(1000),`
- L60 `confirmedErroneousCharges: z.literal(true).optional(),`
- L67 `reason: z.string().trim().min(3).max(1000),`

### `server/routes/erp-payroll/payrollWriteSchemas.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L180 `reason: z.string().trim().min(1).max(1000),`
- L208 `reason: z.string().trim().min(1).max(1000),`

### `server/routes/erp-payroll/runs.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/export/exportRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory-intelligence/dashboard-waste.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L29 `reason: z.string().nullable().optional(),`

### `server/routes/factory/attributionHistoricalRepairRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L109 `confirmation: z.string().optional(),`
- L130 `confirmationRequired: APPLY_CONFIRMATION,`

### `server/routes/factory/bales/registerBaleRestoreToStockRoute.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L44 `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L45 `if (!reason \|\| reason.length > 500) {`
- L46 `return res.status(400).json({ message: "A restoration reason of up to 500 characters is required" });`

### `server/routes/factory/bales/restoreToStockInput.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L8 `reason: z.string().optional(),`
- L16 `confirmedExistingStock: z.literal(true),`

### `server/routes/factory/containers/delete.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/containers/factoryRawStockRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/containers/other-charges-currency-admin.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/containers/other-charges.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/containers/updateTransaction.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L39 `reason.length < 5 \|\|`
- L40 `reason.length > 500 \|\|`

### `server/routes/factory/customer-orders/bale-scanning/finalized-returns-helpers.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L20 `reason: z.string().nullable().optional(),`

### `server/routes/factory/customer-orders/bale-scanning/finalized-returns.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L62 `if (reason.length < 5 \|\| reason.length > 500)`
- L63 `return res.status(400).json({ message: returnMessage(req, "reasonRequired") });`

### `server/routes/factory/customer-orders/bale-scanning/priceScannedBaleTx.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L85 `confirmationRequired: true,`
- L95 `if (decision.reason === "quantity_exceeded" && enforceOverload) {`
- L102 `confirmationRequired: true,`
- L112 `decision.reason === "not_in_proforma" &&`
- L121 `confirmationRequired: true,`

### `server/routes/factory/customer-orders/bale-scanning/registerFinalizedReturnReadRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L41 `reasonRequired: {`

### `server/routes/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L127 `typeof data.reason !== "string" \|\|`
- L128 `data.reason.trim().length < 10 \|\|`
- L129 `data.reason.trim().length > 1000`
- L137 `s.reason = data.reason.trim();`

### `server/routes/factory/customer-orders/loading-dispatch-lifecycle/loadingDispatchLifecycleHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/loading-dispatch-lifecycle/loadingDispatchLifecycleRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/loading-dispatch-lifecycle/registerLoadingDispatchCloseRoute.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L41 `refusal(400, "CONFIRMATION_REQUIRED", "Refresh the close review and explicitly confirm End Dispatch");`
- L97 `"REASON_REQUIRED",`

### `server/routes/factory/customer-orders/loading-dispatch-order-overview/loadingDispatchOrderOverviewWorkbook.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationModel.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation/loadingDispatchOrderReconciliationRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation/registerOrderReconciliationRemoveUnshippedRoute.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/loading-dispatch-report/loadingDispatchReportWorkbook.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/loading-dispatch-scan/loadingDispatchScanRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L44 `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L45 `if (reason.length < 3 \|\| reason.length > 500) {`
- L167 `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L168 `if (reason.length < 3 \|\| reason.length > 500) {`

### `server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L78 `throw new Refusal(400, "INVALID_BODY", "A financial posting confirmation is required");`
- L143 `typeof input.reason !== "string" \|\|`
- L144 `input.reason.trim().length < 10 \|\|`
- L145 `input.reason.trim().length > 1000`

### `server/routes/factory/customer-orders/proformaCapacityEnforcement.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/customer-orders/shared/loadingDispatchWriteSchemas.ts`

P2 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L28 `discrepancyReason: z.string().nullable().optional(),`
- L35 `body: z.strictObject({ reason: z.string().optional() }),`
- L51 `notes: z.string().nullable().optional(),`
- L85 `body: z.strictObject({ confirm: z.boolean().optional(), reason: z.string().optional() }),`
- L130 `reason: z.string().optional(),`
- L140 `reason: z.string().optional(),`
- L152 `reason: z.string().optional(),`

### `server/routes/factory/dispatch-batches/bale-scans.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L43 `body: z.union([z.undefined(), z.strictObject({ reason: z.string().nullable().optional() })]),`

### `server/routes/factory/dispatch-batches/dispatch.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L31 `body: z.strictObject({ reason: z.string().optional() }),`
- L96 `if (!reason \|\| !reason.trim())`
- L97 `return res.status(400).json({ message: "reason is required to reopen a dispatched ride" });`
- L119 `reopenReason: reason.trim(),`

### `server/routes/factory/docs-users/applyDaybookCostEditTx.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L122 `notes: 'Edited via daybook cost-edit. Reason: ${reason.trim()}',`

### `server/routes/factory/docs-users/daybookVoucherVoid.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/docs-users/parseDaybookCostEditRequest.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L27 `if (!reason \|\| typeof reason !== "string" \|\| reason.trim().length === 0) {`
- L28 `return { done: true as const, value: res.status(400).json({ message: "Edit reason is required" }) };`

### `server/routes/factory/docs-users/registerDaybookCostEditRoute.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L33 `reason: z.string().optional(),`
- L198 `reason: reason.trim(),`

### `server/routes/factory/docs-users/registerDaybookEntryEditRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L27 `reason: z.string().optional(),`
- L54 `if (!reason \|\| typeof reason !== "string" \|\| reason.trim().length === 0) {`
- L55 `return res.status(400).json({ message: "Edit reason is required" });`
- L209 `reason: reason.trim(),`
- L229 `reason: 'factory-daybook-edit: ${reason.trim()}',`

### `server/routes/factory/factoryTargetBonusPaymentRoutes.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L49 `reason: z.string().nullable().optional(),`

### `server/routes/factory/fx-agent-wallet/fxAgentWalletRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L42 `reason.length > 500 \|\|`

### `server/routes/factory/fx-agent-wallet/fxAgentWalletRouteSchemas.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/insurance-historical-repair/insuranceHistoricalRepairRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L272 `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/factory/insurance/factoryInsuranceRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/insurance/registerInsuranceImportApplyRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L183 `message: 'Type ${CLEAR_CONFIRMATION} to confirm',`
- L184 `confirmationRequired: CLEAR_CONFIRMATION,`

### `server/routes/factory/mix-batches/applyMixBatchSourcesTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/mix-batches/applyMixBatchUpdateTx.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L65 `if (notes !== undefined) batchUpdates.notes = notes?.trim() \|\| null;`
- L120 `...(notes !== undefined ? { notes: { old: batchBefore.notes ?? null, new: notes?.trim() \|\| null } } : {}),`

### `server/routes/factory/mix-batches/finalize-delete.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/mix-batches/mixBatchWriteSchemas.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L52 `notes: z.string().nullable().optional(),`
- L81 `notes: z.string().nullable().optional(),`
- L86 `sourceEditReason: z.string().optional(),`
- L102 `wasteReason: z.string().optional(),`
- L127 `notes: z.string().nullable().optional(),`

### `server/routes/factory/mix-batches/prepareMixBatchUpdate.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L40 `(notes !== undefined && notes !== null && typeof notes !== "string")`
- L66 `const reason = typeof req.body.sourceEditReason === "string" ? req.body.sourceEditReason.trim() : "";`
- L100 `if (notes !== undefined) updates.notes = notes?.trim() \|\| null;`

### `server/routes/factory/mix-batches/reverseMixBatchSourcesTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/pressing-correction/pressingConfirmationRestore.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/pressing-correction/registerPressingConfirmationVoidRoute.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L27 `reason: z.string().trim().max(1000).optional(),`

### `server/routes/factory/raw-stock/historicalReplayFullCompanyScopeRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/raw-stock/rawStockWriteRouteSchemas.ts`

P2 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L30 `const provenance = { reason: z.string().optional(), idempotencyKey: z.string().optional(), clientRequestId };`
- L277 `basisEvidence: z.string().optional(),`

### `server/routes/factory/recordPressingConfirmationTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/staff-tracking/productionBonusCheckoutRoutes.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L61 `reason: z.string().nullable().optional(),`

### `server/routes/factory/staff-tracking/productionTargetBonusWeeklyPaymentRoutes.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L42 `reason: z.string().nullable().optional(),`

### `server/routes/factory/stock/removePhysicalBalesTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/stock/stockRemovalRoutes.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L74 `reason: typeof reason === "string" ? reason.trim() : "",`
- L156 `reason: typeof reason === "string" ? reason.trim() : "",`

### `server/routes/factory/suppliers/crud/payments.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/suppliers/fx/transfers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/factory/transporter/factoryTransporterRoutes.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L25 `body: z.strictObject({ name: z.string().min(1), phone: z.string().optional(), notes: z.string().optional() }),`

### `server/routes/fiscal-transfers/bulkStockCorrectionRoutes.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L43 `reason: z.string().trim().min(3).max(500),`
- L44 `confirm: z.literal(true),`

### `server/routes/git/gitListingProfiles.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L137 `if (query.notes === "WITH" && !(row.trackingDescription ?? "").trim()) return false;`
- L138 `if (query.notes === "WITHOUT" && !!(row.trackingDescription ?? "").trim()) return false;`

### `server/routes/import/historicalEdit.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L10 `confirmedUnpaidFreight: z.literal(true),`
- L43 `documentEvidence: z.string().trim().min(8).max(2000),`
- L44 `confirmedNewSupplierAdjustment: z.literal(true),`

### `server/routes/import/intercompany-linked-edits-helpers.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L19 `export const reason = z.string().trim().min(3).max(1000);`
- L58 `evidenceReference: z.string().min(3).max(500),`

### `server/routes/import/intercompany-linked-edits.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/import/intercompany-payments.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L51 `confirmationEvidence: z.string().trim().min(8).max(2000),`
- L52 `reason: z.string().trim().min(3).max(1000),`
- L53 `confirmedSourceReceipt: z.literal(true),`
- L54 `confirmedDestinationPayment: z.literal(true),`
- L62 `reason: z.string().trim().min(3).max(1000),`
- L63 `confirmedSourceReversal: z.literal(true),`
- L64 `confirmedDestinationReversal: z.literal(true),`

### `server/routes/import/intercompany-receiving.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L30 `const reason = z.string().trim().min(3).max(1000);`
- L31 `const evidence = z.string().trim().min(8).max(2000);`
- L42 `confirmPhysicalArrival: z.literal(true),`
- L43 `confirmNoAdditionalUnpostedCharges: z.literal(true),`
- L70 `localChargeEvidence: z.string().trim().max(2000).optional(),`
- L71 `replacement: receive.omit({ expectedVersion: true, requestKey: true, postingDate: true, reason: true }).optional(),`
- L87 `confirmGoodsNotReceived: z.literal(true),`
- L88 `confirmNoRealCashReversal: z.literal(true),`
- L95 `confirmDeleteBothCompanies: z.literal(true),`
- L102 `confirmNoCashOrStockChange: z.literal(true),`

### `server/routes/import/propertiesCutoverInputs.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L21 `evidence: z.string().trim().min(1).max(1000),`
- L39 `evidence: z.string().trim().min(8).max(2000),`
- L49 `evidence: z.string().trim().min(8).max(2000),`
- L59 `body: mappingInput.body.extend({ postingDate: date, reason: z.string().trim().min(10).max(1000) }).strict(),`
- L70 `z.strictObject({ sourceSupplierId: id, partnerCompanyId: id, evidence: z.string().trim().min(8).max(2000) })`
- L84 `evidence: z.string().trim().min(8).max(2000),`
- L91 `evidence: z.string().trim().min(8).max(2000),`
- L105 `evidence: z.string().trim().min(8).max(2000),`
- L110 `evidence: z.string().trim().min(8).max(2000),`
- L137 `evidence: z.string().trim().min(8).max(2000),`
- L146 `evidence: z.string().trim().min(8).max(2000),`
- L156 `reviewEvidence: z.string().trim().min(8).max(1000),`
- L177 `confirmation: z.literal(CREDIT_HANDOVER_CONFIRMATION),`
- L190 `provisioningEvidence: z.string().trim().min(8).max(2000),`
- L196 `confirmation: z.literal(TEST_CUTOVER_CONFIRMATION),`
- L205 `.omit({ confirmation: true, backupReference: true, expectedContainerCount: true, expectedLandedTotal: true })`

### `server/routes/ledger/delete.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/payroll/worker-statement/repair.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/pos/posPrintRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/pos/registerRetailCartRoutes.ts`

P5 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L54 `discountReason: z.string().trim().max(500).nullable().optional(),`
- L61 `notes: z.string().trim().max(2000).optional(),`
- L70 `reason: z.string().trim().max(500).nullable().optional(),`
- L84 `reason: z.string().trim().max(500).nullable().optional(),`
- L93 `notes: z.string().trim().max(2000).optional(),`
- L113 `notes: z.string().trim().max(2000).optional(),`
- L129 `reason: z.string().trim().min(1).max(500),`

### `server/routes/pos/registerRetailSaleCreateRoutes.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L75 `message: "A reason is required for every discount or price override",`
- L228 `!line.discountReason?.trim()`
- L230 `return missingReason \|\| (orderDiscount.type !== "none" && !orderDiscount.reason?.trim());`

### `server/routes/pos/retailPosCancellationRoutes.ts`

P5 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L47 `reason: z.string().trim().min(1).max(500).optional(),`

### `server/routes/pos/retailPosRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/pos/retailSellingRoutes.ts`

P5 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L52 `reason: z.string().trim().max(500).optional(),`
- L192 `reason: body.reason?.trim() ? body.reason.trim() : null,`

### `server/routes/pos/retailStockCountRoutes.ts`

P5 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L39 `notes: z.string().trim().max(1000).nullable().optional(),`
- L45 `notes: z.string().trim().max(2000).nullable().optional(),`
- L53 `const reviewInput = sessionInput(z.strictObject({ notes: z.string().trim().max(2000).nullable().optional() }));`
- L57 `notes: z.string().trim().max(2000).nullable().optional(),`
- L61 `const cancelInput = sessionInput(z.strictObject({ reason: z.string().trim().max(500).nullable().optional() }));`

### `server/routes/pos/retailStockOpsRoutes.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L74 `reason: typeof meta.reason === "string" ? meta.reason : null,`

### `server/routes/registerFiscalReopenAndSalesRoutes.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L29 `body: z.strictObject({ reason: z.string().nullable().optional() }).optional(),`
- L48 `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L49 `if (!reason) return res.status(400).json({ message: "A reason is required to reopen a fiscal period" });`

### `server/routes/registerRetailFashionRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/remote-control-session/registerRemoteControlCommandRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/remote-keyboard-control/remoteKeyboardControlRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/remote-keyboard-control/remoteKeyboardControlRoutesHelpers.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L42 `reason: z.string().nullable().optional(),`

### `server/routes/rental/rentalWriteRouteSchemas.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L51 `notes: z.string().nullable().optional(),`
- L95 `body: z.strictObject({ notes: z.string(), clientRequestId }),`
- L101 `body: z.strictObject({ statementNote: z.string(), clientRequestId }),`
- L109 `notes: z.string().optional(),`
- L113 `refundNotes: z.string().optional(),`
- L127 `notes: z.string().optional(),`
- L142 `notes: z.string().optional(),`
- L154 `notes: z.string().optional(),`
- L168 `notes: z.string().optional(),`
- L247 `body: z.strictObject({ confirm: z.literal(true), planHash: z.string().regex(/^[a-f0-9]{64}$/), clientRequestId }),`

### `server/routes/retailFinancialRoutes.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L44 `reason: z.string().trim().min(2).max(500),`
- L57 `reason: z.string(),`

### `server/routes/retailOnlineOrderStaffRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/screenFeedTransportHardening.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/golden-coast-cutover/spGoldenCoastCutoverRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/golden-coast-existing-position-carry-forward/spGoldenCoastExistingPositionCarryForwardRoutesHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/golden-coast-monthly-close/spGoldenCoastMonthlyCloseRoutes.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L101 `if (!PERIOD_RE.test(periodMonth) \|\| !TARGET_RE.test(rawTarget) \|\| reason.length < 5 \|\| reason.length > 500) {`
- L103 `message: "Valid month, final profit with at most 2 decimals, and a 5–500 character reason are required",`

### `server/routes/sp/lifecycle/registerSpContainerCancelRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/lifecycle/spLifecycleRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/migration-rehearsal/spMigrationRehearsalCommon.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L68 `if (req.body?.confirmation !== "MIGRATE") {`

### `server/routes/sp/offload-lifecycle/spOffloadLifecycleRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/request-schemas/spRequestSchemas.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L17 `confirmation: z.string().optional(),`
- L18 `reason: z.string().optional(),`

### `server/routes/sp/spAccessControl.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L116 `if (handlerConfirmation) return { confirmation: handlerConfirmation, requireReason: true };`
- L118 `return { confirmation: "RECORD SP PRODUCTION EVIDENCE", requireReason: true };`
- L120 `return { confirmation: "CLOSE SP ROLLBACK WINDOW", requireReason: true };`
- L122 `return { confirmation: "REVERSE SP SALE", requireReason: true };`
- L124 `return { confirmation: "CANCEL SP CONTAINER", requireReason: true };`
- L126 `return { confirmation: "REVERSE SP OFFLOAD", requireReason: true };`
- L128 `return { confirmation: "POST SP OPENING STOCK", requireReason: true };`
- L130 `return { confirmation: "ADJUST SP PROFIT", requireReason: true };`
- L132 `return { confirmation: "FINALIZE SP PROFIT SPLIT", requireReason: true };`
- L134 `return { confirmation: "RUN SP MIGRATION", requireReason: true };`
- L135 `if (path.includes("setup") && req.method !== "GET") return { confirmation: "CHANGE SP SETUP", requireReason: true };`
- L198 `message: releaseDebtEnglish('Type exactly: ${sensitive.confirmation}'),`
- L202 `if (sensitive.requireReason && reason.length < 5) {`
- L205 `message: releaseDebtEnglish("A meaningful reason of at least 5 characters is required."),`

### `server/routes/sp/spGoldenCoastHadiTransferGuard.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/sp/spPermissionRoutes.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L52 `if (confirmation !== "CHANGE SP PERMISSION") {`
- L55 `message: releaseDebtEnglish("Type exactly: CHANGE SP PERMISSION"),`
- L59 `if (reason.length < 5)`
- L62 `.json({ code: "SP_REASON_REQUIRED", message: releaseDebtEnglish("A meaningful reason is required.") });`

### `server/routes/stock-transfer-export-whatsapp/registerStockTransferOrderWaDeliveryRoutes.ts`

P3 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L22 `reason: z.string().optional(),`

### `server/routes/stock/retailLedgerRoutes.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L56 `.extend({ reasons: z.array(reasonsSchema.shape.reasons.element.strict()).min(1).max(50) })`
- L159 `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/ticket/registerTicketListRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/ticket/ticketRoutes.ts`

P6 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L42 `body: z.strictObject({ resolutionNote: z.string().optional(), reason: z.string().optional() }),`

### `server/routes/unified/accountingOpenItemRoutes.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L41 `reason: z.string().nullable().optional(),`
- L54 `reason: z.string().nullable().optional(),`
- L60 `body: z.strictObject({ reason: z.string() }),`
- L152 `const body = z.object({ reason: z.string().trim().min(1) }).parse(req.body);`

### `server/routes/unified/cashBankReconciliationRoutes.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L43 `reason: z.string().max(1000).optional().nullable(),`
- L63 `body: z.strictObject({ category: z.string().nullable(), note: z.string().nullable().optional() }),`
- L70 `reason: z.string().nullable().optional(),`
- L76 `body: z.strictObject({ reason: z.string() }),`
- L215 `note: z.string().max(1500).nullable().optional(),`
- L254 `const body = z.object({ reason: z.string().trim().min(1).max(1000) }).parse(req.body);`

### `server/routes/unified/fiscalReviewRoutes.ts`

P6 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L38 `note: z.string().trim().min(10).max(2000),`
- L43 `notes: z.string().max(2000).optional(),`
- L47 `body: z.strictObject({ enforce: z.boolean(), reason: z.string() }),`
- L51 `body: z.strictObject({ ...scopeFields, reviewKind: z.string(), note: z.string() }),`
- L56 `body: z.strictObject({ reason: z.string() }),`
- L60 `body: z.strictObject({ ...scopeFields, notes: z.string().optional() }),`
- L92 `const body = z.object({ enforce: z.boolean(), reason: z.string().trim().min(10).max(1000) }).parse(req.body);`
- L204 `const b = z.object({ reason: z.string().trim().min(10).max(1000) }).parse(req.body);`

### `server/routes/unified/historicalAccountingRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/unified/monetaryFxRoutes.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L69 `reason: z.string(),`
- L76 `body: z.strictObject({ reason: z.string() }),`
- L132 `reason: z.string().trim().min(10).max(1000),`
- L275 `const input = z.object({ reason: z.string().trim().min(3).max(1000) }).parse(req.body);`

### `server/routes/unified/unifiedAccountingRolloutRoutes.ts`

P6 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L19 `evidenceReference: z.string().trim().min(12).max(500),`
- L20 `notes: z.string().trim().min(10).max(2000),`
- L28 `reason: z.string().trim().min(10).max(1000),`
- L38 `notes: z.string(),`
- L44 `body: z.strictObject({ reason: z.string() }),`
- L48 `body: z.strictObject({ mode: z.string(), releaseSha: z.string().nullable(), reason: z.string() }),`
- L159 `const body = z.object({ reason: z.string().trim().min(10).max(1000) }).parse(req.body);`

### `server/routes/unified/unifiedRentalAccountingRoutes.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L36 `note: z.string().nullable().optional(),`
- L42 `body: z.strictObject({ reason: z.string() }),`
- L115 `note: z.string().max(1000).nullable().optional(),`
- L138 `const body = z.object({ reason: z.string().trim().min(1).max(1000) }).parse(req.body);`

### `server/routes/voucher-entries/bulk-delete.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/voucher-entries/by-account.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/vouchers/centralJournalCreateRoute.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/vouchers/exactStockAdjustmentLifecycleRoute.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/vouchers/fxAgentPaymentSourceGuard.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/vouchers/immutableStockTransferRevisionRoutes.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L101 `note: { new: parsed.note?.trim() \|\| null },`

### `server/routes/vouchers/immutableStockTransferRevisionRoutesParts.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L16 `note: z.string().optional().nullable(),`
- L21 `export const rejectionSchema = z.object({ reason: z.string().trim().max(1000).optional().nullable() });`

### `server/routes/vouchers/normalIntercompanyVoucherRoutes.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L49 `confirmationEvidence: z.string().trim().min(8).max(2000),`
- L50 `reason: z.string().trim().min(3).max(1000),`
- L51 `confirmedBoth: z.literal(true),`
- L307 `throw new NormalVoucherMirrorError("IC_VOUCHER_ENTRY", "Enter exactly one positive intercompany amount");`

### `server/routes/vouchers/sales-update/optional.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/vouchers/updateActiveJournal.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/vouchers/voucherJournalRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/routes/vouchers/voucherReverseRoute.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L33 `.strictObject({ reason: z.string().nullable().optional(), reversalDate: z.string().nullable().optional() })`
- L62 `reason: typeof body.reason === "string" ? body.reason : "",`

### `server/routes/whatsapp-fast-send/whatsappFastSendRoutes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/security/access/manifestAccessBoundary.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L101 `if (rule.reason === "global-export-center") {`
- L119 `if (rule.reason === "global-export-center" && hasRolePermission(context.role, "company.admin")) {`

### `server/services/accounting/accountMigration/legacyPoFreightAdjustment.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L110 `if (input.reason.trim().length < 5 \|\| input.documentEvidence.trim().length < 5)`
- L111 `throw new AccountMigrationConflict("A reason and document evidence are required.", 400);`
- L118 `const description = 'Freight adjustment ${data.poNumber}: ${data.freightBefore} → ${data.freightAfter} (${input.reason.trim()})';`
- L119 `const postingActor = { userId: actor.userId, username: actor.username, reason: input.reason.trim() };`
- L158 `reason: input.reason.trim(),`
- L159 `documentEvidence: input.documentEvidence.trim(),`

### `server/services/accounting/cash-bank-reconciliation/cashBankReconciliationService.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L177 `if (!input.reason?.trim()) throw new CashBankError("CASH_BANK_REASON_REQUIRED", "Unmatching requires a reason", 400);`
- L190 `SET voided_at=now(),voided_by=${input.actor.userId},void_reason=${input.reason.trim()}`
- L201 `changes: { voided: { old: false, new: true }, reason: { new: input.reason.trim() } },`
- L236 `if (input.note && input.note.length > 1500)`

### `server/services/accounting/closedManagementLedgerCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/currencyAmounts.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/exchange-rate-writes/exchangeRateWrites.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/factoryPosReceipt.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/financialCloseService.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L91 `if (!input.reason.trim()) throw new Error("CLOSE_REASON_REQUIRED");`
- L116 `if (!input.reason.trim()) throw new Error("REOPEN_REASON_REQUIRED");`

### `server/services/accounting/fiscal-review/fiscalReviewActions.ts`

P6 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L46 `const note = input.note.trim();`
- L47 `if (note.length < 10 \|\| note.length > 2000)`
- L96 `const reason = input.reason.trim();`
- L97 `if (reason.length < 10 \|\| reason.length > 1000)`
- L248 `const reason = input.reason.trim();`
- L249 `if (reason.length < 10 \|\| reason.length > 1000)`
- L250 `throw new FiscalReviewError("FISCAL_POLICY_REASON_REQUIRED", "A 10–1,000 character reason is required", 400);`

### `server/services/accounting/fx-revaluation-correction/fxRevaluationCorrection.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L43 `if (!input.reason \|\| input.reason.trim().length < 10) {`
- L188 `(input.reason.trim().length < 20 \|\| input.reason.trim() === "FX revaluation posted on the wrong business date")`

### `server/services/accounting/golden-coast-accounts/computeGoldenCoastProvisioningPlan.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L185 `reason: "Required Golden Coast role was inactive",`
- L193 `reason: "Required Golden Coast role was soft deleted",`

### `server/services/accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L123 `const confirmation = requiredText(raw.confirmation, "confirmation", 64);`
- L129 `const reason = requiredText(raw.reason, "reason", 500);`
- L130 `if (reason.length < 5) {`

### `server/services/accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlementHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/golden-coast/goldenCoastHassanSavingsWithdrawal.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L164 `const confirmation = requiredText(raw.confirmation, "confirmation", 64);`
- L168 `const reason = requiredText(raw.reason, "reason", 500);`
- L169 `if (reason.length < 5) {`

### `server/services/accounting/golden-coast/goldenCoastSalesCashPayable.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/group-consolidation/buildConsolidationEliminations.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/integrity/accountingIntegrityDiagnostic.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/integrity/runIntegrityGuardChecks.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/managementPeriodLock.ts`

P4 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L90 `const reason = input.reason?.trim();`
- L91 `if (!reason \|\| !actor.userId) throw new HttpError(400, "An authenticated actor and reason are required");`

### `server/services/accounting/managementSourceRevisions.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L54 `const validReason = Boolean(reason?.trim()) && reason.length <= 1000;`
- L56 `sourceRefuse("A valid source, reviewed revision and reason are required.");`

### `server/services/accounting/party-open-item/partyOpenItemServiceHelpers.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L53 `if (!input.reason.trim()) throw new OpenItemError("OPEN_ITEM_REASON_REQUIRED", "Reason is required", 400);`

### `server/services/accounting/periodLockService.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L137 `const reason = requiredText(override.actor?.reason, "override.actor.reason");`
- L195 `const reason = requiredText(request.actor?.reason, "actor.reason");`

### `server/services/accounting/perpetualInventory/factoryInvoice.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/perpetualInventory/factoryProductionAccountingAuditTypes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/perpetualInventory/stockReceiptsHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/realized-fx/realizedFxService.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L174 `if (!input.reason?.trim())`
- L219 `actor: { userId: input.actor.userId, username: input.actor.username, reason: input.reason.trim() },`
- L251 `reason: { new: input.reason.trim() },`

### `server/services/accounting/reconciliationRepairService.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L167 `reason = requiredText(classification.reason, "repair classification reason");`

### `server/services/accounting/stock-adjustment-backfill-reversal/deriveBackfillReversalPlanBody.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L23 `REASON_REQUIRED: "A reason of at least 10 characters is required to reverse the backfill of this company.",`
- L92 `const reason = typeof options.reason === "string" && options.reason.trim() ? options.reason.trim() : null;`
- L213 `if (!supplierPartner && allowNonSupplierPartner && (reason?.length ?? 0) < BACKFILL_REVERSAL_MIN_REASON) {`
- L214 `blockers.push("REASON_REQUIRED");`

### `server/services/accounting/stock-adjustment-backfill-reversal/stockAdjustmentBackfillReversal.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L87 `return this.code === "NOTHING_TO_APPLY" \|\| this.code === "REASON_REQUIRED" ? 400 : 409;`

### `server/services/accounting/unified-accounting-dashboard/unifiedAccountingDashboard.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/unified-rollout/unifiedReleaseReadinessTx.ts`

P6 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L65 `throw new ReleaseError("RELEASE_REASON_INVALID", "A reason of 10–1,000 characters is required", 400);`

### `server/services/accounting/unified-rollout/unifiedRolloutService.ts`

P6 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L116 `notes = input.notes.trim();`
- L117 `if (ref.length < 12 \|\| ref.length > 500 \|\| notes.length < 10 \|\| notes.length > 2000)`
- L218 `"Current technical, security and finance evidence is required; Owner must be distinct from technical reviewer"`

### `server/services/accounting/voucher-lifecycle/voucherLifecycleService.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/accounting/voucherCorrection.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L111 `VOUCHER_CORRECTION_MESSAGES.reasonRequired`

### `server/services/accounting/voucherCorrectionHelpers.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L33 `reasonRequired: "A reason is required to reverse a voucher.",`

### `server/services/admin/migrationVoucherPlan.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/ais/aisEtaEstimator.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/audit/auditLogChain.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/audit/auditService.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/eta.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/parcels-app-api.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/parcels-app-helpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/parcels-app.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/quotas.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/track-one.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/trackViaCmaProviders.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/trackViaHttpScraper.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/container-tracking/trackViaMaerskProviders.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/containers/closedContainerLineCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/containers/closedOffloadCostCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/containers/offloadOptionalToggle.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/export-excel/sheet-helpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/bale-recost/baleRecostTypes.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/bale-recost/planBaleRecostTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/containerCommissionJournal.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/dispatchTripFinancialPostingReversal.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L175 `description: 'Reverse Factory dispatch trip ${scope.dispatchId}: ${args.reason.trim()}',`
- L183 `actor: { userId: scope.userId, username: scope.username, reason: args.reason.trim() },`
- L201 `${JSON.stringify(reversedVoucherIds)}::jsonb,${numberId(original.id)},${args.reason.trim()},${scope.userId})`
- L217 `args.reason.trim()`
- L235 `if (args.reason.trim().length < 10 \|\| args.reason.trim().length > 1000) {`

### `server/services/factory/factory-fx-legacy-repair/factoryFxLegacyRepair.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/factory-fx-legacy-repair/factoryFxLegacyRepairHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/factoryFxWalletRevaluationPosting.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/factoryLostBales.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L33 `notes: z.string(), items: z.array(lossRow),`

### `server/services/factory/factoryRefStockTransfer.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/factoryVoucherCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/fxResolutionRepair.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L250 `const values = { fxRateToUsd: String(newFxRateToUsd), fxRateConfirmed: true };`

### `server/services/factory/historical-replay/read-model/universe-costs.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/historical-replay/timelineAmbiguityV6.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/jnahDispatch27Repair.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/manual-production-bonus-payment/manualProductionBonusPaymentService.ts`

P2 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L194 `if (!isRealBonusDate(date) \|\| !reason.trim()) bad(400, "Reversal date and reason required");`
- L211 `const narration = 'Reversal of manual production bonus #${paymentId}: ${reason.trim().slice(0, 400)}';`
- L230 `reversal_reason=${reason.trim().slice(0, 400)},reversed_by=${actor.userId},reversed_at=now()`

### `server/services/factory/mix-batch-edit-review/mixBatchEditReview.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L84 `if (reason.trim().length < 10 \|\| reason.trim().length > 500) {`
- L85 `warnings.push("An audit reason between 10 and 500 characters is required for a source edit.");`
- L271 `reason: reason.trim(),`

### `server/services/factory/mix-lifecycle-audit/mixLifecycleAudit.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/mixLifecycle.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L118 `if (item.notes != null && typeof item.notes !== "string") {`
- L124 `notes: typeof item.notes === "string" ? item.notes.slice(0, 2000) : null,`
- L150 `const reason = typeof values.wasteReason === "string" ? values.wasteReason.trim() : "";`
- L151 `if (reason.length < 10 \|\| reason.length > 1000) {`

### `server/services/factory/post-offload-historical-replay/postOffloadHistoricalReplay.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/post-offload-impact-preview/loadPreviewState.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/post-offload-impact-preview/normalizePostOffloadImpactCharges.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L28 `fxRateConfirmed: true;`
- L186 `fxRateConfirmed: true,`
- L201 `fxRateConfirmed: true,`
- L217 `fxRateConfirmed: true,`

### `server/services/factory/post-offload-impact-preview/postOffloadImpactPreview.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L107 `fxRateConfirmed: true,`

### `server/services/factory/post-offload-reconciliation/postOffloadReconciliation.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L150 `'historical supplier-cost replay ${historicalReplay.status}: ${historicalReplay.reason \|\| "repair required"}'`

### `server/services/factory/raw-stock-recalc/apply.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/raw-stock-recalc/getMixBatchSourceCostMismatchPreview.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/repairToken.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/factory/target-bonus-payment/targetBonusPaymentServiceHelpers.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L126 `if (typeof reason !== "string" \|\| !reason.trim()) throw new HttpError(400, "A reversal explanation is required");`
- L145 `const narration = 'Reversal of Production Targets bonus payment #${paymentId}: ${reason.trim().slice(0, 400)}';`
- L165 `reversed_at=now(), reversed_by=${actor.userId}, reversal_reason=${reason.trim().slice(0, 400)}`

### `server/services/factory/weeklyBonusPaymentService.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L217 `if (typeof reason !== "string" \|\| !reason.trim() \|\| reason.trim().length > 400)`
- L218 `throw new HttpError(400, "Reversal reason is required (up to 400 characters)");`
- L237 `const narration = 'Reversal of Production Targets weekly bonus #${paymentId}: ${reason.trim()}';`
- L255 `reversed_at=now(), reversed_by=${actor.userId}, reversal_reason=${reason.trim()}`

### `server/services/intercompany/accessiblePaymentPair.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L69 `input.confirmationEvidence.trim().length < 8 \|\|`
- L70 `input.confirmationEvidence.length > 2000 \|\|`
- L71 `!input.reason?.trim() \|\|`
- L72 `input.reason.trim().length < 3 \|\|`
- L73 `input.reason.length > 1000 \|\|`

### `server/services/intercompany/capture-cutover-baseline/analyzeCutoverEvidence.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/completeRevisionTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/confirmMirroredPayment.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L63 `confirmationEvidence: input.confirmationEvidence.trim(),`
- L64 `reason: input.reason.trim(),`
- L189 `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L208 `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L229 `confirmationEvidence: input.confirmationEvidence.trim(),`

### `server/services/intercompany/confirmSharedCharge.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/correctLinkedReceipt.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L136 `(!input.confirmedLocalChargeCorrection \|\| (input.localChargeEvidence?.trim().length ?? 0) < 8)`
- L184 `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L206 `reason: input.reason.trim(),`
- L209 `localChargeEvidence: input.localChargeEvidence?.trim() ?? "",`
- L237 `reason: input.reason.trim(),`
- L238 `localChargeEvidence: input.localChargeEvidence?.trim() ?? "",`

### `server/services/intercompany/editLinkedTransport.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L112 `if (images.size !== receivedLines.length \|\| images.size !== r.stockEvidence.length)`

### `server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEditRequest.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L46 `!input.reason?.trim() \|\|`
- L47 `input.reason.length > 1000 \|\|`
- L60 `typeof input.documentEvidence !== "string" \|\|`
- L61 `input.documentEvidence.trim().length < 8 \|\|`
- L62 `input.documentEvidence.length > 2000`
- L72 `rejectEdit("Verified company pair and new supplier adjustment evidence required");`
- L92 `reason: input.reason.trim(),`

### `server/services/intercompany/historical-linked-trade-edit/historicalPoCostAdjustment.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L102 `throw new Error("Historical single-PO cost evidence required");`
- L260 `chargesConfirmed: true,`

### `server/services/intercompany/holdLinkedReceiptState.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L36 `if (!actor.userId?.trim() \|\| actor.reason.trim().length < 3 \|\| actor.reason.length > 1000) {`
- L37 `throw new Error("A reason is required");`

### `server/services/intercompany/legacyProfitNetting.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L41 `rejectEdit("Owner or Developer confirmation is required", "IC_NETTING_FORBIDDEN", 403);`

### `server/services/intercompany/linkedReceiptReversal.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L50 `input.reason.trim().length < 3 \|\|`
- L51 `input.reason.length > 1000 \|\|`
- L52 `(input.localChargeEvidence?.length ?? 0) > 2000 \|\|`
- L56 `rejectEdit("A current receipt, correction date and reason are required", "IC_RECEIPT_CORRECTION_INPUT", 422);`

### `server/services/intercompany/loadCancellableTrade.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L25 `reason: input.reason.trim(),`
- L26 `cancellationEvidence: input.cancellationEvidence.trim(),`
- L47 `!input.reason?.trim() \|\|`
- L48 `input.reason.trim().length < 3 \|\|`
- L49 `input.reason.length > 1000 \|\|`
- L50 `!input.cancellationEvidence?.trim() \|\|`
- L51 `input.cancellationEvidence.trim().length < 8 \|\|`
- L52 `input.cancellationEvidence.length > 2000`

### `server/services/intercompany/loadReceivableLinkedTrade.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L34 `arrivalEvidence: input.arrivalEvidence.trim(),`
- L35 `reason: input.reason.trim(),`
- L63 `!input.arrivalEvidence?.trim() \|\|`
- L64 `input.arrivalEvidence.trim().length < 8 \|\|`
- L65 `input.arrivalEvidence.length > 2000 \|\|`
- L66 `!input.reason?.trim() \|\|`
- L67 `input.reason.trim().length < 3 \|\|`
- L68 `input.reason.length > 1000`
- L71 `"A confirmed ERP destination/location, final landed cost and physical-arrival evidence are required",`

### `server/services/intercompany/lockAndReleaseCancelledTrade.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/payment-core/historicalOtwContainerReview.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/payment-core/historicalOtwCostReview.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L90 `confirmation.evidence.trim().length < 8 \|\|`
- L91 `confirmation.evidence.length > 2000 \|\|`
- L94 `throw new Error("Explicit landed cost and documentary evidence are required");`
- L148 `reasons.push("original-parent-journal-and-account-confirmation-required");`

### `server/services/intercompany/payment-core/historicalOtwRow.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L40 `confirmation: confirmation ? { ...confirmation, evidence: confirmation.evidence.trim() } : null,`

### `server/services/intercompany/payment-core/historicalOtwRowWrites.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/payment-core/paymentAllocationCore.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/payment-core/prepareHistoricalOtwPlan.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L249 `reason: request.reason.trim(),`

### `server/services/intercompany/payment-core/propertiesParentCutoverRehearsal.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/payment-core/supplierTransferPlan.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L220 `if (request.reason.trim().length < 10 \|\| request.reason.length > 1000)`
- L221 `throw new Error("A documented cutover reason is required");`
- L257 `reason: request.reason.trim(),`

### `server/services/intercompany/paymentSync.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L44 `input.reason.trim().length < 3 \|\|`
- L45 `input.reason.length > 1000`
- L54 `reason: input.reason.trim(),`
- L222 `reversalReason: input.reason.trim(),`

### `server/services/intercompany/postIntercompanyImportDocuments.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/postPaymentReversalVouchersTx.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L41 `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L60 `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`

### `server/services/intercompany/prepare-parent-cutover-plan/parentCutoverPairRows.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L53 `reasons.push("verified-properties-partner-policy-required");`
- L183 `if (tradingLedgersUnverified(ctx, companyId, policy)) reasons.push("verified-distinct-trading-ledgers-required");`

### `server/services/intercompany/previewSharedChargeAllocation.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L50 `if (typeof input.reason !== "string" \|\| input.reason.trim().length < 3 \|\| input.reason.length > 1000) {`

### `server/services/intercompany/receipt.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L108 `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L138 `arrivalEvidence: input.arrivalEvidence.trim(),`
- L139 `reason: input.reason.trim(),`
- L162 `reason: input.reason.trim(),`
- L200 `arrivalEvidence: input.arrivalEvidence.trim(),`

### `server/services/intercompany/receipt/linkedReceiptLocalCharges.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/reversePeriodicLinkedReceiptTx.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L77 `reason: actor.reason.trim(),`

### `server/services/intercompany/runLinkedReceiptCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/sharedChargeSync.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/sharedChargeSyncHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/intercompany/tradeSync.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L263 `reason: input.reason.trim(),`
- L284 `!input.reason?.trim() \|\|`
- L285 `input.reason.length > 1000 \|\|`
- L290 `rejectEdit("Complete linked lines, an expected version and a reason are required", "IC_EDIT_INPUT", 422);`

### `server/services/intercompany/tradeSyncApplyCostDeltasTx.ts`

P3 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L90 `input.historicalAdjustmentEvidence.trim().length < 8 \|\|`
- L110 `rejectEdit("Confirmed charges need an invoice evidence reference", "IC_CHARGE_EVIDENCE_REQUIRED", 422);`
- L249 `...(!chargesDelta.isZero() ? { chargesConfirmed: true, chargeEvidenceReference: chargeEvidence } : {}),`

### `server/services/intercompany/tradeSyncLoadTradeTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/inventory/bulkStockCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/inventory/credit-note-update/creditNoteUpdate.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/inventory/historical-sales-cost-partial-apply/historicalSalesCostPartialApplyGuards.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReplay.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L118 `else if (reversed.reason === "COST_MEMORY_IRREVERSIBLE") {`
- L121 `if (movement.evidence === "canonical") {`
- L148 `movement.evidence !== "canonical" &&`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReverse.ts`

P4 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L155 `movement.evidence === "canonical" &&`
- L186 `if (primary.reversible \|\| primary.reason !== "MOVEMENT_INVERSE_INVALID") {`

### `server/services/inventory/historical-sales-cost-repair/reverseHistoricalInventoryMovement.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/inventory/locationImportOfflineCapture.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/payroll/advanceDeductionReview.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L93 `const reason = rawReason?.trim();`
- L97 `if (!reason \|\| reason.length > 1000) throw new PayrollServiceError(400, "A review reason is required.");`

### `server/services/payroll/advanceDeductionSources.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/payroll/closedAdvanceDeductionCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/payroll/closedPayrollCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/payroll/lockReassignableDeductionTx.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L19 `const reason = input.reason?.trim();`
- L22 `if (!reason \|\| reason.length > 1000) sourceRefuse("A reason is required.");`

### `server/services/pos/edit/postClosedPosPriceCorrection.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/pos/edit/rebuildPosSaleUpdate.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/remote-control-command/remoteControlCommandService.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/remote-control-command/remoteControlCommandServiceHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/remote-control-command/sanitizeRemoteMouseFrameViewport.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/remote-control-session/remoteControlSessionService.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/remote-control-session/remoteControlSessionServiceHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/remote-keyboard-command/activeSessionForController.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/remote-support-runtime/remoteSupportRuntimeHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/rental/deferredRentReclassification.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/rental/deriveLegacyPrepaidPlanBody.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/rental/dueRentalPosting.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/rental/legacyPrepaidRecognitionRepair.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/change-sack-contents/changeSackContents.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/confirm-sack-intake/confirmSackIntake.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L42 `z.strictObject({ expectedVersion, confirmNewPayable: z.literal(true) }),`
- L44 `z.strictObject({ expectedVersion, adoptPayableVoucherId: id, confirmExistingPayable: z.literal(true) }),`

### `server/services/retail/confirm-sack-intake/verifiedFactoryInvoiceReference.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/factorySackIntakeLink.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L18 `confirmCounterparty: z.literal(true),`

### `server/services/retail/factorySackPaymentContracts.ts`

P5 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L31 `confirmationEvidence: z.string().trim().min(8).max(1000),`
- L39 `confirmFactoryReceipt: z.literal(true),`
- L40 `confirmRetailPayment: z.literal(true),`
- L45 `reason: z.string().trim().min(10).max(1000),`
- L46 `confirmFactoryReversal: z.literal(true),`
- L47 `confirmRetailReversal: z.literal(true),`

### `server/services/retail/factorySackSettlement.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/offloadOneSackTx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/onlineOrders.ts`

P5 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L15 `notes: z.string().trim().max(1000).optional(),`

### `server/services/retail/onlineOrderStaffInbox.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/planSackSubmission.ts`

P5 E — retain factual evidence and server checks; inspect whether a redundant generic reason can be generated.

- L13 `confirmPhysicalCount: z.literal(true),`

### `server/services/retail/retail-pricing/prepareRetailCartPricing.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/retail-pricing/retailPricing.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L170 `discountReason: line.input.discountReason?.trim() ? line.input.discountReason.trim() : null,`

### `server/services/retail/retail-sack-custody/factorySackPaymentJournals.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/retail-sack-custody/retailLedgerPosting.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/retail-voucher-deletion/retailSaleVoucherDeletion.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/retailDiscountApproval.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/retailInventoryJournal.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/retailSupplierBarcodeIntake.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/reverse-external-pending-sack/reverseSubmittedSackTx.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L18 `reason: z.string().trim().min(10).max(1000),`
- L19 `confirmSupplierCredit: z.literal(true),`
- L20 `confirmStockRemoval: z.literal(true).optional(),`

### `server/services/retail/reverse-sack-trip/reverseFactorySackTrip.ts`

P2 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L39 `reason: z.string().trim().min(10).max(1000),`
- L40 `confirmAllReceipts: z.literal(true),`
- L41 `confirmFactoryReversal: z.literal(true),`

### `server/services/retail/reverse-sack-trip/sackTripCreditEvidence.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L88 `terms.reason.trim().length < 10`

### `server/services/retail/reviseRetailPurchaseForRemovedItem.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/retail/submitPendingSack.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/scheduler/daily-export.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/scheduler/monthEndPayrollScheduler.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/scheduler/schedulerTickGuard.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L84 `if (!options.quiet \|\| outcome.reason !== "held_elsewhere") {`

### `server/services/screenFeedService.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/security/accessControlV2Store.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/security/legacyPrivilegedWriteGuard.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/security/privilegedOperationEnforcementAdapter.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/security/privilegedOperationPolicy.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L85 `const reason = required(request.reason);`
- L86 `if (!reason) throw new PrivilegedOperationError("PRIVILEGED_REASON_REQUIRED");`

### `server/services/security/rawStockSensitiveInputGuard.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L12 `reason: Object.freeze({ kind: "string" as const, minLength: 3, maxLength: 500 }),`
- L37 `confirmationToken: Object.freeze({ kind: "string" as const, minLength: 3, maxLength: 4_000 }),`
- L46 `confirmationToken: Object.freeze({ kind: "string" as const, minLength: 3, maxLength: 4_000 }),`
- L52 `confirmationToken: Object.freeze({ kind: "string" as const, minLength: 3, maxLength: 4_000 }),`

### `server/services/security/unsafeInputEnforcementAdapter.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L40 `reason: Object.freeze({ kind: "string" as const, minLength: 3, maxLength: 500 }),`
- L41 `confirmationToken: Object.freeze({ kind: "string" as const, minLength: 3, maxLength: 200 }),`

### `server/services/security/unsafeOperationValidation.ts`

P6 S — retain validation; inspect actual privileged action and never synthesize credentials or consent.

- L204 `reason: typeof input.reason === "string" ? input.reason.trim() : "",`

### `server/services/security/userFeatureOverrideReader.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/allocateBusinessRuleTransferLines.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/allocateWholeUnitsByWeight.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/buildSmartTransferForecastPreview.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/buildSmartTransferPreview.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/calculateSourceSales.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/loadForecastPreviewBaseline.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/selectSmartTransferCandidates.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/smartTransferBusinessRulesMixReason.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/smartTransferForecastingBuildForecastReason.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/smartTransferSourceOptimization.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/smart-target-mix/smartTransferTargetMix.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/sp-sales-form/writeSpSalesFormEntryAndSummarySheets.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/sp/spLifecyclePolicy.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L24 `if (reason.length < 5) {`
- L26 `'A reason of at least 5 characters is required to ${action}.',`
- L31 `if (reason.length > 500) {`

### `server/services/stock-transfer-analysis/buildStockTransferSuggestionContext.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/stock-transfer-analysis/stockTransferAnalysis.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/stock-transfer-order-wa-delivery-reconciliation/stockTransferOrderWaDeliveryReconciliation.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/stock-transfer-order-wa-delivery-reconciliation/stockTransferOrderWaReconciliationPolicy.ts`

P3 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L39 `const reason = typeof value.reason === "string" ? value.reason.trim() : "";`
- L42 `reason.length < 20 \|\| reason.length > 500 \|\| hasAsciiControlCharacter(reason)) {`

### `server/services/stockItems/stockItemBulkMerge.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `server/services/stockTransferOrderWhatsAppInbound.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/containerCustomerAllocationHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/factoryRefSacContracts.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L24 `reason: z.string().trim().min(1).max(500),`

### `shared/reportBuilder/baselineCommands.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L51 `confirmSameScopeAndBasis: z.literal(true),`

### `shared/reportBuilder/manualInputs.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L48 `reason: z.string().trim().min(1).max(1000),`

### `shared/reportBuilder/operationalConfig.ts`

P4 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L41 `coverageConfirmed: z.literal(true),`

### `shared/retailOnlineOrderStaffContract.ts`

P5 B — preserve current backend rule; link owning UI and review explicit protocol on Confirm.

- L12 `reason: z.string().trim().max(500).optional(),`
- L14 `.refine((input) => input.decision === "approved" \|\| !!input.reason, { message: "A reason is required for release." });`

### `shared/schema/common.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/containersCore.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/cost-centers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/erp/payroll-advances.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/erp/stock-movements.ts`

P4 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L208 `notes: z.string().optional(),`
- L226 `notes: z.string().optional(),`

### `shared/schema/factory/daybook-fx.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/factory/pressing-machine-tracking.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/factory/suppliers-containers.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L168 `fxRateConfirmed: z.boolean().optional(),`
- L177 `notes: z.string().optional().nullable(),`
- L188 `commissionNotes: z.string().optional().nullable(),`
- L192 `dutyNotes: z.string().optional().nullable(),`

### `shared/schema/factory/workers-payroll.ts`

P2 O — optional or payload evidence; do not convert genuine fields to confirmation-only.

- L131 `notes: z.string().optional().nullable(),`
- L213 `notes: z.string().optional().nullable(),`
- L257 `notes: z.string().optional().nullable(),`
- L293 `reason: z.string().optional().nullable(),`

### `shared/schema/intercompanyRelationshipPolicies.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/intercompanyTrading.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.

### `shared/schema/usersHelpers.ts`

Screened candidate — no direct marker detected; retain existing behavior. Recheck in full checkout.

- No direct marker on pinned source.
