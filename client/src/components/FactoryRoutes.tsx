/**
 * FactoryRoutes — inner route table for factory/factory_v2 companies.
 * Rendered inside the <Suspense> / <ErrorBoundary> wrapper in AuthenticatedApp.
 * All page components are lazy-loaded from lazyPages.ts.
 *
 * Props received from AuthenticatedApp:
 *   user              — auth user object (for role-gated routes)
 *   myAccess          — factory access data (pageKeys, hiddenCostFields)
 *   factoryDefaultPage — computed landing page for this user
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
const TicketManagement = lazy(() => import("@/pages/ticket-management/TicketManagement"));
import { Switch, Route, Redirect } from "wouter";
import type { ShellUser } from "@/app/shellUser";
import {
  AccountingCreate,
  AccountingToolbox,
  AccountingOpenItems,
  CashBankReconciliation,
  MonetaryFxAccounting,
  FactoryProductionAccounting,
  UnifiedRentalAccounting,
  GroupConsolidationAccounting,
  HistoricalAccounting,
  ProfessionalFinancialStatements,
  FiscalCloseReview,
  UnifiedAccountingDashboard,
  UnifiedAccountingRollout,
  Agents,
  Analytics,
  BalanceRepair,
  BaleProducts,
  BaleStockEntry,
  FactoryAccounts,
  CostCenters,
  FactoryBaleProductAllMonths,
  FactoryBaleProductHistory,
  FactoryContacts,
  FactoryBaleProductMonthDetail,
  FactoryBaleTracking,
  FactoryBalesHub,
  FactoryContainerCreate,
  FactoryContainerLoadingScan,
  FactoryContainersHub,
  FactoryDaybook,
  FactoryDispatchBatchDetail,
  FactoryDispatchBatchScan,
  FactoryDispatchLoadings,
  FactoryInvoiceCreate,
  FactoryInvoiceLoadingScan,
  FactoryInvoicing,
  FactoryLoadingsHub,
  FactoryLocationInventory,
  FactoryOpeningBalanceEdit,
  FactoryPendingInvoiceVerify,
  FactoryPriceList,
  FactoryRawMaterialsHub,
  FactoryReprintLabels,
  FactoryStockAllocationV5,
  FactoryStockBaleList,
  FactoryStockItemDetail,
  FactoryTransporters,
  FactoryVouchers,
  Payroll,
  ProductionRawStock,
  ProformaAddLine,
  RawStockRecalculate,
  VoucherDetail,
  LegacyVoucherEditRedirect,
} from "@/lazyPages";
import { factoryPartiesAndAdminRoutes } from "./FactoryPartiesAndAdminRoutes";

const FactoryOptionalVouchers = lazy(() => import("@/pages/optional-vouchers/OptionalVouchers"));
const FactoryStockQueryWorkspace = lazy(
  () => import("@/pages/factory/stock-query-workspace/FactoryStockQueryWorkspace")
);
const FactoryMonthlyProductionMatrix = lazy(
  () => import("@/pages/factory/monthly-production-matrix/FactoryMonthlyProductionMatrix")
);
const FactoryMonthlyProductionWorkers = lazy(() =>
  import("@/pages/factory/monthly-production-drilldown/FactoryMonthlyProductionDrilldown").then((module) => ({
    default: module.FactoryMonthlyProductionWorkers,
  }))
);
const FactoryMonthlyProductionBales = lazy(() =>
  import("@/pages/factory/monthly-production-drilldown/FactoryMonthlyProductionDrilldown").then((module) => ({
    default: module.FactoryMonthlyProductionBales,
  }))
);
const FactoryHelpTraining = lazy(() =>
  import("@/pages/help-training-workspaces/HelpTrainingWorkspaces").then((m) => ({ default: m.FactoryHelpTraining }))
);
const AccountGroups = lazy(() => import("@/pages/account-groups/AccountGroups"));
const FactoryInvoiceDetailBilingual = lazy(
  () => import("@/pages/factory/invoice-detail-bilingual/FactoryInvoiceDetailBilingual")
);
const FactoryProductionBonuses = lazy(() => import("@/pages/factory/FactoryProductionBonuses"));
const FactoryLoadingDispatch = lazy(() => import("@/pages/factory/loading-dispatch/FactoryLoadingDispatch"));
const FactoryLoadingDispatchCompare = lazy(
  () => import("@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchCompare")
);
const FactoryLoadingDispatchReport = lazy(
  () => import("@/pages/factory/loading-dispatch/FactoryLoadingDispatchReport")
);
const FactoryStockAllocationV5CreateProforma = lazy(
  () => import("@/pages/factory/stock-allocation-v5-proforma/FactoryStockAllocationV5CreateProforma")
);
const FactoryStockAllocationV5EditProforma = lazy(
  () => import("@/pages/factory/stock-allocation-v5-proforma/FactoryStockAllocationV5EditProforma")
);

interface FactoryRoutesProps {
  user: ShellUser;
  myAccess:
    | {
        fullAccess?: boolean;
        pageKeys?: string[];
        hiddenCostFields?: string[];
      }
    | undefined;
  factoryDefaultPage: string;
}

const BalesHistoryRedirect = () => <Redirect replace to="/factory/bales-hub?tab=history" />;

export function FactoryRoutes({ user, myAccess, factoryDefaultPage }: FactoryRoutesProps) {
  const isDeveloper = hasRolePermission(user?.role, "system.developer");
  const isAdminOrDev = hasRolePermission(user?.role, "company.admin") || isDeveloper;
  const isAdminOwnerOrDev = canAccessCompany(user, isDeveloper);
  const renderRoute = () =>
    (hasRolePermission(user?.role, "company.admin") || hasRolePermission(user?.role, "company.owner")) &&
    !myAccess?.hiddenCostFields?.includes("hide_tab_stockentry_production_targets") && (
      <Route path="/factory/production-bonuses" component={FactoryProductionBonuses} />
    );
  return (
    <Switch>
      <Route path="/factory/tickets/new">{() => <TicketManagement sourceMode="factory" />}</Route>
      <Route path="/factory/tickets">{() => <TicketManagement sourceMode="factory" />}</Route>
      <Route path="/factory/help-training">{() => <FactoryHelpTraining user={user} />}</Route>
      <Route path="/factory/daybook">
        {() => (isAdminOwnerOrDev ? <FactoryDaybook /> : <Redirect replace to={factoryDefaultPage} />)}
      </Route>
      <Route path="/factory/transporters" component={FactoryTransporters} />
      <Route path="/factory/finance">
        <Redirect replace to="/factory/payroll-hub?section=workers" />
      </Route>
      <Route path="/factory/suppliers">
        <Redirect replace to="/factory/parties?section=suppliers" />
      </Route>
      <Route path="/factory/containers/new" component={FactoryContainerCreate} />
      <Route path="/factory/containers">
        <Redirect replace to="/factory/containers-hub" />
      </Route>
      <Route path="/factory/bale-products" component={BaleProducts} />
      <Route path="/factory/raw-stock/opening-balance/:id/edit" component={FactoryOpeningBalanceEdit} />
      <Route path="/factory/raw-stock/recalculate" component={RawStockRecalculate} />
      <Route path="/factory/raw-stock" component={ProductionRawStock} />
      <Route path="/factory/raw-materials" component={FactoryRawMaterialsHub} />
      <Route path="/factory/pressing">
        <Redirect replace to="/factory/stock-entry" />
      </Route>
      <Route path="/factory/finalize">
        <Redirect replace to="/factory/stock-entry" />
      </Route>
      {renderRoute()}
      <Route path="/factory/stock-entry" component={BaleStockEntry} />
      <Route path="/factory/bales-history" component={BalesHistoryRedirect} />
      <Route path="/factory/bales-hub" component={FactoryBalesHub} />
      <Route path="/factory/reprint-labels" component={FactoryReprintLabels} />
      <Route path="/factory/location-inventory" component={FactoryLocationInventory} />
      {/* Historical developer-only preview URL renders the live inventory instead of sample data. */}
      <Route path="/factory/location-inventory-mockup" component={FactoryLocationInventory} />
      <Route
        path="/factory/bale-product-history/:productId/:locationId/:year/all"
        component={FactoryBaleProductAllMonths}
      />
      <Route
        path="/factory/bale-product-history/:productId/:locationId/:year/:month"
        component={FactoryBaleProductMonthDetail}
      />
      <Route path="/factory/bale-product-history/:productId/:locationId" component={FactoryBaleProductHistory} />
      <Route path="/factory/containers-hub" component={FactoryContainersHub} />
      <Route path="/factory/stock-otw">
        <Redirect replace to="/factory/containers-hub" />
      </Route>
      <Route path="/factory/stock-bale-list" component={FactoryStockBaleList} />
      <Route path="/factory/stock-query/:id" component={FactoryStockItemDetail} />
      <Route path="/factory/stock-query" component={FactoryStockQueryWorkspace} />
      <Route
        path="/factory/monthly-production-matrix/:productId/bales/:workerId"
        component={FactoryMonthlyProductionBales}
      />
      <Route path="/factory/monthly-production-matrix/:productId/workers" component={FactoryMonthlyProductionWorkers} />
      <Route path="/factory/monthly-production-matrix" component={FactoryMonthlyProductionMatrix} />
      <Route path="/factory/contacts" component={FactoryContacts} />
      <Route path="/factory/accounts" component={FactoryAccounts} />
      {isDeveloper && <Route path="/factory/accounting/toolbox" component={AccountingToolbox} />}
      {isDeveloper && <Route path="/factory/balance-repair" component={BalanceRepair} />}
      {isDeveloper && <Route path="/factory/accounting/open-items" component={AccountingOpenItems} />}
      {isDeveloper && <Route path="/factory/accounting/cash-bank" component={CashBankReconciliation} />}
      {isDeveloper && <Route path="/factory/accounting/monetary-fx" component={MonetaryFxAccounting} />}
      {isDeveloper && <Route path="/factory/accounting/production" component={FactoryProductionAccounting} />}
      {isDeveloper && <Route path="/factory/accounting/rentals" component={UnifiedRentalAccounting} />}
      {isDeveloper && <Route path="/factory/accounting/consolidation" component={GroupConsolidationAccounting} />}
      {isDeveloper && <Route path="/factory/accounting/history" component={HistoricalAccounting} />}
      {isDeveloper && <Route path="/factory/accounting/statements" component={ProfessionalFinancialStatements} />}
      {isDeveloper && <Route path="/factory/accounting/fiscal-review" component={FiscalCloseReview} />}
      {isDeveloper && <Route path="/factory/accounting/dashboard" component={UnifiedAccountingDashboard} />}
      {isDeveloper && <Route path="/factory/accounting/rollout" component={UnifiedAccountingRollout} />}
      <Route path="/factory/cost-centers">
        {() => (isDeveloper ? <CostCenters /> : <Redirect replace to={factoryDefaultPage} />)}
      </Route>
      {isAdminOwnerOrDev && <Route path="/factory/account-groups" component={AccountGroups} />}
      <Route path="/factory/agents" component={Agents} />
      <Route path="/factory/vouchers">{() => <FactoryVouchers />}</Route>
      <Route path="/factory/optional-vouchers" component={FactoryOptionalVouchers} />
      <Route path="/factory/vouchers/:id/edit" component={LegacyVoucherEditRedirect} />
      <Route path="/factory/voucher-detail/:voucherId" component={VoucherDetail} />
      <Route path="/factory/create" component={AccountingCreate} />
      <Route path="/factory/payroll" component={Payroll} />
      <Route path="/factory/analytics" component={Analytics} />
      <Route path="/factory/production-summary">
        <Redirect replace to="/factory/intelligence/production-hub?section=production-summary" />
      </Route>
      <Route path="/factory/sales/new" component={FactoryInvoiceCreate} />
      <Route path="/factory/sales/loading/pending">
        <Redirect replace to="/factory/sales/loadings?tab=pending" />
      </Route>
      <Route
        path="/factory/sales/loading/dispatch/:orderId/:dispatchId/report"
        component={FactoryLoadingDispatchReport}
      />
      <Route path="/factory/sales/loading/dispatch/:orderId/report" component={FactoryLoadingDispatchReport} />
      <Route
        path="/factory/sales/loading/dispatch/:orderId/:dispatchId/compare"
        component={FactoryLoadingDispatchCompare}
      />
      <Route path="/factory/sales/loading/dispatch/:orderId/compare" component={FactoryLoadingDispatchCompare} />
      <Route path="/factory/sales/loading/dispatch/:orderId/:dispatchId" component={FactoryLoadingDispatch} />
      <Route path="/factory/sales/loading/dispatch/:orderId" component={FactoryLoadingDispatch} />
      <Route path="/factory/sales/loading/new" component={FactoryContainerLoadingScan} />
      <Route path="/factory/sales/loadings" component={FactoryLoadingsHub} />
      <Route path="/factory/sales/pending-invoices/:id/verify" component={FactoryPendingInvoiceVerify} />
      <Route path="/factory/invoices/:id/loading-scan" component={FactoryInvoiceLoadingScan} />
      <Route path="/factory/sales/invoices/:id" component={FactoryInvoiceDetailBilingual} />
      <Route path="/factory/price-list" component={FactoryPriceList} />
      <Route path="/factory/sales/proformas/:proformaId/add-line" component={ProformaAddLine} />
      <Route path="/factory/bale-tracking" component={FactoryBaleTracking} />
      <Route path="/factory/dispatch-batches/:batchId/rides/:rideId/scan" component={FactoryDispatchBatchScan} />
      <Route path="/factory/dispatch-batches/:id" component={FactoryDispatchBatchDetail} />
      {/* Dispatch Batches list retired for Loading Dispatch: the page key's route shows Container Loadings. */}
      <Route path="/factory/dispatch-batches" component={FactoryDispatchLoadings} />
      <Route path="/factory/invoicing/proformas/:id/edit" component={FactoryStockAllocationV5EditProforma} />
      <Route path="/factory/invoicing" component={FactoryInvoicing} />
      <Route path="/factory/stock-allocation">
        <Redirect replace to="/factory/stock-allocation-v5" />
      </Route>
      <Route path="/factory/stock-allocation-v3">
        <Redirect replace to="/factory/stock-allocation-v5" />
      </Route>
      <Route path="/factory/stock-allocation-v5/proformas/new" component={FactoryStockAllocationV5CreateProforma} />
      <Route path="/factory/stock-allocation-v5/proformas/:id/edit" component={FactoryStockAllocationV5EditProforma} />
      <Route path="/factory/stock-allocation-v5" component={FactoryStockAllocationV5} />
      {factoryPartiesAndAdminRoutes({
        user,
        myAccess,
        factoryDefaultPage,
        isDeveloper,
        isAdminOrDev,
        isAdminOwnerOrDev,
      })}
    </Switch>
  );
}

function canAccessCompany(user: ShellUser, isDeveloper: boolean) {
  return (
    hasRolePermission(user?.role, "company.admin") || hasRolePermission(user?.role, "company.owner") || isDeveloper
  );
}
