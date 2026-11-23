# ERP lifecycle notifications — Phase 3

Phase 3 adds opt-in, company-scoped ERP lifecycle events to the existing in-app and Web Push system. It does not change voucher, purchase order, inventory or accounting posting logic.

## Event catalogue

| Event | Successful boundary | Source |
|---|---|---|
| `ERP_VOUCHER_CREATED` | Standalone ERP voucher created | `server/routes/vouchers/voucherCreateRoutes.ts` |
| `ERP_VOUCHER_POSTED` | ERP voucher with entries committed | `server/routes/vouchers/voucherCreateRoutes.ts` |
| `ERP_CREDIT_NOTE_CREATED` | Credit/debit note transaction committed | `server/routes/registerCreditNoteRoutesPart1.ts` |
| `ERP_CREDIT_NOTE_UPDATED` | Credit/debit note edit transaction committed | `server/routes/registerCreditNoteRoutesPart3.ts` |
| `ERP_STOCK_ADJUSTMENT_CREATED` | Stock adjustment saved successfully | `server/routes/stockAdjustmentCreateHandler.ts` |
| `ERP_STOCK_ADJUSTMENT_UPDATED` | Stock adjustment update saved | `server/routes/registerStockAdjustmentWasteRoutesPart1.ts` |
| `ERP_PURCHASE_ORDER_IMPORTED` | Completed normal or chatbot-assisted PO import and related workflow | `server/routes/import/po-import.ts`, `server/routes/chatbotPoImportRoutes.ts` |
| `ERP_PURCHASE_ORDER_UPDATED` | Purchase order edit transaction committed | `server/routes/containers/containerFreightWriteRoutes.ts` |
| `ERP_PURCHASE_ORDER_DELETED` | Purchase order deletion and audit completed | `server/routes/containers/purchaseOrderDeleteRoute.ts` |

All events are **off unless an Admin/Developer assigns company-local recipients** in Notification Settings. Failed or refused business actions do not emit notifications. Existing intercompany and Factory event sources remain unchanged.

The ERP tab in the bell menu filters events by the `ERP_` prefix. A user can open Daybook from an ERP alert, subject to normal page permissions. Delivery checks the recipient's current company membership and active status. Notification delivery errors cannot roll back or modify a successful business operation.

Create/post/import/delete events use entity-specific idempotency keys to avoid repeated notifications from retried requests. Edit events retain the service's short-window deduplication, allowing later edits to generate new notifications. The source-of-truth remains the business workflow and the in-app notification inbox.

## Verification

The regression test `tests/erp-notification-phase3.test.ts` covers event registry, recipient controls, nonblocking dispatch, company isolation and success-path wiring. Run all TypeScript, lint/format, backend, frontend, migration, routing/access and repository audit CI gates before marking this phase complete. Keep deployment and live-device notification delivery separate from code certification.

## Scope boundaries

This phase only covers the ERP workflows named above; Factory-specific event expansion is Phase 4. It does not create automatic financial posting, modify customer balances, change voucher dates, grant permission to users or send alerts to unconfigured recipients.
