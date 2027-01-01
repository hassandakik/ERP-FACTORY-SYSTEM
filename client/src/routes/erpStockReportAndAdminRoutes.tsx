// Extracted from ./ErpRoutes.tsx
import { Route, Redirect } from "wouter";
import NotFound from "@/pages/not-found";
import {
  AccountGroups,
  AccountMigration,
  BalanceRepair,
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
  StockSummaryReport,
  StockItemHistory,
  StockItemVouchers,
  StockTransferOrder,
  SupplierProfitReconciliation,
} from "@/lazyPages";
import type { useErpRouteGuards } from "./useErpRouteGuards";
import type { ErpFeatureAccess } from "@/app/erpAccess";

/** Old addresses of pages that live in the factory company. */
const factoryPageRedirects = (
  <>
    <Route path="/factory-production">
      <Redirect replace to="/factory/raw-stock" />
    </Route>
    <Route path="/bales">
      <Redirect replace to="/factory/raw-stock" />
    </Route>
    <Route path="/production-bales">
      <Redirect replace to="/factory/stock-entry" />
    </Route>
    <Route path="/bale-products">
      <Redirect replace to="/factory/bale-products" />
    </Route>
  </>
);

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
          <Redirect replace to="/stock?tab=query" />
        </Route>
      ) : (
        <Route path="/stock-query">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      {canAccess("stock_items") ? (
        <Route path="/offload-item-search">
          <Redirect replace to="/stock?tab=offload" />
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
        <Redirect replace to="/sales-tools?tab=transfers" />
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
      {G("/stock-summary-profitability", "sales_report", StockSummaryReport)}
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

      {canAccess("pos_daybook") ? (
        <Route path="/pos-daybook">
          <Redirect replace to="/sales-tools?tab=daybook" />
        </Route>
      ) : (
        <Route path="/pos-daybook">
          <Redirect replace to="/tracking" />
        </Route>
      )}
      <Route path="/pos-price-list">
        <Redirect replace to="/sales-tools?tab=pricelist" />
      </Route>
      <Route path="/price-list">
        <Redirect replace to="/sales-tools?tab=pricelist" />
      </Route>
      {G("/opening-stock", "stock_items", OpeningStockSummary)}
      {G("/opening-stock/:groupId", "stock_items", OpeningStockDetail)}
      {G("/closing-stock-summary", "stock_items", ClosingStockSummary)}
      {G("/closing-stock/:groupId", "stock_items", ClosingStockDetail)}
      {G("/barcode-manager", "stock_items", BarcodeManager)}
      {R("/chat", true, Chat)}

      {factoryPageRedirects}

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
        <Redirect replace to="/sp/setup" />
      </Route>
      <Route path="/sp/gc-migration">
        <Redirect replace to="/sp/setup" />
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
