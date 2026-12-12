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
- **Schema** is imported from `@shared/schema` (`shared/schema/index.ts`);
  database changes are numbered files in `migrations/`.

## ERP core

| Module | Pages (`client/src/pages/`) | Routes (`server/routes/`) | Services / helpers | Schema (`shared/schema/`) | Docs |
|---|---|---|---|---|---|
| Accounting: vouchers, ledger, accounts, daybook | `vouchers/`, `accounts/`, `daybook/`, `transactionjournal/`, `accountingcreate/`, `optional-vouchers/` | `vouchers/`, `voucher-entries/`, `accounts/`, `ledger/`, `ledgerRoutes.ts`, `accounting-integrity/` | `server/services/accounting/` | `accounting.ts`, `erp/vouchers.ts` | [accounting/accounting-flow.md](accounting/accounting-flow.md), [accounting/vouchers-flow.md](accounting/vouchers-flow.md) |
| Unified accounting, financial close | | `unifiedAccountingRoutes.ts`, `unifiedAccountingDashboardRoutes.ts`, `fiscalReviewRoutes.ts` | `server/services/accounting/` | `unifiedAccounting.ts` | [accounting/financial-close-and-migrations.md](accounting/financial-close-and-migrations.md), [accounting/group-net-position.md](accounting/group-net-position.md) |
| Cost centers | | `costCenterRoutes.ts`, `costCenterReportingRoutes.ts`, `costCenterHistoricalRoutes.ts` | | `cost-centers.ts` | records in `archive/cost-centers/` |
| Inventory and stock | `stockitems/`, `location-inventory/`, `stock-ledger/`, `stockentryhistory/`, `stocktransferorder/`, `stock-transfer-order/` | `stock/`, `inventory/`, `transfers/`, `inventory-movement/`, `stockTransferImportRoutes.ts` | `server/inventoryHelper.ts` (`adjustInventory`), `server/services/inventory/` | `inventory.ts`, `erp/stock-movements.ts` | [modules/inventory-flow.md](modules/inventory-flow.md), [accounting/inventory-cost-memory-policy.md](accounting/inventory-cost-memory-policy.md) |
| Purchasing, containers and tracking | `containers/`, `containerdetail/`, `git-containers/`, `tracking/`, `poimport/`, `purchaseorderedit/`, `stockotw/` | `containers/`, `containerRoutes.ts`, `containerTrackingRoutes.ts` | `server/services/containers/`, `server/services/container-tracking/` | `containers.ts`, `containersCore.ts` | [modules/containers-flow.md](modules/containers-flow.md) |
| Customers and suppliers | `suppliers/`, `supplierprofitcheck/` | `customers/`, `suppliers/`, `customerRoutes.ts`, `supplierRoutes.ts` | | `erp/parties.ts` | |
| ERP payroll and employees | `payroll/` | `payroll/`, `erp-payroll/`, `employees/` | `server/services/payroll/` | `erp/worker-payroll.ts`, `erp/payroll-advances.ts` | |
| Reports, dashboard, net profit | `dashboard/`, `netprofitdetails/`, `salesreportdetail/` | `stats/`, `statsRoutes.ts`, `reportsRoutes.ts` | `server/services/stats/`, `server/services/reports/` | `erp/dashboards.ts` | |
| Intercompany | `intercompany/` | `intercompanyNotificationRoutes.ts` | `server/services/intercompany/` | `intercompanyTrading.ts`, `erp/sales-intercompany.ts` | records in `archive/intercompany-container-trading/` |
| Support tickets | `tickets/` | `ticketRoutes.ts`, `ticketReportingRoutes.ts` | | `erp/support-tickets.ts` | records in `archive/ticket-management/` |

## Other company types

| Module | Pages (`client/src/pages/`) | Routes (`server/routes/`) | Services | Schema (`shared/schema/`) | Docs |
|---|---|---|---|---|---|
| Factory: production, bales, scanning, orders, dispatch, workers | `factory/` | `factory/`, `factory-workers/`, `factory-payroll/`, `factory-reports/`, `factory-intelligence/`, `factoryRoutes.ts` | `server/services/factory/` | `factory/`, `factoryBase.ts` | [modules/factory-flow.md](modules/factory-flow.md), [navigation/factory-navigation-registry.md](navigation/factory-navigation-registry.md) |
| POS | `pos/` | `pos/`, `posRoutes.ts` | `server/services/pos/` | `pos.ts` | [modules/pos-flow.md](modules/pos-flow.md) |
| Retail | `retail/` | `retailRoutes.ts`, `retailFashionRoutes.ts`, `retailSupplierImportRoutes.ts` | `server/services/retail/` | `retail.ts`, `retailFashion.ts`, `retailPos.ts` | [modules/retail-fashion-inventory.md](modules/retail-fashion-inventory.md) |
| Properties and rentals | `properties/` | `rental/`, `propertiesRentalRoutes.ts`, `erpRentalRoutes.ts`, `factoryRentalRoutes.ts` | `server/services/rental/` | `properties.ts` | [navigation/properties-navigation-registry.md](navigation/properties-navigation-registry.md) |
| Supplier Partner | `sp/` | `sp/`, `sp-migration/` | `server/services/sp/` | `sp.ts` | [navigation/supplier-partner-navigation-registry.md](navigation/supplier-partner-navigation-registry.md) |

## Cross-cutting

| Area | Where | Docs |
|---|---|---|
| Authentication, roles, permissions | `server/auth.ts`, `server/security/`, `server/services/security/`, `server/routes/auth/`, `shared/permissionConfig.ts`, `shared/schema/security.ts` | [security/permissions-security.md](security/permissions-security.md), [security/permissions-v2-effective-engine.md](security/permissions-v2-effective-engine.md) |
| Route access manifest | `server/security/access/`, `config/route-access-manifest.json` | [security/manifest-driven-access-consolidation.md](security/manifest-driven-access-consolidation.md) |
| Settings and admin | `client/src/pages/settings/`, `server/routes/admin/` | [security/permissions-control-center-admin-guide.md](security/permissions-control-center-admin-guide.md) |
| Audit log | `server/services/audit/` | [engineering/audit-framework.md](engineering/audit-framework.md) |
| Import and Excel export | `server/routes/import/`, `server/routes/ai-import/`, `server/routes/export/exportRoutes.ts`, `server/services/export-excel/`, `server/services/export-data/` | [universal-excel-export/](universal-excel-export/phase-2-engine.md), [engineering/file-size-limits-20261113.md](engineering/file-size-limits-20261113.md) |
| WhatsApp | `server/services/whatsappService.ts`, `server/routes/whatsapp/whatsappRoutes.ts`, `server/routes/scheduledWhatsAppMessageRoutes.ts` | [operations/whatsapp.env.example](operations/whatsapp.env.example) |
| Notifications and real-time refresh | `server/routes/notification/notificationRoutes.ts`, `server/wsServer.ts` | |
| AI chatbot and AI import | `server/routes/chatbot/`, `server/routes/application-ai-lazy/aiAgentRoutes.ts`, `server/routes/ai-import/`, `shared/schema/erp/ai.ts` | |
| Read caching and bandwidth | `server/routes/performance/` | [engineering/bandwidth-cache-hardening.md](engineering/bandwidth-cache-hardening.md) |
| Remote support | `server/routes/remote-control-session/remoteControlSessionRoutes.ts`, `server/routes/screenFeedRoutes.ts` | [operations/remote-support-phase-17-transport-resilience.md](operations/remote-support-phase-17-transport-resilience.md) |
| Offline mode and factory LAN (not enabled in production) | `client/src/lib/`, `server/offline/`, `server/edge/`, `server/routes/offline/` | [operations/factory-lan-edge.md](operations/factory-lan-edge.md) |
| Seasonal appearance | `server/routes/seasonalAppearanceRoutes.ts` | [modules/christmas-mode-v2.md](modules/christmas-mode-v2.md) |
| Schema and migrations | `shared/schema/`, `migrations/`, `scripts/db/migrate.mjs` | [engineering/database-migrations.md](engineering/database-migrations.md) |
