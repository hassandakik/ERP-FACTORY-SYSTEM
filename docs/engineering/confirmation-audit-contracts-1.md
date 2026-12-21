# Full source sweep — contracts

Pinned baseline 870c9d635d5772224390b84d315239a2c28071ac. Full file contents read and statically screened; no CI. 966 source files, 190 marker-bearing files, 582 marker lines. Machine-assisted candidate classification is conservative, not proof that a field is mandatory. A question mark means verify owner and validation contract before modifying. The action-level decisions in [program](confirmation-simplification-program.md) take precedence. No authorization, accounting evidence, database constraints or factual attestations are waived. Phase numbers for unmatched action groups are provisional based on file path; shared/cross-cutting items go to Phase 7. Marker line numbers refer to the pinned baseline. Every marker line is represented (excerpts may be shortened).

### `server/auth.ts`

- L38 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `options: { requireCompanyContext: boolean; requireRecentPasswordConfirmation?: boolean }`
- L85 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "Owner role cannot delete vouchers or accounts",`
- L188 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export async function requirePasswordConfirmation(req: Request, res: Response, next: NextFunction) {`
- L192 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `requireRecentPasswordConfirmation: true,`
- L196 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `result.code === "SESSION_PASSWORD_CONFIRMATION_REQUIRED" ? "Password confirmation required" : "Unauthorized";`

### `server/authDenialLog.ts`

- L5 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const EXPECTED_ANONYMOUS_SESSION_REASONS = new Set(["SESSION_REQUIRED", "SESSION_USER_REQUIRED"]);`

### `server/authHelpers.ts`

- L130 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "Owner role cannot delete vouchers or accounts",`
- L138 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `logDenied({ userId, username, role, companyId, method, path, reason: "POS role cannot delete records" });`

### `server/chat/buildStockTransferDraftsMultiSource.ts`

- L161 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const missingNote = unresolvedSources.length > 0 ? \` (couldn't find: ${unresolvedSources.join(", ")})\` : "";`
- L165 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`I didn't find any eligible stock at ${usableSources.map((s) => s.name).join(", ")}${missingNote} in stock groups already carried at ${destMatch.matched.name}, so I did not create a transfer draft.\``
- L166 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: \`I didn't find any stock available at ${usableSources.map((s) => s.name).join(", ")}${missingNote}, so I did not create a transfer draft.\`;`
- L174 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `missingNote,`
- L186 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `? \`Only ${ctx.achievedQty} eligible bale(s)/item(s) found out of requested ${targetQty}${missingNote}. I prepared ${optional ? "optional " : ""}stock transfer ${draftWord} for ${destMatch.matched.name} using the available eligible stock fr`
- L187 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: \`I prepared ${optional ? "an optional " : ""}stock transfer ${draftWord} for ${ctx.achievedQty} bale(s)/item(s) from ${sourcesLabel} to ${destMatch.matched.name}${missingNote}. Review below.\`;`

### `server/chat/classifier.ts`

- L12 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/profit.{0,15}loss|p&l\b|pl\b.{0,10}report|balance.{0,8}sheet|cash.{0,12}(balance|position|account)|who.{0,20}owe[ds]?|overdue|outstanding.{0,15}(balance|amount|supplier)|customer.{0,15}statement|supplier.{0,15}statement|top.{0,10}(customer`

### `server/chat/earlyMultiSourceTransfer.ts`

- L154 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const missingNote = unresolvedSources.length > 0 ? \` (couldn't find: ${unresolvedSources.join(", ")})\` : "";`
- L159 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`I found ${destMatch.matched.name} and ${usableSources.map((s) => s.name).join("/")}, but no eligible stock exists in those source locations whose stock group is already carried at ${destMatch.matched.name}${missingNote}. No draft was cr`
- L160 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: \`I didn't find any stock available at ${usableSources.map((s) => s.name).join(", ")}${missingNote}, so I did not create a transfer draft.\`,`
- L172 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `missingNote,`
- L178 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `? \`Only ${ctx.achievedQty} eligible bale(s)/item(s) found out of requested ${targetQty}${missingNote}. I prepared ${optional ? "optional " : ""}stock transfer ${draftWord} for ${destMatch.matched.name} using the available eligible stock fr`
- L179 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: \`I prepared ${optional ? "an optional " : ""}stock transfer ${draftWord} for ${ctx.achievedQty} bale(s)/item(s) from ${sourcesLabel} to ${destMatch.matched.name}${missingNote}. Review below.\`;`

### `server/chat/intent.ts`

- L180 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const phrase = m[1].trim().toLowerCase();`
- L182 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if ((loc.name || "").trim().toLowerCase() === phrase) excluded.add(loc.id);`

### `server/chat/multiSourceTargetTransfer.ts`

- L36 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `missingNote: string;`
- L39 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { dateStr, destinationName, onlyDestinationStockGroups, optional, targetQty, missingNote } = options;`
- L51 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`Only ${ctx.achievedQty} eligible bale(s)/item(s) found out of requested ${targetQty}${missingNote}.\``
- L52 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: missingNote`
- L53 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? \`Note:${missingNote}.\``

### `server/chat/promptsBuildSystemPromptSections.ts`

- L159 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `4. **Provide Context**: Explain what numbers mean for the business`

### `server/chat/reports/implementations/financialStatementReportCases3.ts`

- L31 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `AND v.voucher_type = 'Debit Note'`
- L49 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `{ label: "Debit Notes Issued", value: String(tableRows5.length) },`
- L53 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `queryType: "debit_note_summary",`

### `server/chat/reports/implementations/operationalActivityReportCases.ts`

- L24 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const rows = await db.execute<{ date: string; waste_type: string; kg_waste: string; reason: string | null }>(sql\``
- L57 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `table: { headers: ["Date", "Waste Type", "Kg", "Reason"], rows: tableRows4 },`

### `server/chat/reports/implementations/salesAnalysisReportCasesHelpers.ts`

- L62 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `queryType: "credit_notes_summary",`

### `server/chat/voucherAndStockDrafts.ts`

- L55 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `3. Use the EXACT description/narration the user provided (any phrase after "for", "re:", "being", or at the end of the message). If none, write a short descriptive one.`
- L137 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `6. Use the user's description/notes if provided.`
- L144 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `{"date":"YYYY-MM-DD","locationId":NUMBER,"locationName":"...","locationCandidates":[{"id":NUMBER,"name":"..."}],"notes":"...","optional":false,"items":[{"type":"PRODUCE"|"CONSUME","stockItemId":NUMBER,"stockItemName":"...","quantity":NUMBER`

### `server/deploymentPreflight.mjs`

- L33 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `throw new Error("Production requires DATABASE_URL or the complete PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE set");`

### `server/edge/accountingVoucherApply.ts`

- L97 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${voucherType} voucher entered offline\`,`

### `server/edge/accountingVoucherEnvelope.mjs`

- L66 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9AccountingVoucherRefusal("PHASE9_ACCOUNTING_VOUCHER_EVIDENCE_INVALID");`
- L86 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** The canonical voucher evidence of that type, or Phase9AccountingVoucherRefusal. */`
- L87 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `function accountingVoucherEnvelope(evidence, voucherType) {`
- L95 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L104 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.entries.length < 2 ||`
- L105 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.entries.length > 500`

### `server/edge/applyStagedEventOnce.mjs`

- L88 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (staged.rows.length !== 1) throw new Phase9ApplyRefusal("PHASE9_STAGED_EVIDENCE_MISSING");`
- L94 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9ApplyRefusal("PHASE9_STAGED_EVIDENCE_INVALID");`
- L105 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (prior.rows.length !== 1 || !sameEvidence(prior.rows[0], event)) {`

### `server/edge/applyStore.mjs`

- L136 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (stage.rows.length !== 1) throw new Phase8ApplyRefusal("PHASE8_STAGED_EVIDENCE_MISSING");`

### `server/edge/attachmentEnvelope.mjs`

- L54 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L56 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== INPUT_FIELDS.join(",") ||`
- L59 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.folderId !== null && !ref(evidence.folderId)) ||`
- L62 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L65 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `!text(evidence.fileType, 255) ||`
- L69 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.description !== null && !text(evidence.description, 1000)) ||`
- L70 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.sha256 !== "string" ||`
- L74 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9AttachmentRefusal("PHASE9_ATTACHMENT_EVIDENCE_INVALID");`
- L85 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fileType: evidence.fileType,`
- L145 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence === "object" &&`
- L147 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") === fields.join(",") &&`
- L153 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId === "string" &&`
- L154 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length >= 1 &&`
- L155 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length <= 255 &&`
- L156 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUsername === "string" &&`
- L157 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length >= 1 &&`
- L158 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length <= 255 &&`
- L159 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId === "string" &&`
- L164 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!target || !before || !after) throw new Phase9AttachmentRefusal("PHASE9_ATTACHMENT_UPDATE_EVIDENCE_INVALID");`

### `server/edge/attachmentOutbox.ts`

- L18 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9AttachmentEvidence,`
- L20 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9AttachmentUpdateEvidence,`

### `server/edge/attachmentUpdateApply.ts`

- L24 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9AttachmentUpdateEvidence,`

### `server/edge/cloudEventStore.mjs`

- L66 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof input.reason !== "string" ||`
- L67 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 10 ||`
- L97 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim(),`

### `server/edge/creditNoteApply.ts`

- L14 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { Phase9CreditNoteCreatePayload } from "./creditNoteEnvelope.mjs";`
- L71 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_REFUSED", { message: getErrorMessage(error) });`
- L76 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Read back: the note's voucher exists, of its type, in this company. */`
- L80 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `[result.cloudRef, event.companyId, event.payload.note.noteType]`

### `server/edge/creditNoteEditApply.ts`

- L20 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9CreditNoteEditPayload,`
- L21 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9CreditNoteVoucherRef,`
- L84 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (created.rows.length !== 1) throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_MISSING", { voucher: ref });`
- L91 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `FROM vouchers WHERE id = $1 AND company_id = $2 AND voucher_type IN ('Credit Note', 'Debit Note')\`,`
- L104 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_EDIT_REFUSED", { message: getErrorMessage(error) });`
- L114 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_MISSING", { voucher: p.voucherRef, voucherId });`
- L116 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (current !== p.beforeSha256 && !context.overrideConflicts.includes(PHASE9_CREDIT_NOTE_CHANGED_CONFLICT)) {`
- L117 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict(PHASE9_CREDIT_NOTE_CHANGED_CONFLICT, {`
- L142 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Read back: the note is live, of its type, on the edit's date. */`

### `server/edge/creditNoteEnvelope.mjs`

- L4 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* note's inputs as entered and the PC's own id for its voucher; the cloud`
- L30 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"noteType",`
- L58 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9CreditNoteRefusal("PHASE9_CREDIT_NOTE_EVIDENCE_INVALID");`
- L70 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L73 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(n.noteType !== "Credit Note" && n.noteType !== "Debit Note") ||`
- L108 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `note: { ...Object.fromEntries(NOTE_FIELDS.filter((f) => f !== "items").map((f) => [f, n[f]])), items },`
- L134 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const EDIT_NOTE_FIELDS = Object.freeze(NOTE_FIELDS.filter((field) => field !== "noteType"));`
- L151 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.beforeSha256 !== "string" ||`
- L158 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// The same checks as a create, with the note type left to the voucher.`
- L165 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `note: { ...e, noteType: "Credit Note", voucherDate: e.voucherDate ?? "2000-01-01" },`
- L167 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const { noteType: _noteType, ...edit } = built.note;`

### `server/edge/customerCreateEnvelope.mjs`

- L70 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9CustomerCreateRefusal("PHASE9_CUSTOMER_CREATE_EVIDENCE_INVALID");`
- L80 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.localLedgerAccountId !== null && !localRef(evidence.localLedgerAccountId)) ||`
- L83 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L93 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(c.statementNote !== null && !text(c.statementNote, 2000)) ||`

### `server/edge/customerUpdateApply.ts`

- L87 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (field === "phone" || field === "statementNote") {`

### `server/edge/customerUpdateEnvelope.mjs`

- L60 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9CustomerUpdateRefusal("PHASE9_CUSTOMER_UPDATE_EVIDENCE_INVALID");`
- L88 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`

### `server/edge/edgeBoundary.ts`

- L111 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// the immutable-evidence triggers must be present and enabled too.`

### `server/edge/edgeBoundaryMakeFactoryEdgeWriteGuard.ts`

- L63 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `\`${req.method.toUpperCase()} ${path}\` === PHASE9_PRESSING_CONFIRM_ROUTE`

### `server/edge/edgeRuntimePolicy.mjs`

- L73 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `throw new Error("CLOUD_FENCE_NOT_ACKNOWLEDGED");`
- L112 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `throw new Error("EDGE_PRIMARY_CUTOVER_NOT_ACKNOWLEDGED");`

### `server/edge/edgeRuntimePolicyHelpers.mjs`

- L72 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Phase 9: atomic pressing.confirmation.v1 capture -> signed stage ->`

### `server/edge/edgeSnapshotManifest.mjs`

- L45 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// changing signed meaning when a different parser verifies the same payload.`

### `server/edge/edgeSyncReceiver.ts`

- L11 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyStageSignature,`
- L31 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyStageSignature(`
- L64 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyStageSignature(`
- L112 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyStageSignature(`
- L157 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `verifyStageSignature(`

### `server/edge/edgeSyncStageProtocol.mjs`

- L82 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `hashEvidence(e.payload) !== e.payloadSha256`
- L128 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function verifyStageSignature(`

### `server/edge/edgeVoucherOutbox.ts`

- L47 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `const voucherType = String((evidence.voucher as { voucherType?: unknown } | null)?.voucherType ?? "");`
- L90 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L100 P7 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `// allocation. A future relay must still use acknowledgements, not simply`

### `server/edge/eventProtocol.mjs`

- L94 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (hashEvidence(event.payload) !== event.payloadSha256) throw new Error("EDGE_EVENT_HASH_MISMATCH");`

### `server/edge/eventProtocolHelpers.mjs`

- L78 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return JSON.stringify(canonicalEvidence(left)) === JSON.stringify(canonicalEvidence(right));`
- L87 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (payload.kind !== "pressing.confirmation.v1" || payload.inventoryFinalized !== false) return null;`

### `server/edge/factoryRequestApplyHelpers.ts`

- L46 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// replay requires write permission in BOTH company contexts.`

### `server/edge/factoryRequestEnvelope.mjs`

- L78 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9FactoryRequestRefusal("PHASE9_FACTORY_REQUEST_EVIDENCE_INVALID");`

### `server/edge/journalApply.ts`

- L140 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "Journal entered offline",`

### `server/edge/journalEnvelope.mjs`

- L2 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Full offline mode: typed, immutable evidence for a Journal voucher entered`
- L52 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9JournalRefusal("PHASE9_JOURNAL_EVIDENCE_INVALID");`
- L59 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(journal.notes !== null && !text(journal.notes, 2000)) ||`
- L113 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L171 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L173 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.beforeSha256 !== "string" ||`
- L175 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `evidence.journal?.optional !== false`

### `server/edge/ledgerAccountEnvelope.mjs`

- L59 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L73 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9LedgerAccountRefusal("PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID");`
- L125 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L141 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9LedgerAccountRefusal("PHASE9_LEDGER_ACCOUNT_EVIDENCE_INVALID");`

### `server/edge/operationStatus.mjs`

- L169 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Number(row.applied_local_ref) === Number(row.local_confirmation_id) &&`

### `server/edge/operatorControls.mjs`

- L39 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof input?.reason === "string" ? input.reason.trim() : "";`
- L46 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length < 10 ||`
- L47 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length > 500`
- L95 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const reason = typeof input?.reason === "string" ? input.reason.trim() : "";`
- L102 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length < 10 ||`
- L103 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason.length > 500`

### `server/edge/operatorRoutes.ts`

- L34 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `import { verifyPasswordBcryptOnly } from "../routes/helpers/passwordHelpers";`
- L79 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `if (!user?.password || !(await verifyPasswordBcryptOnly(String(password), user.password))) {`

### `server/edge/partyDeleteEnvelope.mjs`

- L45 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L47 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.beforeSha256 !== "string" ||`
- L50 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PartyDeleteRefusal("PHASE9_PARTY_DELETE_EVIDENCE_INVALID");`

### `server/edge/paymentApply.ts`

- L90 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: \`${v.voucherType} replayed from the factory LAN server\`,`

### `server/edge/paymentEnvelope.mjs`

- L70 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(voucher.notes !== null && !text(voucher.notes, 2000)) ||`
- L82 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PaymentRefusal("PHASE9_PAYMENT_EVIDENCE_INVALID");`
- L92 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PaymentRefusal("PHASE9_PAYMENT_EVIDENCE_INVALID");`
- L117 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L120 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PaymentRefusal("PHASE9_PAYMENT_EVIDENCE_INVALID");`
- L172 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L174 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.beforeSha256 !== "string" ||`
- L193 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const code = "PHASE9_PAYMENT_EDIT_EVIDENCE_INVALID";`
- L207 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `...followUp(evidence, FOLLOW_UP_FIELDS, "PHASE9_PAYMENT_DELETE_EVIDENCE_INVALID"),`

### `server/edge/paymentFollowUpApply.ts`

- L34 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PaymentDeleteEvidence,`
- L35 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PaymentEditEvidence,`
- L55 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9PaymentEditEvent = FollowUpEvent<Phase9PaymentEditEvidence>;`
- L56 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9PaymentDeleteEvent = FollowUpEvent<Phase9PaymentDeleteEvidence>;`

### `server/edge/paymentOutbox.ts`

- L18 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PaymentDeleteEvidence,`
- L19 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PaymentEditEvidence,`
- L22 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PaymentEvidence,`

### `server/edge/posOutbox.ts`

- L23 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PosSaleCancelEvidence,`
- L24 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PosSaleEditEvidence,`
- L25 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9PosSaleEvidence,`
- L69 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (evidence.lanInvoiceNumber !== invoice.number) throw new EdgeRefusal("PHASE9_POS_INVOICE_MISMATCH");`

### `server/edge/posSaleCancelApply.ts`

- L18 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { Phase9PosSaleCancelEvidence } from "./posSaleEnvelope.mjs";`

### `server/edge/posSaleEditApply.ts`

- L22 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { PHASE9_POS_NEGATIVE_CONFLICT, type Phase9PosSaleEditEvidence } from "./posSaleEnvelope.mjs";`

### `server/edge/posSaleEnvelope.mjs`

- L58 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");`
- L79 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L81 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== EDIT_FIELDS.join(",") ||`
- L84 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId !== "string" ||`
- L85 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length < 1 ||`
- L86 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length > 255 ||`
- L87 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUsername !== "string" ||`
- L88 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length < 1 ||`
- L89 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length > 255 ||`
- L90 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L94 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.voucherRef !== "object" ||`
- L95 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence.voucherRef).sort().join(",") !== "clientSaleId,voucherId" ||`
- L96 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.voucherRef.clientSaleId !== null &&`
- L97 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(typeof evidence.voucherRef.clientSaleId !== "string" || !UUID.test(evidence.voucherRef.clientSaleId))) ||`
- L100 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");`
- L118 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");`
- L156 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L158 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== CANCEL_FIELDS.join(",") ||`
- L161 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId !== "string" ||`
- L162 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length < 1 ||`
- L163 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length > 255 ||`
- L164 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUsername !== "string" ||`
- L165 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length < 1 ||`
- L166 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length > 255 ||`
- L167 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L171 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.voucherRef !== "object" ||`
- L172 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence.voucherRef).sort().join(",") !== "clientSaleId,voucherId" ||`
- L173 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.voucherRef.clientSaleId !== null &&`
- L174 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(typeof evidence.voucherRef.clientSaleId !== "string" || !UUID.test(evidence.voucherRef.clientSaleId))) ||`
- L177 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");`

### `server/edge/posSaleEnvelopeHelpers.mjs`

- L80 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");`
- L94 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L96 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== INPUT_FIELDS.join(",") ||`
- L100 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `!PAYMENT_TYPES.has(evidence.paymentAccountType) ||`
- L102 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId !== "string" ||`
- L103 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length < 1 ||`
- L104 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length > 255 ||`
- L105 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUsername !== "string" ||`
- L106 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length < 1 ||`
- L107 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length > 255 ||`
- L108 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L110 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.lanInvoiceNumber !== "string" ||`
- L112 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.currency !== "string" ||`
- L114 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.currency === "USD"`
- L115 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `? evidence.exchangeRate !== null`
- L116 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `: typeof evidence.exchangeRate !== "string" || !RATE.test(evidence.exchangeRate)) ||`
- L118 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(evidence.notes !== null && (typeof evidence.notes !== "string" || evidence.notes.length > 500)) ||`
- L120 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.items.length < 1 ||`
- L121 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.items.length > MAX_ITEMS`
- L123 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PosSaleRefusal("PHASE9_POS_EVIDENCE_INVALID");`
- L134 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `paymentAccountType: evidence.paymentAccountType,`

### `server/edge/pressingApply.ts`

- L95 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_PRESSING_REQUEST_ID_DIVERGED", { cloudConfirmationId: prior.id });`
- L140 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_PRESSING_ALREADY_CONFIRMED", {`

### `server/edge/pressingEnvelope.mjs`

- L52 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L60 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId !== "string" ||`
- L62 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length > 255 ||`
- L64 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.referenceNumber !== "string" ||`
- L66 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.referenceNumber !== evidence.referenceNumber.toUpperCase() ||`
- L68 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.timezoneName !== "string" ||`
- L69 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.timezoneName.length < 1 ||`
- L70 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.timezoneName.length > 80 ||`
- L71 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.confirmedAt !== "string" ||`
- L74 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `new Date(evidence.confirmedAt).toISOString() !== evidence.confirmedAt ||`
- L75 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.deviceCapturedAt !== null &&`
- L76 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(typeof evidence.deviceCapturedAt !== "string" ||`
- L79 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `new Date(evidence.deviceCapturedAt).toISOString() !== evidence.deviceCapturedAt))`
- L81 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PressingRefusal("PHASE9_PRESSING_EVIDENCE_INVALID");`

### `server/edge/pressingOutbox.ts`

- L17 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { phase9PressingEnvelope, type Phase9PressingEvidence } from "./pressingEnvelope.mjs";`
- L25 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `// Validate before running ANY database statement; invalid evidence must`

### `server/edge/purchaseEditEnvelope.mjs`

- L48 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9PurchaseEditRefusal("PHASE9_PURCHASE_EDIT_EVIDENCE_INVALID");`
- L62 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L64 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.beforeSha256 !== "string" ||`

### `server/edge/receivingEnvelope.mjs`

- L109 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9ReceivingRefusal("PHASE9_RECEIVING_EVIDENCE_INVALID");`
- L120 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9ReceivingRefusal("PHASE9_RECEIVING_EVIDENCE_INVALID");`
- L126 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9ReceivingRefusal("PHASE9_RECEIVING_EVIDENCE_INVALID");`
- L137 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9ReceivingRefusal("PHASE9_RECEIVING_EVIDENCE_INVALID");`
- L163 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L165 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== INPUT_FIELDS.join(",") ||`
- L170 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId !== "string" ||`
- L171 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length < 1 ||`
- L172 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length > 255 ||`
- L173 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUsername !== "string" ||`
- L174 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length < 1 ||`
- L175 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length > 255 ||`
- L176 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L179 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.lineDigest !== "string" ||`
- L181 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.mode !== "create" && evidence.mode !== "edit")`
- L183 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9ReceivingRefusal("PHASE9_RECEIVING_EVIDENCE_INVALID");`

### `server/edge/receivingOutbox.ts`

- L16 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9ReceivingEvidence,`

### `server/edge/stageEvents.mjs`

- L31 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!sameEvidence(existing.rows[0], event)) throw new Phase9StageConflict("EDGE_EVENT_DIVERGENT_REPLAY");`

### `server/edge/stockEnvelope.mjs`

- L72 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L74 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== INPUT_FIELDS.join(",") ||`
- L79 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId !== "string" ||`
- L80 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length < 1 ||`
- L81 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length > 255 ||`
- L82 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUsername !== "string" ||`
- L83 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length < 1 ||`
- L84 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length > 255 ||`
- L85 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L87 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.direction !== "add" && evidence.direction !== "subtract") ||`
- L91 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `evidence.occurredAt.slice(0, 10) !== evidence.businessDate`
- L93 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9StockRefusal("PHASE9_STOCK_EVIDENCE_INVALID");`
- L136 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L138 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== TRANSFER_FIELDS.join(",") ||`
- L142 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.sourceLocationId !== null && !ref(evidence.sourceLocationId)) ||`
- L143 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUserId !== "string" ||`
- L144 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length < 1 ||`
- L145 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUserId.length > 255 ||`
- L146 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.actorUsername !== "string" ||`
- L147 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length < 1 ||`
- L148 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.actorUsername.length > 255 ||`
- L149 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L152 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(evidence.notes !== null && (typeof evidence.notes !== "string" || evidence.notes.length > 2000)) ||`
- L153 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `typeof evidence.optional !== "boolean" ||`
- L154 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.allowNegativeInventory !== "boolean" ||`
- L156 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.items.length < 1 ||`
- L157 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.items.length > 1000`
- L159 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9StockRefusal("PHASE9_STOCK_EVIDENCE_INVALID");`
- L173 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9StockRefusal("PHASE9_STOCK_EVIDENCE_INVALID");`

### `server/edge/stockItemEditApply.ts`

- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockItemEditEvidence,`

### `server/edge/stockItemEditEnvelope.mjs`

- L132 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L134 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== FIELDS.join(",") ||`
- L139 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L144 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.changes.length < 1 ||`
- L145 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `evidence.changes.length > MAX_CHANGES`
- L147 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9StockItemEditRefusal("PHASE9_STOCK_ITEM_EDIT_EVIDENCE_INVALID");`
- L152 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!parsed) throw new Phase9StockItemEditRefusal("PHASE9_STOCK_ITEM_EDIT_EVIDENCE_INVALID");`
- L157 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (seen.has(key)) throw new Phase9StockItemEditRefusal("PHASE9_STOCK_ITEM_EDIT_EVIDENCE_INVALID");`

### `server/edge/stockItemLifecycleApply.ts`

- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockItemCreateEvidence,`
- L23 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockItemDeleteEvidence,`
- L42 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9StockItemCreateEvent = LifecycleEvent<Phase9StockItemCreateEvidence>;`
- L43 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9StockItemDeleteEvent = LifecycleEvent<Phase9StockItemDeleteEvidence>;`

### `server/edge/stockItemLifecycleEnvelope.mjs`

- L59 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId === "string" &&`
- L108 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L110 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== fields.join(",") ||`
- L115 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9StockItemLifecycleRefusal("PHASE9_STOCK_ITEM_CREATE_EVIDENCE_INVALID");`
- L118 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!parsed) throw new Phase9StockItemLifecycleRefusal("PHASE9_STOCK_ITEM_CREATE_EVIDENCE_INVALID");`
- L135 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence !== "object" ||`
- L137 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `Object.keys(evidence).sort().join(",") !== fields.join(",") ||`
- L142 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9StockItemLifecycleRefusal("PHASE9_STOCK_ITEM_DELETE_EVIDENCE_INVALID");`

### `server/edge/stockOutbox.ts`

- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockAdjustEvidence,`
- L23 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferEvidence,`
- L25 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { phase9StockItemEditEnvelope, type Phase9StockItemEditEvidence } from "./stockItemEditEnvelope.mjs";`
- L29 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockItemDeleteEvidence,`
- L39 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferEditEvidence,`
- L40 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferFinalizeEvidence,`
- L41 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferRevisionEvidence,`
- L42 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferRevisionReviewEvidence,`
- L57 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `// Validate before any statement: invalid evidence aborts the adjustment.`

### `server/edge/stockOutboxHelpers2.ts`

- L5 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { phase9StockItemCreateEnvelope, type Phase9StockItemCreateEvidence } from "./stockItemLifecycleEnvelope.mjs";`

### `server/edge/stockTransferApply.ts`

- L18 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { PHASE9_STOCK_NEGATIVE_CONFLICT, type Phase9StockTransferEvidence } from "./stockEnvelope.mjs";`
- L91 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_STOCK_TRANSFER_INVALID", { reason: "source-equals-destination" });`
- L114 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict(PHASE9_STOCK_NEGATIVE_CONFLICT, { reason: error.message });`
- L116 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_STOCK_TRANSFER_SCOPE_INVALID", { reason: error.message });`

### `server/edge/stockTransferWorkflowApply.ts`

- L155 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict("PHASE9_STOCK_TRANSFER_REVISION_STATUS", { reason: (error as Error).message });`

### `server/edge/stockTransferWorkflowApplyHelpers.ts`

- L12 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferEditEvidence,`
- L13 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferFinalizeEvidence,`
- L14 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferRevisionEvidence,`
- L15 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type Phase9StockTransferRevisionReviewEvidence,`
- L37 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9StockTransferEditEvent = Phase9WorkflowEvent<Phase9StockTransferEditEvidence>;`
- L39 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9StockTransferFinalizeEvent = Phase9WorkflowEvent<Phase9StockTransferFinalizeEvidence>;`
- L41 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9StockTransferRevisionEvent = Phase9WorkflowEvent<Phase9StockTransferRevisionEvidence>;`
- L43 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type Phase9StockTransferRevisionReviewEvent = Phase9WorkflowEvent<Phase9StockTransferRevisionReviewEvidence>;`
- L196 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9EventConflict(code, { reason: error.message });`

### `server/edge/stockTransferWorkflowEnvelope.mjs`

- L63 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId === "string" &&`
- L113 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof value.notes !== "string" ||`
- L114 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `value.notes.length > 5000 ||`
- L147 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const code = "PHASE9_STOCK_TRANSFER_EDIT_EVIDENCE_INVALID";`
- L165 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const code = "PHASE9_STOCK_TRANSFER_FINALIZE_EVIDENCE_INVALID";`
- L232 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const code = "PHASE9_STOCK_TRANSFER_REVISION_EVIDENCE_INVALID";`
- L248 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const code = "PHASE9_STOCK_TRANSFER_REVISION_REVIEW_EVIDENCE_INVALID";`
- L253 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.decision !== "approve" && evidence.decision !== "reject") ||`
- L255 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.decision === "approve" && evidence.reason !== null)`

### `server/edge/supplierEnvelope.mjs`

- L77 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId === "string" &&`
- L103 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9SupplierRefusal("PHASE9_SUPPLIER_CREATE_EVIDENCE_INVALID");`
- L140 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9SupplierRefusal("PHASE9_SUPPLIER_UPDATE_EVIDENCE_INVALID");`

### `server/edge/syncControl.mjs`

- L43 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof input.reason !== "string" ||`
- L44 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `input.reason.trim().length < 10`
- L51 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `[input.siteId, input.action, input.operatorName.trim(), input.reason.trim()]`

### `server/edge/voucherPosting.ts`

- L85 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `// without the receipt is ambiguous and must NOT be silently acknowledged.`

### `server/edge/voucherReversalEnvelope.mjs`

- L56 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `throw new Phase9VoucherReversalRefusal("PHASE9_VOUCHER_REVERSAL_EVIDENCE_INVALID");`
- L78 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.requestId !== "string" ||`
- L80 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `typeof evidence.beforeSha256 !== "string" ||`
- L82 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.mode !== "reverse" && evidence.mode !== "exact") ||`
- L86 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `(evidence.mode === "reverse" ? !text(r.reason, 2000) : r.reason !== null) ||`

### `server/lib/aiActionPermission.ts`

- L31 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export async function requireAIActionPermission(req: Request, actionType: AIActionType): Promise<Denial | null> {`

### `server/lib/clusterJobLease.ts`

- L96 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ClusterLeaseOutcome = { ran: true } | { ran: false; reason: "held_elsewhere" | "lease_unavailable" };`

### `server/lib/githubPush.ts`

- L132 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { success: false, error: "Permission denied. Ensure your token has the required repository write scope." };`

### `server/lib/inventoryPnlAccounts.ts`

- L22 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return name === "credit note - customer return" || name === "stock adjustment (production/consumption)";`

### `server/lib/logger.ts`

- L135 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (denied?.reason === "SESSION_REQUIRED" && denied.path === "/api/auth/me") return "debug";`

### `server/lib/loggerHelpers.ts`

- L146 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `return \`Access to ${String(denied.path || "the requested page")} was denied because ${denied.reason === "SESSION_REQUIRED" ? "an active session was required" : "access was not permitted"}\`;`

### `server/lib/logRedaction.ts`

- L2 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/(?:password|passwd|secret|token|otp|verificationcode|authorization|cookie|session|csrf|api[-_]?key|private[-_]?key|credential)/i;`

### `server/lib/operationalAlerts.ts`

- L89 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const key = \`dependency-failure:${dependency.name}\`; activeKeys.add(key); activate({ key, title: \`External dependency failures: ${dependency.name}\`, severity: "warning", observed: dependency.failures, threshold: limit, action: "Confirm `

### `server/lib/operationalEvents.ts`

- L4 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type OperationalEventCategory = "error" | "bandwidth" | "integrity";`
- L5 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type OperationalEventSeverity = "info" | "warning" | "critical";`

### `server/lib/permissionMiddleware.ts`

- L191 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `/** Permission key attached to \`requirePermission\` guards so the route access manifest can verify it. */`
- L192 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const REQUIRED_PERMISSION_METADATA = "requiredPermission";`
- L201 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function requirePermission(key: string, permType: PermMiddlewareType = "module") {`
- L214 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `{ [REQUIRED_PERMISSION_METADATA]: key }`
- L219 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return requirePermission(pageKey, "page");`
- L223 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return requirePermission(actionKey, "action");`
- L227 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return requirePermission(fieldKey, "sensitive");`
- L231 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return requirePermission(exportKey, "export");`
- L234 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function requirePosCapability(permissionKey: string) {`
- L235 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return requirePermission(permissionKey, "pos");`

### `server/lib/ticketCollaborationService.ts`

- L38 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eventType:supportTicketEvents.eventType,reason:supportTicketEvents.reason,`
- L47 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (typeof body !== "string" || body.trim().length < 1 || body.length > 10000) throw new Error("TICKET_INVALID_COMMENT");`
- L50 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!canPerformTicketAction(actor,ticket,"comment")) throw new Error("TICKET_ACTION_DENIED");`
- L55 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `companyId:actor.companyId,ticketId,actorId:actor.userId,eventType:"comment_added",`
- L60 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `eventType:"ticket_comment",payload:{actorId:actor.userId,commentId:comment.id},`
- L72 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if(!canPerformTicketAction(actor,ticket,"comment")) throw new Error("TICKET_ACTION_DENIED");`

### `server/lib/ticketEvidenceValidation.ts`

- L2 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type TicketEvidenceMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";`

### `server/lib/ticketPolicy.ts`

- L7 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type TicketAction = "view" | "comment" | "start" | "seen" | "finalize" | "reopen" | "assign" | "manage" | "export";`
- L61 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (action === "finalize" && !details.resolutionNote?.trim()) throw new Error("TICKET_RESOLUTION_REQUIRED");`
- L62 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `if (action === "reopen" && !details.reason?.trim()) throw new Error("TICKET_REOPEN_REASON_REQUIRED");`

### `server/lib/ticketService.ts`

- L53 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `await requireActiveCompanyUser(tx, actor.companyId, input.assignedTo);`
- L154 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `resolutionNote: defined(details.resolutionNote, "ticket resolution note").trim(),`
- L171 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `? defined(details.reason, "ticket reopen reason").trim()`
- L173 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `? defined(details.resolutionNote, "ticket resolution note").trim()`

### `server/lib/trackingProviders/cmaPublicProvider.ts`

- L2 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* cmaPublicProvider.ts — CMA CGM public tracking (no credentials required).`

### `server/lib/trackingProviders/maerskPublicProvider.ts`

- L2 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `* maerskPublicProvider.ts — Maersk public tracking (no credentials required).`

### `server/middleware/permissionResponseObserver.ts`

- L30 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"PERMISSION_REQUIRED",`
- L41 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"PRIVILEGED_MAINTENANCE_PERMISSION_REQUIRED",`

### `server/middleware/permissionsV2Enforcement.ts`

- L79 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: "Permissions could not be verified. Try again shortly.",`

### `server/middleware/posCapabilityScope.ts`

- L5 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import { requirePosCapability } from "../lib/permissionMiddleware";`
- L87 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `await requirePosCapability(permissionKey)(req, res, () => {`

### `server/middleware/posCustomerPermission.ts`

- L9 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export async function requirePosCustomerPermission(req: Request, res: Response, next: NextFunction): Promise<void> {`

### `server/middleware/posOperationalPermissionScope.ts`

- L237 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (requiredLocationId && !(await validateAssignedLocation(context, requiredLocationId))) {`

### `server/middleware/posSaleEditWindow.ts`

- L101 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: eligibility.reason === "disabled" ? posDaybookEditMessages.disabled : posDaybookEditMessages.date,`

### `server/middleware/retailManualVoucherBoundary.ts`

- L141 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `"Retail system journals, adjustment/credit-note and Transfer Order vouchers cannot be created manually.",`
- L180 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* Must be installed before every voucher, voucher-entry, credit-note and`

### `server/middleware/sharedFactoryAccessBoundaryHelpers.ts`

- L68 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (value === "credit note" || value === "debit note") {`

### `server/offline/browserSync/browserDeliveryGuard.ts`

- L15 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `/** The evidence builders must never silently drop a requested side effect. */`
- L93 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (sale.rows.length) throw new BrowserSyncRefusal("OFFLINE_BROWSER_SALE_UNCONFIRMED", 409);`

### `server/offline/browserSync/browserFactoryScanApply.ts`

- L13 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const held = (reason: string) => new Phase9EventConflict("PHASE9_BROWSER_FACTORY_SCAN_REVIEW_REQUIRED", { reason });`

### `server/offline/browserSync/browserReceivingSnapshot.ts`

- L107 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const held = (reason: string) => new Phase9EventConflict("PHASE9_BROWSER_RECEIVING_REVIEW_REQUIRED", { reason });`
- L205 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ReceivingEvidence = Pick<Phase9ReceivingEvent["payload"], "containerId" | "locationId" | "offloadDate"> & {`
- L236 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hasReceivingEvidence(p)) throw new BrowserSyncRefusal("OFFLINE_BROWSER_RECEIVING_RECEIPT_MISMATCH", 500);`

### `server/offline/browserSync/browserRentalReceiptApply.ts`

- L20 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const held = (reason: string) => new Phase9EventConflict("PHASE9_BROWSER_RENT_RECEIPT_REVIEW_REQUIRED", { reason });`

### `server/offline/browserSync/browserRentalReceiptProtocol.ts`

- L13 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `p.businessDate!==receipt.paymentDate || hashEvidence(p)!==event.payloadSha256) {`

### `server/offline/pcLocal/pcCapture.ts`

- L45 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `* Receipt evidence) must not commit: it would never reach the cloud and the`

### `server/runtimeHealthGuard.mjs`

- L68 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!hasDatabaseConfig) return { ok: false, reason: "database configuration missing" };`

### `server/schema/migrationRegistry.mjs`

- L108 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (end < 0) throw new Error(\`${file}: unterminated comment\`);`

### `server/schema/schemaCatalog.mjs`

- L83 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `AND ${notExtensionMember("pg_type", "t.oid")}\`,`

### `server/schema/schemaCatalogHelpers.mjs`

- L124 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `e.comment === a.comment &&`
- L133 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `e.comment === a.comment &&`
- L144 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `e.comment === a.comment &&`

### `server/security/access/manifestAccessBoundary.ts`

- L9 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `*   4. checks every required permission key,`
- L101 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (rule.reason === "global-export-center") {`
- L102 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `logDenial(req, access, context, "operational_permission_denied", "GLOBAL_EXPORT_DEVELOPER_REQUIRED");`
- L119 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (rule.reason === "global-export-center" && hasRolePermission(context.role, "company.admin")) {`
- L134 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `logDenial(req, access, context, "operational_permission_denied", "GLOBAL_EXPORT_ADMIN_SCOPE_REQUIRED");`

### `server/security/access/offlinePageReadPolicy.ts`

- L100 P6 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/(?:^|\/)(?:[^/]*(?:password|credential|secret|token|api[-_]?key|private[-_]?key|session|auth|permission|role|user[-_]?access|whatsapp|webhook|integration|screen[-_]?feed|notification|email|sms)[^/]*|users?|admin|developer|settings|config|a`

### `server/security/access/routeAccessManifest.ts`

- L34 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type PermissionRequirement,`

### `server/security/access/routeAccessManifestHelpers.ts`

- L7 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CompanyRoleReason,`
- L26 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export interface PermissionRequirement {`
- L41 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `permission: "none" | ReadonlyArray<string | PermissionRequirement>;`
- L52 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export function permissionKeyOf(entry: string | PermissionRequirement): string {`

### `server/security/access/validateRouteAccessRule.ts`

- L117 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export const COMPANY_ROLE_REASONS = ["operational-task", "global-export-center"] as const;`
- L119 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CompanyRoleReason = (typeof COMPANY_ROLE_REASONS)[number];`
- L154 P6 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `const extra = Object.keys(rest).filter((key) => key !== "reason");`
- L220 P6 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `problems.push(\`${where}: roles.company.reason must be one of ${COMPANY_ROLE_REASONS.join(", ")}\`);`

### `server/startup/posJnahPrepaidPlan.ts`

- L23 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!condition) throw new Error("POS_JNAH_RENT_REWORK_REFUSED_" + reason);`

### `server/storage/company-deletion.ts`

- L203 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!actor.confirmedCompanyCode || actor.confirmedCompanyCode !== String(company.rows[0].code)) {`

### `server/storage/getAllEmployees.ts`

- L171 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `message: "Employee or linked account has a non-zero balance. Admin confirmation required.",`

### `server/storage/stock-ops/createStockAdjustmentTx.ts`

- L50 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.values({ voucherId, locationId, adjustmentType: storedAdjustmentType ?? adjustmentType, notes })`

### `server/storage/stock-ops/createStockTransfer.ts`

- L137 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes.trim() ||`

### `server/storage/stock-ops/replaceStockAdjustmentItems.ts`

- L136 P3 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `.set({ locationId, adjustmentType, notes })`

### `server/storage/stock-ops/updateStockTransfer.ts`

- L270 P3 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `notes.trim() ||`

### `server/types/expressRequestSession.d.ts`

- L49 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `/** Unix timestamp (ms) when user last confirmed their password via POST /api/auth/confirm-password */`
- L50 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `passwordConfirmedAt?: number;`

### `shared/accessControlV2.ts`

- L153 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type AccessControlDecisionReason =`
- L194 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { allowed: false, reason: "invalid_company_scope" };`
- L221 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { allowed: input.userDecision === "allow", reason: "user_override" };`
- L224 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `return { allowed: input.roleDecision === "allow", reason: "role_override" };`

### `shared/closedPosPriceCorrection.ts`

- L14 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type ClosedPosPriceEvidence = {`

### `shared/closedPosSaleCorrection.ts`

- L92 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* sale without exact relief evidence; it cannot be used for a stock correction. */`

### `shared/containerBaleAssignment.ts`

- L29 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type BaleAssignmentRejectionReason,`

### `shared/containerBaleAssignmentHelpers.ts`

- L5 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type BaleAssignmentRejectionReason =`

### `shared/containerCustomerAllocation.ts`

- L29 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type AllocationRejectionReason,`

### `shared/containerCustomerAllocationHelpers.ts`

- L3 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type AllocationRejectionReason =`
- L138 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "INVALID_QUANTITY",`

### `shared/createOnlyRolePolicy.ts`

- L74 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export const CREATE_ONLY_VERIFIED_CREATE_SIGNATURES = {`
- L90 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export type CreateOnlyVerifiedCreateName = keyof typeof CREATE_ONLY_VERIFIED_CREATE_SIGNATURES;`
- L92 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `const VERIFIED_SIGNATURES: ReadonlySet<string> = new Set(Object.values(CREATE_ONLY_VERIFIED_CREATE_SIGNATURES).flat());`
- L95 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return typeof name === "string" && Object.prototype.hasOwnProperty.call(CREATE_ONLY_VERIFIED_CREATE_SIGNATURES, name);`
- L99 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `export function isCreateOnlyVerifiedSignature(method: string, path: string): boolean {`
- L100 P7 S? — Potential security or signed evidence; preserve pending ownership/contract review. `return VERIFIED_SIGNATURES.has(\`${method.toUpperCase()} ${path}\`);`

### `shared/effectivePermissions.ts`

- L30 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type AccessControlDecisionReason,`
- L203 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `proposedReason: "invalid_company_scope",`

### `shared/factoryBaleRemovalDescription.ts`

- L3 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `* Generic system-generated audit reasons are not user-entered explanations.`
- L31 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `const explanation = (reason || "").trim();`

### `shared/factoryLostBales.ts`

- L10 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(500).optional(),`
- L21 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(500).optional(),`
- L24 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type FactoryLostBaleConfirm = z.infer<typeof factoryLostBaleConfirm>;`

### `shared/factoryMasterBaleContracts.ts`

- L16 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `const notes = z.string().trim().max(1000).optional();`

### `shared/factoryRefSacContracts.ts`

- L24 P2 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(1).max(500),`

### `shared/factoryRefSacReportMath.ts`

- L116 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type RefSacSaleEvidence = Omit<RefSacSaleRow, "reconciliation"> & {`

### `shared/factoryRefStockTransfer.ts`

- L10 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().trim().max(500).optional(),`
- L16 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type FactoryTransferConfirm = z.infer<typeof factoryTransferConfirm>;`

### `shared/netPositionWorkbook.ts`

- L240 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `overview.getRow(noteRow - 1).height = Math.max(28, Math.ceil(note.length / 130) * 16);`

### `shared/permissionPageCatalog.ts`

- L118 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `typeof (item as { reason?: unknown }).reason === "string" &&`
- L119 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `(item as { reason: string }).reason.length > 10`

### `shared/posDaybookEditPolicy.ts`

- L4 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reason: "enabled" | "disabled" | "view-only" | "outside-window" | "invalid-date" | "future-date";`
- L25 P5 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (original === null || today === null) return { allowed: false, reason: "invalid-date" };`

### `shared/productionTargetBonusCategoryAttribution.ts`

- L29 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CategoryEvidenceIssue =`
- L60 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type ValidBale = CategoryEvidenceBale & { workerId: number; categoryKey: string; categoryLabel: string };`
- L61 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type EvidenceContext = {`

### `shared/productionTargetBonusCategoryCalculation.ts`

- L5 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `type CategoryWorkerEvidence, type CategoryEvidenceIssue } from "./productionTargetBonusCategoryAttribution";`
- L22 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CategoryBonusBlockReason =`
- L112 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (worker.dailyTargetBales === null) reasons.add("NO_DAILY_TARGET");`
- L114 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasons.add("INVALID_DAILY_TARGET");`
- L115 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (worker.status === "Absent") reasons.add("WORKER_ABSENT");`
- L121 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!allocated.length) reasons.add("MISSING_CATEGORY_ALLOCATION");`
- L123 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (creditedSum !== worker.creditedBales) reasons.add("CREDIT_MISMATCH");`
- L129 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (allocated.length && splitIssue) reasons.add("ALLOCATION_MISMATCH");`
- L133 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (historical && historical.creditedBales !== cat.creditedBales) reasons.add("CREDIT_MISMATCH");`
- L149 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasons.add("MISSING_CATEGORY_RATE");`
- L154 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `reasons.add("INVALID_CATEGORY_RATE");`

### `shared/productionTargetBonusWeeklyCalculation.ts`

- L12 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `| "MISSING_FROZEN_EVIDENCE"`
- L155 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!day.captured) global.add("MISSING_FROZEN_EVIDENCE");`
- L156 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!day.verified || day.issues.length) global.add("AMBIGUOUS_FROZEN_EVIDENCE");`
- L158 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `day.sourceBales !== day.creditedBales) global.add("AMBIGUOUS_FROZEN_EVIDENCE");`
- L176 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (!validCredit(person.creditedBales)) entry.reasons.add("INVALID_DAILY_CREDIT");`
- L183 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (person.creditedBales !== 0) entry.reasons.add("ABSENT_WITH_PRODUCTION");`
- L188 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `entry.reasons.add(person.targetBales === null ? "NO_DAILY_TARGET" : "INVALID_DAILY_TARGET");`
- L203 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `entry.reasons.add("INVALID_DAILY_CREDIT");`
- L214 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (categoriesCredited !== person.creditedBales) entry.reasons.add("INVALID_DAILY_CREDIT");`
- L222 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `if (summedDayCredits !== day.creditedBales) global.add("AMBIGUOUS_FROZEN_EVIDENCE");`

### `shared/reportBuilder/baselineCommands.ts`

- L51 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `confirmSameScopeAndBasis: z.literal(true),`

### `shared/reportBuilder/generationCommands.ts`

- L2 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `import type { QualityEvidence } from "./quality";`

### `shared/reportBuilder/manualInputs.ts`

- L48 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reason: z.string().trim().min(1).max(1000),`

### `shared/reportBuilder/operationalConfig.ts`

- L41 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `coverageConfirmed: z.literal(true),`

### `shared/reportBuilder/quality.ts`

- L13 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type QualityEvidence = z.output<typeof qualityEvidenceSchema>;`
- L14 P4 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `/** Only evidence persisted by the mandatory server-side gate is authoritative.`
- L82 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `(quality.data.warningCount === 0 || expected.acknowledgeWarnings)`

### `shared/reportBuilder/templateCommands.ts`

- L32 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `acknowledgeWarnings: z.boolean().default(false),`

### `shared/reportBuilder/worksheetFormatting.ts`

- L88 P4 C/E? — Check whether redundant acknowledgement or independent evidence; collapse only redundant gate. `reviewedOmissions: z.literal(true),`

### `shared/retailOnlineOrderStaffContract.ts`

- L12 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `reason: z.string().trim().max(500).optional(),`
- L14 P5 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `.refine((input) => input.decision === "approved" || !!input.reason, { message: "A reason is required for release." });`

### `shared/schema/containersHelpers.ts`

- L205 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`

### `shared/schema/cost-centers.ts`

- L167 P7 B/R/E? — Possible reason/evidence requirement; trace UI and API; generate truthful standard note for routine case only; retain substantive evidence. `reasonCheck: check("cost_center_source_overrides_reason_ck", sql\`length(btrim(${t.reason})) >= 3\`),`

### `shared/schema/erp/ai.ts`

- L29 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `status: varchar("status", { length: 20 }).default("confirmed"),`

### `shared/schema/erp/documents.ts`

- L120 P7 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `shared/schema/erp/parties.ts`

- L152 P7 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `legalName: z.string().min(1, "Legal name is required"),`

### `shared/schema/erp/stock-movements.ts`

- L208 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`
- L226 P3 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `shared/schema/erp/vouchers.ts`

- L88 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `legalName: z.string().min(1, "Legal name is required"),`
- L212 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type InsertCreditNoteItem = z.infer<typeof insertCreditNoteItemSchema>;`
- L213 P4 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type CreditNoteItem = typeof creditNoteItems.$inferSelect;`
- L232 P4 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `shared/schema/factory/customer-orders-helpers.ts`

- L89 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `containerNotes: z.string().optional().nullable(),`

### `shared/schema/factory/dispatch-recode.ts`

- L51 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`
- L73 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`
- L169 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`

### `shared/schema/factory/loading-shipping.ts`

- L154 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().optional().nullable(),`
- L237 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().nullable().optional(),`
- L271 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `note: z.string().nullable().optional(),`

### `shared/schema/factory/pos-transport.ts`

- L69 P5 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`

### `shared/schema/factory/pressing-machine-tracking.ts`

- L120 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `confirmedAtSource: varchar("confirmed_at_source", { length: 20 }).notNull().default("server"),`
- L136 P2 S? — Potential security or signed evidence; preserve pending ownership/contract review. `sessionIdentityFk: foreignKey({ name: "factory_pressing_confirmations_session_identity_fk", columns: [t.companyId, t.sessionId, t.machineId, t.assignmentId, t.userId], foreignColumns: [factoryPressingSessions.companyId, factoryPressingSessi`
- L208 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `export type FactoryPressingConfirmation = typeof factoryPressingConfirmations.$inferSelect;`

### `shared/schema/factory/production.ts`

- L231 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional(),`

### `shared/schema/factory/raw-stock-commissions.ts`

- L21 P2 B/U — Context candidate; preserve until owning workflow establishes mandatory interaction and phase disposition. `fxRateConfirmed: boolean("fx_rate_confirmed").notNull().default(false),`

### `shared/schema/factory/suppliers-containers-helpers.ts`

- L92 P2 O? — Potential optional field; retain optional actual data; no mandatory reason change without call-site evidence. `notes: z.string().optional().nullable(),`

