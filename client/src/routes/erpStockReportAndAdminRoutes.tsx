// Extracted from ./ErpRoutes.tsx
import { Route, Redirect } from "wouter";
import NotFound from "@/pages/not-found";
import {
  AccountGroups,
  AccountMigration,
  AccountTransfer,
  BalanceRepair,
  BaleLedger,
  BarcodeManager,
  Chat,
  ChatbotSettings,
  ClosingStockDetail,
  ClosingStockSummary,
  CompanyDataReset,
  CompanyTransfer,
  ConflictCenter,
  ConvergenceReconciliation,
  DeletedItems,
  ErpRentalPayments,
  ErpRentalShops,
  ErpRentalWarehouses,
  ImportCycleDiagnostics,
  ItemMarketAnalysis,
  IntercompanyLinks,
  IntercompanyRequests,
  InventoryRepair,
  LiveSheets,
  LocationMonthlySummary,
  LocationVouchers,
  MySettings,
  NetProfitDetails,
  NetProfitReport,
  NotificationSettings,
  OpeningStockDetail,
  OpeningStockSummary,
  OptionalVouchers,
  OrphanedRecords,
  SalesReport,
  SalesReportComparison,
  SalesReportDetail,
  SalesToolsHub,
  Settings,
  SpReports,
  SpSetup,
  SpreadsheetEditor,
  StockInSalesReport,
  StockItemHistory,
  StockItemVouchers,
  StockTransferOrder,
  SupplierProfitReconciliation,
} from "@/lazyPages";
import type { useErpRouteGuards } from "./useErpRouteGuards";
import type { ErpFeatureAccess } from "@/app/erpAccess";

export function erpStockReportAndAdminRoutes({
  canAccess,
  erpAccess,
  G,
  R,
}: {
  canAccess: ReturnType<typeof useErpRouteGuards>["canAccess"];
  erpAccess: ErpFeatureAccess | undefined;
  G: ReturnType<typeof useErpRouteGuards>["G"];
  R: ReturnType<typeof useErpRouteGuards>["R"];
}) {
  return (
    <>
      {canAccess("stock_query") ? (
        <Route path="/stock-query">
          <Redirect to="/stock?tab=query" />
        </Route>
      ) : (
        <Route path="/stock-query">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {canAccess("stock_items") ? (
        <Route path="/offload-item-search">
          <Redirect to="/stock?tab=offload" />
        </Route>
      ) : (
        <Route path="/offload-item-search">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {canAccess("location_summary") && canAccess("stock_query") ? (
        renderRoute()
      ) : (
        <Route path="/location-summary">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      <Route path="/stock-transfer-order" component={StockTransferOrder} />
      <Route path="/sales-tools">{() => <SalesToolsHub access={erpAccess} />}</Route>
      <Route path="/stock-transfers">
        <Redirect to="/sales-tools?tab=transfers" />
      </Route>
      {G("/optional-vouchers", "optional_vouchers", OptionalVouchers)}

      {G("/stock-items/:id/history", "stock_items", StockItemHistory)}
      {G("/stock-items/:id/history/:year/:month", "stock_items", StockItemVouchers)}
      {G("/stock-items/:stockItemId/monthly-summary", "stock_items", LocationMonthlySummary)}
      {G("/locations/:locationId/stock-items/:stockItemId/history", "location_inventory", LocationMonthlySummary)}
      {G(
        "/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month",
        "location_inventory",
        LocationVouchers
      )}

      {G("/sales-report", "sales_report", SalesReport)}
      {G("/supplier-profit-reconciliation", "sales_report", SupplierProfitReconciliation)}
      {G("/stock-in-sales-report", "sales_report", StockInSalesReport)}
      {G("/item-market-analysis", "sales_report", ItemMarketAnalysis)}
      {G("/sales-report/detail", "sales_report", () => (
        <SalesReportDetail stockQueryEnabled={canAccess("stock_query")} />
      ))}
      {G("/sales-report/comparison", "sales_report", SalesReportComparison)}

      {R("/company-transfer", true, CompanyTransfer)}
      {G("/net-profit-report", "analytics", NetProfitReport)}
      {R("/spreadsheet", true, SpreadsheetEditor)}
      {R("/live-sheets", true, LiveSheets)}

      {/* The combined view lives behind the toggle on Inventory → On The Way. */}
      {canAccess("stock_otw") ? (
        <Route path="/combined-inventory">
          <Redirect replace to="/inventory?tab=on-the-way&view=combined" />
        </Route>
      ) : canAccess("stock_items") ? (
        <Route path="/combined-inventory">
          <Redirect replace to="/stock?tab=items" />
        </Route>
      ) : (
        <Route path="/combined-inventory">
          <Redirect replace to="/tracking" />
        </Route>
      )}

      {G("/bale-ledger", "stock_items", BaleLedger)}
      {canAccess("pos_daybook") ? (
        <Route path="/pos-daybook">
          <Redirect to="/sales-tools?tab=daybook" />
        </Route>
      ) : (
        <Route path="/pos-daybook">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      <Route path="/pos-price-list">
        <Redirect to="/sales-tools?tab=pricelist" />
      </Route>
      <Route path="/price-list">
        <Redirect to="/sales-tools?tab=pricelist" />
      </Route>
      {G("/opening-stock", "stock_items", OpeningStockSummary)}
      {G("/opening-stock/:groupId", "stock_items", OpeningStockDetail)}
      {G("/closing-stock-summary", "stock_items", ClosingStockSummary)}
      {G("/closing-stock/:groupId", "stock_items", ClosingStockDetail)}
      {G("/barcode-manager", "stock_items", BarcodeManager)}
      {R("/chat", true, Chat)}

      <Route path="/factory-production">
        <Redirect to="/factory/raw-stock" />
      </Route>
      <Route path="/bales">
        <Redirect to="/factory/raw-stock" />
      </Route>
      <Route path="/production-bales">
        <Redirect to="/factory/stock-entry" />
      </Route>
      <Route path="/bale-products">
        <Redirect to="/factory/bale-products" />
      </Route>

      <Route path="/erp/rental/warehouses" component={ErpRentalWarehouses} />
      <Route path="/erp/rental/shops" component={ErpRentalShops} />
      <Route path="/erp/rental/payments" component={ErpRentalPayments} />
      <Route path="/conflicts" component={ConflictCenter} />

      {R("/settings", true, Settings)}
      {R("/intercompany-links", true, IntercompanyLinks)}
      <Route path="/intercompany-requests" component={IntercompanyRequests} />
      {R("/orphaned-records", true, OrphanedRecords)}
      {R("/deleted-items", true, DeletedItems)}
      {R("/chatbot-settings", true, ChatbotSettings)}
      {R("/notification-settings", true, NotificationSettings)}
      {R("/account-groups", true, AccountGroups)}
      {R("/import-cycle-diagnostics", true, ImportCycleDiagnostics)}
      {R("/inventory-repair", true, InventoryRepair)}
      {R("/balance-repair", true, BalanceRepair)}
      {R("/convergence-reconciliation", true, ConvergenceReconciliation)}
      {R("/net-position-details", true, NetProfitDetails)}
      {R("/company-data-reset", true, CompanyDataReset)}
      {R("/account-migration", true, AccountMigration)}
      {R("/account-transfer", true, AccountTransfer)}
      {R("/my-settings", true, MySettings)}
      {/* Retired Supplier Partner pages (Overview, Opening Stock, Aliases, Golden Coast): old links land on SP Reports. */}
      <Route path="/sp">
        <Redirect replace to="/sp/reports" />
      </Route>
      <Route path="/sp/opening-stock">
        <Redirect replace to="/sp/reports" />
      </Route>
      <Route path="/sp/reports" component={SpReports} />
      <Route path="/sp/aliases">
        <Redirect replace to="/sp/reports" />
      </Route>
      <Route path="/sp/golden-coast">
        <Redirect replace to="/sp/reports" />
      </Route>
      <Route path="/sp/migration">
        <Redirect to="/sp/setup" />
      </Route>
      <Route path="/sp/gc-migration">
        <Redirect to="/sp/setup" />
      </Route>
      <Route path="/sp/setup" component={SpSetup} />

      <Route component={NotFound} />
    </>
  );
}

function renderRoute() {
  return (
    <Route path="/location-summary">
      {/* Stock Query has no "summary" tab; open the Stock hub's query tab directly. */}
      <Redirect replace to="/stock?tab=query" />
    </Route>
  );
}
