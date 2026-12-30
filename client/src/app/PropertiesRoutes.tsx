import { lazyRetry as lazy } from "@/lib/lazyRetry";
const ContainerMargins = lazy(() => import("@/pages/ContainerMargins"));
const GlobalLedger = lazy(() => import("@/pages/agents/GlobalLedger"));
import { Switch, Route, Redirect } from "wouter";
const PropertiesRentalsHub = lazy(() => import("@/pages/properties/PropertiesRentalsHub"));
// Keep the Properties PO route isolated from the large shared ERP/SPA import bundle.
const PropertiesPOImport = lazy(() => import("@/pages/poimport/PropertiesIntercompanyPOImport"));
import { useCompany } from "@/contexts/CompanyContext";
import {
  canUsePropertiesCapability,
  PROPERTIES_LEGACY_RENTAL_REDIRECTS,
} from "@/properties/config/propertiesNavigation";
import { legacyPropertiesIntercompanyDestination } from "@/pages/intercompany/intercompanyLegacyNavigation";
import { AccountingToolbox } from "@/lazyPages";

const PropertiesHelpTraining = lazy(() =>
  import("@/pages/help-training-workspaces/HelpTrainingWorkspaces").then((m) => ({ default: m.PropertiesHelpTraining }))
);
import type { AuthenticatedUser } from "@/contracts/sessionContracts";
import {
  AccountGroups,
  AccountingOpenItems,
  CashBankReconciliation,
  MonetaryFxAccounting,
  UnifiedRentalAccounting,
  GroupConsolidationAccounting,
  HistoricalAccounting,
  ProfessionalFinancialStatements,
  FiscalCloseReview,
  UnifiedAccountingDashboard,
  UnifiedAccountingRollout,
  Agents,
  BalanceRepair,
  ChatbotSettings,
  CompanyDataReset,
  CompanyTransfer,
  DeletedItems,
  ImportCycleDiagnostics,
  InventoryRepair,
  MySettings,
  NetProfitDetails,
  OrphanedRecords,
  PropertiesAccounts,
  PropertiesAnalytics,
  PropertiesCreate,
  PropertiesDashboard,
  PropertiesDaybook,
  TransactionJournal,
  PropertiesLedgerMonthly,
  PropertiesLedgerVouchers,
  PropertiesSettings,
  PropertiesVoucherDetail,
  LegacyVoucherEditRedirect,
  PropertiesVouchers,
  TrackingHub,
  ContainersPage,
  ContainerDetailPage,
  ContainerVerification,
  Suppliers,
  StockHub,
  StockItemDetail,
  ImportStockItems,
  EditSupplier,
  SupplierProformas,
  SupplierProfitCheck,
  PurchaseOrderEdit,
  OffloadDetail,
  AccountingCreate,
} from "@/lazyPages";

interface PropertiesRoutesProps {
  user: Pick<AuthenticatedUser, "role">;
}

/**
 * Route switch for the Properties company shell.
 * All canonical workspace routes live under `/properties/*`.
 */
export function PropertiesRoutes({ user }: PropertiesRoutesProps) {
  const { selectedCompany } = useCompany();
  const isAdmin = canUsePropertiesCapability("admin", user, selectedCompany);
  const isDeveloper = canUsePropertiesCapability("developer", user, selectedCompany);
  const canOpenPersonalSettings = canUsePropertiesCapability("personal", user, selectedCompany);
  const canTrade = canUsePropertiesCapability("trading", user, selectedCompany);
  const canUseInventory = canUsePropertiesCapability("inventory", user, selectedCompany);

  return (
    <Switch>
      <Route path="/properties/help-training">{() => <PropertiesHelpTraining user={user} />}</Route>
      <Route path="/properties/dashboard" component={PropertiesDashboard} />
      <Route path="/properties/accounts" component={PropertiesAccounts} />
      {isDeveloper && accountingRoutes()}
      <Route path="/properties/vouchers/:id/edit" component={LegacyVoucherEditRedirect} />
      <Route path="/properties/voucher-detail/:voucherId" component={PropertiesVoucherDetail} />
      <Route path="/properties/vouchers">{() => <PropertiesVouchers />}</Route>
      <Route path="/properties/create" component={PropertiesCreate} />
      <Route path="/properties/analytics" component={PropertiesAnalytics} />
      <Route path="/properties/agents" component={Agents} />
      <Route path="/properties/global-ledger" component={GlobalLedger} />
      <Route path="/properties/daybook">{() => <PropertiesDaybook user={user} />}</Route>
      {selectedCompany && canUsePropertiesCapability("allDaybook", user, selectedCompany) && (
        <Route path="/properties/transaction-journal">
          {() => (
            <TransactionJournal
              key={`${selectedCompany.id}:${selectedCompany.role}`}
              defaultCompanyId={selectedCompany.id}
            />
          )}
        </Route>
      )}

      {/* Phase 1: expose existing company-scoped logistics and supplier screens in Properties. */}
      {canUseInventory && <Route path="/properties/po-import" component={PropertiesPOImport} />}
      <Route path="/properties/tracking" component={TrackingHub} />
      <Route path="/properties/containers/:containerId/verification" component={ContainerVerification} />
      <Route path="/properties/containers/:id" component={ContainerDetailPage} />
      <Route path="/properties/containers" component={ContainersPage} />
      {/* Reuse company-scoped Stock Items, Query, Offload Search and OTW.
          Keep all management and import routes inside Properties mode. */}
      {canUseInventory && inventoryRoutes()}
      <Route path="/properties/offloads/:id" component={OffloadDetail} />
      <Route path="/properties/suppliers/:supplierId/proformas" component={SupplierProformas} />
      <Route path="/properties/suppliers/:id/edit" component={EditSupplier} />
      <Route path="/properties/suppliers">{() => <Suppliers />}</Route>
      {canUseInventory && <Route path="/properties/supplier-profit-check">{() => selectedCompany?.id===13 && new URLSearchParams(window.location.search).get("view")==="containers" ? <ContainerMargins /> : <>{selectedCompany?.id===13 && <a className="inline-block m-3 rounded-lg bg-blue-600 text-white px-4 py-2" href="/properties/supplier-profit-check?view=containers">Container profitability →</a>}<SupplierProfitCheck /></>}</Route>}
      <Route path="/properties/purchase-orders/:id/edit" component={PurchaseOrderEdit} />
      <Route path="/properties/master-data" component={AccountingCreate} />

      {canTrade && (
        <Route path="/properties/container-trading">{() => <Redirect replace to="/properties/po-import" />}</Route>
      )}
      {/* Phase 7: preserve bookmarked URLs without rendering duplicate editors. */}
      {canTrade && (
        <Route path="/properties/linked-trades">
          {() => (
            <Redirect replace to={legacyPropertiesIntercompanyDestination("linked-trades", window.location.search)} />
          )}
        </Route>
      )}
      {canTrade && (
        <Route path="/properties/intercompany-payments">
          {() => <Redirect replace to={legacyPropertiesIntercompanyDestination("intercompany-payments")} />}
        </Route>
      )}
      {canTrade && (
        <Route path="/properties/intercompany-lifecycle">
          {() => (
            <Redirect
              replace
              to={legacyPropertiesIntercompanyDestination("intercompany-lifecycle", window.location.search)}
            />
          )}
        </Route>
      )}
      <Route path="/properties/rentals" component={PropertiesRentalsHub} />
      {Object.entries(PROPERTIES_LEGACY_RENTAL_REDIRECTS).map(([from, to]) => (
        <Route key={from} path={from}>
          {() => <Redirect replace to={to} />}
        </Route>
      ))}

      {isDeveloper && <Route path="/properties/transfer" component={CompanyTransfer} />}
      <Route path="/properties/ledger-monthly/:accountId" component={PropertiesLedgerMonthly} />
      <Route path="/properties/ledger-vouchers/:accountId/:year/:month" component={PropertiesLedgerVouchers} />
      {isAdmin && administrationRoutes()}
      {canOpenPersonalSettings && <Route path="/properties/my-settings" component={MySettings} />}

      <Route>
        <Redirect replace to="/properties/daybook" />
      </Route>
    </Switch>
  );
}

function accountingRoutes() {
  return (
    <>
      <Route path="/properties/accounting/toolbox" component={AccountingToolbox} />
      <Route path="/properties/accounting/open-items" component={AccountingOpenItems} />
      <Route path="/properties/accounting/cash-bank" component={CashBankReconciliation} />
      <Route path="/properties/accounting/monetary-fx" component={MonetaryFxAccounting} />
      <Route path="/properties/accounting/rentals" component={UnifiedRentalAccounting} />
      <Route path="/properties/accounting/consolidation" component={GroupConsolidationAccounting} />
      <Route path="/properties/accounting/history" component={HistoricalAccounting} />
      <Route path="/properties/accounting/statements" component={ProfessionalFinancialStatements} />
      <Route path="/properties/accounting/fiscal-review" component={FiscalCloseReview} />
      <Route path="/properties/accounting/dashboard" component={UnifiedAccountingDashboard} />
      <Route path="/properties/accounting/rollout" component={UnifiedAccountingRollout} />
    </>
  );
}

function administrationRoutes() {
  return (
    <>
      <Route path="/properties/settings" component={PropertiesSettings} />
      <Route path="/properties/net-position-details" component={NetProfitDetails} />
      <Route path="/properties/deleted-items" component={DeletedItems} />
      <Route path="/properties/orphaned-records" component={OrphanedRecords} />
      <Route path="/properties/chatbot-settings" component={ChatbotSettings} />
      <Route path="/properties/import-cycle-diagnostics" component={ImportCycleDiagnostics} />
      <Route path="/properties/inventory-repair" component={InventoryRepair} />
      <Route path="/properties/company-data-reset" component={CompanyDataReset} />
      <Route path="/properties/account-groups" component={AccountGroups} />
      <Route path="/properties/balance-repair" component={BalanceRepair} />
    </>
  );
}

function inventoryRoutes() {
  return (
    <>
      <Route path="/properties/stock-query/:id" component={StockItemDetail} />
      <Route path="/properties/import-stock-items" component={ImportStockItems} />
      <Route path="/properties/stock">{() => <StockHub />}</Route>
    </>
  );
}
