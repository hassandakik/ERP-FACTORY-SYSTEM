# Module map

Where each business module lives in the code, and which document explains it.
Paths are relative to the repository root; a trailing `/` is a directory. For
how the layers connect, see [ARCHITECTURE.md](ARCHITECTURE.md).

Conventions that apply to every module:

- **Pages** are lazy-loaded through `client/src/lazyPages.ts` and routed by one
  of four shells (ERP, Factory, POS, Properties); see
  [ONBOARDING.md](ONBOARDING.md#4-making-common-changes) for the route tables.
- **Routes** are registered from `server/routes/applicationRoutes.ts`, and each
  has an access rule in `config/route-access-manifest.json`.
- **Shared helpers** (money, dates, company, errors, formatting) are listed in
  [engineering/shared-helpers.md](engineering/shared-helpers.md); new copies fail
  the PR check.
- **Schema** is imported from `@shared/schema` (`shared/schema/index.ts`);
  database changes are numbered files in `migrations/`.

`tests/ci-module-map.node.test.mjs` fails when a path here no longer exists or a
new page, route or service folder is missing.

## ERP core

| Module | Pages (`client/src/pages/`) | Routes (`server/routes/`) | Services / helpers | Schema (`shared/schema/`) | Docs |
|---|---|---|---|---|---|
| Accounting: vouchers, ledger, accounts, daybook | `vouchers/`, `accounts/`, `daybook/`, `transactionjournal/`, `accountingcreate/`, `optional-vouchers/`, `accountslegacy/`, `account-groups/`, `account-migration/`, `accounting-open-items/`, `balance-repair/`, `cash-bank-reconciliation/`, `historical/`, `ledger-monthly-summary/`, `ledger-vouchers/`, `voucher-detail/` | `vouchers/`, `voucher-entries/`, `accounts/`, `ledger/`, `accounting-integrity/`, `voucher/`, `account-transaction-pagination/`, `balance-repair/`, `bank-asset/`, `global/`, `global-transaction/`, `golden-coast-accounting/`, `credit-note/` | `server/services/accounting/` | `accounting.ts`, `erp/vouchers.ts` | [accounting/accounting-flow.md](accounting/accounting-flow.md), [accounting/vouchers-flow.md](accounting/vouchers-flow.md) |
| Unified accounting, financial close | `unified-accounting-dashboard/`, `unified-accounting-rollout/`, `fiscal-close-review/`, `group-consolidation/`, `monetary-fx/`, `professional-financial-statements/`, `erp-inventory-accounting/`, `factory-production/`, `unified-rental/` | `unified/` | `server/services/accounting/`, `server/services/fx/` | `unifiedAccounting.ts` | [accounting/financial-close-and-migrations.md](accounting/financial-close-and-migrations.md), [accounting/group-net-position.md](accounting/group-net-position.md) |
| Cost centers | `cost-centers/` | `cost-center/`, `cost-center-reporting/`, `cost-center-historical/`, `cost-center-schemas/` | | `cost-centers.ts` | records in `docs/archive/cost-centers/` |
| Inventory and stock | `stockitems/`, `location-inventory/`, `stock-ledger/`, `stockentryhistory/`, `stock-transfer-order/`, `baleproducts/`, `bale-products-bilingual/`, `barcode-manager/`, `barcodelookup/`, `batch-detail/`, `bulk-stock-correction/`, `import-stock-items/`, `inventory-repair/`, `item-replacement/`, `location-monthly-summary/`, `location-vouchers/`, `mixbatches/`, `opening-stock-detail/`, `stock-hub/`, `stock-item-history/`, `stock-item-vouchers/`, `stock-query/` | `stock/`, `inventory/`, `transfers/`, `inventory-movement/`, `import/stockTransferImportRoutes.ts`, `bale-reprint-and-settings/`, `fiscal-transfers/`, `stock-summary/`, `stock-summary-location/`, `stock-transfer-export-whatsapp/`, `bale/`, `location/` | `server/inventoryHelper.ts` (`adjustInventory`), `server/services/inventory/`, `server/services/stockItems/`, `server/services/locations/`, `server/services/location-stock-whats-app-delivery/`, `server/services/bilingual-snapshot/`, `server/services/immutable-stock-transfer-revision-lifecycle/`, `server/services/smart-transfer-feedback/`, `server/services/stock-transfer-analysis/`, `server/services/stock-transfer-deletion/`, `server/services/stock-transfer-lifecycle/`, `server/services/stock-transfer-order-wa-delivery-reconciliation/`, `server/services/stock-transfer-order-wa-delivery-worker/`, `server/services/stock-transfer-order-whats-app-approval-batch/`, `server/services/stock-transfer-order-whats-app-approval-worker/` | `inventory.ts`, `erp/stock-movements.ts` | [modules/inventory-flow.md](modules/inventory-flow.md), [accounting/inventory-cost-memory-policy.md](accounting/inventory-cost-memory-policy.md) |
| Purchasing, containers and tracking | `containers/`, `containerdetail/`, `git-containers/`, `tracking/`, `poimport/`, `purchaseorderedit/`, `stockotw/`, `container-detail-page/`, `containers-page/`, `containerverification/`, `git-mockup/`, `hub/`, `import-cycle-diagnostics/`, `offload-detail/` | `containers/`, `containerRoutes.ts`, `containers/containerTrackingRoutes.ts`, `container-loaded-items/`, `import-cycle/`, `render-lazy/`, `git/` | `server/services/containers/`, `server/services/container-tracking/`, `server/services/ais/`, `server/services/container-loaded-items/`, `server/services/json-cargo-tracking/` | `containers.ts`, `containersCore.ts` | [modules/containers-flow.md](modules/containers-flow.md) |
| Customers and suppliers | `suppliers/`, `supplierprofitcheck/`, `agents/`, `edit-supplier/`, `parties-hub/`, `supplier-proformas/`, `supplier-profit-reconciliation/`, `transporterstatement/` | `customers/`, `suppliers/`, `customerRoutes.ts`, `supplierRoutes.ts`, `supplier-profit-check/`, `supplier-proforma/`, `transporter-statement/` | `server/services/supplier-returns/`, `server/services/parties/` | `erp/parties.ts` | |
| ERP payroll and employees | `payroll/` | `payroll/`, `erp-payroll/`, `employees/`, `employee/` | `server/services/payroll/` | `erp/worker-payroll.ts`, `erp/payroll-advances.ts` | |
| Reports, dashboard, net profit | `dashboard/`, `netprofitdetails/`, `salesreportdetail/`, `analytics/`, `analyticslegacy/`, `item-market-analysis/`, `net-profit-report/`, `sales-report/`, `sales-report-comparison/`, `salesreportlegacy/`, `sales-tools-hub/`, `stock-in-sales-report/`, `stock-summary-profitability/` | `stats/`, `reports/`, `net-profit-excel/`, `net-profit-excel-sheets/`, `report-builder/`, `sales/` | `server/services/stats/`, `server/services/reports/`, `server/services/reportBuilder/` | `erp/dashboards.ts` | |
| Intercompany | `intercompany/`, `company-transfer/`, `intercompany-links/`, `intercompany-requests/` | `intercompany-notification/` | `server/services/intercompany/` | `intercompanyTrading.ts`, `erp/sales-intercompany.ts` | records in `docs/archive/intercompany-container-trading/` |
| Support tickets | `tickets/`, `ticket-management/` | `ticket/` | | `erp/support-tickets.ts` | records in `docs/archive/ticket-management/` |

## Other company types

| Module | Pages (`client/src/pages/`) | Routes (`server/routes/`) | Services | Schema (`shared/schema/`) | Docs |
|---|---|---|---|---|---|
| Factory: production, bales, scanning, orders, dispatch, workers | `factory/` | `factory/`, `factory-workers/`, `factory-payroll/`, `factory-reports/`, `factory-intelligence/`, `factory-attendance/` | `server/services/factory/`, `server/services/factory-arabic-translation-workbook/`, `server/services/factory-attendance/`, `server/services/factory-container-tracking/`, `server/services/factory-json-cargo-tracking/`, `server/services/invoice-document/`, `server/services/smart-target-mix/` | `factory/` | [modules/factory-flow.md](modules/factory-flow.md), [navigation/factory-navigation-registry.md](navigation/factory-navigation-registry.md) |
| POS | `pos/` | `pos/` | `server/services/pos/` | `pos.ts` | [modules/pos-flow.md](modules/pos-flow.md) |
| Retail | `retail/` | `retailRoutes.ts`, `retailFashionRoutes.ts`, `retailSupplierImportRoutes.ts` | `server/services/retail/`, `server/services/retail-fashion/` | `retail.ts`, `retailFashion.ts`, `retailPos.ts` | [modules/retail-fashion-inventory.md](modules/retail-fashion-inventory.md) |
| Properties and rentals | `properties/` | `rental/`, `propertiesRentalRoutes.ts`, `erpRentalRoutes.ts`, `factoryRentalRoutes.ts` | `server/services/rental/` | `properties.ts` | [navigation/properties-navigation-registry.md](navigation/properties-navigation-registry.md) |
| Supplier Partner | `sp/` | `sp/`, `sp-migration/` | `server/services/sp/`, `server/services/sp-sales-form/`, `server/services/sp-sales-form-v2/` | `sp.ts` | [navigation/supplier-partner-navigation-registry.md](navigation/supplier-partner-navigation-registry.md) |

## Cross-cutting

| Area | Where | Docs |
|---|---|---|
| Authentication, roles, permissions | `server/auth.ts`, `server/security/`, `server/services/security/`, `server/routes/auth/`, `shared/permissionConfig.ts`, `shared/schema/security.ts`, `server/routes/passkey/`, `server/services/auth/`, `server/services/passkey/` | [security/permissions-security.md](security/permissions-security.md), [security/permissions-v2-effective-engine.md](security/permissions-v2-effective-engine.md) |
| Route access manifest | `server/security/access/`, `config/route-access-manifest.json` | [security/manifest-driven-access-consolidation.md](security/manifest-driven-access-consolidation.md) |
| Settings and admin | `client/src/pages/settings/`, `server/routes/admin/`, `client/src/pages/chatbot-settings/`, `client/src/pages/company-data-reset/`, `client/src/pages/deleted-items/`, `client/src/pages/notification-settings/`, `client/src/pages/orphaned-records/`, `server/services/admin/`, `server/services/company-rules/` | [security/permissions-control-center-admin-guide.md](security/permissions-control-center-admin-guide.md) |
| Audit log | `server/services/audit/` | [engineering/audit-framework.md](engineering/audit-framework.md) |
| Import and Excel export | `server/routes/import/`, `server/routes/ai-import/`, `server/routes/export/exportRoutes.ts`, `server/services/export-excel/`, `server/services/export-data/`, `client/src/pages/live-sheets/`, `client/src/pages/spreadsheet-editor/` | [universal-excel-export/](universal-excel-export/phase-2-engine.md), [engineering/file-size-limits-20261113.md](engineering/file-size-limits-20261113.md) |
| WhatsApp | `server/services/whatsappService.ts`, `server/routes/whatsapp/whatsappRoutes.ts`, `server/routes/scheduledWhatsAppMessageRoutes.ts`, `server/routes/whatsapp-fast-send/`, `server/services/whatsapp-green-api-transport/` | [operations/whatsapp.env.example](operations/whatsapp.env.example) |
| Notifications and real-time refresh | `server/routes/notification/notificationRoutes.ts`, `server/wsServer.ts`, `server/routes/business-alerts/`, `server/services/business-alerts/` | |
| AI chatbot and AI import | `server/routes/chatbot/`, `server/routes/application-ai-lazy/aiAgentRoutes.ts`, `server/routes/ai-import/`, `server/services/aiAgent/`, `server/services/ai-import/`, `server/services/application-ai-lazy/`, `server/services/chatbot/`, `shared/schema/erp/ai.ts`, `client/src/pages/ai-command-center/`, `client/src/pages/ai-validation-page/`, `client/src/pages/chat/` | |
| Read caching and bandwidth | `server/routes/performance/`, `server/services/performance/` | [engineering/bandwidth-cache-hardening.md](engineering/bandwidth-cache-hardening.md) |
| Remote support | `server/routes/remote-control-session/remoteControlSessionRoutes.ts`, `server/routes/screenFeedRoutes.ts`, `server/routes/remote-keyboard-control/`, `server/routes/screen-feed/`, `server/services/remote-control-command/`, `server/services/remote-control-web-socket-transport/`, `server/services/remote-keyboard-command/`, `server/services/remote-support-audit/`, `server/services/remote-support-runtime/`, `server/services/screen-feed-web-socket-transport/`, `server/services/remote-control-session/` | [operations/remote-support-phase-17-transport-resilience.md](operations/remote-support-phase-17-transport-resilience.md) |
| Offline mode and factory LAN (not enabled in production) | `client/src/lib/`, `server/offline/`, `server/edge/`, `server/routes/offline/` | [operations/factory-lan-edge.md](operations/factory-lan-edge.md) |
| Seasonal appearance | `server/routes/seasonalAppearanceRoutes.ts` | [modules/christmas-mode-v2.md](modules/christmas-mode-v2.md) |
| Approvals | `server/routes/approval/`, `server/services/approval/` | |
| HMD AI connector | `server/services/hmdConnector/`, `.github/hmd-connector-compatibility.json` | [engineering/hmd-connector-compatibility.md](engineering/hmd-connector-compatibility.md) |
| Background jobs | `server/services/scheduler/` | |
| Release version and history | `scripts/lib/`, `server/services/release/`, `server/startup/releaseHistoryRuntime.ts`, `release-notes/` | [../release-notes/README.md](../release-notes/README.md) |
| Help and training | `client/src/pages/help-training-workspaces/`, `server/routes/training-media/` | |
| Shared route code | `server/routes/core/`, `server/routes/helpers/`, `server/services/helpers/`, `server/lib/` | [engineering/shared-helpers.md](engineering/shared-helpers.md) |
| Diagnostics | `server/routes/debug/`, `server/services/debug/`, `server/services/operations/` | |
| Schema and migrations | `shared/schema/`, `migrations/`, `scripts/db/migrate.mjs` | [engineering/database-migrations.md](engineering/database-migrations.md) |
