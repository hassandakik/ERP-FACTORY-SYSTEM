# Confirmation simplification — Phase 1 source audit and implementation checklist

Baseline: `870c9d635d5772224390b84d315239a2c28071ac` (main at branch creation, 2026-12-21).

Status: **full application source sweep and action-level implementation checklist recorded; semantic coverage remains provisional**. This is a static GitHub audit, with no production changes, merge, deployment or CI execution.

## Scope and coverage

- GitHub code search used 40 queries across client pages, shared components, server routes/services and shared schemas. Searched for reason/notes/evidence checks, required text, promptText, requirePhrase, typed confirmation, literal true validation, checkbox gates, trim/length, deletion and password checks.
- Search results were deduplicated and each of 729 candidate TypeScript/JavaScript files was fetched at the immutable baseline SHA (345 client, 366 server, 18 shared). All candidate file reads succeeded. 272 had one or more textual markers on the pinned source; markers are not counts of dialogs or requirements.
- Search results initially had stale hits and caps. The subsequent pinned tree subdivision resolved source coverage: 9,613 application files plus 206 migration/native files read successfully, 1,888 files with candidate markers, 5,251 marker lines. Every application blob SHA matches the pinned tree. See [full sweep and census](confirmation-sweep-index.md) for evidence and per-file dispositions.
- The whole application source census is complete. The 64 manually reviewed action groups and conservative full marker register are implementation inputs. Semantic review of unresolved markers, dynamic/custom gates, call sites and UI-to-service mapping is required before any behavior change; Phase 8 repeats the sweep against final implementation.

## Classification and handling

| Code | Meaning and decision |
| --- | --- |
| R | Routine audit reason; generate an accurate action-specific note when the user clicks Confirm. Never claim a fact that the UI cannot establish. |
| C | Extra checkbox; consolidate redundant acknowledgement into one explicit Confirm after displaying consequences. Keep real independent attestations. |
| P | Typed phrase; assess whether it is a routine UI acknowledgement or sensitive authorization. Supply existing fixed protocol value only for approved routine actions after user confirms. |
| D | Required actual data such as date, cost, amount or selected record. Preserve. |
| E | Substantive business evidence, exceptional rationale or factual attestation. Preserve. |
| S | Security, authorization, privileged operation or high-risk protection. Preserve. |
| O | Optional or ordinary input. No change. |
| B | Backend contract candidate; retain existing validation and link to owning UI before changing. |
| U | Unresolved candidate; inspect context before implementation. |
| DONE | Previously simplified and verified at baseline. |

## Implementation checklist

Each row is a proposed decision. It is not permission to remove backend controls, invent evidence, or bypass authorization. For mixed classifications, only generic acknowledgement is a simplification candidate. Paths are exact baseline paths.

| Phase | Page and action | Classification | Proposed change / safeguards | Source paths |
| --- | --- | --- | --- | --- |
| 2 | Dispatch comparison — Finalize combined invoice | R+C | Confirm displayed trip charges and no duplicate receivable in one deliberate click; keep signed fingerprint and duplicate-posting protections. | `client/src/pages/factory/loading-dispatch-compare/FactoryDispatchCombinedInvoicePanel.tsx` |
| 2 | Dispatch trips — Financial posting and reversal | R+C | One Confirm after exact financial preview; automatic reversal audit reason; keep posting and reversal permission, idempotency and fingerprint. | `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchPostingPanel.tsx`<br>`client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchPosting.ts` |
| 2 | Dispatch trips — Delete dispatch | R | Confirm deletion with standard audit reason; preserve allowed status and scan checks. | `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchPageHeaderSection.tsx` |
| 2 | Dispatch trips — Reopen dispatch | R | Confirm reopen; keep supervisor and posted-trip restrictions. | `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchLifecycle.tsx`<br>`client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchLifecycleState.ts` |
| 2 | Dispatch trips — Close with discrepancies | E | Retain actual discrepancy explanation and supervisor decision; no fabricated physical verification. | `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchLifecycleDialog.tsx`<br>`client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchLifecycleState.ts` |
| 2 | Dispatch scanner — Remove single scan or selected scans | R | Confirm selected references; automatic audit note; retain permission, pending scans and history. | `client/src/pages/factory/loading-dispatch/FactoryLoadingDispatchScanner.tsx`<br>`client/src/pages/factory/loading-dispatch/useFactoryLoadingDispatchScannerState.ts` |
| 2 | Dispatch batch detail — Reopen dispatched ride | R | Confirm with auto reopen note; keep admin authorization. | `client/src/pages/factory/factorydispatchbatchdetail/FactoryDispatchReopenRideDialog.tsx` |
| 2 | Finalized sales — Return chosen bales | R+C | Confirm selected return and preview; keep eligibility, valuation, credit and stock transactions. | `client/src/pages/factory/others/FactoryFinalizedSaleReturns.tsx`<br>`client/src/pages/factory/others/useFactoryFinalizedSaleReturnsState.ts` |
| 2 | Finalized sale return import — Post selected imported returns | R+C | Confirm exact reviewed selection; keep customer, preview, quantity and return validation. | `client/src/pages/factory/others/FinalizedSaleReturnImport.tsx`<br>`client/src/pages/factory/others/useFinalizedSaleReturnImportState.ts` |
| 2 | Finalized invoice detail — Correct container reference | E+C | Keep real reference and physical verification; combine affirmative checkbox only if confirmation wording captures the fact. | `client/src/pages/factory/invoice-detail-bilingual/FinalizedContainerReferenceDialog.tsx` |
| 2 | Bales history — Bulk bale removal | R+S | Review standard reason; retain real supervisor password and selection/stock safeguards. | `client/src/pages/factory/baleshistory/useBalesHistoryUiState.ts`<br>`client/src/pages/factory/baleshistory/BalesHistoryBulkActions.tsx`<br>`client/src/pages/factory/baleshistory/BalesHistorySection.tsx`<br>`client/src/pages/factory/baleshistory/useBalesHistoryBulkMutations.ts` |
| 2 | Barcode lookup — Restore deleted bale | R+E | Keep reconstruction evidence, existing-stock confirmation and identity; simplify generic reason only after review. | `client/src/pages/barcodelookup/BarcodeAdminDialogs.tsx` |
| 2 | Factory location inventory — Delete empty location | P | Verify correct Factory dialog; show location and consequences in Confirm; keep empty-location validation. | `client/src/pages/location-inventory/RenameLocationDialog.tsx`<br>`client/src/pages/factory/factory-location-inventory/dialogs/RenameLocationDialog.tsx` |
| 2 | Production Targets — Reverse weekly bonus payment | R+D | Keep reversal date and journal validation; generate reason. | `client/src/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsPanel.tsx`<br>`client/src/pages/factory/productiontargets/useProductionTargetWeeklyBonusPaymentsPanelState.tsx` |
| 2 | Production Targets — Reverse bonus payment | R | Confirm reversal; retain exact posting and permissions. | `client/src/pages/factory/productiontargets/ProductionBonusReverseDialog.tsx` |
| 2 | Production Bonus — Reverse manual payment | R+D | Keep reversal date and original payment; generate reason. | `client/src/pages/factory/productiontargets/ProductionBonusManualPaymentPanel.tsx`<br>`client/src/pages/factory/productiontargets/useProductionBonusManualPaymentPanelState.ts` |
| 2 | Factory Daybook — Edit entry and cost | R+D | Retain changed values and date plus admin verification; generic audit note can be generated if no exception evidence required. | `client/src/pages/factory/daybook/EditEntryDialog.tsx`<br>`client/src/pages/factory/daybook/FactoryDaybookDialogs.tsx`<br>`client/src/pages/factory/daybook/useFactoryDaybookModel.ts` |
| 2 | Factory Net Position — Reverse FX conversion | R | Confirm conversion and value; preserve currency balances and posting checks. | `client/src/pages/factory/factorynetposition/components/FactoryFxAgentConversionHistory.tsx` |
| 2 | Factory Net Position — Reset unused USD baseline | E | Retain basis/rebaseline evidence and source attestation; do not synthesize justification. | `client/src/pages/factory/factorynetposition/components/FactoryFxAgentWalletCardView.tsx` |
| 2 | Raw stock recalculation — Historical cost replay | P+S | Retain explicit high-risk replay authorization and prepared token; review UI wording in Phase 7. | `client/src/pages/factory/production-raw-stock/rawstockrecalculate/RawStockReplayPanel.tsx` |
| 2 | Factory insurance — Clear all insurance | P+S | Retain bulk destructive safeguard and role restriction. | `client/src/pages/factory/factoryinsurance/components/InsuranceClearDialog.tsx` |
| 3 | Golden Coast offload — Reverse offload | R+P | One Confirm summarizing original receipt and charges; pass existing fixed protocol phrase and automatic reason only after confirmed. | `client/src/pages/offload-detail/GoldenCoastReverseOffload.tsx` |
| 3 | SP containers — Cancel container | R | Confirm specific container; retain cancellation contract, idempotency and stock liabilities. | `client/src/pages/containers/ContainerSpView.tsx`<br>`client/src/pages/containers/spContainerCancelRequest.ts` |
| 3 | Linked receipt — Correct offload date | R+D | Keep corrected date; auto note after confirmation and preserve original entry reconciliation. | `client/src/pages/LinkedReceiptCorrectionControls.tsx` |
| 3 | Linked receipt — Reverse or replace offload | E+C | Keep local-charge evidence where required and explicit correction decision. | `client/src/components/useLinkedOffloadCorrection.ts`<br>`client/src/components/offloadDialogSubmit.ts`<br>`client/src/components/OffloadCorrectionFields.tsx` |
| 3 | Closed offload — Cost correction | E | Keep allocation evidence and exact costs; generic audit text cannot replace evidence. | `client/src/pages/offload-detail/ClosedOffloadCostCorrection.tsx`<br>`client/src/pages/offload-detail/useClosedOffloadCostCorrection.ts` |
| 3 | Linked purchase orders — Edit an open or historical PO | R+E+C | Generate audit note for ordinary edits if proven; retain historical adjustment reference, evidence and creditor choices. | `client/src/pages/purchaseorderedit/PurchaseOrderEdit.tsx`<br>`client/src/pages/purchaseorderedit/purchaseOrderLinkedEdit.ts`<br>`client/src/pages/purchaseorderedit/usePurchaseOrderEditData.ts` |
| 3 | Intercompany lifecycle — Arrival or cancellation | E+C | Keep actual arrival/cancellation evidence and shared-charge decision; simplify redundant generic reason only. | `client/src/pages/intercompany/useIntercompanyLifecycleContentState.ts`<br>`client/src/pages/intercompany/IntercompanyLifecycle.tsx` |
| 3 | Linked trades editor — Edit trade or charges | E | Keep reviewed allocation, invoice/evidence and version checks; ordinary reason may be generated when no evidence duty. | `client/src/pages/intercompany/useLinkedTradesEditorContentState.ts` |
| 3 | Bulk Stock Correction — Apply reviewed corrections | R+C | Confirm exact correction preview, preserve selected company, duplicates and stock cost validation. | `client/src/pages/bulk-stock-correction/BulkStockCorrection.tsx` |
| 3 | Legacy PO freight — Post adjustment | E | Keep source document evidence, original PO and balancing checks. | `client/src/pages/LegacyFreightAdjustmentCard.tsx` |
| 3 | Stock Transfer Orders — Review WhatsApp outcome | E+C | Keep externally observed delivery evidence and retry decision; generic confirmation cannot attest delivery automatically. | `client/src/pages/stock-transfer-order/StockTransferOrderWaDeliveryReview.tsx` |
| 4 | ERP Accounts FX — Reverse EUR conversion | R | Confirm specific exchange and preserve posting checks. | `client/src/pages/accounts/fxEurStatementUrl.tsx` |
| 4 | Daybook FX revaluation — Correct entries | E+D | Existing standard reason may remain for normal date correction; keep meaningful reason for manually overridden amounts. | `client/src/pages/daybook/FxRevaluationCorrectionDialog.tsx`<br>`client/src/pages/daybook/FxRevaluationCorrectionParts.tsx` |
| 4 | Cash and bank reconciliation — Unmatch transaction | R | Confirm selected match; preserve original entries, period and balances. | `client/src/pages/cash-bank-reconciliation/CashBankReconciliation.tsx` |
| 4 | Accounting open items — Unmatch linked entries | R | Confirm exact allocation; preserve posting and matching integrity. | `client/src/pages/accounting-open-items/AccountingOpenItemsMatchingPanel.tsx` |
| 4 | Intercompany voucher history — Reverse recorded cash transfer | E+C+D | Retain independent real cash reversal attestations and date, no automatic factual claims. | `client/src/pages/vouchers/IntercompanyVoucherHistory.tsx` |
| 4 | Intercompany vouchers — Confirm transfer | E+C | Preserve actual transfer evidence, both sides, date and cash accounts. | `client/src/pages/vouchers/useNormalIntercompanyVoucher.tsx` |
| 4 | Monetary FX — Recognize FX adjustment | R+D | Confirm adjustment with contextual audit note; retain certified posting, amounts and cutoff. | `client/src/pages/monetary-fx/MonetaryFxAccountingCard.tsx` |
| 4 | Management period lock — Lock and reopen period | E+S | Retain period scope and authenticated authority; keep genuine reopening justification, review routine lock reason separately. | `client/src/components/ManagementPeriodLockCardParts.tsx` |
| 4 | Fiscal period — Reopen closed period | E+S | Keep authorization and reopening justification. | `client/src/components/FiscalPeriodTab.tsx` |
| 4 | Cost centers — Historical apply | R+P | Confirm exact preview and preserve preview token, scope and batch limit; assess fixed phrase under privileged policy. | `client/src/components/financial/CostCenterHistorical.tsx`<br>`client/src/components/financial/useCostCenterHistoricalState.ts` |
| 4 | Cost centers — Voucher splits, automation and budgets | R+D | Preserve amount/date/account rules; automatic note for routine changes where no exception evidence. | `client/src/components/financial/VoucherCostCenters.tsx`<br>`client/src/components/financial/CostCenterAutomationRules.tsx`<br>`client/src/components/financial/CostCenterReportsControls.tsx`<br>`client/src/components/financial/useCostCenterReportsState.tsx` |
| 4 | Rentals — Remove expense allocation link | R | Confirm exact link removal; preserve payment and historic as-of constraints. | `client/src/pages/unified-rental/UnifiedRentalExpenseRow.tsx`<br>`client/src/pages/unified-rental/UnifiedRentalAccounting.tsx` |
| 4 | Closed payroll — Correct payment | E | Keep payment evidence and posting amounts. | `client/src/components/erprunpayroll/ClosedPayrollCorrection.tsx` |
| 4 | Properties PO import — Cutover, supplier journal preview and historical OTW | E+C+S | Retain independent evidence, baseline, backup and attestations for cutover and migration. | `client/src/pages/poimport/propertiesQuickCutoverReviewData.ts`<br>`client/src/pages/poimport/propertiesQuickCutoverPreview.ts`<br>`client/src/pages/poimport/SupplierTransferPreviewPanel.tsx`<br>`client/src/pages/poimport/PropertiesParentCutoverPreviewPanel.tsx`<br>`client/src/pages/poimport/PropertiesCutoverAuditPanel.tsx`<br>`client/src/pages/poimport/HistoricalOtwPreviewTypes.ts`<br>`client/src/pages/poimport/propertiesTestCutoverRules.ts`<br>`client/src/pages/poimport/PropertiesCreditHandoverPanel.tsx` |
| 5 | Retail sack receiving — Reverse external sack | R | Single Confirm after review; automatic note, preserve stock and payable constraints. | `client/src/pages/retail/SackReceiptReversal.tsx` |
| 5 | Retail sack payments — Reverse payment | R+D | Retain reversal date and refresh review; one Confirm, automatic note. | `client/src/pages/retail/RetailSackPayments.tsx` |
| 5 | Retail sack dispatch — Reverse entire dispatch | R+P | Confirm with dispatch ID and displayed financial effects; preserve fresh review and atomic posting. | `client/src/pages/retail/RetailSackTripCorrection.tsx` |
| 5 | Retail online orders — Reject/release reservation | R | Confirm decision, generate action-specific note; keep stock reservation lifecycle. | `client/src/pages/retail/RetailOnlineOrderCard.tsx` |
| 5 | POS discounts — Order/line discount and override | E+D | Keep business justification where price exception policy requires it and amounts/approval; review standard reason only for ordinary discounts. | `client/src/pages/pos/retailOrderDiscount.ts`<br>`client/src/pages/pos/RetailOrderDiscountControl.tsx`<br>`client/src/pages/pos/RetailLineAdjustDialog.tsx` |
| 5 | POS returns and exchanges — Non-restock/damaged goods | E+D | Keep reason for physical damage/non-sellable goods and actual refund/stock classification. | `client/src/pages/pos/RetailReturnDialog.tsx`<br>`client/src/pages/pos/RetailExchangeDialog.tsx` |
| 5 | Retail locations — Delete location | P | Confirm exact location and preserve empty-location guard. | `client/src/pages/retail/RetailLocationManageDialog.tsx` |
| 6 | Role permissions — Save matrix | E+S | Retain privileged reason, revision and audit authorization; no automatic security rationale. | `client/src/pages/settings/RolePermissionMatrix.tsx`<br>`client/src/pages/settings/useRolePermissionMatrixSave.ts` |
| 6 | User access — Individual overrides | O | Reason optional already; no change. | `client/src/pages/settings/users/useIndividualAccessState.ts` |
| 6 | SP setup and reporting — Setup changes and profit correction | P+E+S | Retain reason for protected setup/profit decisions, typed phrase reviewed separately under security and accounting policy. | `client/src/pages/sp/SpSetupPanelParts.tsx`<br>`client/src/pages/sp/SpReports.tsx` |
| 6 | Golden Coast monthly close — Confirm profit split | P+S | Review protected close phrase; keep amount, period, role, server confirmation and ledger basis. | `client/src/pages/sp/golden-coast/QuickMonthlyClose.tsx` |
| 6 | Fiscal close review — Change enforcement and revoke signoff | E+P+S | Retain independent review, policy meaning and security authorization. | `client/src/pages/fiscal-close-review/FiscalCloseReviewEnforcementCard.tsx`<br>`client/src/pages/fiscal-close-review/FiscalCloseReviewAuthorizationCard.tsx`<br>`client/src/pages/fiscal-close-review/FiscalCloseReview.tsx` |
| 6 | Unified accounting rollout — Approve pilot, return read-only, revoke review | E+P+S | Keep separate reviewer and evidence, protected policy transition. | `client/src/pages/unified-accounting-rollout/UnifiedAccountingRolloutCardSection.tsx`<br>`client/src/pages/unified-accounting-rollout/UnifiedAccountingRollout.tsx` |
| 6 | Support tickets — Reopen or finalize ticket | E | Retain substantive issue/reopening or resolution note; review optional routine reopen reason where ticket policy allows. | `client/src/pages/tickets/TicketConversation.tsx` |
| 6 | Factory Edge operator — Restricted sync/conflict operation | E+S | Retain real password and privileged incident rationale. | `client/src/components/FactoryEdgeOperatorConfirmDialog.tsx`<br>`client/src/components/FactoryEdgeOperatorPanel.tsx`<br>`client/src/components/FactoryEdgeConflictsPanel.tsx` |
| 6 | Companies settings — Delete company | P+S | Retain typed company identity safeguard for destructive deletion. | `client/src/pages/settings/useCompaniesTabData.ts`<br>`client/src/pages/settings/CompaniesTabCompaniesTab.tsx` |
| 7 | Shared confirmation — Text prompt and exact phrase support | P+R | Keep shared APIs for true input/security cases; migrate specific routine callers, never globally disable confirmation requirements. | `client/src/components/ConfirmDialog.tsx`<br>`client/src/components/ConfirmHost.tsx` |
| 7 | Previous dispatch fixes — Unshipped bale removal and all-truck approval | DONE | Verified existing version 3.24.12/3.24.13 behavior; retain as baseline. | `client/src/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchCompare.tsx`<br>`client/src/pages/factory/loading-dispatch-compare/useFactoryLoadingDispatchCompareState.ts`<br>`client/src/pages/factory/loading-dispatch-compare/FactoryDispatchOrderFinancialReview.tsx` |

## Candidate registers

- [Frontend and shared UI candidate register](confirmation-simplification-frontend-register.md)
- [Backend and shared contract candidate register](confirmation-simplification-backend-register.md)

The registers include exact file paths, pinned line markers and proposed phase/handling. Unresolved candidates and broad search matches are recorded instead of being silently counted as confirmed mandatory fields.

## Phase gates

- Phase 2 Factory; Phase 3 ERP/inventory; Phase 4 finance and accounting; Phase 5 Retail/POS; Phase 6 Settings/admin; Phase 7 shared UI consolidation. For every action, map UI → payload → route/schema → service → transaction/audit, retain authorization/company scope/fingerprint/idempotency and explicitly verify any evidence used. No API/schema changes needed if existing required reason is satisfied by a truthful fixed audit note.
- Phase 8: rescan all source, exercise Cancel (zero writes), Confirm (one intended write, disabled during pending), blocked action, expired/stale preview, wrong company, wrong role, duplicate requests and backend rejection. Verify accounting/inventory invariants and audit identity, timestamps and reason. Test normal and high-risk actions on mobile and desktop, including keyboard dismissal.
- Phase 9: sync latest main, release history/version exactly once, run required CI and connector compatibility checks, resolve conflicts, review PR and merge only when authorized. Verify deployment after merge. User requested no CI during earlier phases; never change branch protection or CI definitions.
- No new runtime code in Phase 1. Existing approvals and audit records remain untouched.

## Implementation entry checklist

- [x] Pin baseline and create isolated branch.
- [x] Inventory application source, shared contracts, migrations and native shell source; record excluded tests.
- [x] Read all inventoried production files, record blob SHAs and classify marker lines with proposed dispositions and phase assignments.
- [x] Document 64 manually reviewed action groups, prior fixes, protected safeguards and Phase 2–9 gates.
- [x] Resolve candidate question-mark classifications against owning UI, route, schema, service and transaction before changing each action. No global bypass, no inferred credentials or independent attestations.
- [x] Phase 8 repeat full sweep and reconcile any remaining ambiguous markers. No CI until Phase 9.

## Concurrent main update

After the pinned census, main advanced one commit to `6bee1b442ad4a43e59951e48f6e7a78a3afa8c86` (stock-transfer additional charges). The branch remains isolated at its original main ancestry as requested. The ten changed application paths were separately read at that revision; the existing charged-order reversal uses Confirm/Cancel, transfer notes are optional/defaulted, and the new eligibility/lifecycle write constraints must remain intact. No new typed phrase or mandatory acknowledgement was found by this follow-up marker scan. Phase 3 must recheck these paths against the then-current main before implementation. No merge performed.

| Path | Pinned new blob | Classification / handling |
|---|---|---|
| `client/src/lib/releaseHistory.json` | `11c6c2acabfe383b734dd4661f50ef1a990d4e68` | Phase 9 release history; informational only |
| `client/src/pages/stock-transfer-order/StockTransferOrderCharges.tsx` | `a6fe86675faa38b512da2a4dda684725d8d4bc17` | Phase 3 stock transfer; retain existing eligibility and accounting; no new direct gate detected |
| `client/src/pages/stock-transfer-order/stockTransferChargeActions.ts` | `c47bfd5722fc06cca9d2207407e4d4cb35e8a12d` | Phase 3 stock transfer; retain existing eligibility and accounting; no new direct gate detected |
| `client/src/pages/stock-transfer-order/stockTransferOrderSubmit.ts` | `9735696d3e7baf11c002425c1cd99fc815572d92` | Phase 3 stock transfer; retain existing eligibility and accounting; optional/default notes |
| `client/src/pages/stock-transfer-order/useStockTransferOrderModel.tsx` | `77d34311c5f0b8929732329266cd259234135184` | Phase 3 stock transfer; retain existing eligibility and accounting; no new direct gate detected |
| `client/src/pages/stock-transfer-order/useStockTransferOrderProcessing.ts` | `a920ea5b29853ba6d44c4ac319b3ad4680baab90` | Phase 3 stock transfer; retain existing eligibility and accounting; existing Confirm action |
| `client/src/pages/stock-transfer-order/types.ts` | `aaf4b1721705a477beca0feae6157ea21e22f54b` | Phase 3 stock transfer; retain existing eligibility and accounting; no new direct gate detected |
| `server/routes/fiscal-transfers/createSchemas.ts` | `9792e922c108bc53dc077dc4466fc8b63720ca32` | Phase 3 stock transfer; retain existing eligibility and accounting; optional/default notes |
| `server/services/inventory/stock-transfer-charges/firstChargeEligibility.ts` | `5bca64e64d1e4c23a3baa457f89fead168661035` | Phase 3 stock transfer; retain existing eligibility and accounting; no new direct gate detected |
| `server/services/inventory/stock-transfer-charges/stockTransferChargeLifecycle.ts` | `0dd388b4138915a9ed946808c69d25b83601ab81` | Phase 3 stock transfer; retain existing eligibility and accounting; no new direct gate detected |

## Phase 2 implementation — Factory, Production and Dispatch

Implemented on the isolated feature branch. CI and runtime verification deferred by request to Phase 9. No backend route, schema, role, accounting or transaction code was loosened. Existing required API audit strings are supplied only from the confirmed routine action, without inventing a specific factual reason. Confirmed facts remain explicit in the dialog. Selection controls remain unchanged.

| Action | Phase 2 disposition | Protected requirement |
|---|---|---|
| Combined invoice | Single confirmation, standard audit reason | Signed fingerprint, supervisor, ready state, charge/duplicate receivable acknowledgement in dialog and flags |
| Trip financial post/reverse | Single confirmation, standard reversal reason | Preview fingerprints, role, posting status, existing mirror journals and consolidation/export restrictions |
| Delete dispatch | Single confirmation, audit reason | Open trip/financial state and signed reconciliation rules |
| Reopen dispatch | Single confirmation, audit reason | Supervisor and backend status restrictions |
| End dispatch | One explicit physical-verification confirmation | Required real supervisor discrepancy explanation, signed preview, scan presence and approval rules |
| Scan correction/bulk removal | Single confirmation, audit reason | Selected/all scope, permissions, pending scans, history and atomic removal |
| Reopen truck ride | Single confirmation, audit reason | Admin route and dispatched ride state |
| Finalized returns/import | Confirm selected count and physical verification; audit reason | Stock/valuation/credit eligibility, expected totals, customer/preview and import chunk logic |
| Finalized REF correction | Confirmation explicitly attests physical reference | Retain correction reason, exact REF, price and expected quantity/total |
| Bulk bale removal | Remove generic reason; standard audit note | Supervisor credentials and selected in-stock bales |
| Barcode restore | Standard reason for ordinary stock restore | Retain record-recovery reason, actual historical values, existing-stock attestation and identity |
| Factory location archive | Remove typed DELETE | Server empty-location restriction and archived history |
| Weekly/manual bonus reversal | Standard audit reason | Reversal date/payment date, original payment and reversing vouchers |
| Checkout bonus reversal | One confirmation, standard audit reason | Original payment, role and reversal journal |
| Daybook edits | No typed generic reason, standard audit note | Actual changed amounts/dates/description, admin flow and audit trail |
| FX reversal | Single confirmation and standard reason | Original amounts, request key, later-settlement and synchronization rules |
| FX baseline reset | Retained | Substantive source/basis evidence |
| Historical raw stock replay | Retained | Prepared token and high-risk typed authorization |
| Bulk insurance clearing | Retained | High-risk typed authorization and role check |
| Already simplified unshipped bales and reconciliation | No change | Existing fixed notes and exact selection/fingerprint |

Additional conservative review: PO export exchange-rate/charge review, verified-sold recost and genuine record-reconstruction attestation remain intact. No changes to authorization or API request schema. The four legitimate classes (actual data, evidence, security authorization, accounting invariants) are not blanket-simplified. Test source expectations updated for the changed dispatch dialogs, including cancel-without-write. Tests, full compilation and CI are not executed in this phase; build and semantic validation remain pending as planned. The Phase 1 broad machine-assisted candidates outside the manually matched Phase 2 workflows must still be reconciled in Phase 8.

## Phase 3 implementation — ERP and inventory

Reviewed all eleven checklist workflows on the Phase 2 branch. Rechecked the nine stock-transfer implementation paths above on main. The tenth path is release history. Charged transfer reversal already uses a confirmation and the charge request and eligibility rules remain unchanged.

| Workflow | Decision and retained checks |
| --- | --- |
| Golden Coast offload reversal | One destructive confirmation identifies the container and journal consequences. Only acceptance sends the existing SP phrase, audit reason, original date and request key. |
| SP container cancellation | The selected container dialog supplies the audit reason on cancellation. Keep container closes without submitting. Existing cancellation request builder, permission and transaction checks remain. |
| Linked receipt date | Confirm sends the new date and an old-to-new audit note with the original date and version. |
| Linked reverse or replace | Generate the action reason in the request builder. Require the explicit local charge decision and evidence, plus replacement details when applicable. |
| Closed offload cost | Retain cost and allocation evidence. |
| Linked PO edit | Open edits use a standard reason. Historical edits still require document reference, evidence, approval and any applicable creditor attestation. Preserve version and request fingerprint. |
| Intercompany arrival and cancellation | Generate separate reasons at submission. Preserve arrival or cancellation evidence, location, dates, physical and accounting declarations and shared invoice decision. |
| Linked trade editor | Pricing and reallocation reasons already have editable defaults. Keep invoice evidence, selection and version checks. |
| Bulk stock correction | Confirm the displayed quantities and consequences inline or cancel the preview without posting. Keep company, exact selections, preview tokens, duplicate checks and server accounting validation. |
| Legacy PO freight | Retain document evidence and balancing checks. |
| WhatsApp delivery review | Retain observed delivery evidence and retry decision. |

No server validation changes. Updated four UI test files and parsed the edited TypeScript sources. Runtime tests, full type checking and CI remain pending. Phase 8 retains the broader marker review.

## Phase 4 implementation — finance and accounting

Reviewed the 14 finance checklist groups against the Phase 3 branch.

| Workflow | Decision and retained checks |
| --- | --- |
| EUR conversion | The existing dialog shows the conversion ID and consequences. Confirmation supplies a reversal note. Keep wallet scope, request key and settlement restrictions. |
| FX revaluation | Keep the standard date correction note. Manual USD overrides require an explanation of at least 20 characters beyond either stock reason, including same-day edits. Keep the recalculated preview key. |
| Cash and bank | Confirm the match ID, date and amount. The existing void command records an audit note and preserves both source records. |
| Open items | Confirm the allocation ID, entries and amount. Disable unmatching in as-of views. |
| Intercompany cash reversal and transfer | Keep independent cash attestations, actual date, business purpose, accounts and transfer evidence. |
| Monetary FX | Confirm match, voucher pair and realized amount before recognition. Keep the certification gate, postability and historical-view restrictions. |
| Management lock | Lock uses the confirmed date and a generated note. Keep the snapshot hash, revision and privileged role. Reopening still needs a separate justification. |
| Fiscal reopen | Keep the authenticated reopening and justification. |
| Historical cost centers | The analytical allocation preview has one explicit batch confirmation. The request still sends APPLY. Server checks include company, author, expiry, source hash, active centers and transaction locks. |
| Cost center splits, rules and budgets | Keep the existing editable default notes and amount, account, split and date checks. |
| Rental expenses | Confirm the allocation, voucher and USD amount before removing the link. Preserve the payment and as-of restriction. |
| Closed payroll | Retain payment evidence and posting amounts. |
| Properties cutover | Retain migration authorization, backup, baseline and financial attestations. |

No server contract changes. Updated test cases for EUR reversal, bank unmatch cancellation and confirmation, and manual FX corrections. Parsed edited TypeScript sources. Runtime tests, full type checking and CI are deferred. The wider marker review remains in Phase 8.

## Phase 5 implementation — Retail and POS

Reviewed all seven groups against the Phase 4 branch.

| Workflow | Decision and retained checks |
| --- | --- |
| External sack receipt | Show reference, receipt ID, cost and supplier conditions. Confirm once and recheck the review before sending a status-specific reversal note. Stock and payable constraints remain. |
| Paired sack payment | Ask for the accounting date and confirm both voucher IDs, reference and amount. Preserve the request key, both reversal flags and review checks. New payments still require evidence. |
| Factory dispatch | One confirmation identifies the dispatch, date, bale count and both financial effects. Keep pre/post confirmation review checks, fingerprint, all-receipt scope and Factory posting controls. |
| Online orders | Release notes are optional. Rejection and cancellation have distinct fallback notes. Preserve supplied notes, approval behavior, company scope, expiry and transaction checks. |
| POS discounts | The sale route in server/routes/pos/registerRetailSaleCreateRoutes.ts requires business reasons for every manual order or line discount and price override, separately from the approval threshold. Keep reasons and approval checks. |
| POS returns and exchanges | Keep non-restock explanations, disposition, amounts and refund decisions. |
| Location deletion | Confirm the displayed name and code without typing DELETE. The archive service rechecks company inventory, Retail stock, bales and pending sacks in the write and retains history. |

No backend changes. Updated order and sack test sources for default and optional notes, cancellation, paired voucher dates and stale dispatch review. Parsed the edited TSX files. Runtime tests, full type checking and CI remain deferred.

## Phase 6 implementation — Settings and Admin

Reviewed nine checklist groups at the Phase 5 revision. For Supplier Partner actions, the client sends the existing fixed protocol value after an explicit decision. The server still enforces permission grants, company context, exact confirmation, audit reason and request identity.

| Workflow | Decision and retained checks |
| --- | --- |
| Role permission matrix | Keep the privileged reason, review and expected revision. |
| Individual access | The reason is already optional. Keep the override list and eligibility rules. |
| Supplier Partner setup and reporting | Combine setup authorization and the operator's reason in one action-specific prompt. Keep the parent company ID and matching request keys. Developer profit correction requires the full month, amount, private audit reason and explicit confirmation. Reset drafts when the company, month or access changes. The server checks developer identity and locks the period against concurrent close. |
| Golden Coast monthly close | Show the reviewed month, profit and both ledger-derived shares in the final dialog. Disable submission if the cached plan changes, readiness is refreshing or blocked, or the month is closed. Reset review and request identity on company or month changes. The server still calculates posting values. |
| Fiscal close review | Keep policy authorization, signed review, period-specific close and revocation justification. |
| Unified accounting rollout | Keep protected mode changes, distinct reviewer requirements, evidence and owner reasons. |
| Support tickets | Ticket policy requires a reopening reason and resolution explanation. Both remain operator supplied. |
| Factory Edge | Keep password verification, role checks and incident reasons for restricted operations. |
| Company deletion | Keep typed company code verification for destructive deletion with history. |

Updated setup tests and added monthly close test cases for cancellation, changed amounts and a single confirmed request. Edited TypeScript files passed syntax parsing. Runtime tests, type checking and CI are deferred. Phase 8 retains the broader marker review.

## Phase 7 implementation — shared confirmation dialogs

Reviewed the Phase 1 prompt and phrase callers at the Phase 6 revision. Routine Golden Coast reversal, Retail sack and dispatch reversal prompts were already migrated. The remaining text prompts collect an accounting date and a Supplier Partner setup reason. Both remain required.

- ConfirmHost tracks pending requests synchronously. Company transitions and host removal settle outstanding confirmations as false and prompts as null, including requests queued before the first render. Only the current request can advance the queue.
- ConfirmDialog handles cancellation once and ignores late completions after a dialog closes and reopens. Existing prompt, phrase, second-stage, loading and retry behavior remains available.
- Historical cost replay shares the phrase field but keeps its exact matcher, prepared supplier scope and confirmation token. The dialog explains the separate undo operation. Submission rechecks authorization text and pending state.
- Dispatch reconciliation retains the existing Confirm/Cancel paths. Missing-bale removal submits the selected order bale IDs with the financial fingerprint. Order-wide approval keeps supervisor eligibility, readiness, fingerprint and audit note. Neither requires free text.

Local verification used the branch sources in an isolated Vitest harness. Twelve tests in confirm-host and company-transition-confirm-host passed. Focused TypeScript checking covered the shared components and those tests. The replay panel was syntax parsed and reviewed separately. Full application validation and CI remain deferred.

## Phase 8 — confirmation review and local regression results

Repeated the Phase 1 source census plus ConfirmationPhraseField.tsx. Across 9,820 files and 1,487,587 lines, 99 files differed from the census. Of 5,251 original markers, 4,937 were in unchanged files and 314 in changed files. A broader case-insensitive scan for reason, note, verification and confirmation terms alongside validation, input or gating expressions returned 5,861 lines in 1,965 files. Counts include display text, optional fields, localization, SQL, schema constraints and audit storage. They count lines, not actions.

Reviewed remaining candidates by what the input establishes.

- The shared Properties, ERP and Factory rental end form had a redundant checkbox. A destructive review now names the contract, unit, tenant and date, and explains any refund and cash account or log-only outcome. The separate refund choice remains explicit. Empty dates and invalid or excessive refunds block confirmation. The contract-end route retains company scope, transaction, duplicate-end protection, unpaid-row filtering and audit logging.
- Keep actual data and evidence such as paired payment dates, setup reasons, offline stock resolution, physical REF corrections, price overrides and closed-offload explanations. Retain distinct count variance, uncounted lines, supplier return verification and report import acknowledgments.
- Keep independent authorization, credentials, replay phrases, irreversible stock merges, bulk insurance clearing, company destruction, cutover and fiscal or rollout controls. Backend locks, scope checks, reason storage and accounting validation remain unchanged.

Local verification covered 295 UI tests in 41 files and 101 backend tests in 15 files using disposable PostgreSQL. Updated Factory tests exercise the current dialogs and request bodies. Coverage includes zero writes on cancellation, one confirmed action, pending and blocked controls, duplicate attempts, stale or expired previews, company and role boundaries, server rejection, stock and accounting effects. Bank unmatch checks one timestamped audit record with the original actor and reason after a duplicate attempt.

Client type checking passed. React component tests used simulated 390 px and 1366 px layouts for ordinary and phrase-protected dialogs, including Escape and retry. These are targeted regressions. Physical-device and browser rendering remain unverified. CI and release work remain deferred to Phase 9.
