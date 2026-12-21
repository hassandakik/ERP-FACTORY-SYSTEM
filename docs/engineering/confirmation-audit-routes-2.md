# Full source sweep — routes

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 2181 source files, 444 marker-bearing files, 1153 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `server/routes/factory/raw-stock/opening-balance/recalculate.ts`

- L46 P2 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `if (req.body?.confirm === true) {`

### `server/routes/factory/raw-stock/opening-balance/recalculateOpeningBalanceUsedKg.ts`

- L25 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const dryRun = req.body?.confirm !== true;`
- L178 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: \`Dry run: ${changes.length} of ${allRawStock.length} raw stock record(s) would change. Re-submit with { confirm: true } to apply.\`,`

### `server/routes/factory/raw-stock/opening-balance/updateOpeningBalanceRawStock.ts`

- L134 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined) containerUpdates.notes = notes;`
- L140 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (commissionNotes !== undefined) rawUpdates.commissionNotes = commissionNotes;`

### `server/routes/factory/raw-stock/postOffloadSafetyRoutes.ts`

- L160 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const isDryRun = req.body?.dryRun === true || !confirmationToken;`

### `server/routes/factory/raw-stock/rawStockWriteRouteSchemas.ts`

- L30 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `const provenance = { reason: z.string().optional(), idempotencyKey: z.string().optional(), clientRequestId };`
- L89 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const confirmOnlyBody = z.union([z.undefined(), z.strictObject({ confirm: z.boolean().optional(), clientRequestId })]);`
- L185 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L186 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationToken: z.string().optional(),`
- L196 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L197 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationToken: z.string().optional(),`
- L222 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L223 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationToken: z.string().optional(),`
- L258 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `z.strictObject({ confirm: z.boolean().optional(), confirmationToken: z.string().optional(), clientRequestId }),`
- L277 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `basisEvidence: z.string().optional(),`

### `server/routes/factory/raw-stock/recalc/_helpers.ts`

- L101 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Whether to allow CLOSED/COMPLETED containers — bound in token so scope can't expand at confirm. */`

### `server/routes/factory/raw-stock/recalc/fix-and-apply-all.ts`

- L90 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// Build per-container fingerprints so we can reject stale tokens at confirm`
- L112 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!confirmationToken || typeof confirmationToken !== "string") {`
- L115 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.json({ code: "MISSING_TOKEN", message: "confirmationToken is required for confirm=true" });`

### `server/routes/factory/raw-stock/recalc/partial-offload-scan.ts`

- L87 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.json({ dryRun: true, count: affected.length, confirmationToken: token, affected });`
- L91 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!confirmationToken || typeof confirmationToken !== "string") {`
- L92 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ code: "MISSING_TOKEN", message: "confirmationToken required" });`

### `server/routes/factory/raw-stock/recalc/registerSupplierRateAuditRoutes.ts`

- L120 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "Invalid supplierId or rate",`

### `server/routes/factory/raw-stock/recalc/zero-cost-sources.ts`

- L55 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Same dry-run → signed confirmationToken → confirm flow as recalc/apply`

### `server/routes/factory/raw-stock/registerContainerDutyConfirmRoute.ts`

- L35 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `*     rate and mark it confirmed), else FactoryFxRateRequiredError (409)`
- L60 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error(\`Container FX rate for ${containerCcy} is not confirmed. Confirm the container FX rate first.\`);`
- L105 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "Only containers with PENDING duty can be confirmed" });`
- L126 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw Object.assign(new Error("Only containers with PENDING duty can be confirmed"), { status: 400 });`

### `server/routes/factory/raw-stock/registerHistoricalReplayV4ApplyRoute.ts`

- L50 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const providedToken = req.body?.confirmationToken;`
- L154 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: \`Invalid confirmation token: ${getErrorMessage(error)}\` });`

### `server/routes/factory/raw-stock/registerRawStockAdjustmentCreateRoute.ts`

- L29 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { type, kg, costPerKg, currencyCode, supplierId, materialLabel, notes, reference, date, createVoucher } =`

### `server/routes/factory/raw-stock/restoreExactReplayCosts.ts`

- L74 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.reasons.some((reason) => typeof reason !== "string")`

### `server/routes/factory/recordPressingConfirmationTx.ts`

- L15 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ConfirmInput,`
- L18 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { lockPressingConfirmationTx } from "./lockPressingConfirmationTx";`
- L27 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Extract<Awaited<ReturnType<typeof lockPressingConfirmationTx>>, { done: false }>,`
- L58 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(409, "PRESSING_SESSION_STALE", "Operator session is for another machine");`
- L132 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(`
- L156 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(`
- L171 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(409, "PRESSING_REQUEST_ID_REUSED", "Request ID was already used");`

### `server/routes/factory/registerFactoryPressingConfirmRoutes.ts`

- L16 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ConfirmInput,`
- L36 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(403, "PRESSING_WRITE_DENIED", "Your role cannot confirm pressing");`
- L59 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(`
- L66 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new ConfirmationError(`
- L69 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"That prior scan was voided; a new confirmation request is required"`

### `server/routes/factory/shared/factoryInsuranceRouteSchemas.ts`

- L24 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L67 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L76 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.union([z.undefined(), z.strictObject({ confirmation: z.string().optional(), companyId })]),`
- L88 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `z.strictObject({ confirm: z.boolean().optional(), planHash: z.string().optional(), companyId }),`

### `server/routes/factory/sheets-and-sacks/factorySheetsAndSacksItemQueries.ts`

- L36 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { type, name, size, quantity, unitPrice, packQty, pcsPerPack, rowColor, notes } = body;`
- L39 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(company_id, type, name, size, quantity, unit_price, pack_qty, pcs_per_pack, row_color, notes)`
- L64 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { type, name, size, rowColor, notes } = body;`

### `server/routes/factory/sheets-and-sacks/factorySheetsAndSacksRoutesHelpers.ts`

- L39 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(company_id, item_id, item_name, item_type, action, pieces, packs, unit_price, total_value, notes)`
- L41 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `[companyId, itemId, itemName, itemType, action, pieces, packs, price.toFixed(), totalValue, notes]`

### `server/routes/factory/shipping-containers/availability.ts`

- L87 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (note !== undefined) updates.note = note || null;`

### `server/routes/factory/shipping-containers/registerShippingContainerRowCrudRoutes.ts`

- L216 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body.note !== undefined) patch.note = req.body.note || null;`

### `server/routes/factory/shipping-containers/scheduled.ts`

- L95 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (note !== undefined) updates.note = note || null;`

### `server/routes/factory/staff-tracking/productionBonusCategoryEvidenceRoutes.ts`

- L24 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L113 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `req.body?.confirm !== true`
- L115 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "Confirm one worker/day and 1–100 category target allocations" });`
- L137 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const worker = evidence.workers.find((w) => w.workerId === workerId);`
- L152 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const existingAllocation = evidence.allocations.filter((a) => a.workerId === workerId);`

### `server/routes/factory/staff-tracking/productionBonusCategoryReviewRoutes.ts`

- L137 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(row.note ?? "") !== command.note`

### `server/routes/factory/staff-tracking/productionBonusCategoryReviewRoutesHelpers.ts`

- L17 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L18 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().optional(),`
- L34 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `input.confirm !== true ||`
- L45 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(input.note !== undefined && typeof input.note !== "string")`
- L48 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = typeof input.note === "string" ? input.note.trim() : "";`
- L49 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (note.length > 500) return null;`

### `server/routes/factory/staff-tracking/productionBonusCheckoutRoutes.ts`

- L40 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L59 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L61 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L143 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirm a valid manual bonus reversal" });`

### `server/routes/factory/staff-tracking/productionTargetBonusCategoryRateRoutes.ts`

- L205 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";`
- L214 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note.length > 500`
- L216 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "Invalid category, date, rate, note or request key" });`
- L261 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(previous.note ?? "") !== note`

### `server/routes/factory/staff-tracking/productionTargetBonusCoreRoutes.ts`

- L30 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().nullable().optional(),`
- L38 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `res.status(403).json({ message: "Admin or owner authorization required" });`
- L204 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) : "";`
- L241 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `String(previous.note ?? "") === note`

### `server/routes/factory/staff-tracking/productionTargetBonusCoreRoutesHelpers.ts`

- L55 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type RateWithHistory = ProductionTargetBonusRate & Pick<RawRule, "note" | "createdBy" | "createdAt">;`

### `server/routes/factory/staff-tracking/productionTargetBonusWeeklyMethodRoutes.ts`

- L28 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().nullable().optional(),`
- L134 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof note !== "string" ||`
- L135 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note.length > 500 ||`
- L169 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(previous.note ?? "") !== note`

### `server/routes/factory/staff-tracking/productionTargetBonusWeeklyPaymentRoutes.ts`

- L21 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L40 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L42 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L159 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Review and confirm reversal" });`

### `server/routes/factory/staff-tracking/productionTargetBonusWeeklyPreviewRoutes.ts`

- L14 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { calculateWeeklyFlatBonus, type WeeklyFlatDayEvidence } from "@shared/productionTargetBonusWeeklyCalculation";`
- L159 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `dayCount: dayEvidence.length,`

### `server/routes/factory/staff-tracking/productionTargetBonusWeeklyReviewRoutes.ts`

- L27 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L28 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().optional(),`
- L66 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `v.confirm !== true ||`
- L78 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(v.note !== undefined && typeof v.note !== "string")`
- L81 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = typeof v.note === "string" ? v.note.trim() : "";`
- L82 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (note.length > 500) return null;`
- L194 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(previous.note ?? "") !== command.note`

### `server/routes/factory/staff-tracking/registerProductionBonusCheckoutPayRoute.ts`

- L24 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`

### `server/routes/factory/staff-tracking/registerStaffTrackingBulkRoute.ts`

- L35 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/staff-tracking/saveCategoryRateInput.ts`

- L13 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().nullable().optional(),`

### `server/routes/factory/staff-tracking/staffTrackingBulkSave.ts`

- L133 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (locked.length) throw new Error("Production already finalized; category evidence is immutable");`
- L188 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Production changed while finalizing; bale category evidence and totals disagree");`

### `server/routes/factory/stock-allocation-v3/registerStockAllocationV3LoadBaleRoutes.ts`

- L153 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: \`Bale ${bale.referenceNumber} is already assigned to v3 load "${otherV3.loadName}". Scan again to confirm.\`,`

### `server/routes/factory/stock-allocation-v3/stockAllocationV3RouteInputs.ts`

- L13 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/stock-allocation-v5/registerV5ContainerAllocationRoutes.ts`

- L37 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L81 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const notes = typeof req.body?.notes === "string" ? req.body.notes.trim().slice(0, 500) : null;`

### `server/routes/factory/stock-allocation-v5/registerV5ContainerPlanShipmentRoutesSchemas.ts`

- L28 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ toStatus: z.string().optional(), note: optionalText }),`

### `server/routes/factory/stock-allocation-v5/registerV5ContainerShipmentRoutes.ts`

- L123 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) || null : null;`

### `server/routes/factory/stock/stockRemovalRoutes.ts`

- L16 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifySupervisorPassword } from "../helpers/_helpers";`
- L44 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return res.status(400).json({ message: "Supervisor credentials are required" });`
- L53 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const passwordValid = await verifySupervisorPassword(supervisorPassword, supervisor.password);`
- L74 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: typeof reason === "string" ? reason.trim() : "",`
- L102 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return res.status(400).json({ message: "Supervisor credentials are required" });`
- L109 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const passwordValid = await verifySupervisorPassword(supervisorPassword, supervisor.password);`
- L156 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: typeof reason === "string" ? reason.trim() : "",`

### `server/routes/factory/suppliers/balance/computeSupplierContainerTotals.ts`

- L51 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `commCurr === (c.currencyCode || "USD") ? c.fxRateConfirmed : undefined`

### `server/routes/factory/suppliers/crud/paymentsHelpers.ts`

- L19 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/suppliers/fx/bulk-settlement.ts`

- L41 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/suppliers/fx/createFxTransferInput.ts`

- L16 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/factory/suppliers/fxDiagnosticRoutes.ts`

- L55 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L56 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmationToken: z.string().optional(),`
- L78 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// returns a signed, expiring confirmationToken bound to companyId/source/id/newRate/`
- L83 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// come back as MANUAL_REVIEW_REQUIRED. Never overwrites an already-confirmed rate`
- L186 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `freshPlan.oldFxRateConfirmed !== tokenPayload.oldFxRateConfirmed ||`

### `server/routes/factory/transporter/factoryTransporterRoutes.ts`

- L25 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ name: z.string().min(1), phone: z.string().optional(), notes: z.string().optional() }),`

### `server/routes/factory/transporter/registerTransporterWriteRoutes.ts`

- L30 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L82 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...(notes !== undefined && { notes }),`

### `server/routes/financialSalesRoutes.ts`

- L36 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/fiscal-transfers/bulkStockCorrectionRoutes.ts`

- L43 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(500),`
- L44 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirm: z.literal(true),`

### `server/routes/fiscal-transfers/createSchemas.ts`

- L46 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/fiscal-transfers/reads.ts`

- L20 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePermission } from "../../lib/permissionMiddleware";`
- L93 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_inventory"),`

### `server/routes/fiscal-transfers/registerStockAdjustmentRoutes.ts`

- L23 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../../lib/permissionMiddleware";`
- L48 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L94 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// types), so the voucher-create permission that route required applies here.`
- L120 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { locationId, adjustmentType, notes, items } = body;`

### `server/routes/fiscal-transfers/revisions-read.ts`

- L23 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ notes: z.string().nullable().optional() }),`

### `server/routes/fiscal-transfers/stockAdjustmentCreateHandler.ts`

- L35 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const notes = typeof req.body?.notes === "string" ? req.body.notes : "";`

### `server/routes/fiscal-transfers/stockAdjustmentWasteRoutes.ts`

- L45 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/fiscal-transfers/stockTransferOfflineEvidence.ts`

- L3 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { Phase9StockTransferEvidence } from "../../edge/stockEnvelope.mjs";`
- L40 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: typeof input.notes === "string" && input.notes.trim() ? input.notes : null,`

### `server/routes/git/gitAgentRoutes.ts`

- L37 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmDifferentAmount: z.boolean().optional(),`

### `server/routes/git/gitListingProfiles.ts`

- L137 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (query.notes === "WITH" && !(row.trackingDescription ?? "").trim()) return false;`
- L138 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (query.notes === "WITHOUT" && !!(row.trackingDescription ?? "").trim()) return false;`

### `server/routes/git/registerGitAgentNoteAdjustmentRoutes.ts`

- L33 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ note: z.string().nullable().optional() }),`
- L90 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note: string = (req.body.note ?? "").trim();`

### `server/routes/git/spGitTrackingImportRoutes.ts`

- L243 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (change.prevData.__spTrackingNotExisting === true) {`

### `server/routes/global-transaction/globalDaybookVoucherPreview.ts`

- L113 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteItems: showVoucherNoteItems(owner.code, voucher.voucherType)`

### `server/routes/goldenCoastLegacyPostingRetirement.ts`

- L36 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const authorization = isSetupMutation ? requireDeveloper : requireNonPOS;`

### `server/routes/helpers/_helpers.ts`

- L10 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export { hashPassword, isLegacySHA256Hash, verifyPassword, verifyPasswordBcryptOnly } from "./passwordHelpers";`

### `server/routes/helpers/calculateHistoricalLocationInventory.ts`

- L161 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: vouchers.voucherType,`
- L180 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (note.noteType === "Credit Note") {`

### `server/routes/helpers/masterPasswordPolicy.ts`

- L43 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"[Auth] MASTER_PASSWORD ignored. Emergency impersonation requires MASTER_PASSWORD_ENABLED=true and a future MASTER_PASSWORD_EXPIRES_AT ISO timestamp."`

### `server/routes/helpers/passwordHelpers.ts`

- L14 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function verifyPassword(`
- L31 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function verifyPasswordBcryptOnly(password: string, hash: string): Promise<boolean> {`
- L49 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function verifyLoginPassword(`
- L53 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyPassword(candidate, hash).then((result) => result.valid)`

### `server/routes/historicalCurrencyRepairCenterRoutes.ts`

- L48 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().optional(),`
- L56 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.strictObject({ repairs: z.array(repairRow).optional(), confirmationToken: z.string().optional() }),`
- L149 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const token = verifyRepairToken<RepairCenterTokenPayload>(req.body?.confirmationToken);`
- L174 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(409).json({ code: "INVALID_REPAIR_CONFIRMATION", message: getErrorMessage(error) });`

### `server/routes/import-cycle/balanceResult.ts`

- L123 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// audit). A read must not write, and an unexplained difference must stay`

### `server/routes/import/factoryDispatchPoImportReceipt.ts`

- L25 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export type VerifiedFactoryExport={exportId:number;exportFingerprint:string;sourceFingerprint:string;manifest:VerifiedFactoryImportManifest};`
- L128 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `tx: DbTransaction, scope: FactoryTripPoReceiptScope, payloadFingerprint: string, verified: VerifiedFactoryExport`
- L130 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return reserveFactoryTripPoReceiptInner(tx,scope,payloadFingerprint,verified);`
- L133 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `executor:DatabaseOrTransaction,scope:FactoryTripPoReceiptScope,payloadFingerprint:string,verified?:VerifiedFactoryExport`
- L173 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `payload_fingerprint,invoice_total,file_name,status,created_by_user_id${verified?sql\`,verified_export_id,verified_export_fingerprint,verified_source_fingerprint,verified_import_manifest\`:sql\`\`})`
- L180 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `'PENDING_REVIEW',${scope.userId}${verified?sql\`,${verified.exportId},${verified.exportFingerprint},${verified.sourceFingerprint},${JSON.stringify(verified.manifest)}::jsonb\`:sql\`\`}`

### `server/routes/import/historicalEdit.ts`

- L10 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedUnpaidFreight: z.literal(true),`
- L43 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `documentEvidence: z.string().trim().min(8).max(2000),`
- L44 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedNewSupplierAdjustment: z.literal(true),`

### `server/routes/import/intercompany-linked-edits-helpers.ts`

- L19 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `export const reason = z.string().trim().min(3).max(1000);`
- L58 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidenceReference: z.string().min(3).max(500),`

### `server/routes/import/intercompany-linked-edits.ts`

- L109 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(403).json({ message: "Financial edit permission required" });`
- L198 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const result = await confirmSharedCharge(confirm.parse(req.body), identity(req));`

### `server/routes/import/intercompany-payments.ts`

- L51 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmationEvidence: z.string().trim().min(8).max(2000),`
- L52 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(1000),`
- L53 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedSourceReceipt: z.literal(true),`
- L54 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedDestinationPayment: z.literal(true),`
- L62 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(1000),`
- L63 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedSourceReversal: z.literal(true),`
- L64 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedDestinationReversal: z.literal(true),`

### `server/routes/import/intercompany-receiving-helpers.ts`

- L137 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(event.eventType === "container-import-confirmed" &&`

### `server/routes/import/intercompany-receiving.ts`

- L17 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireReceivingPairPermission } from "../../services/intercompany/receivingAccess";`
- L30 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = z.string().trim().min(3).max(1000);`
- L31 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const evidence = z.string().trim().min(8).max(2000);`
- L42 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmPhysicalArrival: z.literal(true),`
- L43 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmNoAdditionalUnpostedCharges: z.literal(true),`
- L70 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `localChargeEvidence: z.string().trim().max(2000).optional(),`
- L71 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `replacement: receive.omit({ expectedVersion: true, requestKey: true, postingDate: true, reason: true }).optional(),`
- L76 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"Replacement evidence must match the selected correction action"`
- L87 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmGoodsNotReceived: z.literal(true),`
- L88 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmNoRealCashReversal: z.literal(true),`
- L95 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmDeleteBothCompanies: z.literal(true),`
- L102 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmNoCashOrStockChange: z.literal(true),`
- L134 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await requireReceivingPairPermission(trade, identity);`

### `server/routes/import/poImportEnrolledPurchase.ts`

- L35 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!factoryTripCheck.identity || !supplier || !req.session.userId) throw new PropertiesPurchasingRequired();`

### `server/routes/import/propertiesCutoverAuditRoutes.ts`

- L142 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new TradingImportError(409, "Accounting evidence changed; capture a new baseline");`

### `server/routes/import/propertiesCutoverInputs.ts`

- L21 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(1).max(1000),`
- L39 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L49 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L59 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `body: mappingInput.body.extend({ postingDate: date, reason: z.string().trim().min(10).max(1000) }).strict(),`
- L70 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `z.strictObject({ sourceSupplierId: id, partnerCompanyId: id, evidence: z.string().trim().min(8).max(2000) })`
- L76 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `matchedParentEvidenceReview: z.string().trim().min(8).max(2000).optional(),`
- L84 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L91 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L105 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L110 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L137 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L146 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence: z.string().trim().min(8).max(2000),`
- L156 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reviewEvidence: z.string().trim().min(8).max(1000),`
- L159 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `.extend({ fullGroup: z.literal(true) })`
- L177 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: z.literal(CREDIT_HANDOVER_CONFIRMATION),`
- L185 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `.extend({ fullGroup: z.literal(true) })`
- L190 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `provisioningEvidence: z.string().trim().min(8).max(2000),`
- L196 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: z.literal(TEST_CUTOVER_CONFIRMATION),`

### `server/routes/import/registerSilentTransferUploadRoutes.ts`

- L113 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `errorLines.push({ rowNum, barcode, reason: "Quantity must be a positive number" });`

### `server/routes/import/registerStockTransferImportCommitRoutes.ts`

- L38 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L169 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(typeof notes === "string" ? notes.trim() : "") ||`

### `server/routes/import/stockTransferImportRoutes.ts`

- L205 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(typeof notes === "string" ? notes.trim() : "") ||`

### `server/routes/import/stockTransferImportRoutesHelpers.ts`

- L19 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/import/verifiedFactoryImportAuthorization.ts`

- L4 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function hasVerifiedFactoryImportAuthorization(userId: string, erpCompanyId: number, factoryCompanyId: number) {`

### `server/routes/intercompany-notification/registerIntercompanyRequestRoutes.ts`

- L24 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ note: z.string().nullable().optional() }).optional(),`

### `server/routes/inventory-movement/fetchStockMovementRows.ts`

- L113 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...(locationId !== null ? [eq(creditNoteItems.locationId, locationId)] : []),`
- L126 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `vchType: r.voucherType || "Credit Note",`

### `server/routes/inventory-movement/readPostedStockMovements.ts`

- L97 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `i.quantity * CASE WHEN v.voucher_type = 'Credit Note' THEN 1 ELSE -1 END,`
- L99 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `CASE WHEN v.voucher_type = 'Credit Note' THEN 1 ELSE -1 END, NULL::numeric`

### `server/routes/inventory/inventoryListRoutes.ts`

- L12 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePermission } from "../../lib/permissionMiddleware";`
- L19 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_inventory"),`

### `server/routes/ledger/initializeBalancesStep.ts`

- L132 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// NOTE: Supplier opening balances are global and cannot be attributed to a single company`

### `server/routes/location/commonInventoryPerformanceRoutes.ts`

- L24 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";`
- L367 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_inventory"),`

### `server/routes/location/locationCrudRoutes.ts`

- L6 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`
- L51 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`
- L63 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`
- L86 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`
- L116 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`

### `server/routes/location/locationReportRoutes.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess, requireSensitiveAccess } from "../../lib/permissionMiddleware";`
- L57 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`
- L69 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`

### `server/routes/location/locationWhatsappDeliveryRoutes.ts`

- L6 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess, requireSensitiveAccess } from "../../lib/permissionMiddleware";`
- L110 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`
- L158 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`

### `server/routes/location/locationWhatsappLegacyCompatibilityRoutes.ts`

- L3 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`
- L33 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`

### `server/routes/location/locationWhatsappScheduleRoutes.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess, requireSensitiveAccess } from "../../lib/permissionMiddleware";`
- L97 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`
- L132 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireExportAccess(LOCATION_WHATSAPP_PERMISSION),`

### `server/routes/location/registerLocationInventoryListRoutes.ts`

- L119 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// confirmed location.companyId === session.currentCompanyId.`

### `server/routes/offline/pcEntryRoutes.ts`

- L41 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const resolveSchema = z.object({ note: z.string().trim().min(1).max(1000) }).strict();`

### `server/routes/passkey/passkeyRegistrationRoutes.ts`

- L57 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `attestationType: "none",`
- L95 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const { credential } = verification.registrationInfo;`

### `server/routes/passkey/passkeyRoutes.ts`

- L142 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `UPDATE passkey_credentials SET counter = ${verification.authenticationInfo.newCounter}`

### `server/routes/payroll/core/mark-paid.ts`

- L7 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* invariant so retries cannot leave structurally different evidence.`

### `server/routes/payroll/core/payrollCoreSchemas.ts`

- L52 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/payroll/registerAdvanceDeleteRoutes.ts`

- L158 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const voucherNote = advanceVouchers.length > 0 ? "; voucher reversed" : "";`

### `server/routes/payroll/worker-stats-advances/advanceAdminRoutes.ts`

- L51 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body.notes !== undefined) updates.notes = req.body.notes;`

### `server/routes/payroll/worker-stats-advances/deductionsRoutes.ts`

- L42 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`

### `server/routes/pos/index.ts`

- L26 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.use("/api/pos", requireAuth, enforcePosOperationalPermissionScope, enforcePosCapabilityScope);`
- L27 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.use(/^\/api\/vouchers\/\d+\/sales$/i, requireAuth, enforcePosOperationalPermissionScope);`

### `server/routes/pos/posCustomerRoutes.ts`

- L10 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePosCustomerPermission } from "../../middleware/posCustomerPermission";`
- L37 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/pos/customers", requireAuth, requirePosCustomerPermission, async (req, res) => {`
- L57 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePosCustomerPermission,`
- L152 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/pos/customers/:id/transactions", requireAuth, requirePosCustomerPermission, async (req, res) => {`

### `server/routes/pos/posDraftRoutes.ts`

- L40 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L147 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { locationId, paymentAccountType, paymentAccountId, isCreditSale, notes, items } = req.body;`
- L159 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ userId, locationId, paymentAccountType, paymentAccountId, isCreditSale, notes },`
- L187 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { locationId, paymentAccountType, paymentAccountId, isCreditSale, notes, items } = req.body;`
- L192 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ locationId, paymentAccountType, paymentAccountId, isCreditSale, notes },`
- L231 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Pick<DraftPosSaleWrite, "locationId" | "paymentAccountType" | "paymentAccountId" | "isCreditSale" | "notes">`
- L235 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { locationId, paymentAccountType, paymentAccountId, isCreditSale, notes } = fields;`
- L241 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined) updateData.notes = notes;`
- L248 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"userId" | "locationId" | "paymentAccountType" | "paymentAccountId" | "isCreditSale" | "notes"`
- L252 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { userId, locationId, paymentAccountType, paymentAccountId, isCreditSale, notes } = fields;`

### `server/routes/pos/posSalesRoutes.ts`

- L39 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/pos/posShiftRoutes.ts`

- L34 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/pos/registerRetailCartRoutes.ts`

- L54 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `discountReason: z.string().trim().max(500).nullable().optional(),`
- L61 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).optional(),`
- L70 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().trim().max(500).nullable().optional(),`
- L84 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().trim().max(500).nullable().optional(),`
- L93 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).optional(),`
- L113 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).optional(),`
- L129 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(1).max(500),`

### `server/routes/pos/registerRetailSaleCreateRoutes.ts`

- L72 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (missingDiscountReason(requestedLines, orderDiscount)) {`
- L74 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `code: "DISCOUNT_REASON_REQUIRED",`
- L75 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `message: "A reason is required for every discount or price override",`
- L219 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function missingDiscountReason(`
- L221 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `orderDiscount: { type: string; reason: string | null }`
- L223 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const missingReason = requestedLines.some(`
- L228 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!line.discountReason?.trim()`
- L230 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return missingReason || (orderDiscount.type !== "none" && !orderDiscount.reason?.trim());`

### `server/routes/pos/registerRetailStockCountSessionRoutes.ts`

- L35 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).nullable().optional(),`

### `server/routes/pos/registerRetailTransferDispatchRoutes.ts`

- L33 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(1000).optional(),`
- L278 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(prior.notes ?? "") !== (body.notes ?? "")`

### `server/routes/pos/retailPosCancellationRoutes.ts`

- L47 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().trim().min(1).max(500).optional(),`

### `server/routes/pos/retailSellingRoutes.ts`

- L24 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { isLegacySHA256Hash, verifyPasswordBcryptOnly } from "../helpers/_helpers";`
- L46 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `discountReason: z.unknown().optional(), // sent by client/src/pages/pos/retailApi.ts (cart lines); not used`
- L52 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().trim().max(500).optional(),`
- L61 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.unknown().optional(), // sent by client/src/pages/pos/retailApi.ts; not used`
- L91 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return res.json({ required: false, reason: "manager_role_exempt" });`
- L171 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `code: "MANAGER_PASSWORD_RESET_REQUIRED",`
- L175 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const valid = await verifyPasswordBcryptOnly(body.managerPassword, manager.password);`
- L192 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: body.reason?.trim() ? body.reason.trim() : null,`

### `server/routes/pos/retailStockCountRoutes.ts`

- L39 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(1000).nullable().optional(),`
- L44 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmVariance: z.boolean().optional(),`
- L45 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).nullable().optional(),`
- L53 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `const reviewInput = sessionInput(z.strictObject({ notes: z.string().trim().max(2000).nullable().optional() }));`
- L57 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).nullable().optional(),`
- L61 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `const cancelInput = sessionInput(z.strictObject({ reason: z.string().trim().max(500).nullable().optional() }));`

### `server/routes/pos/retailStockOpsRoutes.ts`

- L74 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: typeof meta.reason === "string" ? meta.reason : null,`

### `server/routes/pos/retailStockOpsRoutesSchemas.ts`

- L23 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(1000).optional(),`
- L35 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(2000).optional(),`

### `server/routes/pos/retailTransferWorkflowRoutes.ts`

- L158 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type TransferEvidence = ReturnType<typeof metadata> & {`
- L166 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function assertDispatchEvidence(details: ReturnType<typeof metadata>): asserts details is TransferEvidence {`
- L176 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Transfer has incomplete dispatch evidence");`

### `server/routes/pos/scanSchema.ts`

- L9 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().trim().max(1000).nullable().optional(),`

### `server/routes/propertiesAccountStatementWhatsAppRoutes.ts`

- L161 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// provider must confirm that this group belongs to its accessible chats.`

### `server/routes/registerFiscalReopenAndSalesRoutes.ts`

- L29 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ reason: z.string().nullable().optional() }).optional(),`
- L35 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// back to the previous close. A reason is required and audited.`
- L48 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`
- L49 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!reason) return res.status(400).json({ message: "A reason is required to reopen a fiscal period" });`

### `server/routes/registerMixBatchRoutes.ts`

- L30 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/registerRetailFashionRoutes.ts`

- L29 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `z.strictObject({ mode: z.literal("delete"), confirmationHash: z.string().regex(/^[a-f0-9]{64}$/) }),`

### `server/routes/registerSackDraftRoutes.ts`

- L141 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(403).json({ message: "Voucher posting permission is required for invoice sack imports" });`

### `server/routes/registerScreenFeedFrameRoutes.ts`

- L101 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `logger.warn(\`[ScreenFeed] legacy frame rejected userId=${userId} tabId=${tabId} reason=invalid-data-url\`);`
- L136 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/:userId", requireAuth, viewPermission, async (req, res) => {`

### `server/routes/remote-control-session/registerRemoteControlCommandRoutes.ts`

- L27 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt,`
- L54 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt: passwordConfirmedAt(req),`

### `server/routes/remote-control-session/registerRemoteControlSessionSetupRoutes.ts`

- L38 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/control/tabs/:userId", requireAuth, viewPermission, (req, res) => {`
- L108 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/control/sessions/controller-active", requireAuth, viewPermission, (req, res) => {`
- L126 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/control/sessions/active/:userId", requireAuth, viewPermission, (req, res) => {`

### `server/routes/remote-control-session/remoteControlSessionHelpers.ts`

- L3 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../../lib/permissionMiddleware";`
- L23 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const viewPermission = requireActionAccess("remote_support_view");`
- L25 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const mousePermission = requireActionAccess("remote_support_mouse");`
- L42 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function passwordConfirmedAt(req: Request): number | null {`
- L43 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const value = (req.session as { passwordConfirmedAt?: unknown }).passwordConfirmedAt;`

### `server/routes/remote-control-session/remoteControlSessionRoutes.ts`

- L38 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/control/sessions/:sessionId/results", requireAuth, mousePermission, (req, res) => {`
- L122 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `typeof req.body?.reason === "string" && req.body.reason.trim()`
- L123 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `? req.body.reason.trim().slice(0, 160)`

### `server/routes/remote-control-session/remoteControlSessionRoutesSchemas.ts`

- L64 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L72 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.union([z.undefined(), z.strictObject({ reason: z.string().optional() })]),`

### `server/routes/remote-keyboard-control/remoteKeyboardControlRoutes.ts`

- L29 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt,`
- L77 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt: passwordConfirmedAt(req),`

### `server/routes/remote-keyboard-control/remoteKeyboardControlRoutesHelpers.ts`

- L3 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../../lib/permissionMiddleware";`
- L42 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L45 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const keyboardPermission = requireActionAccess("remote_support_keyboard");`
- L56 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function passwordConfirmedAt(req: Request): number | null {`
- L57 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const value = (req.session as { passwordConfirmedAt?: unknown }).passwordConfirmedAt;`

### `server/routes/remoteSupportAuditRoutes.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../lib/permissionMiddleware";`
- L13 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const auditPermission = requireActionAccess("remote_support_audit");`
- L25 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/control/audit", requireAuth, auditPermission, async (req, res) => {`

### `server/routes/remoteSupportRolloutRoutes.ts`

- L15 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const PASSWORD_CONFIRMATION_MAX_AGE_MS = 5 * 60 * 1000;`
- L50 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `function hasRecentPasswordConfirmation(req: Request): boolean {`
- L51 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const value = (req.session as { passwordConfirmedAt?: unknown }).passwordConfirmedAt;`
- L56 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `Date.now() - value <= PASSWORD_CONFIRMATION_MAX_AGE_MS`
- L82 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (stage !== undefined && stage !== "disabled" && !hasRecentPasswordConfirmation(req)) {`
- L84 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `code: "PASSWORD_CONFIRMATION_REQUIRED",`
- L85 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `message: "Confirm your password before enabling remote support rollout.",`

### `server/routes/rental/centralRentalPaymentDeletionRoute.ts`

- L4 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireRentalDeletePermission } from "./rentalRoutePermissions";`
- L17 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireRentalDeletePermission,`

### `server/routes/rental/deferredRentReclassificationRoutes.ts`

- L52 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/rental/legacyPrepaidRecognitionRoutes.ts`

- L58 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/rental/registerRentalUnitDetailRoutes.ts`

- L95 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(p) => p.ledgerRowId === null || (p.notes ?? "").includes("[Guarantee release]")`
- L98 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(p) => p.ledgerRowId !== null && !(p.notes ?? "").includes("[Guarantee release]")`

### `server/routes/rental/rentalPaymentsAccrualRoutes.ts`

- L14 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireRentalDeletePermission } from "./rentalRoutePermissions";`
- L248 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireRentalDeletePermission,`

### `server/routes/rental/rentalRoutePermissions.ts`

- L25 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export async function requireRentalDeletePermission(req: Request, res: Response, next: NextFunction) {`
- L43 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export async function requireRentalReconciliationPermission(req: Request, res: Response, next: NextFunction) {`

### `server/routes/rental/rentalWriteRouteSchemas.ts`

- L51 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L109 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L113 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `refundNotes: z.string().optional(),`
- L127 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L142 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L154 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L168 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L234 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** The handlers keep their own "confirm must be true" and plan-hash checks. */`
- L238 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L247 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `body: z.strictObject({ confirm: z.literal(true), planHash: z.string().regex(/^[a-f0-9]{64}$/), clientRequestId }),`

### `server/routes/rental/shared/accrualPass3.ts`

- L93 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (lockedPrepaid.length !== prepaidIds.length || lockedPrepaid.some((r) => isRentRecognitionHeld(r.notes))) {`

### `server/routes/rental/units-contracts/statement-export.ts`

- L64 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(p) => p.ledgerRowId !== null && !(p.notes ?? "").includes("[Guarantee release]")`
- L67 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(p) => p.ledgerRowId === null || (p.notes ?? "").includes("[Guarantee release]")`
- L211 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `nr.height = Math.max(18, Math.ceil(contract.statementNote.length / 60) * 15);`

### `server/routes/reports/offlineLedgerPosReportRoutes.ts`

- L5 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { hasCompanyFeaturePermissions, requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";`
- L186 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_accounting"),`
- L198 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_accounting"),`
- L237 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_accounting"),`
- L281 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/offline-reports/pos-daybook", requireAuth, requirePermission("mod_pos"), async (req, res) => {`
- L304 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_accounting"),`
- L345 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_erp"),`
- L381 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_erp"),`

### `server/routes/retailCatalogRoutes.ts`

- L69 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// Cache the bytes privately, but require authorization on each reuse.`

### `server/routes/retailFinancialRoutes.ts`

- L44 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(2).max(500),`
- L46 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reasonCode: z.string().trim().regex(RETAIL_CASH_REASON_CODE).optional(),`
- L58 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reasonCode: z.string().optional(),`
- L112 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const target = await assertRetailCashReasonPostableTx(tx, companyId, reasonCode, body.movementType);`
- L179 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.reason !== body.reason ||`
- L180 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(row.reasonCode ?? "other") !== reasonCode)`

### `server/routes/retailSackIntakeRoutes.ts`

- L31 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { confirmFactorySackPayment, reverseFactorySackPayment } from "../services/retail/factorySackSettlement";`
- L109 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const result = await confirmFactorySackPayment(companyId, Number(req.params.id), req.body);`

### `server/routes/retailSackIntakeRouteSchemas.ts`

- L12 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `confirmFactorySackPaymentSchema,`
- L22 P5 S? — Potential security or signed evidence; preserve pending ownership/contract review. `body: confirmFactorySackPaymentSchema,`

### `server/routes/screenFeedRoutes.ts`

- L102 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/live/:userId", requireAuth, viewPermission, async (req, res) => {`
- L192 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/screen-feed/capabilities", requireAuth, viewPermission, (req, res) => {`

### `server/routes/screenFeedRoutesHelpers.ts`

- L4 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../lib/permissionMiddleware";`
- L26 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const viewPermission = requireActionAccess("remote_support_view");`

### `server/routes/shared/rentalRouteFactory.ts`

- L23 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireRentalReconciliationPermission } from "../rental/rentalRoutePermissions";`
- L63 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get(\`${urlPrefix}/linked-rent-control\`, requireAuth, requireRentalReconciliationPermission, async (req: Request, res: Response) => {`
- L73 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.query.includeUnlinkEvidence === "1") {`
- L92 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requireRentalReconciliationPermission,`
- L121 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get(\`${urlPrefix}/reconciliation\`, requireAuth, requireRentalReconciliationPermission, async (req: Request, res: Response) => {`

### `server/routes/sp-migration/_helpers.ts`

- L16 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* 4. Typed confirmation "REHEARSE" required for any write`
- L17 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* 5. Source name must match typed companyNameConfirm exactly`

### `server/routes/sp-migration/registerSpMigrationStockOpeningRoutes.ts`

- L27 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `companyNameConfirm: z.string().optional(),`
- L28 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: z.string().optional(),`
- L60 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmation !== "MIGRATE") {`
- L61 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: 'Requires confirmation = "MIGRATE"' });`
- L76 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!companyNameConfirm || companyNameConfirm.trim() !== sourceComp.name) {`
- L77 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: \`Company name confirmation must match exactly: "${sourceComp.name}"\` });`

### `server/routes/sp-migration/spMigrationSalesRoutes.ts`

- L28 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/sp-migration/spMigrationStockRoutes.ts`

- L24 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `companyNameConfirm: z.string().optional(),`
- L25 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: z.string().optional(),`
- L44 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmation !== "MIGRATE") {`
- L45 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: 'Requires confirmation = "MIGRATE"' });`
- L60 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!companyNameConfirm || companyNameConfirm.trim() !== sourceComp.name) {`
- L61 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: \`Company name confirmation must match exactly: "${sourceComp.name}"\` });`

### `server/routes/sp/container/registerSpContainerUpdateRoutes.ts`

- L102 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notes: notes !== undefined ? notes || null : lockedExisting.notes,`

### `server/routes/sp/container/spContainerRoutes.ts`

- L29 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L74 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { containerId, prepaidDate, chargeType, agentName, amountPaidUsd, bankAccountId, debitAccountId, notes } =`

### `server/routes/sp/full-reconciliation/collectFullReconciliationChecks.ts`

- L3 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { close, loadMigrationEvidence, num, type Surface } from "./spFullReconciliationRoutesLoadMigrationEvidence";`
- L203 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const unavailableCount = surfaces.filter((surface) => surface.evidenceStatus === "UNAVAILABLE").length;`

### `server/routes/sp/full-reconciliation/spFullReconciliationRoutesLoadMigrationEvidence.ts`

- L15 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type EvidenceStatus = "PASS" | "WARN" | "FAIL" | "NOT_APPLICABLE" | "UNAVAILABLE";`
- L44 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type MigrationEvidence = {`

### `server/routes/sp/golden-coast-container-offload/spGoldenCoastContainerOffloadRequestSchemas.ts`

- L23 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/sp/golden-coast-equity-sales-cash-settlement/spGoldenCoastEquitySalesCashSettlementRoutesCreditBalance.ts`

- L66 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";`

### `server/routes/sp/golden-coast-existing-position-carry-forward/spGoldenCoastExistingPositionCarryForwardRoutesHelpers.ts`

- L134 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `${String(req.body?.reason ?? "").trim() || null},`
- L135 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `${String(req.body?.confirmation ?? "").trim() || null},`

### `server/routes/sp/golden-coast-hassan-savings-withdrawal/spGoldenCoastHassanSavingsWithdrawalRoutes.ts`

- L48 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: typeof req.body?.reason === "string" ? req.body.reason.trim() : "Golden Coast Phase 9 withdrawal",`

### `server/routes/sp/golden-coast-monthly-close/salesItemsPeriodActivity.ts`

- L41 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: String(req.body?.reason ?? req.body?.reference ?? "Golden Coast monthly close").trim(),`

### `server/routes/sp/golden-coast-monthly-close/spGoldenCoastMonthlyCloseRoutes.ts`

- L100 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body?.reason ?? "").trim();`
- L101 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!PERIOD_RE.test(periodMonth) || !TARGET_RE.test(rawTarget) || reason.length < 5 || reason.length > 500) {`
- L103 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `message: "Valid month, final profit with at most 2 decimals, and a 5–500 character reason are required",`
- L110 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `res.status(403).json({ message: "Authenticated developer identity required" });`

### `server/routes/sp/golden-coast-pos-sale-registration/spGoldenCoastPosSaleRegistration.ts`

- L25 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/sp/migration-rehearsal/spMigrationFinalCutoverPolicy.ts`

- L26 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (suppliedConfirmation !== expectedConfirmation) {`
- L30 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return \`Company name confirmation must match exactly: "${expectedCompanyName}"\`;`

### `server/routes/sp/migration-rehearsal/spMigrationRehearsalCommon.ts`

- L68 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation !== "MIGRATE") {`
- L69 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `res.status(400).json({ message: 'Requires confirmation = "MIGRATE"' });`
- L72 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!req.body?.companyNameConfirm || req.body.companyNameConfirm.trim() !== sourceCompany.name) {`
- L73 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `res.status(400).json({ message: \`Company name confirmation must match exactly: "${sourceCompany.name}"\` });`

### `server/routes/sp/request-schemas/spContainerRequestSchemas.ts`

- L32 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/sp/request-schemas/spMigrationRequestSchemas.ts`

- L20 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const companyNameConfirm = z.string().optional();`
- L57 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/sp/request-schemas/spRequestSchemas.ts`

- L17 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation: z.string().optional(),`
- L18 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`

### `server/routes/sp/shared/spMigrationCutoverState.ts`

- L62 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// log out, or confirm their password. Migration control endpoints are the`

### `server/routes/sp/spAccessControl.ts`

- L113 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function sensitiveRequirement(req: Request): { confirmation: string; requireReason: boolean } | null {`
- L116 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (handlerConfirmation) return { confirmation: handlerConfirmation, requireReason: true };`
- L117 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (path === "/production/evidence" && req.method === "POST")`
- L118 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "RECORD SP PRODUCTION EVIDENCE", requireReason: true };`
- L120 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "CLOSE SP ROLLBACK WINDOW", requireReason: true };`
- L122 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "REVERSE SP SALE", requireReason: true };`
- L124 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "CANCEL SP CONTAINER", requireReason: true };`
- L126 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "REVERSE SP OFFLOAD", requireReason: true };`
- L128 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "POST SP OPENING STOCK", requireReason: true };`
- L130 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "ADJUST SP PROFIT", requireReason: true };`
- L132 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "FINALIZE SP PROFIT SPLIT", requireReason: true };`
- L134 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { confirmation: "RUN SP MIGRATION", requireReason: true };`
- L135 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (path.includes("setup") && req.method !== "GET") return { confirmation: "CHANGE SP SETUP", requireReason: true };`
- L186 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body?.reason ?? "").trim();`
- L187 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const confirmation = String(req.body?.confirmation ?? "").trim();`
- L195 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmation !== sensitive.confirmation) {`
- L197 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code: "SP_EXACT_CONFIRMATION_REQUIRED",`
- L198 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: releaseDebtEnglish(\`Type exactly: ${sensitive.confirmation}\`),`
- L202 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (sensitive.requireReason && reason.length < 5) {`
- L204 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `code: "SP_REASON_REQUIRED",`
- L205 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `message: releaseDebtEnglish("A meaningful reason of at least 5 characters is required."),`

### `server/routes/sp/spMigrationRehearsalRoutes.ts`

- L20 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirmation && req.body.confirmation !== "ROLLBACK") {`
- L21 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: "Invalid rollback confirmation" });`

### `server/routes/sp/spOpeningStockRoutes.ts`

- L32 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/sp/spPermissionRoutes.ts`

- L20 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `app.get("/api/sp/permissions", requireAuth, requireRole("Admin"), async (req: Request, res: Response) => {`
- L52 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirmation !== "CHANGE SP PERMISSION") {`
- L54 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code: "SP_EXACT_CONFIRMATION_REQUIRED",`
- L58 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body?.reason ?? "").trim();`
- L59 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (reason.length < 5)`
- L62 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `.json({ code: "SP_REASON_REQUIRED", message: releaseDebtEnglish("A meaningful reason is required.") });`

### `server/routes/sp/spProductionClosureRoutes.ts`

- L16 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `evidenceType: z.string().optional(),`
- L44 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const ALL_EVIDENCE_TYPES = new Set<string>([...REQUIRED_STABILIZATION_CHECKS, ...CUTOVER_EVIDENCE_TYPES]);`
- L100 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `SELECT evidence_type, status, detail, recorded_by, recorded_at, updated_at`
- L103 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ORDER BY evidence_type`
- L106 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const evidenceMap = new Map(evidence.map((row: Record<string, unknown>) => [row.evidence_type, row]));`
- L113 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...((evidenceMap.get(type) ?? {}) as {`
- L204 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const evidenceType = String(req.body?.evidenceType ?? "").trim();`
- L206 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!ALL_EVIDENCE_TYPES.has(evidenceType)) {`
- L207 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return res.status(400).json({ message: releaseDebtEnglish("Unknown production evidence type.") });`
- L215 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `company_id, cutover_id, evidence_type, status, detail, recorded_by`
- L217 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `${companyId}, ${Number(cutover.id)}, ${evidenceType}, ${status},`
- L220 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `ON CONFLICT (company_id, cutover_id, evidence_type)`
- L252 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = String(req.body.reason).trim();`

### `server/routes/sp/spSalesRoutes.ts`

- L43 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L70 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { companyId, saleDate, customerName, saleLines, notes, resolvedAccountId, resolvedAccountType } =`

### `server/routes/sp/spSupplierVoucherLinkRepairRoutes.ts`

- L34 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `body: z.strictObject({ ...spWriteFields, confirm: z.boolean().optional(), planHash: z.string().optional() }),`
- L58 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/sp/validateSpSaleRequest.ts`

- L9 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { saleDate, customerName, saleLines, bankAccountId, paymentAccountType, paymentAccountId, notes } = req.body;`

### `server/routes/stats/erpInventoryCostBasis.ts`

- L9 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Do not present it as explained when quantities cannot be reconstructed.`
- L37 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `SUM(CASE WHEN p.voucher_type='Credit Note' THEN i.quantity ELSE -i.quantity END) AS qty,`
- L38 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `SUM(CASE WHEN p.voucher_type='Credit Note' THEN ABS(COALESCE(i.value_moved,i.quantity*i.inventory_cost))`
- L41 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WHERE p.voucher_type IN ('Credit Note','Debit Note') GROUP BY i.stock_item_id`

### `server/routes/stats/registerItemSalePriceRoutes.ts`

- L10 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess } from "../../lib/permissionMiddleware";`

### `server/routes/stats/registerStockInSalesSummaryRoutes.ts`

- L7 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess } from "../../lib/permissionMiddleware";`

### `server/routes/stats/salesReportBandwidthRoutes.ts`

- L7 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";`
- L230 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_analytics"),`
- L328 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_analytics"),`

### `server/routes/stats/statsDataRoutes.ts`

- L45 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WHEN v.voucher_type = 'Credit Note'`
- L47 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WHEN v.voucher_type = 'Debit Note'`

### `server/routes/stats/statsNetProfitRoutes.ts`

- L23 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";`
- L99 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_analytics"),`

### `server/routes/stats/statsReportsRoutes.ts`

- L17 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";`
- L171 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_inventory"),`

### `server/routes/stats/supplierProfitReconciliationRoutes.ts`

- L15 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";`
- L32 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_analytics"),`
- L281 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_analytics"),`

