# Full source sweep — routes

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 2181 source files, 444 marker-bearing files, 1153 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `server/routes/accounting-integrity/index.ts`

- L39 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L47 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.strictObject({ confirm: z.boolean().optional(), effectiveFrom: z.string().optional() }),`
- L65 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`
- L175 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/accounting-integrity/legacyPlugAndBackfillRoutes.ts`

- L48 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const reviewedApplyFields = { confirm: z.boolean().optional(), planHash: z.string().optional() };`
- L56 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L80 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: typeof reason === "string" ? reason : null,`
- L85 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) {`
- L86 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/accounting-integrity/perpetualReadinessRoutes.ts`

- L36 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L104 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/accounting-integrity/registerAccountingIntegrityCheckRoutes.ts`

- L44 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.strictObject({ confirm: z.boolean().optional(), codes: z.array(z.string()).optional() }),`
- L49 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.strictObject({ confirm: z.boolean().optional() }),`
- L114 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`
- L181 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/accounting-integrity/stockAdjustmentInventorySideRoutes.ts`

- L27 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.strictObject({ confirm: z.boolean().optional(), planHash: z.string().optional() }),`
- L53 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/admin/accountMigrationWriteSchemas.ts`

- L94 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(5).max(500),`
- L95 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `documentEvidence: z.string().trim().min(5).max(500),`

### `server/routes/admin/adminRoutes.ts`

- L37 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: "administration.repair",`

### `server/routes/admin/convergenceReconciliationRoutes.ts`

- L29 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* The reconciler fails closed on evidence it cannot trust — duplicate Daybook`

### `server/routes/admin/deleted-items/restoreDeletedMixBatch.ts`

- L58 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new MixLifecycleRefusal("ADD-backed supplier stock needs dated adjustment evidence before restore.");`

### `server/routes/admin/import-export/account-migration.ts`

- L61 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(mode==="properties-freight-handover"&&!hasRolePermission(req.session.currentRole, "system.developer"))return res.status(403).json({message:"Developer permission is required for historical freight handover"});`

### `server/routes/admin/permissionControlCenterRoutes.ts`

- L40 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePolicyAdmin, handle } from "./permissionControlCenterRoutesHelpers";`
- L54 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(10).max(500),`
- L77 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(10).max(500),`

### `server/routes/admin/registerAccountMigrationRoundTripRoutesSteps.ts`

- L159 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `moveIntact: plan.isExclusive && mutationReason !== READONLY_MIGRATED_VOUCHER_MESSAGE,`

### `server/routes/admin/registerEmployeeMigrationAndPermissionRoutes.ts`

- L150 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/settings/role-permissions", requireAuth, requireRole("Admin"), async (req, res) => {`
- L237 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/my-permissions", requireAuth, async (req, res) => {`

### `server/routes/admin/registerPermissionCatalogRoutes.ts`

- L14 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePolicyAdmin, handle } from "./permissionControlCenterRoutesHelpers";`

### `server/routes/admin/registerPoSupplierReconciliationApplyRoutes.ts`

- L137 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// A missing canonical voucher is not enough evidence to recreate a`

### `server/routes/admin/registerUserFeatureOverrideRoutes.ts`

- L64 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eligible: ineligibleReason === null,`
- L73 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `applied: ineligibleReason === null && userOverrideRefusal(role, row.featureKey, row.enabled) === null,`
- L129 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reasonText = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L176 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (userOverrideIneligibleReason(role) !== null) return { status: "ineligible", role };`

### `server/routes/admin/repair/historical-sales-cost.ts`

- L3 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { requireAuth, requirePasswordConfirmation, requireRole } from "../../../auth";`
- L50 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation !== "BUILD-HISTORICAL-SALES-COST-DRY-RUN") {`
- L52 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code: "HSCR_DRY_RUN_CONFIRMATION_REQUIRED",`
- L104 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requirePasswordConfirmation,`
- L118 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const requiredConfirmation = \`APPLY-HISTORICAL-SALES-COST:${runId}:${auditHash.slice(0, 12)}\`;`
- L119 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation !== requiredConfirmation) {`
- L122 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredConfirmation,`
- L203 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requirePasswordConfirmation,`
- L248 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requirePasswordConfirmation,`

### `server/routes/admin/repair/rebuild-inventory.ts`

- L192 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `or(eq(vouchers.voucherType, "Credit Note"), eq(vouchers.voucherType, "Debit Note")),`
- L204 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (note.voucherType === "Credit Note") addToExpected(item.locationId, item.stockItemId, qty, value);`

### `server/routes/admin/repair/rebuild-inventoryHelpers.ts`

- L22 P6 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L23 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationToken: z.string().optional(),`

### `server/routes/admin/securityPermissionRoutes.ts`

- L23 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `async function requirePermissionAdministrator(req: Request, res: Response, next: NextFunction) {`
- L43 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const guards = [requireAuth, requireRole("Admin", "Developer"), requirePermissionAdministrator] as const;`

### `server/routes/admin/userManagementWriteSchemas.ts`

- L47 P6 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().max(500).optional(),`

### `server/routes/ai-import/_helpers.ts`

- L76 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!legalName) errors.push("legalName is required");`

### `server/routes/ai-import/confirm.ts`

- L32 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (job.status === "staged") return res.status(409).json({ message: "Job is already confirmed" });`
- L34 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(409).json({ message: "Job must be validated before confirming" });`
- L36 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(409).json({ message: \`Cannot confirm: ${job.errorRows} row(s) still have errors\` });`

### `server/routes/ai-import/jobs.ts`

- L199 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `canConfirm: errorRows === 0,`
- L202 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`${errorRows} row(s) have errors that must be fixed before confirming.\``

### `server/routes/ai-import/post.ts`

- L37 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (job.status !== "staged") return res.status(409).json({ message: "Job must be confirmed before posting" });`

### `server/routes/approval/approvalRoutesHelpers.ts`

- L26 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.union([z.undefined(), z.strictObject({ reviewerNote: z.string().nullable().optional() })]),`

### `server/routes/auth/activityOverviewRoutes.ts`

- L9 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/auth/auditLogRoutes.ts`

- L9 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/auth/coreAuthRoutes.ts`

- L15 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { logAudit, verifyPassword } from "../helpers/_helpers";`
- L16 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifyLoginPassword } from "../helpers/passwordHelpers";`
- L71 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const confirmPasswordInput = {`
- L79 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!username || !password) return res.status(400).json({ message: "Username and password are required" });`
- L91 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const passwordValid = await verifyLoginPassword(password, user?.password);`
- L213 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `app.post("/api/auth/confirm-password", requireAuth, validateRequest(confirmPasswordInput), async (req, res) => {`
- L216 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!password || typeof password !== "string") return res.status(400).json({ message: "Password is required" });`
- L219 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { valid } = await verifyPassword(password, user.password);`
- L222 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// operations guarded by confirm-password on another user's behalf.`
- L224 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `req.session.passwordConfirmedAt = Date.now();`

### `server/routes/auth/coreAuthSessionRoutes.ts`

- L20 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { hashPassword, verifyPassword } from "../helpers/_helpers";`
- L30 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmPassword: z.string().optional(),`
- L77 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// requires server authorization on reuse even if the browser ignores this.`
- L117 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { currentPassword, newPassword, confirmPassword } = req.body;`
- L118 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!currentPassword || !newPassword || !confirmPassword)`
- L119 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return res.status(400).json({ message: "All password fields are required." });`
- L122 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (newPassword !== confirmPassword)`
- L123 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return res.status(400).json({ message: "New password and confirmation do not match." });`
- L127 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { valid } = await verifyPassword(currentPassword, user.password);`

### `server/routes/auth/registerCompanyRecordRoutes.ts`

- L50 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmedCompanyCode: z.string().optional(),`
- L130 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof req.body?.confirmedCompanyCode === "string" ? req.body.confirmedCompanyCode : undefined;`
- L131 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (forceDeleteWithHistory && confirmedCompanyCode !== targetCompany.code) {`

### `server/routes/auth/registerUserAccountRoutes.ts`

- L20 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { hashPassword, logAudit, verifyPassword } from "../helpers/_helpers";`
- L118 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `app.post("/api/user/change-password", requireAuth, validateRequest(schema.changePasswordInput), async (req, res) => {`
- L122 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return res.status(400).json({ message: "Current password and new password are required" });`
- L130 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { valid } = await verifyPassword(currentPassword, user.password);`
- L155 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!newPassword) return res.status(400).json({ message: "New password is required" });`
- L190 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "POS role requires an assigned location" });`

### `server/routes/auth/userAccessRoutes.ts`

- L32 P6 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `showNotesPanel: z.boolean().optional(),`
- L166 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (showNotesPanel !== undefined) updateFields.showNotesPanel = showNotesPanel;`

### `server/routes/auth/userAdministrationRoutes.ts`

- L69 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "POS role requires an assigned location" });`

### `server/routes/bale-reprint-and-settings/baleTransferRoutesSchemas.ts`

- L20 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L32 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/bale-reprint-and-settings/legacyMissingBaleRecovery.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Evidence = { label_id: number; id: number; reference_number: string; article_code: string; product_id: number; weight: string; deleted_at: string; audit_id: number };`
- L53 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type LegacyReconstruction = { locationId: number; weightKg: string; totalCost: string; stockEntryDate: string; confirmedExistingStock: true };`
- L62 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const evidence = await findLegacyMissingBale(tx, companyId, id);`

### `server/routes/chatbot/alerts.ts`

- L23 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireAIActionPermission } from "../../lib/aiActionPermission";`
- L49 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// a missing status as "confirmed".`
- L278 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const denied = await requireAIActionPermission(req, tier);`

### `server/routes/chatbot/chatbotPoImportRoutes.ts`

- L19 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireAIActionPermission, logAIAction } from "../../lib/aiActionPermission";`
- L46 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const denied = await requireAIActionPermission(req, "write");`
- L54 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// a USD-base / ZMW-display company the reviewer must confirm USD or ZMW`
- L58 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body.currencyConfirmed !== true || (confirmedCurrency !== "USD" && confirmedCurrency !== "ZMW")) {`

### `server/routes/chatbot/chatbotPoImportRoutesHelpers.ts`

- L18 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `currencyConfirmed: z.boolean().optional(),`

### `server/routes/chatbot/messages.ts`

- L22 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireAIActionPermission, logAIAction } from "../../lib/aiActionPermission";`
- L70 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const denied = await requireAIActionPermission(req, "read");`

### `server/routes/chatbot/registerChatbotPoParseRoutes.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireAIActionPermission } from "../../lib/aiActionPermission";`
- L118 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const denied = await requireAIActionPermission(req, "draft");`

### `server/routes/chatbot/registerChatbotTransactionSearchRoutes.ts`

- L7 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireAIActionPermission, logAIAction } from "../../lib/aiActionPermission";`
- L65 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const denied = await requireAIActionPermission(req, "read");`

### `server/routes/chatbot/transactions.ts`

- L15 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireAIActionPermission, logAIAction } from "../../lib/aiActionPermission";`
- L31 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L45 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sessionId: z.unknown().optional(), // sent by client/src/components/chat-widget/useChatSendAndConfirmActions.ts; not used`
- L46 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `prompt: z.unknown().optional(), // sent by client/src/components/chat-widget/useChatSendAndConfirmActions.ts; not used`
- L63 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const denied = await requireAIActionPermission(req, "write");`
- L136 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// AI-driven confirmation must never authorize negative inventory; that override`

### `server/routes/containers/containerDetailRoute.ts`

- L24 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type LinkedTradeEvidence = {`

### `server/routes/containers/containerOffloadOfflinePolicy.ts`

- L18 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `/** The offload exactly as entered, in the evidence's canonical form. */`

### `server/routes/containers/registerContainerLineCorrectionRoutes.ts`

- L21 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(1000),`

### `server/routes/core/voucherMutationBoundaryRoutes.ts`

- L17 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Retail companies cannot manually create/edit Journal, Credit/Debit Note,`

### `server/routes/cost-center-historical/costCenterHistoricalRoutesInsertApplied.ts`

- L25 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new HistoryError(409, "Historical currency or source FX evidence is invalid; source not modified");`

### `server/routes/cost-center-historical/costCenterHistoricalRoutesSourceSql.ts`

- L92 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(5).max(500),`
- L99 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new HistoryError(403, "Cost center accounting permission required");`
- L158 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: p.reason.trim(),`

### `server/routes/cost-center-historical/registerCostCenterHistoricalBatchRoutes.ts`

- L103 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation !== "APPLY") throw new HistoryError(400, "Explicit APPLY confirmation is required");`

### `server/routes/cost-center-reporting/costCenterReportingRoutes.ts`

- L38 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L39 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L161 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const notes = req.body?.notes === undefined ? null : req.body.notes;`
- L164 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(notes !== null && (typeof notes !== "string" || notes.length > 1200)) ||`
- L165 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof reason !== "string" ||`
- L166 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.trim().length < 3 ||`
- L167 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length > 500`
- L169 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ReportError(400, "Notes or audit reason is invalid");`
- L183 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"(company_id,cost_center_id,budget_month,amount_usd,notes,created_by,updated_by)" +`
- L188 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `[scope.companyId, centerId, period + "-01", toMoney(amount).toFixed(6), notes, scope.userId]`
- L190 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `await auditBudget(client, scope, after.rows[0].id, before.rows[0] ?? null, after.rows[0], reason.trim());`

### `server/routes/cost-center-reporting/costCenterReportingRoutesReversalPairSql.ts`

- L96 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!(write ? WRITE : READ).has(c.role)) throw new ReportError(403, "Cost center accounting permission required");`

### `server/routes/cost-center-schemas/costCenterRouteSchemas.ts`

- L35 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.strictObject({ confirmation: z.string().optional() }),`

### `server/routes/cost-center/costCenterRoutesSourceInCompany.ts`

- L51 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(500),`
- L75 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(500),`
- L110 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ApiError(403, "Accounting cost center permission required");`

### `server/routes/costCenterReleaseReadinessRoutes.ts`

- L116 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? "Structural prerequisites detected. Functional, permission, FX and accounting regression certification is still required before release."`

### `server/routes/credit-note/creditNoteRouteSchemas.ts`

- L32 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `items: z.array(noteItem).nullable().optional(),`
- L38 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `noteType: z.string().optional(),`
- L52 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `noteType: z.unknown().optional(),`

### `server/routes/credit-note/getOrCreateSalesReturnsAccount.ts`

- L12 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CreditNoteItemInput = {`

### `server/routes/credit-note/registerCreditNoteCreateRoutes.ts`

- L27 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const noteType = req.body?.noteType;`
- L49 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: \`${noteType} created successfully\`,`

### `server/routes/credit-note/registerCreditNoteReadRoutes.ts`

- L28 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (isNaN(voucherId)) return res.status(400).json({ message: "Invalid credit note ID" });`
- L35 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!["Credit Note", "Debit Note"].includes(voucher.voucherType || "")) {`
- L36 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "Not a credit/debit note" });`

### `server/routes/credit-note/registerCreditNoteUpdateRoutes.ts`

- L30 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (isNaN(voucherId)) return res.status(400).json({ message: "Invalid credit note ID" });`
- L33 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const noteType = await db.transaction(async (tx) => {`
- L47 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `String(noteType),`
- L50 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `res.json({ success: true, voucherId, message: \`${noteType} updated successfully\` });`

### `server/routes/customers/customerMasterRoutes.ts`

- L70 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Customer ledgers remain readable when native evidence or FX is missing.`

### `server/routes/customers/customerPcCapture.ts`

- L19 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9CustomerUpdateEvidence,`
- L67 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (field === "phone" || field === "statementNote") return textOrNull(value);`

### `server/routes/debug/erpSupplierReturnCommitRoutes.ts`

- L27 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`

### `server/routes/debug/offloadToggleCorrectionHandlers.ts`

- L47 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `(linked.action === "reverse") !== (linked.confirmedErroneousCharges === true)) {`
- L48 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(422).json({ message: "Select the correction, date if required, and a reason" });`

### `server/routes/debug/registerOffloadOptionalToggle.ts`

- L45 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(1000),`
- L60 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedErroneousCharges: z.literal(true).optional(),`
- L67 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(1000),`

### `server/routes/employees/salaryAdvanceReconcile.ts`

- L84 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Missing or ambiguous allocation evidence is resolved by review, never by`

### `server/routes/employees/salaryAdvanceRoutesSchemas.ts`

- L20 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/erp-payroll/bulk-adjustments.ts`

- L142 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: notes || \`Bulk bonus deposit for ${validBonuses.length} employees\`,`
- L184 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { withdrawals, date, notes, paymentAccountType, paymentAccountId } = req.body;`
- L256 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: notes || \`Bulk withdrawal for ${validWithdrawals.length} employees\`,`

### `server/routes/erp-payroll/employee-deposits.ts`

- L237 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: notes || \`Bulk salary deposit for ${postable.length} employees\`,`

### `server/routes/erp-payroll/payrollWriteSchemas.ts`

- L16 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `const notes = z.string().nullable().optional();`
- L137 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ date, notes, items: z.array(payrollRunItem).nullable().optional() }),`
- L180 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(1).max(1000),`
- L208 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(1).max(1000),`

### `server/routes/erp-payroll/withdrawals.ts`

- L66 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { employeeId, amount, paymentAccountType, paymentAccountId, bankAccountId, date, notes } = req.body;`

### `server/routes/erp-payroll/worker-payments.ts`

- L145 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { payments, paymentAccountType, paymentAccountId, bankAccountId, date, notes } = req.body;`
- L258 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: notes || \`Bulk salary payment for ${payments.length} workers\`,`

### `server/routes/export/runExportJobInBackground.ts`

- L51 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `await finishExportRun(runId, { status: "failed", skippedReason: msg, companiesCount: companies.length });`

### `server/routes/factory-attendance/factoryAttendanceDailyBatch.ts`

- L72 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(record?.notes !== undefined && (typeof record.notes !== "string" || record.notes.length > 4000)) ||`
- L162 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(before.notes || null) !== (record.notes || null) ||`

### `server/routes/factory-attendance/registerFactoryAttendanceDailyRoutes.ts`

- L39 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `server/routes/factory-intelligence/dashboard-waste.ts`

- L29 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L146 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { date, mixBatchId, supplierId, containerId, wasteType, kgWaste, reason } = req.body;`

### `server/routes/factory-payroll/factoryPayrollWriteSchemas.ts`

- L29 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L52 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().nullable().optional(),`

### `server/routes/factory-payroll/production-bonuses.ts`

- L112 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) || null : null;`

### `server/routes/factory-reports/whatsapp.ts`

- L249 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Non-fatal: audit write must not block the WhatsApp confirmation response`

### `server/routes/factory-workers/_helpers.ts`

- L34 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `message: "Admin or Owner authorization required to end a worker contract.",`

### `server/routes/factory/attendanceEditPolicy.ts`

- L7 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifyPasswordBcryptOnly } from "../helpers/passwordHelpers";`
- L22 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* Step-up password verification is deliberately online-only and rate limited.`
- L114 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `message: "Editing earlier attendance requires an Admin username and password",`
- L140 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `!(await verifyPasswordBcryptOnly(password, admin.password))`

### `server/routes/factory/attributionHistoricalRepairRoutes.ts`

- L58 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: matches.length === 0 ? "NO_COMPANY_USER_MATCH" : "AMBIGUOUS_COMPANY_USER_MATCH",`
- L109 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: z.string().optional(),`
- L130 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationRequired: APPLY_CONFIRMATION,`
- L138 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation !== APPLY_CONFIRMATION) {`

### `server/routes/factory/bales/baleRecostRoutes.ts`

- L25 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L27 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmVerifiedSoldBales: z.boolean().optional(),`
- L113 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`
- L120 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmVerifiedSoldBales: req.body?.confirmVerifiedSoldBales === true,`

### `server/routes/factory/bales/registerBaleRestoreToStockRoute.ts`

- L44 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L45 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || reason.length > 500) {`
- L46 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: "A restoration reason of up to 500 characters is required" });`

### `server/routes/factory/bales/restoreToStockInput.ts`

- L8 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L16 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedExistingStock: z.literal(true),`

### `server/routes/factory/bilingual-catalog/factoryArabicTranslationRoutes.ts`

- L5 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess, requireExportAccess } from "../../../lib/permissionMiddleware";`

### `server/routes/factory/bilingual-snapshot/factoryBilingualSnapshotRoutes.ts`

- L7 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../../../lib/permissionMiddleware";`
- L46 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: z.string().nullable().optional(),`
- L235 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return res.status(403).json({ message: "Admin authorization required" });`
- L248 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation !== "APPLY_ARABIC_SNAPSHOT_BACKFILL") {`
- L250 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: "Confirmation is required before applying the snapshot backfill",`
- L251 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredConfirmation: "APPLY_ARABIC_SNAPSHOT_BACKFILL",`

### `server/routes/factory/containers/factoryRawStockRoutes.ts`

- L64 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: RAW_STOCK_REPAIR_PERMISSION,`
- L92 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredPermission: RAW_STOCK_REPAIR_PERMISSION,`

### `server/routes/factory/containers/import-excel.ts`

- L178 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `manualRate !== null ? { rate: manualRate, confirmed: true } : undefined`

### `server/routes/factory/containers/prepareContainerCreate.ts`

- L60 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// An explicitly provided manual rate is confirmed at document scope.`

### `server/routes/factory/containers/updateInput.ts`

- L49 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (b.notes !== undefined) updateData.notes = str(b.notes);`
- L76 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (b.commissionNotes !== undefined) updateData.commissionNotes = str(b.commissionNotes);`
- L81 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (b.dutyNotes !== undefined) updateData.dutyNotes = str(b.dutyNotes);`
- L83 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (b.otwNote !== undefined) updateData.otwNote = str(b.otwNote);`
- L141 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `commissionNotes: updateData.commissionNotes === existing.commissionNotes,`
- L177 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: \`Cannot resolve commission FX for ${effCommCcy}: container FX rate is not confirmed.\`,`

### `server/routes/factory/containers/updateSyncPlan.ts`

- L45 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// A notes-only/ETA-only edit must not repair or reject historical freight`

### `server/routes/factory/customer-orders/bale-scanning/exchange.ts`

- L158 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `decision.reason === "not_in_proforma"`

### `server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction.ts`

- L33 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body.reason ?? "").trim();`
- L39 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length < 5 ||`
- L40 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length > 500 ||`
- L41 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `req.body.confirmReturn !== true ||`
- L44 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `refuse("Select the invoice, enter a REF and reason, and confirm the physical correction.");`

### `server/routes/factory/customer-orders/bale-scanning/finalized-returns-helpers.ts`

- L20 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L21 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmReturn: z.boolean().optional(),`
- L29 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ReturnBlocked(reason);`

### `server/routes/factory/customer-orders/bale-scanning/finalized-returns.ts`

- L54 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body?.reason ?? "").trim();`
- L62 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 5 || reason.length > 500)`
- L63 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: returnMessage(req, "reasonRequired") });`
- L64 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmReturn !== true)`
- L65 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: returnMessage(req, "physicalConfirm") });`

### `server/routes/factory/customer-orders/bale-scanning/priceScannedBaleTx.ts`

- L85 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationRequired: true,`
- L86 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationType: "not_in_proforma",`
- L95 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (decision.reason === "quantity_exceeded" && enforceOverload) {`
- L102 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationRequired: true,`
- L103 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationType: "overload",`
- L112 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `decision.reason === "not_in_proforma" &&`
- L121 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationRequired: true,`
- L122 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationType: "not_in_proforma",`

### `server/routes/factory/customer-orders/bale-scanning/registerFinalizedReturnReadRoutes.ts`

- L41 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reasonRequired: {`
- L42 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `en: "Return reason must be 5–500 characters",`

### `server/routes/factory/customer-orders/bale-scanning/scan.ts`

- L100 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (result.body?.confirmationType === "overload") {`
- L102 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `} else if (result.body?.confirmationType === "not_in_proforma") {`

### `server/routes/factory/customer-orders/finalize-loading/registerOrderLoadingCreateRoute.ts`

- L31 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `containerNotes: z.string().nullable().optional(),`

### `server/routes/factory/customer-orders/finalize-loading/writeLoadingFinalizationTx.ts`

- L163 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: \`Order verified for customer: ${loadingCustomer?.legalName || "Customer"}\`,`

### `server/routes/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceRoutes.ts`

- L122 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `data.confirm !== true ||`
- L123 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `data.confirmNoDuplicateReceivable !== true ||`
- L124 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `data.confirmTripChargesReviewed !== true ||`
- L127 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof data.reason !== "string" ||`
- L128 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `data.reason.trim().length < 10 ||`
- L129 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `data.reason.trim().length > 1000`
- L132 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code: "COMBINED_INVOICE_CONFIRMATION_REQUIRED",`
- L134 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"Review the signed trip totals, original charges and the one-invoice/no-double-billing confirmations. Enter a reason (10–1,000 characters).",`
- L137 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `s.reason = data.reason.trim();`

### `server/routes/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceService.ts`

- L94 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `raise("COMBINED_INVOICE_REPLAY_CONFLICT","Existing invoice and signed consolidation do not match; accounting review required");`

### `server/routes/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceServiceHelpers.ts`

- L29 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(company_id,order_id,dispatch_id,financial_id,event_type,details,reason,actor_user_id,actor_username)`

### `server/routes/factory/customer-orders/loading-dispatch-financial-charge/loadingDispatchFinancialChargeRoutes.ts`

- L58 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function requireFingerprint(body: Record<string, unknown>, charges: TripChargeRow[], sourceFingerprint: string): void {`
- L136 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireFingerprint(body, charges, source.sourceFingerprint);`
- L164 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ledger_account_id, offset_ledger_account_id, erp_charge_type, notes`
- L168 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `${charge.ledgerAccountId}, ${charge.offsetLedgerAccountId}, ${charge.erpChargeType}, ${charge.notes}`
- L203 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireFingerprint(body, charges, source.sourceFingerprint);`
- L217 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `erp_charge_type = ${next.erpChargeType}, notes = ${next.notes},`
- L256 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireFingerprint(body, charges, source.sourceFingerprint);`

### `server/routes/factory/customer-orders/loading-dispatch-financial-charge/loadingDispatchFinancialChargeRoutesHelpers.ts`

- L125 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `erp_charge_type AS "erpChargeType", notes, revision,`

### `server/routes/factory/customer-orders/loading-dispatch-lifecycle/loadingDispatchLifecycleRoutes.ts`

- L33 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reopenReason) refusal(400, "REOPEN_REASON_REQUIRED", "Enter a reopening reason (10–1,000 characters)");`

### `server/routes/factory/customer-orders/loading-dispatch-lifecycle/registerLoadingDispatchCloseRoute.ts`

- L37 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `req.body.confirm !== true ||`
- L41 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `refusal(400, "CONFIRMATION_REQUIRED", "Refresh the close review and explicitly confirm End Dispatch");`
- L97 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"REASON_REQUIRED",`

### `server/routes/factory/customer-orders/loading-dispatch-order-overview/loadingDispatchOrderOverviewData.ts`

- L220 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"The signed combined invoice does not match the original order's invoice identity. Accounting review is required."`

### `server/routes/factory/customer-orders/loading-dispatch-order-overview/loadingDispatchOrderOverviewDataFinish.ts`

- L117 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notices.push("Finalized invoice is missing its signed total snapshot. Accounting review is required.");`

### `server/routes/factory/customer-orders/loading-dispatch-order-overview/loadingDispatchOrderOverviewWorkbook.ts`

- L110 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `["Invoice identity matches original order", s.invoiceConsistent ? "Yes" : "Not verified"],`
- L158 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `t.erpImportStatus === "NOT_TRACKED_MANUAL" ? "UNCONFIRMED — manual import" : "No PO file generated",`
- L213 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"NO — Factory cannot confirm the separate manual ERP PO import",`

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationData.ts`

- L14 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type OrderFinancialTripEvidence,`
- L48 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Voucher ids of a signed POST record that matches its financial, or null when it cannot verify. */`

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationModel.ts`

- L220 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fingerprint,ready:issues.size===0,blockingReasons:[...issues],`

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationSources.ts`

- L7 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type OrderFinancialTripEvidence,`
- L50 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new OrderReconciliationError("RECONCILIATION_SNAPSHOT_MISSING", "Signed reconciliation evidence is missing");`

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation/loadingDispatchOrderReconciliationRoutes.ts`

- L44 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(req.body?.confirm!==true){`
- L45 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `refusal("RECONCILIATION_CONFIRM_REQUIRED","Confirm all signed trip totals and scanned barcodes before approval",400);`

### `server/routes/factory/customer-orders/loading-dispatch-order-reconciliation/registerOrderReconciliationRemoveUnshippedRoute.ts`

- L29 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return refusal("RECONCILIATION_REASON_REQUIRED","Enter an approval reason of 10–1,000 characters",400);`
- L37 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return refusal("RECONCILIATION_PREVIEW_REQUIRED","Refresh the all-trucks reconciliation and confirm its exact fingerprint",400);`
- L82 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eventType:string,reasonValue:string,details:Record<string,unknown>`
- L99 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(req.body?.confirm!==true || !Array.isArray(req.body?.orderBaleIds) ||`
- L101 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `refusal("RECONCILIATION_SELECTION_INVALID","Confirm one to 2,000 selected unshipped bales",400);`
- L111 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `refusal("RECONCILIATION_ALREADY_SIGNED","This order was already signed. A new reconciliation requires an authorized reversal.");`

### `server/routes/factory/customer-orders/loading-dispatch-po-export/loadingDispatchPoExportRoutes.ts`

- L135 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (data.confirmRatesReviewed !== true || data.confirmChargesReviewed !== true) {`

### `server/routes/factory/customer-orders/loading-dispatch-scan/loadingDispatchScanRoutes.ts`

- L44 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L45 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 3 || reason.length > 500) {`
- L46 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: "Enter a correction reason (3–500 characters)" });`
- L167 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L168 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 3 || reason.length > 500) {`
- L169 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: "Enter a correction reason (3–500 characters)" });`

### `server/routes/factory/customer-orders/loading-dispatch-scan/loadingDispatchScanRoutesSchemas.ts`

- L20 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L29 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ reason: z.string().optional() }),`

### `server/routes/factory/customer-orders/loading-dispatch/loadingDispatchRoutesSchemas.ts`

- L11 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L33 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ reason: z.string().optional() }),`

### `server/routes/factory/customer-orders/loading-dispatch/registerLoadingDispatchCancelRoute.ts`

- L33 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L34 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 3 || reason.length > 500) {`
- L35 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: "Enter a deletion reason (3–500 characters)" });`

### `server/routes/factory/customer-orders/loading-dispatch/registerLoadingDispatchReadAndEditRoutes.ts`

- L118 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "Only tripNumber and notes may be updated" });`
- L126 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (Object.prototype.hasOwnProperty.call(body, "notes")) {`
- L154 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const nextNotes = notes !== undefined ? notes : previous.notes;`
- L168 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined && nextNotes !== previous.notes) {`

### `server/routes/factory/customer-orders/loadingDispatchFinancialChargeModel.ts`

- L88 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const notes = data.notes === null || data.notes === undefined || data.notes === ""`
- L89 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `? null : String(data.notes).trim();`
- L90 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (notes && notes.length > 1000) invalid("Notes must be 1,000 characters or fewer");`
- L93 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `erpChargeType: erpChargeType as ErpChargeType, notes,`
- L124 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `c.offsetLedgerAccountId, c.erpChargeType, c.notes, c.lockedAt ?? null,`

### `server/routes/factory/customer-orders/loadingDispatchFinancialPostingRoutes.ts`

- L78 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Refusal(400, "INVALID_BODY", "A financial posting confirmation is required");`
- L93 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `input.confirm !== true ||`
- L101 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"TRIP_POSTING_CONFIRM_REQUIRED",`
- L102 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Refresh and explicitly confirm the exact signed trip and charges"`
- L142 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `input.confirm !== true ||`
- L143 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof input.reason !== "string" ||`
- L144 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 10 ||`
- L145 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length > 1000`
- L149 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"TRIP_REVERSAL_CONFIRM_REQUIRED",`
- L155 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: (input.reason as string).trim(),`

### `server/routes/factory/customer-orders/loadingDispatchPoExportData.ts`

- L252 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new TripPoExportError("PO_POSTING_UNVERIFIED", "Original trip accounting posting evidence is incomplete");`

### `server/routes/factory/customer-orders/order-crud/registerOrderAgentDateAndContainerRoutes.ts`

- L208 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (normalizedNotes !== undefined) updateData.containerNotes = normalizedNotes;`

### `server/routes/factory/customer-orders/order-crud/registerOrderProformaNoteAndDeleteRoutes.ts`

- L33 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ note: z.string().nullable().optional() }),`
- L96 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `.set({ containerNotes: note?.trim() || null, updatedAt: new Date() })`
- L109 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `changes: { loadingNote: { old: order.containerNotes ?? null, new: note?.trim() || null } },`

### `server/routes/factory/customer-orders/priority-scan-config/registerPriorityScanRouteReadRoute.ts`

- L182 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (decision.reason !== "not_in_proforma") matchesAnyActiveProforma = true;`

### `server/routes/factory/customer-orders/proformaCapacityEnforcement.ts`

- L4 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ProformaCapacityRejectionReason = "not_in_proforma" | "quantity_exceeded";`

### `server/routes/factory/customer-orders/proformaCapacityWriteGuards.ts`

- L35 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `capacity.reason === "customer_mismatch"`
- L37 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: capacity.reason === "fully_consumed"`

### `server/routes/factory/customer-orders/shared/loadingDispatchWriteSchemas.ts`

- L7 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* checks (confirm === true, 64-hex fingerprints, reason length, positive ids)`
- L26 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L28 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `discrepancyReason: z.string().nullable().optional(),`
- L35 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ reason: z.string().optional() }),`
- L51 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L76 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L85 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ confirm: z.boolean().optional(), reason: z.string().optional() }),`
- L118 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmRatesReviewed: z.boolean().optional(),`
- L119 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmChargesReviewed: z.boolean().optional(),`
- L127 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L130 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L138 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L140 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L148 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L149 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmNoDuplicateReceivable: z.boolean().optional(),`
- L150 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmTripChargesReviewed: z.boolean().optional(),`
- L152 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`

### `server/routes/factory/customer-orders/verify-recover/recoverBalesAtomic.ts`

- L157 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `decision.reason === "not_in_proforma"`

### `server/routes/factory/customer-orders/verify-recover/verify.ts`

- L41 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ approved: z.boolean().optional(), notes: z.string().nullable().optional() }),`
- L123 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: \`Order verified for customer: ${verifyCustomer?.legalName || "Customer"}${notes ? \` – ${notes}\` : ""}\`,`
- L150 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `customerName: verifyCustomer?.legalName,`

### `server/routes/factory/customer-proformas/createLoadingAtomic.ts`

- L81 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `availability.reason === "fully_consumed"`
- L204 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const insufficientNote = insufficientStock.length > 0 ? \` (${insufficientStock.join(", ")})\` : "";`

### `server/routes/factory/customers-core/buildCustomerStatementWorkbook.ts`

- L126 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const hdrRow = sheet.addRow(["Date", "Type", "Container", "Destination", "Debit (Dr)", "Credit (Cr)", "Note"]);`
- L204 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (row.rowNote) dr2.height = Math.max(18, Math.ceil(row.rowNote.length / 30) * 15);`

### `server/routes/factory/customers-core/statement-excel.ts`

- L82 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `noteRow.height = Math.max(18, Math.ceil(customer.statementNote.length / 60) * 15);`

### `server/routes/factory/customers-core/statement.ts`

- L177 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (typeof statementNote !== "string")`
- L178 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: "statementNote must be a string" });`
- L208 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (typeof rowNote !== "string") return res.status(400).json({ message: "rowNote must be a string" });`

### `server/routes/factory/dispatch-batches/bale-scans.ts`

- L43 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.union([z.undefined(), z.strictObject({ reason: z.string().nullable().optional() })]),`

### `server/routes/factory/dispatch-batches/batches.ts`

- L33 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ notes: optionalText, destination: optionalText, batchDate: z.string().optional() }),`
- L115 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined) updates.notes = notes;`

### `server/routes/factory/dispatch-batches/dispatch.ts`

- L27 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// The handler keeps its own "reason is required" check and message.`
- L31 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ reason: z.string().optional() }),`
- L96 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || !reason.trim())`
- L97 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: "reason is required to reopen a dispatched ride" });`
- L119 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reopenReason: reason.trim(),`

### `server/routes/factory/dispatch-batches/truck-rides.ts`

- L125 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined) updates.notes = notes;`

### `server/routes/factory/docs-users/applyDaybookCostEditTx.ts`

- L104 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (container.dutyStatus !== "CONFIRMED") {`
- L122 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: \`Edited via daybook cost-edit. Reason: ${reason.trim()}\`,`

### `server/routes/factory/docs-users/docsRoutes.ts`

- L12 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifySupervisorPassword } from "../helpers/_helpers";`
- L25 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// "Username and password are required." answer for empty values.`
- L45 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return res.status(400).json({ message: "Username and password are required." });`
- L60 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const valid = await verifySupervisorPassword(password, targetUser.password);`

### `server/routes/factory/docs-users/factoryUsersWriteSchemas.ts`

- L9 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// "Username and password are required" and length answers.`

### `server/routes/factory/docs-users/factoryUserWriteTransactions.ts`

- L21 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** The 400 answer for a new user's credentials (required, length, taken username), or null when acceptable. */`
- L24 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return "Username and password are required";`

### `server/routes/factory/docs-users/freightRoutesHelpers.ts`

- L15 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/docs-users/parseDaybookCostEditRequest.ts`

- L27 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || typeof reason !== "string" || reason.trim().length === 0) {`
- L28 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return { done: true as const, value: res.status(400).json({ message: "Edit reason is required" }) };`

### `server/routes/factory/docs-users/registerDaybookCostEditRoute.ts`

- L33 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L198 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`

### `server/routes/factory/docs-users/registerDaybookEntryEditRoutes.ts`

- L27 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L54 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason || typeof reason !== "string" || reason.trim().length === 0) {`
- L55 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.status(400).json({ message: "Edit reason is required" });`
- L209 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: reason.trim(),`
- L229 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: \`factory-daybook-edit: ${reason.trim()}\`,`

### `server/routes/factory/docs-users/registerFactoryUsersAccessRoutes.ts`

- L7 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { requireAuth, requirePasswordConfirmation } from "../../../auth";`
- L109 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requirePasswordConfirmation,`

### `server/routes/factory/docs-users/registerFactoryUserWriteRoutes.ts`

- L5 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { requireAuth, requirePasswordConfirmation } from "../../../auth";`
- L30 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requirePasswordConfirmation,`
- L64 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requirePasswordConfirmation,`

### `server/routes/factory/employee-pos/employee-crud/attendance.ts`

- L21 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// duplicates; requireAttendanceEditApproval reads the step-up credentials.`
- L31 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L113 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(record?.notes !== undefined && (typeof record.notes !== "string" || record.notes.length > 4000))`
- L166 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(!before || before.status !== record.status || (before.notes || null) !== (record.notes || null))`

### `server/routes/factory/employee-pos/employee-crud/bulk-payroll.ts`

- L171 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `narration: notes || \`Bulk payroll gross - ${validDeposits.length} employees\`,`
- L203 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: notes || \`Bulk payroll - ${validDeposits.length} employees\`,`

### `server/routes/factory/employee-pos/employee-crud/bulk-withdraw.ts`

- L109 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `description: notes || \`Bulk withdrawal - ${validWithdrawals.length} employees\`,`
- L117 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `narration: notes || \`Bulk withdrawal - ${validWithdrawals.length} employees\`,`

### `server/routes/factory/employee-pos/netPositionLedgerBalancesLoadNetPositionConfigFx.ts`

- L46 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!rate || !Number.isFinite(rate) || rate <= 0) throw new Error(\`Missing confirmed USD exchange rate for ${cc}\`);`

### `server/routes/factory/employee-pos/netPositionSupplierBalances.ts`

- L61 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Rates must be explicitly confirmed and identical for every source container`

### `server/routes/factory/employee-pos/pos-financial/saleInputSchemas.ts`

- L33 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/employee-pos/pos-financial/sales-read.ts`

- L18 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// that shared route requires Accounting module permission and is intentionally`

### `server/routes/factory/employee-pos/registerNetPositionReportRoute.ts`

- L252 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const fxMissing = error instanceof Error && error.message.startsWith("Missing confirmed USD exchange rate");`

### `server/routes/factory/employee-pos/registerWasteDispatchSubmitRoute.ts`

- L29 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L192 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: \`Waste disposal ${dispatchNumber}: ${result.bales.length} bale(s), ${result.totalWeightKg.toFixed(1)} kg written off.${notes ? " " + notes : ""}\`,`

### `server/routes/factory/factoryContactRoutes.ts`

- L27 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`

### `server/routes/factory/factoryPressingConfirmationRoutesReceipt.ts`

- L23 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ConfirmInput = z.infer<typeof confirmSchema>;`
- L50 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type PressingScanTime = { confirmedAt: Date; source: "server" | "device" | "server_fallback" };`

### `server/routes/factory/factoryPressingMachineManagementRoutes.ts`

- L103 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Serialized with pressing confirmations so a user cannot be assigned`

### `server/routes/factory/factoryRoutes.ts`

- L139 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.method === "PATCH" && /^\/customer-orders\/\d+\/loading-note$/.test(req.path)) return next();`
- L147 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `message: "Admin authorization required for this action.",`

### `server/routes/factory/factoryTargetBonusPaymentRoutes.ts`

- L28 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L47 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L49 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L182 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Review and confirm the reversal" });`

### `server/routes/factory/fx-agent-wallet/fxAgentWalletReversalRoutes.ts`

- L82 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body?.reason || "").trim();`
- L89 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length > 500`
- L93 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `.json({ message: "Select a conversion and provide a reversal reason (max 500 characters)" });`
- L118 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `String(row.narration || "").trim() !== reason`

### `server/routes/factory/fx-agent-wallet/fxAgentWalletRoutes.ts`

- L34 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body?.reason ?? "").trim();`
- L42 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length > 500 ||`
- L45 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `req.body?.confirmUsdSource !== true`
- L101 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Account or wallet balance changed. Reload before confirming the adjustment");`

### `server/routes/factory/fx-agent-wallet/fxAgentWalletRouteSchemas.ts`

- L17 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmUsdSource: z.boolean().optional(),`
- L29 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmUsdSource: z.boolean().optional(),`

### `server/routes/factory/fx-agent-wallet/registerFxAgentWalletListAndCreateRoutes.ts`

- L75 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmUsdSource !== true)`
- L76 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Confirm this ledger currently represents USD funds held by the FX agent");`

### `server/routes/factory/helpers/_helpers.ts`

- L13 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifyPasswordBcryptOnly } from "../../helpers/passwordHelpers";`
- L89 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function verifySupervisorPassword(password: string, hash: string): Promise<boolean> {`
- L91 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return verifyPasswordBcryptOnly(password, hash);`
- L280 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `message: "Admin authorization required for this action.",`

### `server/routes/factory/helpers/_helpersHelpers.ts`

- L90 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const dutyVal = container.dutyStatus === "CONFIRMED" ? toMoney(container.dutyAmount) : new MoneyDecimal(0);`

### `server/routes/factory/insurance-historical-repair/insuranceHistoricalRepairRoutes.ts`

- L272 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/factory/insurance-historical-repair/insuranceHistoricalRepairRoutesTypes.ts`

- L3 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type InsuranceRepairSkipReason =`

### `server/routes/factory/insurance/factoryInsuranceRoutesHelpers.ts`

- L20 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).optional().default(""),`
- L51 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().max(5000).optional(),`

### `server/routes/factory/insurance/registerInsuranceImportApplyRoutes.ts`

- L181 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation !== CLEAR_CONFIRMATION) {`
- L183 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: \`Type ${CLEAR_CONFIRMATION} to confirm\`,`
- L184 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationRequired: CLEAR_CONFIRMATION,`

### `server/routes/factory/invoice-loading/sessions.ts`

- L37 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/lockPressingConfirmationTx.ts`

- L11 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { ConfirmationError, type ConfirmInput } from "./factoryPressingConfirmationRoutesReceipt";`
- L31 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(422, "PRESSING_MACHINE_INACTIVE", "Machine is inactive or no longer assigned");`
- L47 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(`
- L67 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(403, "PRESSING_USER_INACTIVE", "Your user account is inactive");`
- L89 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(409, "PRESSING_REQUEST_ID_REUSED", "Request ID was already used for another scan");`
- L92 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(`
- L95 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"That prior scan was voided; a new confirmation request is required"`
- L112 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(404, "PRESSING_BALE_NOT_FOUND", "This reference is not an active factory item");`
- L134 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(`

### `server/routes/factory/mix-batches/applyMixBatchUpdateTx.ts`

- L65 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (notes !== undefined) batchUpdates.notes = notes?.trim() || null;`
- L120 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `...(notes !== undefined ? { notes: { old: batchBefore.notes ?? null, new: notes?.trim() || null } } : {}),`

### `server/routes/factory/mix-batches/consume.ts`

- L85 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new MixLifecycleRefusal(\`Mix ${batch.batchCode} lacks persisted material-source evidence.\`);`

### `server/routes/factory/mix-batches/mixBatchWriteSchemas.ts`

- L49 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `onHandOnly: z.literal(true).optional(),`
- L52 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L81 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L86 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `sourceEditReason: z.string().optional(),`
- L88 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmSourceEdit: z.boolean().optional(),`
- L100 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmRemainderAsWaste: z.boolean().optional(),`
- L102 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `wasteReason: z.string().optional(),`
- L127 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/mix-batches/prepareMixBatchUpdate.ts`

- L40 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(notes !== undefined && notes !== null && typeof notes !== "string")`
- L42 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new MixEditRequestError("Name and notes must be text.");`
- L66 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof req.body.sourceEditReason === "string" ? req.body.sourceEditReason.trim() : "";`
- L100 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (notes !== undefined) updates.notes = notes?.trim() || null;`
- L128 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...(notes !== undefined ? { notes: { old: batch.notes ?? null, new: written.notes ?? null } } : {}),`
- L146 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body.confirmSourceEdit !== true || typeof req.body.sourceEditReviewHash !== "string") {`

### `server/routes/factory/pressing-correction/factoryPressingCorrectionRoutes.ts`

- L26 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationId: z.coerce.number().int().positive().optional(),`

### `server/routes/factory/pressing-correction/pressingConfirmationRestore.ts`

- L16 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type PressingConfirmation = typeof factoryPressingConfirmations.$inferSelect;`
- L33 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!target) throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");`
- L69 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!original) throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");`

### `server/routes/factory/pressing-correction/registerPressingConfirmationVoidRoute.ts`

- L26 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// Legacy clients may still send a reason, but none is required.`
- L27 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().trim().max(1000).optional(),`
- L66 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export async function requireSupervisor(req: Request): Promise<ActiveCompanyPermissionContext> {`
- L81 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CorrectionError(400, "INVALID_CONFIRMATION_ID", "Invalid pressing confirmation identifier");`
- L115 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");`
- L144 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CorrectionError(404, "PRESSING_CONFIRMATION_NOT_FOUND", "Pressing confirmation not found");`

### `server/routes/factory/production-planner/factoryProductionPlannerRoutesHelpers.ts`

- L15 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/production-position-planner/productionPositionPlannerRoutes.ts`

- L38 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L68 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const notes = typeof req.body?.notes === "string" ? req.body.notes.slice(0, 5000) : null;`

### `server/routes/factory/production-position-planner/productionPositionPlannerRoutesParts.ts`

- L119 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `? { id: planId, planDate: String(planRow.plan_date), notes: planRow.notes ?? "", saved: saved.length > 0 }`

### `server/routes/factory/products/productCascadeRoutes.ts`

- L201 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Only a genuine label-color change requires elevated permissions. A`

### `server/routes/factory/products/productCreation.ts`

- L7 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifySupervisorPassword } from "../helpers/_helpers";`
- L36 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return "Admin authorization required to create products";`
- L42 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const passwordValid = await verifySupervisorPassword(adminAuth.password, adminUser.password);`

### `server/routes/factory/products/registerBaleImportValidationRoute.ts`

- L93 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `skippedRows.push({ rowIndex: i + 2, articleCode, reason: "Invalid quantity (must be > 0)" });`

### `server/routes/factory/raw-stock/historicalReplayFullCompanyScopeRoutes.ts`

- L24 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const hasToken = typeof req.body?.confirmationToken === "string" && req.body.confirmationToken.length > 0;`

### `server/routes/factory/raw-stock/historicalReplayGuardRoutes.ts`

- L79 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const basisEvidence = typeof req.body?.basisEvidence === "string" ? req.body.basisEvidence.trim() : "";`
- L80 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (basisEvidence.length < 20 || basisEvidence.length > 1000) {`
- L82 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `code: "HISTORICAL_ADJUSTMENT_EVIDENCE_REQUIRED",`
- L181 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const hasToken = typeof req.body?.confirmationToken === "string" && req.body.confirmationToken.length > 0;`
- L240 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const signed = verifyRepairToken<SignedReplayScopeToken>(payload.confirmationToken);`

### `server/routes/factory/raw-stock/historicalReplayReadinessRoutes.ts`

- L53 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof payload.confirmationTokenHash !== "string" ||`
- L133 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const confirmationToken = typeof req.body?.confirmationToken === "string" ? req.body.confirmationToken : "";`
- L134 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const isPrepare = confirmationToken.length === 0;`
- L150 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!payload?.dryRun || typeof payload.confirmationToken !== "string") {`
- L248 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `message: "A V8 apply authorization token is required. Re-run Prepare.",`
- L249 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `code: "HISTORICAL_REPLAY_APPLY_AUTHORIZATION_REQUIRED",`
- L254 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const verified = authorizationPayload(`
- L255 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyRepairToken<HistoricalReplayApplyAuthorizationPayload>(rawAuthorizationToken)`
- L269 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `verified.confirmationTokenHash !== sha256(confirmationToken)`

### `server/routes/factory/raw-stock/historicalReplayVerificationRoutes.ts`

- L78 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.reasons.some((reason) => typeof reason !== "string")`
- L206 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"Historical Replay verification record does not match the current algorithm and stored fingerprint.",`

