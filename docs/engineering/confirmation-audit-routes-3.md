# Full source sweep — routes

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 2181 source files, 444 marker-bearing files, 1153 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `server/routes/stock-summary-location/accumulateLocationMonthlyMovements.ts`

- L152 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: vouchers.voucherType,`
- L170 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.noteType === "Credit Note") addIn(month, qty, val);`

### `server/routes/stock-summary-location/collectLocationMonthOffloadRows.ts`

- L47 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const isCredit = item.noteType === "Credit Note";`
- L51 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `particulars: item.voucherNumber || item.noteType || "Credit/Debit Note",`
- L52 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `vchType: isCredit ? "Credit Note" : "Debit Note",`

### `server/routes/stock-summary-location/collectLocationMonthVoucherRows.ts`

- L215 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: vouchers.voucherType,`

### `server/routes/stock-summary-location/collectLocationSaleNoteOffloadRows.ts`

- L79 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: vouchers.voucherType,`
- L101 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const isCredit = n.noteType === "Credit Note";`
- L104 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `particulars: n.voucherNumber || n.noteType || "Credit/Debit Note",`
- L105 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `vchType: isCredit ? "Credit Note" : "Debit Note",`

### `server/routes/stock-summary-location/computeLocationMonthOpeningBalance.ts`

- L61 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// ============ GET CURRENT INVENTORY (to check for unexplained stock from imports) ============`

### `server/routes/stock-summary-location/monthly-detail.ts`

- L193 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: vouchers.voucherType,`
- L217 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (r.noteType === "Credit Note") inTx.push({ ...entry, type: "Credit Note" });`
- L218 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `else outTx.push({ ...entry, type: "Debit Note" });`

### `server/routes/stock-summary-location/monthly-vouchers.ts`

- L12 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";`
- L25 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_inventory"),`

### `server/routes/stock-summary/registerStockItemMonthlySummaryRoutes.ts`

- L105 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: vouchers.voucherType,`
- L202 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.noteType === "Credit Note") addIn(month, qty, val);`

### `server/routes/stock-transfer-export-whatsapp/registerStockTransferOrderWaDeliveryRoutes.ts`

- L22 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().optional(),`
- L25 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmedDelivered: z.boolean().optional(),`
- L26 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmedNotDelivered: z.boolean().optional(),`
- L27 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `acknowledgeDuplicateRisk: z.boolean().optional(),`
- L149 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"AND ev.event_type='ignored' AND ev.details->>'reason'='request_send_uncertain' " +`

### `server/routes/stock-transfer-export-whatsapp/registerStockTransferOrderWaDestinationRoutes.ts`

- L32 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `acknowledge: z.boolean().optional(),`
- L131 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `req.body?.acknowledge !== true ||`
- L159 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.json({ message: "Some selected historical transfers cannot be confirmed as order-view documents." });`

### `server/routes/stock-transfer-export-whatsapp/stockTransferExportWhatsAppRoutes.ts`

- L78 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const editPermission = requireRole("Admin", "Developer", "Owner");`
- L79 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const sendPermission = requireRole("Admin", "Developer", "Owner", "Manager");`

### `server/routes/stock/groups-items/lookups.ts`

- L15 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requirePermission } from "../../../lib/permissionMiddleware";`
- L46 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requirePermission("mod_inventory"),`

### `server/routes/stock/merge/group-archives.ts`

- L31 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/stock/merge/registerStockItemMergeCommitRoutes.ts`

- L30 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.string().optional(),`
- L31 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L55 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (confirm !== "MERGE") return res.status(400).json({ message: 'Type "MERGE" to confirm' });`

### `server/routes/stock/merge/registerStockUnmergeRoutes.ts`

- L26 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// NOTE: Location prices deleted during merge and transferred aliases cannot be recovered.`

### `server/routes/stock/retailLedgerRoutes.ts`

- L44 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reasonCode: z.string().trim().regex(RETAIL_CASH_REASON_CODE),`
- L56 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `.extend({ reasons: z.array(reasonsSchema.shape.reasons.element.strict()).min(1).max(50) })`
- L66 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirm: z.boolean().optional(),`
- L159 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });`

### `server/routes/stockTransferOrderWaApprovalWebhookRoutes.ts`

- L48 P3 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `// Acknowledge provider redeliveries with HTTP 200, not an error that`

### `server/routes/supplier-profit-check/proforma.ts`

- L228 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `[companyId, supplierId, proformaRef, String(notes ?? "").trim() || null]`

### `server/routes/supplier-profit-check/proformaHelpers.ts`

- L24 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/supplier-proforma/registerSupplierProformaEditRoutes.ts`

- L34 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`
- L98 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (notes !== undefined) updates.notes = notes;`

### `server/routes/supplier-proforma/registerSupplierProformaExportRoutes.ts`

- L152 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `nc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.notesBg } };`

### `server/routes/supplier-proforma/registerSupplierProformaListCreateRoutes.ts`

- L25 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().nullable().optional(),`

### `server/routes/suppliers/supplierErrors.ts`

- L36 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `"Cannot redirect or disable verified Properties partner identity",`

### `server/routes/suppliers/supplierPcCapture.ts`

- L20 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9SupplierUpdateEvidence,`

### `server/routes/ticket/registerTicketListRoutes.ts`

- L10 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess } from "../../lib/permissionMiddleware";`
- L23 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code === "TICKET_INVALID_COMMENT" ||`
- L25 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `code === "TICKET_REOPEN_REASON_REQUIRED"`

### `server/routes/ticket/ticketReportingRoutes.ts`

- L3 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePageAccess, requireActionAccess, requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/ticket/ticketRoutes.ts`

- L7 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../../lib/permissionMiddleware";`
- L33 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// postTicketComment keeps its own TICKET_INVALID_COMMENT check (type, trim, length).`
- L42 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ resolutionNote: z.string().optional(), reason: z.string().optional() }),`
- L235 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const middleware = permission ? [requireActionAccess(permission)] : [];`

### `server/routes/unified/accountingOpenItemRoutes.ts`

- L41 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L54 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L152 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const body = z.object({ reason: z.string().trim().min(1) }).parse(req.body);`

### `server/routes/unified/cashBankReconciliationRoutes.ts`

- L43 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().max(1000).optional().nullable(),`
- L63 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ category: z.string().nullable(), note: z.string().nullable().optional() }),`
- L70 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().nullable().optional(),`
- L215 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().max(1500).nullable().optional(),`
- L254 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const body = z.object({ reason: z.string().trim().min(1).max(1000) }).parse(req.body);`

### `server/routes/unified/fiscalReviewRoutes.ts`

- L38 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: z.string().trim().min(10).max(2000),`
- L43 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().max(2000).optional(),`
- L60 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `body: z.strictObject({ ...scopeFields, notes: z.string().optional() }),`
- L92 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const body = z.object({ enforce: z.boolean(), reason: z.string().trim().min(10).max(1000) }).parse(req.body);`
- L204 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const b = z.object({ reason: z.string().trim().min(10).max(1000) }).parse(req.body);`
- L252 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `throw new FiscalReviewError("FISCAL_ATTESTATION_MISSING", "Fiscal close was not verified");`

### `server/routes/unified/historicalAccountingRoutes.ts`

- L38 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: status === 500 ? "Cannot generate the historical accounting workpaper" : reason,`

### `server/routes/unified/monetaryFxRoutes.ts`

- L132 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(10).max(1000),`
- L275 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const input = z.object({ reason: z.string().trim().min(3).max(1000) }).parse(req.body);`

### `server/routes/unified/unifiedAccountingRolloutRoutes.ts`

- L19 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidenceReference: z.string().trim().min(12).max(500),`
- L20 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: z.string().trim().min(10).max(2000),`
- L28 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(10).max(1000),`
- L159 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const body = z.object({ reason: z.string().trim().min(10).max(1000) }).parse(req.body);`

### `server/routes/unified/unifiedRentalAccountingRoutes.ts`

- L36 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().nullable().optional(),`
- L115 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().max(1000).nullable().optional(),`
- L138 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const body = z.object({ reason: z.string().trim().min(1).max(1000) }).parse(req.body);`

### `server/routes/voucher/retailTransferDaybookRoutes.ts`

- L17 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: z.string().trim().max(2000),`

### `server/routes/voucherRoutes.ts`

- L118 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `// Verify offline actor and request identity in the SAME request that posts.`

### `server/routes/vouchers/adminPostUpdateStockTransferRevisionRoute.ts`

- L20 P6 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().optional().nullable(),`
- L65 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const note = parsed.note?.trim() || null;`

### `server/routes/vouchers/buildLegacyPaymentReceiptEditTarget.ts`

- L132 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `String(body.notes ?? "").trim() !== String(lockedVoucher.description ?? "").trim() ||`

### `server/routes/vouchers/centralPaymentReceiptCreateRoute.ts`

- L174 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${body.voucherType} voucher creation\`,`

### `server/routes/vouchers/centralPaymentReceiptLifecycleRoute.ts`

- L236 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${body.voucherType} voucher update\`,`

### `server/routes/vouchers/fxAgentPaymentSourceGuard.ts`

- L192 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const reason = problem || "Invalid amount";`

### `server/routes/vouchers/immutableStockTransferRevisionRoutes.ts`

- L5 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../../lib/permissionMiddleware";`
- L101 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `note: { new: parsed.note?.trim() || null },`
- L244 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: { new: written.transition === "no-op" ? null : parsed.reason || null },`

### `server/routes/vouchers/immutableStockTransferRevisionRoutesParts.ts`

- L16 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().optional().nullable(),`
- L21 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `export const rejectionSchema = z.object({ reason: z.string().trim().max(1000).optional().nullable() });`

### `server/routes/vouchers/normalIntercompanyVoucherRoutes.ts`

- L49 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmationEvidence: z.string().trim().min(8).max(2000),`
- L50 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(3).max(1000),`
- L51 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedBoth: z.literal(true),`

### `server/routes/vouchers/normalIntercompanyVoucherRoutesHelpers.ts`

- L32 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `async function verifyLocalSupplierVoucher(req: Request, identity: EditIdentity) {`
- L87 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (localSupplierVoucher) await verifyLocalSupplierVoucher(req, identity);`
- L131 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await verifyLocalSupplierVoucher(req, identity);`

### `server/routes/vouchers/registerVoucherPaymentCreateRoutes.ts`

- L103 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${voucherType} creation\`,`

### `server/routes/vouchers/reversalPcCapture.ts`

- L65 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: reversal.mode === "reverse" ? text(reversal.reason) : null,`

### `server/routes/vouchers/sales-update/optionalStockToggle.ts`

- L37 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type NoteType,`
- L167 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (voucher.voucherType === "Credit Note" || voucher.voucherType === "Debit Note") {`
- L168 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const noteType: NoteType = voucher.voucherType;`
- L174 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `delta = await reverseNoteLineInventoryTx(tx, { companyId, noteType, voucherId: voucher.id, line: item });`
- L178 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`
- L200 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sourceType: "voucher-optional-toggle-credit-note",`

### `server/routes/vouchers/stockTransferLifecycleRoutes.ts`

- L5 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireActionAccess } from "../../lib/permissionMiddleware";`
- L39 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().default(""),`

### `server/routes/vouchers/transfer/validateVoucherWithEntriesUpdate.ts`

- L62 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new RequestRefusal(403, { message: blockedVoucherReason });`

### `server/routes/vouchers/voucherJournalRoutes.ts`

- L122 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error(blockedVoucherReason);`

### `server/routes/vouchers/voucherPreviewInput.ts`

- L9 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `propertiesReceiptOnly: z.literal(true).optional(),`

### `server/routes/vouchers/voucherReverseRoute.ts`

- L33 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `.strictObject({ reason: z.string().nullable().optional(), reversalDate: z.string().nullable().optional() })`
- L62 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: typeof body.reason === "string" ? body.reason : "",`

### `server/routes/whatsapp/registerWhatsAppRecipientRoutes.ts`

- L7 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/whatsapp/registerWhatsAppReportTriggerRoutes.ts`

- L6 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/whatsapp/registerWhatsAppSettingsRoutes.ts`

- L8 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/whatsapp/whatsappRouteGuards.ts`

- L2 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/whatsapp/whatsappRoutes.ts`

- L20 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireExportAccess } from "../../lib/permissionMiddleware";`

### `server/routes/writeInvalidationSignal.ts`

- L20 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* (\`noteRealtimeCompanyWrite\`) and each of them gets the same invalidation.`

