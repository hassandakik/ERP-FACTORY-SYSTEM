# ERP lifecycle notifications — Phase 3

Phase 3 adds opt-in, company-scoped ERP lifecycle events to the existing in-app and Web Push system. It does not change voucher, purchase order, inventory or accounting posting logic.

## Event catalogue

| Event | Successful boundary | Source |
|---|---|---|
| `ERP_VOUCHER_CREATED` | Standalone or optional ERP voucher created | `server/routes/vouchers/voucherCreateRoutes.ts`, `server/routes/vouchers/registerVoucherJournalRoutesPart1.ts` |
| `ERP_VOUCHER_UPDATED` | Journal or payment/receipt edit committed | `server/routes/vouchers/updateActiveJournal.ts`, `server/routes/vouchers/voucherJournalRoutes.ts`, `server/routes/vouchers/centralPaymentReceiptLifecycleRoute.ts` |
| `ERP_VOUCHER_DELETED` | Central or legacy voucher deletion completed | `server/routes/vouchers/centralJournalLifecycleRoute.ts`, `server/routes/vouchers/centralPaymentReceiptDeleteRoute.ts`, `server/routes/voucher-entries/delete.ts` |
| `ERP_PAYMENT_POSTED` / `ERP_RECEIPT_POSTED` | Central ERP Payment/Receipt posting committed, excluding replays | `server/routes/vouchers/centralPaymentReceiptCreateRoute.ts` |
| `ERP_INVOICE_OVERDUE` | Customer has a positive canonical balance and even its newest posted debit is past payment terms (customer-level, not a claim about a particular invoice) | `server/services/scheduler/erpOverdueNotifications.ts` |
| `ERP_RECONCILIATION_ISSUE` | Daily read-only convergence reconciliation finds discrepancies | `server/services/accounting/scheduled-convergence-reconciliation/scheduledConvergenceReconciliation.ts` |
| `ERP_FX_REVALUATION_POSTED` | An automatic FX revaluation journal actually posts | `server/routes/auth/exchangeRateRoutes.ts` |
| `ERP_INTERCOMPANY_PAYMENT_POSTED` | Confirmed paired intercompany payment, excluding replay | `server/routes/import/intercompany-payments.ts` |
| `ERP_VOUCHER_POSTED` | Non-optional ERP voucher with entries committed | `server/routes/vouchers/voucherCreateRoutes.ts`, `server/routes/vouchers/centralGenericVoucherCreateRoute.ts`, `server/routes/vouchers/centralJournalCreateRoute.ts`, `server/routes/vouchers/registerVoucherJournalRoutesPart1.ts` |
| `ERP_CREDIT_NOTE_CREATED` | Credit/debit note transaction committed | `server/routes/registerCreditNoteRoutesPart1.ts` |
| `ERP_CREDIT_NOTE_UPDATED` | Credit/debit note edit transaction committed | `server/routes/registerCreditNoteRoutesPart3.ts` |
| `ERP_STOCK_ADJUSTMENT_CREATED` | Stock adjustment saved successfully | `server/routes/fiscal-transfers/stockAdjustmentCreateHandler.ts`, `server/routes/fiscal-transfers/stockAdjustmentCreateHandlerHelpers.ts` |
| `ERP_STOCK_ADJUSTMENT_UPDATED` | Stock adjustment update saved | `server/routes/registerStockAdjustmentWasteRoutesPart1.ts` |
| `ERP_PURCHASE_ORDER_IMPORTED` | Completed normal or chatbot-assisted PO import and related workflow | `server/routes/import/po-import.ts`, `server/routes/chatbot/chatbotPoImportRoutes.ts` |
| `ERP_PURCHASE_ORDER_UPDATED` | Purchase order edit transaction committed | `server/routes/containers/containerFreightWriteRoutes.ts` |
| `ERP_PURCHASE_ORDER_DELETED` | Purchase order deletion and audit completed | `server/routes/containers/purchaseOrderDeleteRoute.ts` |

All events are **off unless an Admin/Developer assigns company-local recipients** in Notification Settings. Failed or refused business actions do not emit notifications. Existing intercompany and Factory event sources remain unchanged.

The ERP tab in the bell menu filters events by the `ERP_` prefix. A user can open Daybook from an ERP alert, subject to normal page permissions. Delivery checks the recipient's current company membership and active status. Notification delivery errors cannot roll back or modify a successful business operation.

Create/post/import/delete events use entity-specific idempotency keys to avoid repeated notifications from retried requests. Edit events retain the service's short-window deduplication, allowing later edits to generate new notifications. The source-of-truth remains the business workflow and the in-app notification inbox.

Optional vouchers emit a created event because they remain off-ledger. An overdue alert becomes eligible only after the calculated due date has passed in the company's business timezone; a customer due today is not yet overdue. The scan reads charge dates, balances and company dates within one repeatable-read, read-only snapshot, then commits and releases that snapshot before notification delivery.

## Verification

The regression test `tests/erp-notification.test.ts` covers event registry, recipient controls, nonblocking dispatch, company isolation and success-path wiring. Run all TypeScript, lint/format, backend, frontend, migration, routing/access and repository audit CI gates before marking this phase complete. Keep deployment and live-device notification delivery separate from code certification.

## Scope boundaries

This phase covers only the ERP workflows named above; Factory-specific event expansion is Phase 4.

**Evidence limits:** `ERP_INVOICE_OVERDUE` uses the canonical customer closing balance and the most recent qualifying posted customer debit date; it does not identify individual invoice due dates or match settlements to invoices. The automated alert is deliberately conservative: a fresh debit defers the alert until that debit also exceeds the existing payment terms, even when some older balance might already be overdue. Opening or cached balances without a posted debit date do not qualify. This notification-only eligibility rule does not change existing aging reports or financial calculations. The current repository does not define customer credit-limit values or a universal voucher-approval lifecycle, so alerts for hypothetical credit-limit breaches or arbitrary approvals are not emitted without a real policy/source of truth. Likewise, negative cash/bank and intercompany mismatch warnings require a validated account-sign and reconciliation policy before automatic delivery. This intentionally avoids inventing financial thresholds or generating misleading alerts. It does not create automatic financial posting, modify customer balances, change voucher dates, grant permission to users or send alerts to unconfigured recipients.
