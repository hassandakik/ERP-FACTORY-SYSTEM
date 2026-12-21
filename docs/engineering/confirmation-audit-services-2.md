# Full source sweep — services

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 1864 source files, 495 marker-bearing files, 1437 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `server/services/intercompany/legacyProfitNetting.ts`

- L10 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* This operation must be user-confirmed. Never run silently at startup.`
- L41 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("Owner or Developer confirmation is required", "IC_NETTING_FORBIDDEN", 403);`
- L68 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eq(intercompanyAuditEvents.eventType, "container-import-confirmed"),`
- L77 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("Cannot prove the original internal Sales and COGS vouchers", "IC_NETTING_EVIDENCE");`

### `server/services/intercompany/linked-offload-read-model/linkedOffloadReadModel.ts`

- L133 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `process.env.LINKED_RECEIPT_CORRECTION_ENABLED !== "0" && receipt.hasExactCorrectionEvidence,`

### `server/services/intercompany/linked-trade-physical-delete/linkedTradePhysicalDelete.ts`

- L142 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eq(intercompanyAuditEvents.eventType, "container-import-confirmed")`
- L170 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("Historical accounting normalization voucher evidence is invalid", "IC_DELETE_NETTING_EVIDENCE");`
- L183 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("Cannot verify every original voucher. Nothing was deleted.", "IC_DELETE_VOUCHER_EVIDENCE");`

### `server/services/intercompany/linked-trade-physical-delete/linkedTradePhysicalDeleteHelpers.ts`

- L69 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `inArray(intercompanyAuditEvents.eventType, ["container-import-confirmed", CONSOLIDATED_IMPORT_EVENT])`
- L78 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.eventType === "container-import-confirmed" &&`

### `server/services/intercompany/linkedReceiptReversal.ts`

- L50 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 3 ||`
- L51 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.length > 1000 ||`
- L52 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(input.localChargeEvidence?.length ?? 0) > 2000 ||`
- L56 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `rejectEdit("A current receipt, correction date and reason are required", "IC_RECEIPT_CORRECTION_INPUT", 422);`
- L127 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Canonical receipt compensation differs from verified stock evidence");`

### `server/services/intercompany/linkedReceiptStockEvidence.ts`

- L44 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Missing linked receipt stock evidence");`

### `server/services/intercompany/list-existing-po-review/existingPoReview.ts`

- L1 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ExistingPoEvidence = {`
- L62 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (e.offloadDate || e.hasOffloadEvidence || e.containerStatus !== "OTW") return "received-review";`
- L74 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence.offloadDate || evidence.hasOffloadEvidence || evidence.containerStatus === "OFFLOADED") {`
- L77 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence.containerStatus !== "OTW" || evidence.containerDeleted) return "held";`

### `server/services/intercompany/loadCancellableTrade.ts`

- L25 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L26 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `cancellationEvidence: input.cancellationEvidence.trim(),`
- L47 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.reason?.trim() ||`
- L48 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 3 ||`
- L49 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.length > 1000 ||`
- L50 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.cancellationEvidence?.trim() ||`
- L51 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.cancellationEvidence.trim().length < 8 ||`
- L52 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.cancellationEvidence.length > 2000`
- L55 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"An Owner/Developer must verify the unreceived goods, both cash records, original invoice treatment and cancellation evidence",`

### `server/services/intercompany/loadLinkedPeriodicSuspensionPlanTx.ts`

- L6 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Header = Pick<PlanInput, "tradeId" | "locationId" | "basis" | "postingDate" | "evidenceVersion" | "evidence">;`
- L12 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("The receipt query did not return stock evidence");`
- L58 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (headers.length !== 1 || !Array.isArray(header?.evidence)) throw new Error("No verified periodic linked receipt");`
- L95 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const evidence = header.evidence.find((part) => part.stockItemId === row.stockItemId);`
- L96 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (header.evidenceVersion === "linked-receipt-stock-v2") {`

### `server/services/intercompany/loadLinkedReceiptCorrectionJournalsTx.ts`

- L30 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Linked journal evidence query did not return rows");`
- L47 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Malformed linked charge evidence");`
- L172 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (found.length !== 1) throw new Error("Linked receipt has no verified original accounting evidence");`

### `server/services/intercompany/loadLinkedReceiptCorrectionStockTx.ts`

- L11 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type EvidenceInput = Parameters<typeof verifyLinkedReceiptCorrectionStock>[0];`
- L12 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type EvidenceRow = EvidenceInput["rows"][number] & {`
- L22 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Linked receipt evidence query did not return rows");`
- L72 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (owner?.evidenceVersion === "linked-receipt-stock-v2") {`
- L76 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!owner || owner.evidenceVersion !== "linked-receipt-stock-v1") {`
- L77 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Linked receipt has no verified original stock evidence");`

### `server/services/intercompany/loadLinkedReceiptSuspensionTx.ts`

- L5 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Image = ReturnType<typeof linkedReceiptStockEvidence>;`
- L16 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Linked suspension evidence query did not return rows");`

### `server/services/intercompany/loadReceivableLinkedTrade.ts`

- L4 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireReceivingPairPermission } from "./receivingAccess";`
- L34 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `arrivalEvidence: input.arrivalEvidence.trim(),`
- L35 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L50 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("Invalid stock variance confirmation", "IC_RECEIPT_INPUT", 422);`
- L63 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.arrivalEvidence?.trim() ||`
- L64 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.arrivalEvidence.trim().length < 8 ||`
- L65 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.arrivalEvidence.length > 2000 ||`
- L66 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.reason?.trim() ||`
- L67 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 3 ||`
- L68 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.length > 1000`
- L71 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `"A confirmed ERP destination/location, final landed cost and physical-arrival evidence are required",`
- L85 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `await requireReceivingPairPermission(trade, actor);`

### `server/services/intercompany/lockAndReleaseCancelledTrade.ts`

- L13 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { loadTradeTx, rejectEdit, requireUnreceived, type EditIdentity } from "./tradeSync";`
- L98 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Confirmed external shared charges must first be explicitly redistributed by a Shared Charge Editor",`
- L118 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (invoices.length !== shared.length || invoices.some((inv) => inv.state !== "confirmed" || inv.version < 2)) {`

### `server/services/intercompany/pairedPaymentAuthorization.ts`

- L48 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function requirePairedCashAuthorization(pair: PaymentPairIdentity, actor: EditIdentity): Promise<void> {`
- L52 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Actual intercompany money transfers require verified finance permissions in both Properties and destination ERP",`

### `server/services/intercompany/payment-core/applyHistoricalOtwRehearsalTx.ts`

- L31 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Resale account evidence unavailable");`
- L112 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `plan.data.groupHeldReasons.length ||`

### `server/services/intercompany/payment-core/applyHistoricalOtwStockMetadata.ts`

- L183 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new Error("Properties stock identity changed or requires exact metadata mapping");`

### `server/services/intercompany/payment-core/applySupplierTransferRehearsalSteps.ts`

- L44 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (rows.length !== wanted.length || rows.some((row) => row.heldReasons.length || row.mapping.action === "hold"))`
- L134 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence: ReturnType<typeof buildSupplierHistoryEvidence>`

### `server/services/intercompany/payment-core/collectAuditPartitions.ts`

- L33 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (all.length === maxRows) throw new Error(\`Evidence limit exceeded for ${name}; no partial manifest may be approved\`);`

### `server/services/intercompany/payment-core/collectCutoverCompanyControls.ts`

- L61 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (stockItemIds.length > 15000) throw new Error("Stock movement evidence must be partitioned");`

### `server/services/intercompany/payment-core/cutoverAuditCore.ts`

- L10 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (rows.length > MAX_EVIDENCE_ROWS) throw new Error(\`Evidence limit exceeded for ${name}; no partial manifest may be approved\`);`
- L75 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!m.evidence.trim() || m.evidence.length > 1000) throw new Error("Mapping requires explicit documentary evidence");`
- L82 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (norm(s.taxId) && norm(t.taxId) && norm(s.taxId) !== norm(t.taxId)) throw new Error("Conflicting supplier tax IDs require separate identity review");`
- L84 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return { ...m, evidence: m.evidence.trim() };`

### `server/services/intercompany/payment-core/historicalLifecyclePolicy.ts`

- L46 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Historical conversion accounting policy evidence missing");`
- L51 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence[key] !== value) throw new Error(\`Historical conversion accounting policy changed: ${key}\`);`

### `server/services/intercompany/payment-core/historicalOtwContainerGuards.ts`

- L66 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Container acquired new receipt, sale, attachment or trade evidence");`

### `server/services/intercompany/payment-core/historicalOtwContainerReview.ts`

- L18 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type HistoricalOtwConfirmation = {`
- L188 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!supplier || supplier.heldReasons.length || supplier.mapping.action === "hold")`
- L190 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (po.supplierId === scope.policy?.destinationSupplierId) reasons.push("already-intercompany-supplier");`

### `server/services/intercompany/payment-core/historicalOtwCostReview.ts`

- L10 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type HistoricalOtwConfirmation,`
- L16 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ParentProof = NonNullable<HistoricalOtwConfirmation["parentProof"]>;`
- L27 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(confirmation.parentProof.localCorrectionVoucherIds?.length ?? 0) > 1 &&`
- L29 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sortedIds(proposal.localCorrectionVoucherIds) !== sortedIds(confirmation.parentProof.localCorrectionVoucherIds))`
- L84 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Separate container charges do not match confirmed PO cost");`
- L90 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmation.evidence.trim().length < 8 ||`
- L91 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmation.evidence.length > 2000 ||`
- L94 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("Explicit landed cost and documentary evidence are required");`
- L130 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type BasisInput = { scope: PoScope; cost: Cost; confirmation: HistoricalOtwConfirmation; reasons: string[] };`
- L147 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (periodicEvidence.mode === "legacy-subsidiary-periodic" && periodicEvidence.needsExplicitParentProof)`
- L148 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reasons.push("original-parent-journal-and-account-confirmation-required");`

### `server/services/intercompany/payment-core/historicalOtwGroupConflicts.ts`

- L24 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return row.periodicEvidence?.mode === "legacy-subsidiary-periodic" ? row.periodicEvidence : null;`

### `server/services/intercompany/payment-core/historicalOtwPoCostEvidence.ts`

- L3 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { verifyLegacySubsidiaryPurchase, type HistoricalParentProof } from "./historicalPeriodicPurchaseEvidence";`

### `server/services/intercompany/payment-core/historicalOtwProvenance.ts`

- L91 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Historical conversion evidence missing");`
- L108 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Historical conversion evidence failed integrity checks");`

### `server/services/intercompany/payment-core/historicalOtwRow.ts`

- L40 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `confirmation: confirmation ? { ...confirmation, evidence: confirmation.evidence.trim() } : null,`
- L52 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!po) reasons.push("multi-or-missing-po-group-needs-separate-mapping");`

### `server/services/intercompany/payment-core/historicalOtwRowChecks.ts`

- L57 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.capitalization && row.periodicEvidence) throw new Error("Conflicting original accounting basis");`

### `server/services/intercompany/payment-core/historicalOtwRowWrites.ts`

- L76 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Container tracking or original operational evidence changed");`

### `server/services/intercompany/payment-core/historicalOtwStockMapping.ts`

- L91 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const evidence = override.evidence.trim();`
- L92 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (evidence.length < 8 || evidence.length > 2000)`
- L93 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Explicit article mapping requires documentary evidence");`
- L212 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `([...byCompany.values()].some((ids) => ids.size !== 1) && group.some((a) => !a.reviewedMappingEvidence))`

### `server/services/intercompany/payment-core/historicalPeriodicPurchaseEvidence.ts`

- L38 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("Historical GIT evidence must not be treated as periodic");`
- L195 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Phase 2 original account evidence changed");`
- L200 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `approved.evidence.trim().length < 8 ||`
- L201 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `approved.evidence.length > 2000)`
- L203 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Reviewed historical parent evidence differs from the original journals");`

### `server/services/intercompany/payment-core/historicalPurchaseEvidenceMath.ts`

- L1 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { Evidence, Line, Money } from "./historicalPurchaseEvidenceTypes";`

### `server/services/intercompany/payment-core/historicalPurchaseEvidenceTypes.ts`

- L34 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Evidence = {`
- L58 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type SubsidiaryEvidence = Omit<Evidence, "pos" | "ledgerMasters" | "parentMarkers"> & {`

### `server/services/intercompany/payment-core/historicalPurchaseSubsidiaryCorrections.ts`

- L3 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { Evidence, HistoricalParentProof, Line, Po, SubsidiaryEvidence } from "./historicalPurchaseEvidenceTypes";`
- L8 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Voucher = Evidence["voucherRows"][number];`
- L10 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function invalidCorrectionId(d: SubsidiaryEvidence, po: SubsidiaryPo, id: number) {`
- L30 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `proof.evidence.trim().length < 8 ||`
- L31 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `proof.evidence.length > 2000`
- L64 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CorrectionProofContext = { d: SubsidiaryEvidence; po: SubsidiaryPo; ids: number[]; local: Voucher; asOf: string };`
- L168 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `proof.evidence.trim().length < 8 ||`
- L169 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `proof.evidence.length > 2000`

### `server/services/intercompany/payment-core/historicalSubsidiaryPurchaseParentEvidence.ts`

- L12 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Voucher = Evidence["voucherRows"][number];`
- L13 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ParentMarker = SubsidiaryEvidence["parentMarkers"][number];`
- L83 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new Error("Unique original parent journal number or durable posting identity required");`
- L228 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Both old books need explicit periodic accounting evidence");`
- L240 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Subsidiary GIT evidence requires separate review");`

### `server/services/intercompany/payment-core/paymentAllocationCore.ts`

- L72 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (due.lt(0)) throw new Error("Existing PO allocation exceeds its confirmed cost");`

### `server/services/intercompany/payment-core/paymentMoney.ts`

- L58 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Manual allocation exceeds an individual PO's confirmed unpaid amount");`
- L61 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Manual allocation exceeds confirmed payment; overage must remain credit");`

### `server/services/intercompany/payment-core/phase2ParentCandidateReview.ts`

- L40 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type JournalIdentity = { recorded: boolean; containerEvidence: boolean; manualNumber: boolean; legs: Entry[] };`
- L267 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reasons.push(candidates.length ? "ambiguous-parent-journal" : "missing-exact-parent-journal");`

### `server/services/intercompany/payment-core/phase2ReviewEvidence.ts`

- L42 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const proof = row.heldReasons.length === 0 ? row.candidates[0] : null;`
- L102 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (partnerCompanyIds.length || partnerJournalCompanyIds.length) reasons.push("supplier-partner-history-review");`
- L103 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!b) reasons.push("missing-signed-balance");`
- L127 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const proposedAction = reasons.length ? ("hold" as const) : ("create" as const);`
- L188 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (childCreditAccountId === null) reasons.push("missing-child-credit-setting");`
- L189 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (touching.length !== oldLinks.length) reasons.push("different-counterparty-link");`
- L190 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (ids.length !== 1) reasons.push("ambiguous-or-missing-parent-receivable");`

### `server/services/intercompany/payment-core/phase2ReviewMath.ts`

- L11 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!/^-?\d+(?:\.\d{1,2}0*)?$/.test(value)) throw new Error("Non-cent accounting evidence");`

### `server/services/intercompany/payment-core/prepareHistoricalOtwPlan.ts`

- L8 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type HistoricalParentProof } from "./historicalPeriodicPurchaseEvidence";`
- L34 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const matchedParentReview = request.matchedParentEvidenceReview?.trim();`
- L36 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `request.matchedParentEvidenceReview !== undefined &&`
- L39 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Document the explicit review of original parent evidence");`
- L65 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmations.size !== request.confirmations.length ||`
- L68 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("Cost evidence must identify a selected container once");`
- L145 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const ready = rows.filter((r) => !r.heldReasons.length && r.cost && (r.capitalization || r.periodicEvidence));`
- L218 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `groupHeldReasons.length || !supplierIdsToTransfer.length`
- L249 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: request.reason.trim(),`

### `server/services/intercompany/payment-core/propertiesCutoverConsolidation.ts`

- L49 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `p.reason !== null ||`

### `server/services/intercompany/payment-core/propertiesCutoverPinnedReports.ts`

- L34 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `/** The normal report code must see the uncommitted accounting evidence. Each`

### `server/services/intercompany/payment-core/propertiesParentCutoverRehearsal.ts`

- L113 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!/^\d+:(verified-properties-partner-policy-required|verified-distinct-trading-ledgers-required)$/.test(reason)`
- L116 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Parent review has unresolved non-provisioning holds or changed evidence");`
- L171 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Trading provisioning changed original evidence");`
- L188 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `parentPlan.data.heldReasons.length ||`
- L189 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `otwPlan.data.groupHeldReasons.length ||`
- L199 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `.filter((r) => r.heldReasons.length)`

### `server/services/intercompany/payment-core/propertiesParentCutoverRehearsalTx.ts`

- L49 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (plan.digest !== input.expectedParentDigest || plan.data.heldReasons.length || input.otw.fullGroup !== true)`
- L102 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (archived.length !== voucherIds.size) throw new Error("Incomplete historical voucher ownership evidence");`

### `server/services/intercompany/payment-core/propertiesTradingSetupRehearsal.ts`

- L28 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(typeof evidence!=="string"||evidence.trim().length<8||evidence.length>2000)throw new Error("Explicit dedicated-account setup review required");`
- L30 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(plan.digest!==expectedDigest||plan.data.heldReasons.length)throw new Error("Dedicated trading setup is stale or held");`
- L37 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(fresh.heldReasons.length)throw new Error("Trading master identities changed during setup");`
- L61 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `sourceReference:plan.digest,payload:{planDigest:plan.digest,baselineDigest:baseline.digest,review:evidence.trim(),accounts:[...accountIds].map(([key,id])=>({key,id})),relationships:created,rehearsalOnly}});`

### `server/services/intercompany/payment-core/receivedPartnerHistory.ts`

- L3 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* missing or contradictory evidence must still block supplier retention. */`

### `server/services/intercompany/payment-core/retainedPartnerSuppliers.ts`

- L2 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type RetainedPartnerDecision={sourceSupplierId:number;partnerCompanyId:number;evidence:string};`
- L14 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(!Number.isSafeInteger(d.sourceSupplierId)||d.sourceSupplierId<=0||seen.has(d.sourceSupplierId)||typeof d.evidence!=="string"||d.evidence.trim().length<8||d.evidence.length>2000)`
- L21 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `row.heldReasons.some(r=>r!=="operator-hold")||supplierCents(row.signedBalance)!==0n||`
- L25 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return {...d,evidence:d.evidence.trim(),signedBalance:"0.00",financialPostingRequired:false as const};`

### `server/services/intercompany/payment-core/supplierHistoryEvidence.ts`

- L35 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!voucher || voucher.companyId !== entry.companyId) throw new Error("Missing original voucher evidence");`
- L70 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type SupplierHistoryEvidence = ReturnType<typeof buildSupplierHistoryEvidence>;`

### `server/services/intercompany/payment-core/supplierTransferPlan.ts`

- L89 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (row.recomputed !== row.canonical) reasons.push("unreconciled-supplier");`
- L155 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!sb || (t && !tb)) throw new Error("Missing supplier balance evidence");`
- L186 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (m.action === "hold") reasons.push("operator-hold");`
- L187 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!s.active && m.action !== "hold") reasons.push("inactive-source-supplier-review");`
- L220 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (request.reason.trim().length < 10 || request.reason.length > 1000)`
- L221 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("A documented cutover reason is required");`
- L249 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const ready = rows.filter((r) => r.heldReasons.length === 0);`
- L257 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: request.reason.trim(),`

### `server/services/intercompany/payment-core/tradeRevisionMath.ts`

- L76 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Confirmed charge requires positive eligible purchase weights");`
- L79 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Confirmed charge must be a non-negative USD amount in cents");`

### `server/services/intercompany/paymentQueries.ts`

- L166 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `credit: row.status === "confirmed" ? available.toFixed(2) : "0.00",`

### `server/services/intercompany/paymentSync.ts`

- L44 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 3 ||`
- L45 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.length > 1000`
- L54 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L121 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (input.reversalDate < payment.paymentDate) rejectEdit("Reversal cannot predate original confirmed cash");`
- L143 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const committed = evidence?.historicalCommitted === true && !historical;`
- L147 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation.eventType !== "intercompany-confirmed-paired-cash" ||`
- L148 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation.sourceCompanyId !== payment.sourceCompanyId ||`
- L149 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmation.relationshipId !== payment.relationshipId ||`
- L151 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? evidence?.historicalRehearsal !== true || evidence.historicalCommitted === true`
- L152 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: evidence?.historicalRehearsal === true) ||`
- L153 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence?.noMigrationCreditApplied !== true ||`
- L154 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.paymentId !== payment.id ||`
- L155 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.sourceVoucherId !== payment.sourceReceiptVoucherId ||`
- L156 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.destinationVoucherId !== payment.destinationPaymentVoucherId ||`
- L188 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `} else if (evidence?.historicalRehearsal || historicalIds.length)`
- L222 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reversalReason: input.reason.trim(),`

### `server/services/intercompany/periodicLinkedReceiptStockHoldTx.ts`

- L91 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (proof.evidenceVersion === "linked-receipt-stock-v1") {`

### `server/services/intercompany/planLinkedContainerSale.ts`

- L50 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Invalid or duplicate received stock evidence");`

### `server/services/intercompany/planLinkedPeriodicSuspension.ts`

- L6 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Evidence = ReturnType<typeof linkedReceiptStockEvidence>;`
- L44 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const v2 = input.evidenceVersion === "linked-receipt-stock-v2";`
- L47 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(!v2 && input.evidenceVersion !== "linked-receipt-stock-v1") ||`
- L50 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.evidence.length !== input.rows.length`
- L52 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new Error("Complete historical-periodic receipt evidence is required");`
- L81 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Receipt stock identities or movement evidence do not match");`

### `server/services/intercompany/planLinkedReceiptInverse.ts`

- L172 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Missing or duplicated receipt stock evidence",`

### `server/services/intercompany/planLinkedTradeReceipt.ts`

- L44 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new Error("A destination PO line lacks verified stock identity or exact USD value");`
- L58 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!cost.gt(0) || totalGoods.lte(0)) throw new Error("Confirmed landed cost and goods must be positive");`
- L63 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Confirmed receipt charges and purchase discount do not reconcile");`

### `server/services/intercompany/postIntercompanyImportDocuments.ts`

- L242 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eventType: "container-import-confirmed",`

### `server/services/intercompany/postLinkedContainerSale.ts`

- L17 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireReceivingPairPermission } from "./receivingAccess";`
- L45 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(input.reason?.length ?? 0) > 1000`
- L79 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const fingerprint = auditDigest({ ...input, reason: input.reason?.trim() ?? "" });`
- L121 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason?.trim() || description },`
- L157 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes: input.reason?.trim() || null,`
- L211 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `await requireReceivingPairPermission(trade, actor);`

### `server/services/intercompany/postLinkedReceiptCorrectionJournalsTx.ts`

- L39 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.actor.userId?.trim() || input.actor.reason.trim().length < 3 || input.actor.reason.length > 1000) {`

### `server/services/intercompany/postPaymentReversalVouchersTx.ts`

- L41 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L60 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`

### `server/services/intercompany/prepare-parent-cutover-plan/parentCutoverPairRows.ts`

- L4 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type LegacyCreditReview = { companyId: number; formerParentReceivableAccountId: number; evidence: string };`
- L53 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reasons.push("verified-properties-partner-policy-required");`
- L85 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `original.heldReasons.length ||`
- L122 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (oldCredit !== null || review) reasons.push("unexpected-legacy-credit-account-review");`
- L126 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasons.push("invalid-original-child-credit-account");`
- L183 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (tradingLedgersUnverified(ctx, companyId, policy)) reasons.push("verified-distinct-trading-ledgers-required");`
- L185 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (settings.length > 1) reasons.push("ambiguous-company-settings");`

### `server/services/intercompany/prepare-parent-cutover-plan/parentCutoverTopology.ts`

- L84 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `decisions.set(d.companyId, { ...d, evidence: d.evidence.trim() });`
- L131 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!decision) heldReasons.push("missing-child-decision:" + c.id);`

### `server/services/intercompany/prepare-parent-cutover-plan/preparePropertiesParentCutoverPlan.ts`

- L21 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `r.evidence.trim().length < 8 ||`
- L22 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `r.evidence.length > 2000`
- L25 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reviews.set(r.companyId, { ...r, evidence: r.evidence.trim() });`
- L81 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (new Set(ids).size !== ids.length) heldReasons.push("ambiguous-shared-pair-account:" + field);`

### `server/services/intercompany/previewSharedChargeAllocation.ts`

- L35 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ConfirmSharedChargeInput = {`
- L50 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (typeof input.reason !== "string" || input.reason.trim().length < 3 || input.reason.length > 1000) {`
- L51 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `rejectEdit("Enter a meaningful invoice allocation reason", "IC_CHARGE_REASON", 422);`
- L98 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.evidenceReference?.trim() ||`
- L99 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.evidenceReference.trim().length < 3 ||`
- L100 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.evidenceReference.length > 500 ||`
- L104 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("Invalid original supplier invoice reference, type, evidence or USD amount", "IC_CHARGE_INVALID", 422);`

### `server/services/intercompany/properties-credit-handover/creditHandoverApplySteps.ts`

- L188 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `pair.reason !== null ||`

### `server/services/intercompany/properties-credit-handover/planPropertiesCreditHandover.ts`

- L44 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(indexed.has(key))throw new Error("Repeated account balance evidence");`
- L50 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(!row)throw new Error(\`Missing current account evidence: ${companyId}:${id}\`);`
- L78 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(balance+cents(child.signedClosing)!==0n)heldReasons.push("original-pair-does-not-reconcile");`
- L79 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(cents(newChild.signedClosing)!==0n||!newChild.unused)heldReasons.push("duplicate-child-account-not-unused");`
- L80 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(cents(target.signedClosing)!==0n||!target.unused)heldReasons.push("successor-account-not-unused");`
- L82 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if(!heldReasons.length&&balance!==0n){`
- L100 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const held=rows.some(r=>r.heldReasons.length>0);`

### `server/services/intercompany/properties-credit-handover/propertiesCreditHandover.ts`

- L48 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CommitInput = AuditInput & { expectedDigest: string; backupReference: string; confirmation: string };`
- L59 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new TradingImportError(409, "Credit balances or reviewed evidence changed; preview again");`
- L108 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `input.confirmation !== CREDIT_HANDOVER_CONFIRMATION ||`
- L131 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (commit.command !== "COMMIT") throw new Error("Credit handover COMMIT not confirmed");`

### `server/services/intercompany/propertiesFreightHandover.ts`

- L78 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Original freight account has unresolved currency, opening or future-dated balance evidence");`
- L98 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(!preview||preview.digest!==input.expectedDigest)throw new Error("Freight account evidence changed; preview the exact balance again");`
- L127 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(auditDigest(history)!==d.historyDigest)throw new Error("Original freight statement evidence changed");`

### `server/services/intercompany/propertiesProductionCutoverExecution.ts`

- L206 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `mismatches.push("original PO identity coverage was not verified");`
- L275 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Production commit could not be confirmed; check permanent status");`

### `server/services/intercompany/propertiesTestCutoverAuthority.ts`

- L47 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hasRolePermission(actor.role, "system.developer")) throw new TradingImportError(403, "Developer authority required");`
- L56 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hasRolePermission(actor.role, "system.developer") || testWriters.has(tx)) throw new TradingImportError(403, "Developer test authority required");`

### `server/services/intercompany/propertiesTestCutoverExecution.ts`

- L55 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (input.confirmation !== TEST_CUTOVER_CONFIRMATION || input.backupReference.trim().length < 8 ||`
- L57 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new TradingImportError(400, "Explicit complete-group test transfer confirmation and a recoverable test backup reference are required");`
- L122 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (completion.command !== "COMMIT") throw new Error("Database did not confirm the test transfer COMMIT");`

### `server/services/intercompany/read-centralized-supplier-history/readCentralizedSupplierHistory.ts`

- L9 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { SUPPLIER_HISTORY_EVENT, type SupplierHistoryEvidence } from "../payment-core/supplierHistoryEvidence";`
- L14 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `type Payload = { targetSupplierId: number; sourceSupplierId: number; historyDigest: string; history: SupplierHistoryEvidence["history"]; rehearsalOnly?: boolean;targetVoucherId:number|null;sourceVoucherId:number|null };`
- L22 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hasRolePermission(role, "system.developer")) throw new TradingImportError(403, "Historical cross-company archive requires Developer access");`

### `server/services/intercompany/read-freight-statement/readPropertiesFreightStatement.ts`

- L26 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `originalVoucherOwnershipPreserved: z.literal(true),`
- L122 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!parsed.success) throw new Error("Freight history evidence is incomplete");`

### `server/services/intercompany/receipt.ts`

- L108 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`
- L138 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `arrivalEvidence: input.arrivalEvidence.trim(),`
- L139 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L162 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L200 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `arrivalEvidence: input.arrivalEvidence.trim(),`

### `server/services/intercompany/receipt/linkedReceiptLocalCharges.ts`

- L106 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw refuse("Local linked charges require a first confirmed Excel receipt or an authorized historical receipt");`

### `server/services/intercompany/receiveLinkedStockTx.ts`

- L35 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const stockEvidence: ReturnType<typeof linkedReceiptStockEvidence>[] = [];`
- L147 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `actor: { userId: actor.actorUserId, reason: input.reason.trim() },`

### `server/services/intercompany/receivingAccess.ts`

- L57 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function requireReceivingPairPermission(trade: ReceivingTradePair, identity: EditIdentity): Promise<void> {`

### `server/services/intercompany/reclassifyExistingIntercompanyReceipt.ts`

- L89 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `String(body.notes ?? "").trim() !== String(voucher.description ?? "").trim()`

### `server/services/intercompany/redateGitLinkedReceiptTx.ts`

- L19 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", reason);`
- L73 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: x.actor.reason.trim(),`

### `server/services/intercompany/redatePeriodicLinkedReceiptTx.ts`

- L12 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", reason);`

### `server/services/intercompany/restoreLinkedReceiptTx.ts`

- L21 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.actor.userId?.trim()||input.actor.reason.trim().length<3||input.actor.reason.length>1000) {`

### `server/services/intercompany/reversePeriodicLinkedReceiptTx.ts`

- L43 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const archived = proof.evidence.find((row) => row.stockItemId === item.stockItemId);`
- L77 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: actor.reason.trim(),`

### `server/services/intercompany/reviewSupplierParentCutover.ts`

- L44 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: tax && tax === normalized(target.taxId) ? "tax-id-candidate" : "name-candidate",`

### `server/services/intercompany/runLinkedReceiptCorrection.ts`

- L14 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requireReceivingPairPermission } from "./receivingAccess";`
- L35 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `await requireReceivingPairPermission(trade,actor);`
- L69 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmedErroneousCharges: input.confirmedErroneousCharges === true, actor: act,`

### `server/services/intercompany/sharedChargePermissions.ts`

- L42 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("A confirmed invoice reference is required", "IC_PERMISSION_INVOICE", 422);`
- L64 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!invoice) rejectEdit("Confirmed shared invoice does not exist", "IC_PERMISSION_INVOICE", 422);`

### `server/services/intercompany/sharedChargeSync.ts`

- L38 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type { ConfirmSharedChargeInput, SharedChargeEntry } from "./previewSharedChargeAllocation";`
- L66 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!invoice || invoice.state !== "confirmed")`

### `server/services/intercompany/sharedChargeSyncHelpers.ts`

- L32 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Only invoked AFTER explicit related-invoice permission verification. */`
- L67 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!invoice || invoice.state !== "confirmed") rejectEdit("Shared invoice not found", "IC_CHARGE_NOT_FOUND", 404);`

### `server/services/intercompany/stockMatchingMessages.ts`

- L10 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `missingIdentity: "Verified Properties stock item requires a usable code, name and unit",`

### `server/services/intercompany/supplierCentralizationService.ts`

- L15 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (baseline.digest !== input.baselineDigest) throw new TradingImportError(409, "Accounting evidence changed. Capture a new Phase 2 baseline.");`
- L39 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (baseline.digest !== input.baselineDigest) throw new TradingImportError(409, "Accounting evidence changed");`

### `server/services/intercompany/tradeSync.ts`

- L263 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: input.reason.trim(),`
- L284 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.reason?.trim() ||`
- L285 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.length > 1000 ||`
- L290 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `rejectEdit("Complete linked lines, an expected version and a reason are required", "IC_EDIT_INPUT", 422);`

### `server/services/intercompany/tradeSyncApplyCostDeltasTx.ts`

- L69 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!field) rejectEdit("Confirmed charge has no mapped charge type");`
- L71 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (value.lt(0)) rejectEdit("Confirmed source PO charge cannot become negative");`
- L90 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.historicalAdjustmentEvidence.trim().length < 8 ||`
- L103 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!after.gt(0)) rejectEdit("Confirmed landed cost must stay positive");`
- L104 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// Confirmed charges must carry evidence (CHECK intercompany_import_confirmed_charge_evidence):`
- L110 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `rejectEdit("Confirmed charges need an invoice evidence reference", "IC_CHARGE_EVIDENCE_REQUIRED", 422);`
- L215 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (fields.length !== 1 || !fields[0]) rejectEdit("A confirmed revision must use one charge type");`
- L218 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (value.lt(0)) rejectEdit("Destination confirmed charge cannot become negative");`

### `server/services/intercompany/tradeSyncHelpers.ts`

- L18 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await requireMembership(identity);`

### `server/services/intercompany/tradeSyncLoadTradeTx.ts`

- L113 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function requireMembership(identity: EditIdentity) {`
- L121 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `rejectEdit("Owner, Admin or Developer permission is required", "IC_EDIT_FORBIDDEN", 403);`
- L136 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `await requireMembership(identity);`
- L255 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eq(intercompanyAuditEvents.eventType, "container-import-confirmed"),`

### `server/services/intercompany/trading-provisioning/tradingProvisioningPlan.ts`

- L112 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Explicit approved identity for Hassan Trading → Jnah; all other pairs still require the source company name. */`

### `server/services/intercompany/VerifiedStockAssignment.ts`

- L82 P4 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function requireUsable(item: StockIdentity, label: string): StockIdentity {`

### `server/services/intercompany/verifyLinkedReceiptCorrectionJournals.ts`

- L77 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Local charge evidence does not reconcile with the journal");`
- L82 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Local charge payments do not match the charge evidence");`
- L92 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Unsupported local charge evidence");`

### `server/services/intercompany/verifyLinkedReceiptCorrectionStock.ts`

- L4 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type VerifiedEvidence = ReturnType<typeof linkedReceiptStockEvidence>;`
- L48 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (input.evidenceVersion !== "linked-receipt-stock-v1" || !Array.isArray(input.evidence) ||`
- L49 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `!input.rows.length || input.rows.length !== input.evidence.length) {`
- L50 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Missing or unsupported linked receipt stock evidence");`
- L55 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Invalid linked receipt stock evidence");`
- L60 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Invalid or duplicated linked receipt stock evidence");`
- L91 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Archived linked stock evidence does not match the receipt");`

### `server/services/intercompany/verifyLinkedReceiptJournals.ts`

- L24 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Receipt voucher contains inconsistent ledger or currency evidence");`
- L71 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!sumMoney(charges.map(c => c.amount)).eq(r.localChargeTotal)) throw new Error("Local charge receipt evidence does not reconcile");`

### `server/services/intercompany/verifyLinkedReceiptStock.ts`

- L32 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `stockEvidenceVersion: z.literal("linked-receipt-stock-v1"),`
- L33 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `stockEvidence: z.array(stockImage).min(1).max(3000),`
- L59 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (rebuilt.digest !== evidence.digest || evidence.companyId !== receipt.destinationCompanyId ||`
- L60 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.receiptId !== receipt.id || evidence.locationId !== receipt.locationId ||`
- L61 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.stockItemId !== item.stockItemId || item.receiptId !== receipt.id ||`
- L62 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.movementId !== item.canonicalMovementId ||`
- L65 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Receipt stock before/after evidence does not match the original received line");`
- L67 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (movement.id !== evidence.movementId || movement.companyId !== evidence.companyId ||`
- L68 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.locationId !== evidence.locationId || movement.stockItemId !== evidence.stockItemId ||`
- L75 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (current.companyId !== evidence.companyId || current.locationId !== evidence.locationId ||`
- L76 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `current.stockItemId !== evidence.stockItemId || !equal(current.quantity, evidence.after.quantity) ||`
- L84 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence.tradeId !== data.trade.id || evidence.destinationCompanyId !== receipt.destinationCompanyId ||`
- L85 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.canonicalContainerId !== data.physical.id || evidence.locationId !== receipt.locationId ||`
- L86 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.voucherId !== receipt.receiptVoucherId || evidence.accountingBasis !== receipt.accountingBasis ||`
- L87 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.localChargeVoucherId !== receipt.localChargeVoucherId ||`
- L115 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (!items.length || items.length !== evidence.stockEvidence.length || images.size !== items.length ||`
- L117 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `new Set(evidence.stockEvidence.map(row => row.movementId)).size !== items.length)`
- L118 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Receipt stock evidence is missing or duplicated");`

### `server/services/intercompany/verifyPairedPaymentJournals.ts`

- L34 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type EvidenceEntry = Partial<Record<(typeof TARGET_FIELDS)[number] | (typeof AMOUNTS)[number] | "transactionCurrency" | "rateConvention", unknown>>;`
- L126 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Error("Paired payment voucher accounts, amounts or FX evidence do not reconcile");`
- L132 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (payment.status !== "confirmed" && payment.status !== "reversed")`

### `server/services/inventory/createStockTransfer.ts`

- L161 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(typeof notes === "string" ? notes.trim() : "") ||`
- L179 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `notes: typeof notes === "string" && notes ? notes : null,`

### `server/services/inventory/credit-note-create/creditNoteCreate.ts`

- L10 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { creditNoteItems, locations, stockItems, vouchers, type Voucher } from "@shared/schema";`
- L26 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { noteCashEntry, noteClosingEntriesTx, noteInventoryEntry, type NoteEntry } from "../shared/creditNoteEntries";`
- L31 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { CreditNoteBody } from "./creditNoteCreateTypes";`
- L32 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type { CreditNoteLineBody, CreditNoteBody } from "./creditNoteCreateTypes";`
- L40 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { noteType, voucherDate, cashAccountId, cashAccountType, description, items, currency, exchangeRate } =`
- L42 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!noteType || !["Credit Note", "Debit Note"].includes(noteType)) {`
- L43 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new HttpError(400, "Invalid note type. Must be 'Credit Note' or 'Debit Note'");`
- L90 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const voucherNumber = await allocateVoucherNumberTx(tx, { companyId, voucherType: noteType, voucherDate });`
- L96 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `voucherType: noteType,`
- L98 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `description: description || \`${noteType} for customer return\`,`
- L108 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteCashEntry({ noteType, cashAccountId, cashAccountType, totalRefundAmount, currency: lockedPosCurrency }),`
- L134 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`
- L149 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `kind: noteType === "Credit Note" ? "receipt" : "issue",`
- L152 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fromLocationId: noteType === "Credit Note" ? null : locationId,`
- L153 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `toLocationId: noteType === "Credit Note" ? locationId : null,`
- L156 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sourceType: noteType === "Credit Note" ? "credit-note" : "debit-note",`
- L158 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `idempotencyKey: \`${noteType === "Credit Note" ? "credit-note" : "debit-note"}:${createdVoucher.id}:${stockItemId}:${locationId}\`,`
- L167 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `entries.push(noteInventoryEntry(noteType, inventoryAccount.id, moved.valueMoved));`
- L183 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`
- L218 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `voucherType: { old: null, new: noteType },`

### `server/services/inventory/credit-note-create/creditNoteCreateTypes.ts`

- L2 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type NoteType } from "../creditNoteInventory";`
- L7 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CreditNoteLineBody = {`
- L18 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CreditNoteBody = {`
- L19 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `noteType?: NoteType;`

### `server/services/inventory/credit-note-update/creditNoteUpdate.ts`

- L25 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { applyNoteLineInventoryTx, type NoteType } from "../creditNoteInventory";`
- L26 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { noteClosingEntriesTx, noteInventoryEntry, type NoteEntry } from "../shared/creditNoteEntries";`
- L31 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type CreditNoteItemInput } from "../../../routes/credit-note/getOrCreateSalesReturnsAccount";`
- L35 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Returns the note's type ("Credit Note" / "Debit Note"). */`
- L49 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`
- L78 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: noteType as NoteType,`
- L89 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `entries.push(noteInventoryEntry(noteType as string, inventoryAccount.id, moved.valueMoved));`
- L105 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: noteType as NoteType,`
- L120 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sourceType: "credit-note-edit",`
- L163 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${noteType} edit\`,`
- L166 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return noteType as string;`

### `server/services/inventory/credit-note-update/prepareCreditNoteUpdate.ts`

- L3 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { CreditNoteBody } from "../credit-note-create/creditNoteCreate";`
- L14 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { type NoteType, reverseNoteLineInventoryTx } from "../creditNoteInventory";`
- L36 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!voucher) throw new CreditNoteRefusal(404, { message: "Credit note not found" });`
- L39 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `throw new CreditNoteRefusal(400, { message: "At least one item is required" });`
- L46 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(409, {`
- L56 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(409, {`
- L62 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(409, {`
- L68 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(409, {`
- L87 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const noteType = voucher.voucherType;`
- L88 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!["Credit Note", "Debit Note"].includes(noteType || "")) {`
- L89 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(400, { message: "Not a credit/debit note" });`
- L94 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(400, { message: \`Invalid stockItemId: ${item.stockItemId}\` });`
- L97 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(400, {`
- L103 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new CreditNoteRefusal(400, {`
- L123 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: noteType as NoteType,`
- L153 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`
- L165 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType,`

### `server/services/inventory/creditNoteInventory.ts`

- L42 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type NoteType = "Credit Note" | "Debit Note";`
- L59 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: NoteType;`
- L70 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (params.noteType === "Credit Note") {`
- L81 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!toMoney(row?.average_rate).gt(0)) throw new HttpError(400, CREDIT_NOTE_ZERO_COST_MESSAGE);`
- L88 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(params.noteType === "Credit Note" ? quantity : quantity.negated()).toNumber(),`
- L91 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `params.noteType,`
- L103 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: NoteType;`
- L125 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `sourceVoucherType: \`${params.noteType} reversal\`,`
- L128 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return params.noteType === "Credit Note" ? reverseReceivedValueTx(tx, reversal) : restoreIssuedValueTx(tx, reversal);`

### `server/services/inventory/creditNotePcCapture.ts`

- L19 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** The note's inputs in the evidence's canonical form (the route's body, as entered). */`
- L55 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `noteType: body.noteType as "Credit Note" | "Debit Note",`

### `server/services/inventory/database-stock-convergence-snapshots/canonicalStockTransferEvidence.ts`

- L3 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { StockTransferMovementEvidence } from "./databaseStockTransferConvergenceAdapter";`
- L87 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"CONVERGENCE_STOCK_EVIDENCE_INVALID",`
- L207 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"CONVERGENCE_STOCK_EVIDENCE_INVALID",`
- L216 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"CONVERGENCE_STOCK_EVIDENCE_INVALID",`
- L224 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"CONVERGENCE_STOCK_EVIDENCE_INVALID",`

### `server/services/inventory/database-stock-convergence-snapshots/databaseStockAdjustmentConvergenceAdapter.ts`

- L268 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"CONVERGENCE_STOCK_EVIDENCE_MISSING",`

### `server/services/inventory/database-stock-convergence-snapshots/databaseStockTransferConvergenceAdapter.ts`

- L30 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type StockTransferMovementEvidenceLoader = (input: {`
- L58 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Stock transfer convergence evidence requires sourceType and sourceId"`
- L69 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* pre-journal evidence cannot be reconstructed from this append-only journal.`
- L147 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Missing, duplicate, cross-company, malformed, or unexpected movement evidence`
- L177 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (positiveInteger(row.companyId, "evidence.companyId") !== companyId) {`
- L203 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"CONVERGENCE_STOCK_EVIDENCE_MISSING",`

### `server/services/inventory/historical-sales-cost-partial-apply/applyHistoricalSalesCostPartialWithClient.ts`

- L159 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `voucher_id,location_id,stock_item_id,occurred_at,evidence,source_type,source_id,audit_hash)`
- L162 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `r.voucher_id,r.location_id,r.stock_item_id,r.occurred_at,r.evidence,r.source_type,r.source_id,$5`

### `server/services/inventory/historical-sales-cost-partial-apply/historicalSalesCostPartialApplyGuards.ts`

- L246 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (expectedByCompany.size !== companyIds.length || evidenceChecks.rows.length !== companyIds.length) {`
- L247 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw hscrError("HSCR_V2_EVIDENCE_HASH_SCOPE_MISMATCH");`
- L252 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!expected) throw hscrError(\`HSCR_V2_EVIDENCE_HASH_MISSING:${companyId}\`);`
- L254 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (actual !== expected) throw hscrError(\`HSCR_V2_SOURCE_EVIDENCE_DRIFT:${companyId}\`);`
- L271 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredConfirmation: string | null;`
- L272 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredRollbackConfirmation: string | null;`

### `server/services/inventory/historical-sales-cost-partial-apply/previewHistoricalSalesCostPartialApplyWithClient.ts`

- L51 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (input.confirmation !== partialApplyConfirmation(input.runId, input.auditHash, input.targetHash)) {`
- L52 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw hscrError("HSCR_PARTIAL_CONFIRMATION_MISMATCH");`
- L60 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (input.confirmation !== partialRollbackConfirmation(input.runId, input.auditHash)) {`
- L61 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw hscrError("HSCR_PARTIAL_ROLLBACK_CONFIRMATION_MISMATCH");`
- L128 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredConfirmation: run.audit_hash`
- L129 P3 S? — Potential security or signed evidence; preserve pending ownership/contract review. `? partialApplyConfirmation(runId, run.audit_hash, fingerprint.targetHash)`
- L131 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `requiredRollbackConfirmation: run.audit_hash ? partialRollbackConfirmation(runId, run.audit_hash) : null,`

### `server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairLoaders.ts`

- L67 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `detail: \`Audit row ${row.id} is missing item/location/quantity evidence\`,`

### `server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairLoadersLoadLegacyMovements.ts`

- L188 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(CASE WHEN v.voucher_type='Credit Note' THEN ABS(cni.quantity) ELSE -ABS(cni.quantity) END)::text,`
- L192 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `CASE WHEN v.voucher_type='Credit Note' THEN 'legacy-credit-note' ELSE 'legacy-debit-note' END,`
- L197 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `WHERE v.voucher_type IN ('Credit Note','Debit Note')`
- L207 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `AND csm.source_type IN ('credit-note','debit-note')`

### `server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes.ts`

- L144 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code === "CANONICAL_SALE_COST_EVIDENCE_MISMATCH"`
- L196 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (proposal.evidence === "legacy") {`

### `server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairTypesTypes.ts`

- L104 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type OffloadValueEvidenceRow = {`
- L128 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type HistoricalValuationResetEvidence = {`

### `server/services/inventory/historical-sales-cost-repair/buildCanonicalSalesReplay.ts`

- L81 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence.latestNegativeRate === null) {`
- L122 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `: evidence.latestPositiveMovements.length > 0`
- L133 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.latestNegativeMovements[evidence.latestNegativeMovements.length - 1] ??`
- L134 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.latestPositiveMovements[evidence.latestPositiveMovements.length - 1] ??`
- L135 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.movements[evidence.movements.length - 1];`

### `server/services/inventory/historical-sales-cost-repair/canonicalRateOnlyRecovery.ts`

- L32 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (movement.evidence !== "canonical") return null;`
- L164 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// direct canonical evidence of the cost basis used for the missing issue.`
- L194 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence !== "legacy" ||`

### `server/services/inventory/historical-sales-cost-repair/collectDryRunCompanyEvidence.ts`

- L108 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!OFFLOAD_EVIDENCE_SOURCE_TYPES.has(movement.sourceType)) continue;`
- L166 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `exactValue: OFFLOAD_EVIDENCE_SOURCE_TYPES.has(row.source_type)`

### `server/services/inventory/historical-sales-cost-repair/dryRunCheckpointReconciliation.ts`

- L20 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { collectDryRunCompanyEvidence } from "./collectDryRunCompanyEvidence";`
- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type DryRunCompanyEvidence = Awaited<ReturnType<typeof collectDryRunCompanyEvidence>>;`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepair.ts`

- L112 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (expectedEvidenceByCompany.size !== targetCompanyIds.length) {`
- L113 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw hscrError("HSCR_V2_EVIDENCE_HASH_SCOPE_MISMATCH");`
- L117 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!expected) throw hscrError(\`HSCR_V2_EVIDENCE_HASH_MISSING:${companyId}\`);`
- L120 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw hscrError(\`HSCR_V2_SOURCE_EVIDENCE_DRIFT:${companyId}\`);`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairDryRun.ts`

- L113 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Awaited<ReturnType<typeof collectDryRunCompanyEvidence>>,`
- L198 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `exactOffloadEvidenceRows: offloadEvidence.length,`
- L199 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `valuationResetEvidenceRows: valuationResetMovements.length,`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReplay.ts`

- L118 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `else if (reversed.reason === "COST_MEMORY_IRREVERSIBLE") {`
- L121 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (movement.evidence === "canonical") {`
- L148 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence !== "canonical" &&`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReplayHelpers.ts`

- L142 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence === "canonical" &&`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReverse.ts`

- L49 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L69 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L80 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "MOVEMENT_INVERSE_INVALID",`
- L92 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L104 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { reversible: false, reason: "MOVEMENT_INVERSE_INVALID" };`
- L128 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "MOVEMENT_INVERSE_INVALID",`
- L155 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence === "canonical" &&`
- L186 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (primary.reversible || primary.reason !== "MOVEMENT_INVERSE_INVALID") {`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEngineReverseStatesEqual.ts`

- L56 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (movement.evidence !== "legacy" || movement.sourceType !== "legacy-sale") {`
- L122 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence !== "canonical" ||`
- L175 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "COST_MEMORY_IRREVERSIBLE" | "MOVEMENT_INVERSE_NOT_UNIQUE" | "MOVEMENT_INVERSE_INVALID";`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEvidence.ts`

- L40 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type { CanonicalSaleEvidence } from "./proposalFromRecordedRate";`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairEvidenceDroppedPosLineMovements.ts`

- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CanonicalSaleEvidence,`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairPersistProposalRows.ts`

- L73 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence,source_type,source_id,original_cost_price,original_total_cost,original_profit,`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairRecoveryHelpers.ts`

- L45 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (movement.evidence !== "legacy") continue;`
- L203 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (proposal.evidence !== "legacy") continue;`
- L217 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (candidate.evidence !== "legacy") continue;`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairRewind.ts`

- L125 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// evidence about the inventory rate and must not be compared with it.`
- L127 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence === "canonical" &&`
- L140 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// boundary cannot be crossed without evidence of the revaluation.`

### `server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairSales.ts`

- L50 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const posMovements = evidence.movements.filter((movement) => movement.sourceType === "pos-sale");`
- L112 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (canonicalEvidence.latestNegativeRate !== null) {`
- L118 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(canonicalEvidence.latestNegativeRate.lt(Decimal.min(...recordedRates)) ||`
- L134 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `canonicalEvidence.latestNegativeMovements[canonicalEvidence.latestNegativeMovements.length - 1] ??`
- L135 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `canonicalEvidence.movements[canonicalEvidence.movements.length - 1];`
- L142 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidenceMovement.sourceType,`
- L157 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code: "CANONICAL_SALE_EVIDENCE_MISSING",`

### `server/services/inventory/historical-sales-cost-repair/proposalFromRecordedRate.ts`

- L137 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `movement.evidence === "canonical" &&`
- L156 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CanonicalSaleEvidence = {`

### `server/services/inventory/historical-sales-cost-repair/resolveRewindInverseConflicts.ts`

- L82 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (reversed.reason === "MOVEMENT_INVERSE_INVALID") {`
- L183 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `code: \`${movement.evidence === "canonical" ? "CHECKPOINT" : "LEGACY"}_REWIND_${reversed.reason}\`,`

