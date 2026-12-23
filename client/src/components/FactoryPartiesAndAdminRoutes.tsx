// Extracted from ./FactoryRoutes.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { Route, Redirect } from "wouter";
import type { ShellUser } from "@/app/shellUser";
import {
  BalanceRepair,
  BaleProductImages,
  BarcodeLookup,
  Chat,
  ChatbotSettings,
  CompanyDataReset,
  ConflictCenter,
  CustomerLogosSettings,
  DailyProductionReport,
  DeletedItems,
  FactoryAlerts,
  FactoryBaleRelabeling,
  FactoryBrokerVisualStatement,
  FactoryCustomerStatement,
  FactoryDashboardIntel,
  FactoryEmployeeDetail,
  FactoryFinancialHub,
  FactoryFinancialSnapshot,
  FactoryImport,
  FactoryIntelSettings,
  FactoryIntelligenceFeature,
  FactoryIntelligenceSettings,
  FactoryMhdViewManagerPage,
  FactoryKpis,
  FactoryNetPositionDetails,
  FactoryPOS,
  FactoryPartiesHub,
  ProductionComparison,
  FactoryPayrollHub,
  FactoryProductionIntelHub,
  FactoryRentalPayments,
  FactoryRentalShops,
  FactoryRentalWarehouses,
  FactorySheetsAndSacks,
  FactorySupplierHub,
  FactoryWorkerDetail,
  ImportCycleDiagnostics,
  IntercompanyLinks,
  IntercompanyRequests,
  InventoryRepair,
  LabelBannersSettings,
  LedgerMonthlySummary,
  LedgerVouchers,
  MergeBaleProducts,
  FactoryCatalogTranslations,
  MySettings,
  OrphanedRecords,
  Settings,
  SpreadsheetEditor,
  WipersReEntry,
} from "@/lazyPages";

const FactoryOthers = lazy(() => import("@/pages/factory/others/FactoryOthers"));
const WasteDispatchPage = lazy(() => import("@/pages/factory/WasteDispatchOptimized"));

export interface FactoryPartiesAndAdminRoutesArgs {
  user: ShellUser;
  myAccess:
    | {
        fullAccess?: boolean;
        pageKeys?: string[];
        hiddenCostFields?: string[];
      }
    | undefined;
  factoryDefaultPage: string;
  isDeveloper: boolean;
  isAdminOrDev: boolean;
  isAdminOwnerOrDev: boolean;
}

/** The ten optional analysis pages; the access guard keeps a switched-off one closed. */
function ownerIntelligenceRoutes() {
  return (
    <>
      <Route path="/factory/owner-control-dashboard">
        {() => <FactoryIntelligenceFeature feature="owner-dashboard" />}
      </Route>
      <Route path="/factory/intelligence/live-profit">
        {() => <FactoryIntelligenceFeature feature="live-profit" />}
      </Route>
      <Route path="/factory/intelligence/break-even">{() => <FactoryIntelligenceFeature feature="break-even" />}</Route>
      <Route path="/factory/intelligence/expected-actual">
        {() => <FactoryIntelligenceFeature feature="expected-actual" />}
      </Route>
      <Route path="/factory/intelligence/price-simulator">
        {() => <FactoryIntelligenceFeature feature="price-simulator" />}
      </Route>
      <Route path="/factory/intelligence/labor-cost">{() => <FactoryIntelligenceFeature feature="labor-cost" />}</Route>
      <Route path="/factory/intelligence/stock-aging">
        {() => <FactoryIntelligenceFeature feature="stock-aging" />}
      </Route>
      <Route path="/factory/intelligence/dead-stock">{() => <FactoryIntelligenceFeature feature="dead-stock" />}</Route>
      <Route path="/factory/intelligence/production-planning">
        {() => <FactoryIntelligenceFeature feature="production-planning" />}
      </Route>
      <Route path="/factory/intelligence/balance-control">
        {() => <FactoryIntelligenceFeature feature="balance-control" />}
      </Route>
      <Route path="/factory/intelligence-settings" component={FactoryIntelligenceSettings} />
    </>
  );
}

/**
 * The second half of the Factory route table, in its original order. It is
 * returned as a fragment because wouter's <Switch> flattens fragments, so these
 * routes are matched exactly as if they were written inline after the first half.
 */
function partiesAndAdminRoutes({
  user,
  myAccess,
  factoryDefaultPage,
  isDeveloper,
  isAdminOrDev,
  isAdminOwnerOrDev,
}: FactoryPartiesAndAdminRoutesArgs) {
  return (
    <>
      <Route path="/factory/parties" component={FactoryPartiesHub} />
      <Route path="/factory/customers/:id" component={FactoryCustomerStatement} />
      <Route path="/factory/customers">
        <Redirect replace to="/factory/parties?section=customers" />
      </Route>
      <Route path="/factory/payroll-hub" component={FactoryPayrollHub} />
      <Route path="/factory/insurance">
        <Redirect replace to="/factory/payroll-hub?section=insurance" />
      </Route>
      <Route path="/factory/sheets-sacks" component={FactorySheetsAndSacks} />
      <Route path="/factory/employees/:id" component={FactoryEmployeeDetail} />
      <Route path="/factory/employees">
        <Redirect replace to="/factory/payroll-hub?section=employees" />
      </Route>
      <Route path="/factory/workers/:id" component={FactoryWorkerDetail} />
      <Route path="/factory/workers">
        <Redirect replace to="/factory/payroll-hub?section=workers" />
      </Route>
      <Route path="/factory/worker-payroll">
        <Redirect replace to="/factory/payroll-hub?section=workers&tab=payroll" />
      </Route>
      <Route path="/factory/supplier-report">
        <Redirect replace to="/factory/intelligence/supplier-hub?section=report" />
      </Route>
      <Route path="/factory/supplier-statement">
        <Redirect replace to="/factory/intelligence/supplier-hub?section=statement" />
      </Route>
      <Route path="/factory/broker-visual-statement" component={FactoryBrokerVisualStatement} />
      <Route path="/factory/barcode-lookup" component={BarcodeLookup} />
      <Route path="/factory/import" component={FactoryImport} />
      <Route path="/factory/bale-relabeling" component={FactoryBaleRelabeling} />
      <Route path="/factory/merge-bale-products" component={MergeBaleProducts} />
      <Route path="/factory/catalog-translations" component={FactoryCatalogTranslations} />
      <Route path="/factory/bale-product-images" component={BaleProductImages} />
      <Route path="/factory/customer-logos" component={CustomerLogosSettings} />
      <Route path="/factory/label-banners" component={LabelBannersSettings} />
      <Route path="/factory/bale-relabeling/wipers-re-entry" component={WipersReEntry} />
      <Route path="/factory/users">
        <Redirect replace to="/factory/settings" />
      </Route>
      <Route path="/factory/ledger-monthly/:accountId" component={LedgerMonthlySummary} />
      <Route path="/factory/ledger-vouchers/:accountId/:year/:month" component={LedgerVouchers} />
      <Route path="/factory/intelligence/dashboard" component={FactoryDashboardIntel} />
      <Route path="/factory/intelligence/kpis" component={FactoryKpis} />
      <Route path="/factory/intelligence/profitability">
        <Redirect replace to="/factory/intelligence/financial-hub" />
      </Route>
      <Route path="/factory/intelligence/alerts" component={FactoryAlerts} />
      <Route path="/factory/intelligence/supplier-hub" component={FactorySupplierHub} />
      <Route path="/factory/intelligence/financial-hub" component={FactoryFinancialHub} />
      <Route path="/factory/intelligence/production-hub" component={FactoryProductionIntelHub} />
      <Route path="/factory/intelligence/supplier-scores">
        <Redirect replace to="/factory/intelligence/supplier-hub?section=scores" />
      </Route>
      <Route path="/factory/intelligence/mix-optimizer">
        <Redirect replace to="/factory/intelligence/production-hub?section=mix-optimizer" />
      </Route>
      <Route path="/factory/intelligence/cashflow">
        <Redirect replace to="/factory/intelligence/financial-hub" />
      </Route>
      <Route path="/factory/intelligence/waste">
        <Redirect replace to="/factory/intelligence/production-hub?section=waste" />
      </Route>
      <Route path="/factory/waste-dispatch" component={WasteDispatchPage} />
      <Route path="/factory/pos" component={FactoryPOS} />
      <Route path="/factory/bale-ledger">
        {() => <Redirect replace to="/factory/others?tab=product-comparison" />}
      </Route>
      <Route path="/factory/intelligence/mhd-view" component={FactoryMhdViewManagerPage} />
      <Route path="/factory/intelligence/settings" component={FactoryIntelSettings} />
      {isDeveloper && <Route path="/factory/spreadsheet" component={SpreadsheetEditor} />}
      {isDeveloper && <Route path="/factory/chat" component={Chat} />}
      <Route path="/factory/conflicts" component={ConflictCenter} />
      {isAdminOwnerOrDev && <Route path="/factory/settings" component={Settings} />}
      {!hasRolePermission(user?.role, "restricted.erp_tester") && <Route path="/my-settings" component={MySettings} />}
      <Route path="/intercompany-requests" component={IntercompanyRequests} />
      <Route path="/intercompany-links" component={IntercompanyLinks} />
      {isAdminOwnerOrDev && <Route path="/factory/deleted-items" component={DeletedItems} />}
      {isAdminOwnerOrDev && <Route path="/factory/orphaned-records" component={OrphanedRecords} />}
      {isAdminOwnerOrDev && <Route path="/factory/chatbot-settings" component={ChatbotSettings} />}
      {isAdminOwnerOrDev && <Route path="/factory/import-cycle-diagnostics" component={ImportCycleDiagnostics} />}
      {isAdminOwnerOrDev && <Route path="/factory/inventory-repair" component={InventoryRepair} />}
      {isAdminOwnerOrDev && <Route path="/factory/company-data-reset" component={CompanyDataReset} />}
      <Route path="/factory/net-position-details" component={FactoryNetPositionDetails} />
      <Route path="/factory/net-profit-analytics">
        <Redirect replace to="/factory/intelligence/financial-hub" />
      </Route>
      <Route path="/factory/net-position">
        <Redirect replace to="/factory/intelligence/financial-hub" />
      </Route>
      <Route path="/factory/financial-snapshot" component={FactoryFinancialSnapshot} />
      <Route path="/factory/production-comparison" component={ProductionComparison} />
      <Route path="/factory/others" component={FactoryOthers} />
      <Route path="/factory/production-report">
        {() => {
          const legacyTab = new URLSearchParams(window.location.search).get("tab");
          return legacyTab === "comparison" || legacyTab === "product-comparison" ? (
            <Redirect replace to={`/factory/others?tab=${legacyTab}`} />
          ) : (
            <DailyProductionReport />
          );
        }}
      </Route>
      <Route path="/factory/rental/warehouses" component={FactoryRentalWarehouses} />
      <Route path="/factory/rental/shops" component={FactoryRentalShops} />
      <Route path="/factory/rental/payments" component={FactoryRentalPayments} />
      {isAdminOrDev && <Route path="/balance-repair" component={BalanceRepair} />}
      <Route>{myAccess !== undefined ? <Redirect replace to={factoryDefaultPage} /> : null}</Route>
    </>
  );
}

/** The analysis pages, then the rest: the last route of the second half matches everything. */
export function factoryPartiesAndAdminRoutes(args: FactoryPartiesAndAdminRoutesArgs) {
  return (
    <>
      {ownerIntelligenceRoutes()}
      {partiesAndAdminRoutes(args)}
    </>
  );
}
